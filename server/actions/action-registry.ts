import { createInteractiveRebaseAction, type RebaseScratch } from "../interactive-rebase.ts";
import type { RepoAction } from "./action-types.ts";
import * as branch from "./branch-actions.ts";
import * as history from "./history-actions.ts";
import * as remoteAndStash from "./remote-and-stash-actions.ts";
import * as workingTree from "./working-tree-actions.ts";

/** Ações que não precisam de nada além do git, pelo nome. */
const GIT_ONLY_ACTIONS: Readonly<Record<string, RepoAction>> = {
  "stage": workingTree.stageFiles,
  "stage-all": workingTree.stageAll,
  "unstage": workingTree.unstageFiles,
  "unstage-all": workingTree.unstageAll,
  "discard": workingTree.discardFiles,
  "delete-untracked": workingTree.deleteUntracked,
  "discard-everything": workingTree.discardEverything,
  "commit": workingTree.commit,
  "resolve-side": workingTree.resolveWithSide,
  "mark-resolved": workingTree.markResolved,
  "stage-hunk": workingTree.stageHunk,
  "unstage-hunk": workingTree.unstageHunk,
  "discard-hunk": workingTree.discardHunk,
  "stage-lines": workingTree.stageLines,
  "unstage-lines": workingTree.unstageLines,
  "discard-lines": workingTree.discardLines,
  "checkout": branch.checkout,
  "create-branch": branch.createBranch,
  "delete-branch": branch.deleteBranch,
  "delete-remote-branch": branch.deleteRemoteBranch,
  "rename-branch": branch.renameBranch,
  "merge": branch.merge,
  "rebase": branch.rebase,
  "cherry-pick": history.cherryPick,
  "revert": history.revert,
  "reset": history.reset,
  "undo-commit": history.undoLastCommit,
  "reword": history.rewordLastCommit,
  "create-tag": history.createTag,
  "delete-tag": history.deleteTag,
  "abort": history.abortOperation,
  "continue": history.continueOperation,
  "fetch": remoteAndStash.fetchAll,
  "pull": remoteAndStash.pull,
  "push": remoteAndStash.push,
  "push-tag": remoteAndStash.pushTag,
  "add-remote": remoteAndStash.addRemote,
  "stash-save": remoteAndStash.stashSave,
  "stash-apply": remoteAndStash.stashApply,
  "stash-pop": remoteAndStash.stashPop,
  "stash-drop": remoteAndStash.stashDrop,
};

export type RepoActionTable = Readonly<Record<string, RepoAction>>;

/**
 * Toda ação que o front pode pedir em POST /api/acao, pelo nome.
 * Ex.: const actions = createRepoActions(new NodeRebaseScratch())
 */
export function createRepoActions(scratch: RebaseScratch): RepoActionTable {
  return { ...GIT_ONLY_ACTIONS, "interactive-rebase": createInteractiveRebaseAction(scratch) };
}
