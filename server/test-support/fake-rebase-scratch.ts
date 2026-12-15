import type { RebaseScratch } from "../interactive-rebase.ts";

/** Guarda em memória o que o rebase interativo gravaria em .git/ramo-rebase. */
export class FakeRebaseScratch implements RebaseScratch {
  readonly writes: Array<{ folder: string; files: Record<string, string> }> = [];

  async replace(folder: string, files: Record<string, string>): Promise<void> {
    this.writes.push({ folder, files: { ...files } });
  }
}
