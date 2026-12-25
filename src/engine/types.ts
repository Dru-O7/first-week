export type CommitId = string; // 7 hex characters
export type VersionId = string; // new for every edit of a file
export type Path = string; // "fire/ember"

export interface FileVersion {
  readonly id: VersionId;
  readonly line: string; // "burn 4"
}
export type Tree = ReadonlyMap<Path, FileVersion>;

export type Author = 'player' | 'enemy' | 'teammate';

export interface Commit {
  readonly id: CommitId;
  readonly parents: readonly CommitId[]; // none for the first commit, two for a merge
  readonly tree: Tree;
  readonly message: string;
  readonly author: Author;
}

export type Head =
  | { readonly kind: 'branch'; readonly name: string }
  | { readonly kind: 'detached'; readonly commit: CommitId };

export interface StashEntry {
  readonly label: string; // "WIP on main: a1b2c3d fix"
  readonly base: CommitId;
  readonly index: Tree;
  readonly workingTree: Tree;
}

export interface ReflogEntry {
  readonly commit: CommitId;
  readonly action: string;
}

export interface Conflict {
  readonly ours: FileVersion | null;
  readonly theirs: FileVersion | null;
}

/** What Git can pause halfway, and finish or abort. */
export type Operation = 'merge' | 'cherry-pick' | 'revert' | 'rebase';

/**
 * A paused operation. The kind `stash` means there are conflicts but nothing to finish or abort, which is
 * what `git stash pop` leaves behind. It's over once every path is resolved. Conflicted paths are missing
 * from the index until then.
 */
export interface InProgress {
  readonly kind: Operation | 'stash';
  readonly conflicts: ReadonlyMap<Path, Conflict>;
  readonly other: CommitId; // the commit being merged or reverted
  readonly label: string; // what Git calls the other side
  readonly message: string; // used when the player commits without -m
  readonly autostash: StashEntry | null; // restored once this is over
}

/** A rebase that has started and isn't over. Like Git, it outlives the conflict that paused it. */
export interface Rebase {
  readonly branch: string | null; // the branch that is being moved, or null when HEAD was detached
  readonly start: CommitId; // where it was, which is what --abort goes back to
  readonly onto: CommitId;
  readonly current: CommitId | null; // the commit it stopped at
  readonly todo: readonly CommitId[]; // still to be copied, oldest first
  readonly autostash: StashEntry | null;
}

/** Git's memory of solved conflicts (`rerere.enabled` and `rerere.autoupdate`). Keys hold both lines. */
export interface Rerere {
  readonly open: ReadonlyMap<Path, string>; // conflicts that nobody has solved yet
  readonly known: ReadonlyMap<string, FileVersion>;
}

export interface Repo {
  readonly commits: ReadonlyMap<CommitId, Commit>; // in creation order
  readonly branches: ReadonlyMap<string, CommitId>;
  readonly tags: ReadonlyMap<string, CommitId>;
  readonly tracking: ReadonlyMap<string, CommitId>; // origin/* as last fetched
  readonly origin: ReadonlyMap<string, CommitId> | null; // what the remote really holds
  readonly head: Head;
  readonly index: Tree;
  readonly workingTree: Tree;
  readonly stash: readonly StashEntry[];
  readonly reflog: readonly ReflogEntry[]; // newest first
  readonly inProgress: InProgress | null;
  readonly rebase: Rebase | null;
  readonly ignore: readonly string[]; // patterns such as *.bug, as in .gitignore
  readonly autostash: boolean; // merge.autostash and rebase.autostash
  readonly rerere: Rerere | null; // null when it's turned off
}

/** Why a command was refused or paused, for help text. Git's own words are in `output`. */
export type GitProblem =
  | { readonly kind: 'not-git'; readonly typed: string }
  | { readonly kind: 'bad-quotes' }
  | { readonly kind: 'unknown-command'; readonly typed: string }
  | { readonly kind: 'unused-command'; readonly name: string }
  | { readonly kind: 'unsupported-option'; readonly command: string; readonly option: string }
  | { readonly kind: 'usage'; readonly command: string }
  | { readonly kind: 'ignored-path'; readonly path: Path }
  | { readonly kind: 'pathspec'; readonly spec: string; readonly command: string }
  | { readonly kind: 'bad-revision'; readonly name: string }
  | { readonly kind: 'needs-detach'; readonly name: string }
  | { readonly kind: 'nothing-staged'; readonly unstaged: number; readonly untracked: number }
  | { readonly kind: 'empty-message' }
  | { readonly kind: 'amend-empty' }
  | { readonly kind: 'would-overwrite'; readonly by: OverwriteCause; readonly paths: readonly Path[]; readonly untracked: boolean }
  | { readonly kind: 'conflict'; readonly paths: readonly Path[] }
  | { readonly kind: 'solved-before'; readonly paths: readonly Path[] }
  | { readonly kind: 'no-stash' }
  | { readonly kind: 'unmerged'; readonly paths: readonly Path[] }
  | { readonly kind: 'in-progress'; readonly operation: Operation }
  | { readonly kind: 'nothing-in-progress'; readonly operation: string }
  | { readonly kind: 'index-not-clean'; readonly command: string }
  | { readonly kind: 'clean-needs-force' }
  | { readonly kind: 'branch-exists'; readonly name: string }
  | { readonly kind: 'bad-branch-name'; readonly name: string }
  | { readonly kind: 'branch-in-use'; readonly name: string }
  | { readonly kind: 'branch-not-merged'; readonly name: string }
  | { readonly kind: 'not-fast-forward' }
  | { readonly kind: 'unrelated-histories' }
  | { readonly kind: 'empty-revert' }
  | { readonly kind: 'revert-merge' }
  | { readonly kind: 'empty-pick' }
  | { readonly kind: 'pick-merge' }
  | { readonly kind: 'not-clean'; readonly command: 'rebase' | 'pull'; readonly staged: boolean }
  | { readonly kind: 'rebase-goes-on' }
  | { readonly kind: 'no-tracking'; readonly branch: string | null; readonly command: 'rebase' | 'pull' }
  | { readonly kind: 'tag-exists'; readonly name: string }
  | { readonly kind: 'rm-has-changes'; readonly path: Path }
  | { readonly kind: 'push-rejected' }
  | { readonly kind: 'no-remote' }
  | { readonly kind: 'no-upstream'; readonly branch: string }
  | { readonly kind: 'detached-push' };

export type OverwriteCause = 'checkout' | 'merge' | 'revert' | 'cherry-pick' | 'rebase' | 'stash';

export interface ExecResult {
  readonly repo: Repo; // the same reference when nothing changed
  readonly ok: boolean;
  readonly output: readonly string[]; // Git's own wording, shortened
  readonly problem: GitProblem | null;
  readonly shown: readonly VersionId[]; // file versions whose real line was printed
}
