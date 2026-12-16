// Started by Ramo.app with stdin tied to the app: when the app quits or crashes the pipe closes and the server exits.
process.stdin.on("end", () => process.exit(0));
process.stdin.resume();
await import("./server/main.ts");
