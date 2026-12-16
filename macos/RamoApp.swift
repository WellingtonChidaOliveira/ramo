import AppKit
import Darwin
import WebKit

// Fixed port so the page origin (and its localStorage: last repo, zoom) survives restarts.
// 8480 is left to `npm start`.
let preferredPorts = Array(8481...8499)
let minimumNodeVersion = [22, 18, 0]

// MARK: - Node discovery

struct NodeSetup {
    let executable: String
    let searchPath: String
}

enum NodeSetupError: Error {
    case notFound(tried: [String])
}

/// GUI apps start with a bare PATH, so ask the user's login shell where node and git live (nvm, Homebrew).
func readLoginShellEnvironment() -> (node: String?, path: String?) {
    let shell = ProcessInfo.processInfo.environment["SHELL"] ?? "/bin/zsh"
    let process = Process()
    process.executableURL = URL(fileURLWithPath: shell)
    process.arguments = ["-ilc", "printf '\\n__RAMO_NODE__%s\\n__RAMO_PATH__%s\\n' \"$(command -v node)\" \"$PATH\""]
    let output = Pipe()
    process.standardOutput = output
    process.standardError = FileHandle.nullDevice
    process.standardInput = FileHandle.nullDevice

    let collected = LockedData()
    output.fileHandleForReading.readabilityHandler = { handle in collected.append(handle.availableData) }
    let finished = DispatchSemaphore(value: 0)
    process.terminationHandler = { _ in finished.signal() }
    do { try process.run() } catch { return (nil, nil) }
    if finished.wait(timeout: .now() + 8) == .timedOut { process.terminate() }
    Thread.sleep(forTimeInterval: 0.05)
    output.fileHandleForReading.readabilityHandler = nil

    var node: String?
    var path: String?
    for line in String(decoding: collected.value, as: UTF8.self).split(separator: "\n") {
        if line.hasPrefix("__RAMO_NODE__") { node = String(line.dropFirst("__RAMO_NODE__".count)) }
        if line.hasPrefix("__RAMO_PATH__") { path = String(line.dropFirst("__RAMO_PATH__".count)) }
    }
    return (node?.isEmpty == false ? node : nil, path?.isEmpty == false ? path : nil)
}

final class LockedData {
    private var data = Data()
    private let lock = NSLock()
    func append(_ chunk: Data) { lock.lock(); data.append(chunk); lock.unlock() }
    var value: Data { lock.lock(); defer { lock.unlock() }; return data }
}

func nodeVersion(_ executable: String) -> [Int]? {
    let process = Process()
    process.executableURL = URL(fileURLWithPath: executable)
    process.arguments = ["-p", "process.versions.node"]
    let output = Pipe()
    process.standardOutput = output
    process.standardError = FileHandle.nullDevice
    do { try process.run() } catch { return nil }
    let data = output.fileHandleForReading.readDataToEndOfFile()
    process.waitUntilExit()
    let text = String(decoding: data, as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines)
    let parts = text.split(separator: ".").compactMap { Int($0) }
    return parts.count == 3 ? parts : nil
}

func isSupported(_ version: [Int]) -> Bool {
    version.lexicographicallyPrecedes(minimumNodeVersion) == false
}

func fallbackNodeCandidates() -> [String] {
    let home = FileManager.default.homeDirectoryForCurrentUser.path
    let nvmRoot = "\(home)/.nvm/versions/node"
    let nvmNodes = ((try? FileManager.default.contentsOfDirectory(atPath: nvmRoot)) ?? [])
        .map { "\(nvmRoot)/\($0)/bin/node" }
    return nvmNodes + ["\(home)/.volta/bin/node", "/opt/homebrew/bin/node", "/usr/local/bin/node"]
}

func resolveNode() throws -> NodeSetup {
    let basePath = "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
    if let override = ProcessInfo.processInfo.environment["RAMO_NODE"] {
        return NodeSetup(executable: override, searchPath: basePath)
    }
    let shell = readLoginShellEnvironment()
    let searchPath = shell.path ?? basePath
    var tried: [String] = []
    if let node = shell.node {
        tried.append(node)
        if let version = nodeVersion(node), isSupported(version) {
            return NodeSetup(executable: node, searchPath: searchPath)
        }
    }
    let candidates = fallbackNodeCandidates().filter { FileManager.default.isExecutableFile(atPath: $0) }
    tried += candidates
    let best = candidates
        .compactMap { path in nodeVersion(path).map { (path, $0) } }
        .filter { isSupported($0.1) }
        .max { $0.1.lexicographicallyPrecedes($1.1) }
    guard let (node, _) = best else { throw NodeSetupError.notFound(tried: tried) }
    let nodeFolder = (node as NSString).deletingLastPathComponent
    return NodeSetup(executable: node, searchPath: "\(nodeFolder):\(searchPath)")
}

