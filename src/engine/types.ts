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

/** A paused merge, cherry-pick, revert or rebase. Conflicted paths are missing from the index until resolved. */
export interface InProgress {
  readonly kind: 'merge' | 'cherry-pick' | 'revert' | 'rebase';
  readonly conflicts: ReadonlyMap<Path, Conflict>;
  readonly other: CommitId; // the commit being merged or reverted
  readonly label: string; // what Git calls the other side
  readonly message: string; // used when the player commits without -m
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
  readonly ignore: readonly string[]; // patterns such as *.bug, as in .gitignore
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
  | { readonly kind: 'unmerged'; readonly paths: readonly Path[] }
  | { readonly kind: 'in-progress'; readonly operation: InProgress['kind'] }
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
  | { readonly kind: 'rm-has-changes'; readonly path: Path }
  | { readonly kind: 'push-rejected' }
  | { readonly kind: 'no-remote' }
  | { readonly kind: 'no-upstream'; readonly branch: string }
  | { readonly kind: 'detached-push' };

export type OverwriteCause = 'checkout' | 'merge' | 'revert';

export interface ExecResult {
  readonly repo: Repo; // the same reference when nothing changed
  readonly ok: boolean;
  readonly output: readonly string[]; // Git's own wording, shortened
  readonly problem: GitProblem | null;
  readonly shown: readonly VersionId[]; // file versions whose real line was printed
}
