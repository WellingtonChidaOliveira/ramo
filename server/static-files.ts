import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";

export interface StaticAsset {
  body: Buffer;
  contentType: string;
}

/** Lê arquivos do build; os testes trocam por um fake. */
export interface StaticAssetReader {
  read(urlPath: string): Promise<StaticAsset | null>;
}

const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".webmanifest": "application/manifest+json",
};

/** Ex.: contentTypeFor("/a/b.woff2") === "font/woff2" */
export function contentTypeFor(path: string): string {
  return CONTENT_TYPES[extname(path).toLowerCase()] ?? "application/octet-stream";
}

/**
 * Converte a URL num caminho dentro de rootDir, ou null se tentar sair dele ("/../x").
 * Ex.: resolveInsideRoot("/dist", "/fonts/a.woff2") === "/dist/fonts/a.woff2"
 */
export function resolveInsideRoot(rootDir: string, urlPath: string): string | null {
  const relative = decodeURIComponent(urlPath === "/" ? "/index.html" : urlPath);
  const resolved = normalize(join(rootDir, relative));
  return resolved.startsWith(rootDir + sep) ? resolved : null;
}

export class DistFolderReader implements StaticAssetReader {
  private readonly rootDir: string;

  constructor(rootDir: string) {
    this.rootDir = normalize(rootDir);
  }

  async read(urlPath: string): Promise<StaticAsset | null> {
    const path = resolveInsideRoot(this.rootDir, urlPath);
    if (path === null) return null;
    const isFile = await stat(path).then((info) => info.isFile(), () => false);
    if (!isFile) return null;
    return { body: await readFile(path), contentType: contentTypeFor(path) };
  }
}