// MARK: - Local server

func isPortFree(_ port: Int) -> Bool {
    let socketDescriptor = socket(AF_INET, SOCK_STREAM, 0)
    guard socketDescriptor >= 0 else { return false }
    defer { close(socketDescriptor) }
    // Same as Node's listen: without it, connections left in TIME_WAIT by the last run make the port look busy.
    var reuse: Int32 = 1
    setsockopt(socketDescriptor, SOL_SOCKET, SO_REUSEADDR, &reuse, socklen_t(MemoryLayout<Int32>.size))
    var address = sockaddr_in()
    address.sin_family = sa_family_t(AF_INET)
    address.sin_port = in_port_t(UInt16(port).bigEndian)
    address.sin_addr.s_addr = inet_addr("127.0.0.1")
    let result = withUnsafePointer(to: &address) {
        $0.withMemoryRebound(to: sockaddr.self, capacity: 1) {
            bind(socketDescriptor, $0, socklen_t(MemoryLayout<sockaddr_in>.size))
        }
    }
    return result == 0
}

final class RamoServer {
    let port: Int
    let logURL: URL
    private let process = Process()
    // The server exits when this pipe closes, so a crash of the app never leaves it running.
    private let lifeline = Pipe()

    var baseURL: URL { URL(string: "http://127.0.0.1:\(port)/")! }

    init(node: NodeSetup, appFolder: URL, port: Int) throws {
        self.port = port
        let logFolder = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Logs/Ramo")
        try FileManager.default.createDirectory(at: logFolder, withIntermediateDirectories: true)
        logURL = logFolder.appendingPathComponent("server.log")
        if !FileManager.default.fileExists(atPath: logURL.path) {
            FileManager.default.createFile(atPath: logURL.path, contents: nil)
        }
        let log = try FileHandle(forWritingTo: logURL)
        log.seekToEndOfFile()

        var environment = ProcessInfo.processInfo.environment
        environment["PATH"] = node.searchPath
        environment["RAMO_PORTA"] = String(port)
        process.executableURL = URL(fileURLWithPath: node.executable)
        process.arguments = [appFolder.appendingPathComponent("host.mjs").path]
        process.currentDirectoryURL = appFolder
        process.environment = environment
        process.standardInput = lifeline
        process.standardOutput = log
        process.standardError = log
        try process.run()
    }

    var isRunning: Bool { process.isRunning }

    func stop() {
        if process.isRunning { process.terminate() }
    }

    func waitUntilReady(timeout: TimeInterval, completion: @escaping (Bool) -> Void) {
        let deadline = Date().addingTimeInterval(timeout)
        let healthURL = baseURL.appendingPathComponent("api/saude")
        func attempt() {
            guard process.isRunning else { return completion(false) }
            URLSession.shared.dataTask(with: healthURL) { _, response, _ in
                if (response as? HTTPURLResponse)?.statusCode == 200 { return DispatchQueue.main.async { completion(true) } }
                if Date() > deadline { return DispatchQueue.main.async { completion(false) } }
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.1, execute: attempt)
            }.resume()
        }
        attempt()
    }

    func logTail(lines: Int) -> String {
        let text = (try? String(contentsOf: logURL, encoding: .utf8)) ?? ""
        return text.split(separator: "\n", omittingEmptySubsequences: false).suffix(lines).joined(separator: "\n")
    }
}

// MARK: - App

final class AppDelegate: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate {
    private var window: NSWindow!
    private var webView: WKWebView!
    private var server: RamoServer?
    private var pendingFolder: String?
    private var titleObservation: NSKeyValueObservation?
    private let zoomKey = "pageZoom"

