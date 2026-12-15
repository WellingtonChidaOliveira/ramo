import type { GitRunner, GitRunOptions } from "../git-runner.ts";
import { GitCommandError } from "../ramo-errors.ts";

export interface RecordedGitCall {
  repo: string;
  args: string[];
  input?: string;
}

type FakeReply = string | Error;

/**
 * git falso: grava cada chamada e responde pelo primeiro prefixo de argumentos que bater.
 * Ex.: new FakeGitRunner().reply(["status"], "# branch.head main\0")
 */
export class FakeGitRunner implements GitRunner {
  readonly calls: RecordedGitCall[] = [];
  private readonly replies: Array<{ prefix: string[]; reply: FakeReply }> = [];

  reply(prefix: string[], reply: FakeReply): this {
    this.replies.push({ prefix, reply });
    return this;
  }

  /** Faz o comando com esse prefixo falhar como o git falharia. */
  fail(prefix: string[], output = "fatal: falha simulada"): this {
    return this.reply(prefix, new GitCommandError(prefix, 128, output));
  }

  async run(repo: string, args: readonly string[], options: GitRunOptions = {}): Promise<string> {
    this.calls.push({ repo, args: [...args], input: options.input });
    const match = this.replies.find(({ prefix }) => prefix.every((part, index) => args[index] === part));
    if (match?.reply instanceof Error) throw match.reply;
    return match?.reply ?? "";
  }

  /** Só os argumentos de cada chamada, para comparar em asserts. */
  argsList(): string[][] {
    return this.calls.map((call) => call.args);
  }
}
