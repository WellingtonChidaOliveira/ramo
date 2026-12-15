import { spawn } from "node:child_process";
import { GitCommandError } from "./ramo-errors.ts";

export interface GitRunOptions {
  /** Texto enviado ao stdin (ex.: um patch para `git apply`). */
  input?: string;
  /** Códigos de saída aceitos além do 0 (ex.: `diff --no-index` sai com 1 quando há diferença). */
  okExitCodes?: readonly number[];
  /** Variáveis de ambiente extras (ex.: GIT_SEQUENCE_EDITOR do rebase interativo). */
  env?: Record<string, string>;
}

/** Executa git num repositório. Os testes trocam por FakeGitRunner. */
export interface GitRunner {
  run(repoPath: string, args: readonly string[], options?: GitRunOptions): Promise<string>;
}

// Rede (fetch/push/clone) pode demorar, mas nunca deve travar o app para sempre.
const TIMEOUT_MS = 5 * 60 * 1000;

// Sem prompt de senha no terminal (não há terminal); credenciais vêm do helper/ssh-agent do usuário.
const GIT_ENV: Record<string, string> = { GIT_TERMINAL_PROMPT: "0", LC_ALL: "C", GIT_OPTIONAL_LOCKS: "0" };

/**
 * Executa o binário `git` sem shell (argumentos vão como lista, sem risco de injeção).
 * Ex.: await new NodeGitRunner().run("/home/eu/proj", ["status", "--porcelain=v2"])
 */
export class NodeGitRunner implements GitRunner {
  run(repoPath: string, args: readonly string[], options: GitRunOptions = {}): Promise<string> {
    return new Promise((resolve, reject) => {
      const child = spawn("git", ["-C", repoPath, ...args], { env: { ...process.env, ...GIT_ENV, ...options.env }, timeout: TIMEOUT_MS });
      const stdout: Buffer[] = [];
      const stderr: Buffer[] = [];
      child.stdout.on("data", (chunk: Buffer) => stdout.push(chunk));
      child.stderr.on("data", (chunk: Buffer) => stderr.push(chunk));
      child.on("error", reject);
      // git pode sair sem ler o stdin (comando inválido, repo travado...). Escrever nele então dá EPIPE,
      // que sem handler derruba o processo Node inteiro (PR #1). O erro real do git chega no "close".
      child.stdin.on("error", (error: NodeJS.ErrnoException) => {
        if (error.code !== "EPIPE") reject(error);
      });
      child.on("close", (code) => {
        const out = Buffer.concat(stdout).toString("utf8");
        if (code === 0 || options.okExitCodes?.includes(code ?? -1)) return resolve(out || Buffer.concat(stderr).toString("utf8"));
        reject(new GitCommandError(args, code, Buffer.concat(stderr).toString("utf8") + out));
      });
      child.stdin.end(options.input ?? "");
    });
  }
}
