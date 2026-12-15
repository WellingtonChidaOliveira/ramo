import type { IncomingMessage, ServerResponse } from "node:http";
import { RamoError } from "./ramo-errors.ts";

const MAX_BODY_BYTES = 2 * 1024 * 1024;
const ALLOWED_HOSTS = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

export class ForbiddenRequestError extends RamoError {
  constructor(reason: string) {
    super(`requisição recusada: ${reason}`, 403);
  }
}

/**
 * Bloqueia sites abertos no navegador de mexer nos repos: Host precisa ser local (contra DNS rebinding)
 * e POST precisa do cabeçalho x-ramo (outro site não consegue mandá-lo sem preflight CORS, que negamos).
 */
export function assertTrustedRequest(request: IncomingMessage): void {
  const host = request.headers.host ?? "";
  if (!ALLOWED_HOSTS.test(host)) throw new ForbiddenRequestError(`Host ${JSON.stringify(host)}; esperado localhost`);
  if (request.method === "GET") return;
  if (request.headers["x-ramo"] !== "1") throw new ForbiddenRequestError('falta o cabeçalho "x-ramo: 1"');
}

export function readBody(request: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    request.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) return reject(new RamoError(`corpo grande demais: ${total} bytes; máximo ${MAX_BODY_BYTES}`, 413));
      chunks.push(chunk);
    });
    request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    request.on("error", reject);
  });
}

/** Ex.: parseJsonObject('{"acao":"fetch"}').acao === "fetch" */
export function parseJsonObject(text: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(text);
    if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
  } catch {
    // cai no erro abaixo, com o texto recebido na mensagem
  }
  throw new RamoError(`corpo inválido: ${JSON.stringify(text.slice(0, 60))}; esperado objeto JSON como {"repo":"/caminho"}`, 400);
}

export async function readJsonBody(request: IncomingMessage): Promise<Record<string, unknown>> {
  return parseJsonObject(await readBody(request));
}

export function sendJson(response: ServerResponse, status: number, body: unknown): void {
  sendText(response, status, JSON.stringify(body), "application/json");
}

export function sendText(response: ServerResponse, status: number, text: string, contentType: string): void {
  response.writeHead(status, { "content-type": `${contentType}; charset=utf-8`, "cache-control": "no-store" });
  response.end(text);
}

/** Lê inteiro de query string com limites. Ex.: readIntParam(url, "limite", 300, 1, 5000) */
export function readIntParam(url: URL, name: string, fallback: number, min: number, max: number): number {
  const raw = url.searchParams.get(name);
  if (raw === null) return fallback;
  const value = Number(raw);
  if (Number.isInteger(value) && value >= min && value <= max) return value;
  throw new RamoError(`parâmetro "${name}" inválido: ${JSON.stringify(raw)}; esperado inteiro entre ${min} e ${max}`, 400);
}
