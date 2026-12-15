import type { GitRunOptions } from "../git-runner.ts";

/** git já preso a um repositório: as ações só passam argumentos. */
export type RepoGit = (args: readonly string[], options?: GitRunOptions) => Promise<string>;

/** Corpo JSON da ação, ainda não validado. */
export type ActionParams = Readonly<Record<string, unknown>>;

/** Uma ação do app: valida os parâmetros, roda git e devolve a saída para mostrar ao usuário. */
export type RepoAction = (git: RepoGit, params: ActionParams) => Promise<string>;

/** Roda vários comandos em sequência e junta as saídas (ex.: checkout + add). */
export async function runSequence(git: RepoGit, commands: ReadonlyArray<readonly string[]>): Promise<string> {
  const outputs: string[] = [];
  for (const args of commands) outputs.push(await git(args));
  return outputs.join("").trim();
}
