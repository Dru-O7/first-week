import { shortHash } from './hash';
import { EMPTY_TREE, compareTrees, withFiles } from './trees';
import type { Change } from './trees';
import type { Author, Commit, CommitId, FileVersion, Path, Repo, Rerere, Tree } from './types';

export function commitById(repo: Repo, id: CommitId): Commit {
  const commit = repo.commits.get(id);
  if (!commit) throw new Error(`No commit ${id}`);
  return commit;
}

export function headId(repo: Repo): CommitId {
  if (repo.head.kind === 'detached') return repo.head.commit;
  const id = repo.branches.get(repo.head.name);
  if (id === undefined) throw new Error(`No branch ${repo.head.name}`);
  return id;
}

export const headCommit = (repo: Repo): Commit => commitById(repo, headId(repo));
export const headTree = (repo: Repo): Tree => headCommit(repo).tree;
export const currentBranch = (repo: Repo): string | null => (repo.head.kind === 'branch' ? repo.head.name : null);

/** The changes a commit made, compared with its first parent. */
export function commitChanges(repo: Repo, commit: Commit): readonly Change[] {
  const parent = commit.parents[0];
  return compareTrees(parent === undefined ? EMPTY_TREE : commitById(repo, parent).tree, commit.tree);
}

type NewCommit = Omit<Commit, 'id'>;

function newId(repo: Repo, commit: NewCommit): CommitId {
  const files = [...commit.tree].map(([path, file]) => `${path}=${file.id}`).sort();
  const text = [commit.author, commit.message, ...commit.parents, ...files].join('\n');
  let salt = repo.commits.size;
  let id = shortHash(`${salt}\n${text}`);
  while (repo.commits.has(id)) {
    salt += 1;
    id = shortHash(`${salt}\n${text}`);
  }
  return id;
}

/** Stores a commit without moving any branch. */
export function storeCommit(repo: Repo, commit: NewCommit): readonly [Repo, CommitId] {
  const id = newId(repo, commit);
  return [{ ...repo, commits: new Map(repo.commits).set(id, { id, ...commit }) }, id];
}

/** Adds a reflog entry. Like Git, a detached HEAD that stays where it is writes nothing. */
export function logMove(repo: Repo, commit: CommitId, action: string): Repo['reflog'] {
  const stays = repo.head.kind === 'detached' && repo.head.commit === commit;
  return stays ? repo.reflog : [{ commit, action }, ...repo.reflog];
}

/** Goes back to a branch after a rebase. Git writes this down even when HEAD ends up on the same commit. */
export function returnTo(repo: Repo, name: string, commit: CommitId, action: string): Repo {
  const reflog = [{ commit, action }, ...repo.reflog];
  return { ...repo, head: { kind: 'branch', name }, branches: new Map(repo.branches).set(name, commit), reflog };
}

/** Moves HEAD, and the branch it's on, and writes the reflog. */
export function moveHead(repo: Repo, commit: CommitId, action: string): Repo {
  const reflog = logMove(repo, commit, action);
  return repo.head.kind === 'branch'
    ? { ...repo, branches: new Map(repo.branches).set(repo.head.name, commit), reflog }
    : { ...repo, head: { kind: 'detached', commit }, reflog };
}

export interface RepoOptions {
  readonly origin?: boolean; // has a remote that already holds the first commit
  readonly ignore?: readonly string[];
  readonly autostash?: boolean;
  readonly rerere?: Rerere | null;
}

/** Every repository starts with one commit on `main`. */
export function createRepo(files: Tree, message: string, { origin = false, ignore = [], autostash = false, rerere = null }: RepoOptions = {}): Repo {
  const empty: Repo = {
    commits: new Map(),
    branches: new Map(),
    tags: new Map(),
    tracking: new Map(),
    origin: null,
    head: { kind: 'branch', name: 'main' },
    index: files,
    workingTree: files,
    stash: [],
    reflog: [],
    inProgress: null,
    rebase: null,
    ignore,
    autostash,
    rerere,
  };
  const [stored, id] = storeCommit(empty, { parents: [], tree: files, message, author: 'player' });
  const repo = moveHead(stored, id, `commit (initial): ${message}`);
  return origin ? { ...repo, origin: new Map([['main', id]]), tracking: new Map([['main', id]]) } : repo;
}

/** Changes files in the working tree only, as an editor would. `null` deletes a file. */
export function editFiles(repo: Repo, changes: Iterable<readonly [Path, FileVersion | null]>): Repo {
  return { ...repo, workingTree: withFiles(repo.workingTree, changes) };
}

/**
 * For enemies who commit from their own worktree and teammates who push from their own clone.
 * Enemy commits go to a local branch, teammate commits go to `origin`.
 */
export function commitElsewhere(
  repo: Repo,
  branch: string,
  changes: Tree,
  message: string,
  author: Exclude<Author, 'player'>,
): Repo {
  const target = author === 'enemy' ? repo.branches : (repo.origin ?? new Map<string, CommitId>());
  const parent = target.get(branch);
  if (parent === undefined || (author === 'enemy' && currentBranch(repo) === branch)) return repo;
  const tree = withFiles(commitById(repo, parent).tree, changes);
  const [stored, id] = storeCommit(repo, { parents: [parent], tree, message, author });
  const moved = new Map(target).set(branch, id);
  return author === 'enemy' ? { ...stored, branches: moved } : { ...stored, origin: moved };
}
