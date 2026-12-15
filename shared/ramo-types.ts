// Tipos trocados entre o servidor e o front (mesmo arquivo nos dois lados, sem duplicar contrato).

export interface CommitSummary {
  hash: string;
  parents: string[];
  authorName: string;
  authorEmail: string;
  /** Segundos desde 1970 (como o git dá). */
  authorTime: number;
  subject: string;
}

export interface CommitDetail extends CommitSummary {
  committerName: string;
  commitTime: number;
  body: string;
  files: ChangedFile[];
}

export type RefKind = "local" | "remote" | "tag";

export interface GitRef {
  /** Nome completo, ex.: "refs/heads/main". */
  fullName: string;
  /** Nome curto, ex.: "main", "origin/main", "v1.0". */
  shortName: string;
  kind: RefKind;
  /** Commit para onde a ref aponta (tags anotadas já vêm "descascadas"). */
  target: string;
  upstream: string | null;
  ahead: number;
  behind: number;
  isCurrent: boolean;
}

export interface StashEntry {
  ref: string;
  hash: string;
  message: string;
}

export interface RefsSnapshot {
  head: string | null;
  /** null quando o HEAD está destacado (detached). */
  currentBranch: string | null;
  refs: GitRef[];
  stashes: StashEntry[];
  remotes: string[];
}

/** Letra de status do git (M, A, D, R, C, U, ?, .). */
export type StatusLetter = string;

export interface ChangedFile {
  path: string;
  /** Caminho anterior em renomeação/cópia. */
  originalPath: string | null;
  status: StatusLetter;
}

export interface WorkingFile {
  path: string;
  originalPath: string | null;
  /** Status na área de stage ("." = sem mudança). */
  indexStatus: StatusLetter;
  /** Status na pasta de trabalho ("." = sem mudança, "?" = não rastreado). */
  worktreeStatus: StatusLetter;
  conflicted: boolean;
}

export type RepoOperation = "merge" | "rebase" | "cherry-pick" | "revert" | null;

export interface WorkingStatus {
  branch: string | null;
  upstream: string | null;
  ahead: number;
  behind: number;
  operation: RepoOperation;
  files: WorkingFile[];
}

export interface RepoEntry {
  path: string;
  name: string;
}

export type DiffSource = "commit" | "staged" | "unstaged" | "stash";

export interface ActionResult {
  ok: true;
  output: string;
}

export interface BlameCommit {
  authorName: string;
  authorTime: number;
  summary: string;
}

export interface BlameLine {
  /** Hash só de zeros = linha ainda não commitada. */
  hash: string;
  lineNumber: number;
  text: string;
}

export interface BlameResult {
  lines: BlameLine[];
  commits: Record<string, BlameCommit>;
}

export type RebaseStepAction = "pick" | "reword" | "squash" | "fixup" | "drop";

export interface RebaseStep {
  hash: string;
  action: RebaseStepAction;
  /** Mensagem nova (reword) ou a mensagem final do commit juntado (squash). */
  message?: string;
}

export interface RebasePlanInfo {
  /** Do mais antigo para o mais novo, como no todo do git. */
  commits: CommitSummary[];
  hasMerges: boolean;
}