    func applicationDidFinishLaunching(_ notification: Notification) {
        buildMenu()
        buildWindow()
        showMessage(title: "Abrindo o Ramo…", detail: "")
        DispatchQueue.global(qos: .userInitiated).async { self.startServer() }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

    func applicationWillTerminate(_ notification: Notification) { server?.stop() }

    func application(_ application: NSApplication, open urls: [URL]) {
        for url in urls where url.isFileURL { openFolder(url.path) }
    }

    // MARK: Server lifecycle

    private func startServer() {
        let appFolder = Bundle.main.resourceURL!.appendingPathComponent("app")
        do {
            let node = try resolveNode()
            guard let port = preferredPorts.first(where: isPortFree) else {
                return showMessageOnMain(title: "Nenhuma porta livre", detail: "As portas 8481 a 8499 estão ocupadas.")
            }
            let server = try RamoServer(node: node, appFolder: appFolder, port: port)
            DispatchQueue.main.async {
                self.server = server
                server.waitUntilReady(timeout: 20) { ready in
                    if ready { return self.loadApp() }
                    self.showMessage(
                        title: "O servidor do Ramo não subiu",
                        detail: "Node: \(node.executable)\nLog: \(server.logURL.path)\n\n\(server.logTail(lines: 25))"
                    )
                }
            }
        } catch NodeSetupError.notFound(let tried) {
            showMessageOnMain(
                title: "Node 22.18+ não encontrado",
                detail: "O Ramo precisa do Node 22.18 ou mais novo. Instale (nvm install 22) ou defina RAMO_NODE.\n\nProcurei em:\n" + tried.joined(separator: "\n")
            )
        } catch {
            showMessageOnMain(title: "Não consegui iniciar o Ramo", detail: String(describing: error))
        }
    }

    private func loadApp() {
        guard let server else { return }
        let url = pendingFolder.map { openURL(server: server, folder: $0) } ?? server.baseURL
        pendingFolder = nil
        webView.load(URLRequest(url: url))
    }

    private func openURL(server: RamoServer, folder: String) -> URL {
        var components = URLComponents(url: server.baseURL, resolvingAgainstBaseURL: false)!
        components.queryItems = [URLQueryItem(name: "open", value: folder)]
        // URLSearchParams reads "+" as a space; URLComponents leaves it raw.
        components.percentEncodedQuery = components.percentEncodedQuery?.replacingOccurrences(of: "+", with: "%2B")
        return components.url!
    }

    private func openFolder(_ path: String) {
        NSApp.activate(ignoringOtherApps: true)
        guard let server, server.isRunning, webView.url?.host == "127.0.0.1" else {
            pendingFolder = path
            return
        }
        webView.load(URLRequest(url: openURL(server: server, folder: path)))
    }

    // MARK: Window

    private func buildWindow() {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .default()
        webView = WKWebView(frame: .zero, configuration: configuration)
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = false
        webView.pageZoom = CGFloat(UserDefaults.standard.object(forKey: zoomKey) as? Double ?? 1.0)
        if #available(macOS 13.3, *) { webView.isInspectable = true }

        window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 1440, height: 900),
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered,
            defer: false
        )
        window.title = "Ramo"
        window.minSize = NSSize(width: 900, height: 560)
        window.tabbingMode = .disallowed
        window.contentView = webView
        window.center()
        window.setFrameAutosaveName("RamoMainWindow")
        window.makeKeyAndOrderFront(nil)
        titleObservation = webView.observe(\.title, options: [.new]) { [weak self] webView, _ in
            guard let title = webView.title, !title.isEmpty else { return }
            self?.window.title = title
        }
        NSApp.activate(ignoringOtherApps: true)
    }

    private func showMessageOnMain(title: String, detail: String) {
        DispatchQueue.main.async { self.showMessage(title: title, detail: detail) }
    }

    private func showMessage(title: String, detail: String) {
        func escape(_ text: String) -> String {
            text.replacingOccurrences(of: "&", with: "&amp;").replacingOccurrences(of: "<", with: "&lt;").replacingOccurrences(of: ">", with: "&gt;")
        }
        let html = """
        <!doctype html><meta charset="utf-8"><style>
        :root { color-scheme: dark; }
        body { margin: 0; height: 100vh; display: grid; place-items: center; background: #14161f; color: #d8dbe6;
               font: 14px -apple-system, system-ui, sans-serif; }
        main { max-width: 720px; padding: 32px; }
        h1 { font-size: 18px; font-weight: 600; }
        pre { white-space: pre-wrap; font: 12px ui-monospace, Menlo, monospace; color: #9aa0b4; }
        </style><main><h1>\(escape(title))</h1><pre>\(escape(detail))</pre></main>
        """
        webView.loadHTMLString(html, baseURL: nil)
    }

    // MARK: Navigation

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url else { return decisionHandler(.cancel) }
        // A folder dropped on the window arrives as a file:// navigation.
        if url.isFileURL {
            decisionHandler(.cancel)
            return openFolder(url.path)
        }
        let isLocalApp = url.host == "127.0.0.1" && url.port == server?.port
        if isLocalApp || url.scheme == "about" { return decisionHandler(.allow) }
        decisionHandler(.cancel)
        if url.scheme == "http" || url.scheme == "https" { NSWorkspace.shared.open(url) }
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = navigationAction.request.url { NSWorkspace.shared.open(url) }
        return nil
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webView.reload()
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let alert = NSAlert()
        alert.messageText = message
        alert.beginSheetModal(for: window) { _ in completionHandler() }
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let alert = NSAlert()
        alert.messageText = message
        alert.addButton(withTitle: "OK")
        alert.addButton(withTitle: "Cancelar")
        alert.beginSheetModal(for: window) { completionHandler($0 == .alertFirstButtonReturn) }
    }

    // MARK: Menu actions

    @objc private func chooseFolder(_ sender: Any?) {
        let panel = NSOpenPanel()
        panel.canChooseDirectories = true
        panel.canChooseFiles = false
        panel.allowsMultipleSelection = false
        panel.prompt = "Abrir"
        panel.message = "Escolha a pasta de um repositório git"
        panel.beginSheetModal(for: window) { response in
            if response == .OK, let url = panel.url { self.openFolder(url.path) }
        }
    }

    @objc private func reloadPage(_ sender: Any?) {
        if webView.url?.host == "127.0.0.1" {
            webView.reload()
        } else {
            loadApp()
        }
    }

    @objc private func zoomIn(_ sender: Any?) { setZoom(webView.pageZoom + 0.1) }
    @objc private func zoomOut(_ sender: Any?) { setZoom(webView.pageZoom - 0.1) }
    @objc private func resetZoom(_ sender: Any?) { setZoom(1.0) }

    private func setZoom(_ value: CGFloat) {
        let clamped = min(max(value, 0.5), 2.0)
        webView.pageZoom = clamped
        UserDefaults.standard.set(Double(clamped), forKey: zoomKey)
    }

    @objc private func openServerLog(_ sender: Any?) {
        if let server { NSWorkspace.shared.open(server.logURL) }
    }

    private func buildMenu() {
        let mainMenu = NSMenu()

        let appMenu = NSMenu()
        appMenu.addItem(withTitle: "Sobre o Ramo", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "Ocultar Ramo", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        let hideOthers = appMenu.addItem(withTitle: "Ocultar outros", action: #selector(NSApplication.hideOtherApplications(_:)), keyEquivalent: "h")
        hideOthers.keyEquivalentModifierMask = [.command, .option]
        appMenu.addItem(withTitle: "Mostrar todos", action: #selector(NSApplication.unhideAllApplications(_:)), keyEquivalent: "")
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "Encerrar Ramo", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        addSubmenu(appMenu, title: "Ramo", to: mainMenu)

        let fileMenu = NSMenu(title: "Arquivo")
        fileMenu.addItem(withTitle: "Abrir repositório…", action: #selector(chooseFolder(_:)), keyEquivalent: "o").target = self
        fileMenu.addItem(.separator())
        fileMenu.addItem(withTitle: "Fechar janela", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        addSubmenu(fileMenu, title: "Arquivo", to: mainMenu)

        let editMenu = NSMenu(title: "Editar")
        editMenu.addItem(withTitle: "Desfazer", action: Selector(("undo:")), keyEquivalent: "z")
        let redo = editMenu.addItem(withTitle: "Refazer", action: Selector(("redo:")), keyEquivalent: "z")
        redo.keyEquivalentModifierMask = [.command, .shift]
        editMenu.addItem(.separator())
        editMenu.addItem(withTitle: "Recortar", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        editMenu.addItem(withTitle: "Copiar", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        editMenu.addItem(withTitle: "Colar", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        editMenu.addItem(withTitle: "Selecionar tudo", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        addSubmenu(editMenu, title: "Editar", to: mainMenu)

        let viewMenu = NSMenu(title: "Visualizar")
        viewMenu.addItem(withTitle: "Recarregar", action: #selector(reloadPage(_:)), keyEquivalent: "r").target = self
        viewMenu.addItem(.separator())
        viewMenu.addItem(withTitle: "Aumentar texto", action: #selector(zoomIn(_:)), keyEquivalent: "=").target = self
        viewMenu.addItem(withTitle: "Diminuir texto", action: #selector(zoomOut(_:)), keyEquivalent: "-").target = self
        viewMenu.addItem(withTitle: "Tamanho original", action: #selector(resetZoom(_:)), keyEquivalent: "0").target = self
        viewMenu.addItem(.separator())
        let fullScreen = viewMenu.addItem(withTitle: "Tela cheia", action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f")
        fullScreen.keyEquivalentModifierMask = [.command, .control]
        viewMenu.addItem(.separator())
        viewMenu.addItem(withTitle: "Abrir log do servidor", action: #selector(openServerLog(_:)), keyEquivalent: "").target = self
        addSubmenu(viewMenu, title: "Visualizar", to: mainMenu)

        let windowMenu = NSMenu(title: "Janela")
        windowMenu.addItem(withTitle: "Minimizar", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        windowMenu.addItem(withTitle: "Zoom", action: #selector(NSWindow.performZoom(_:)), keyEquivalent: "")
        addSubmenu(windowMenu, title: "Janela", to: mainMenu)
        NSApp.windowsMenu = windowMenu

        NSApp.mainMenu = mainMenu
    }

    private func addSubmenu(_ submenu: NSMenu, title: String, to menu: NSMenu) {
        let item = NSMenuItem(title: title, action: nil, keyEquivalent: "")
        item.submenu = submenu
        menu.addItem(item)
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
