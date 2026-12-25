import { globMatches } from './pathspec';
import type { Conflict, FileVersion, Path, Repo, Tree } from './types';

export const EMPTY_TREE: Tree = new Map();

export function same(a: FileVersion | null | undefined, b: FileVersion | null | undefined): boolean {
  return a?.id === b?.id;
}

export function allPaths(...trees: readonly ReadonlyMap<Path, unknown>[]): readonly Path[] {
  return [...new Set(trees.flatMap((tree) => [...tree.keys()]))].sort();
}

export function sameTree(a: Tree, b: Tree): boolean {
  return a === b || allPaths(a, b).every((path) => same(a.get(path), b.get(path)));
}

/** A copy of `tree` with some paths replaced. `null` removes a path. */
export function withFiles(tree: Tree, changes: Iterable<readonly [Path, FileVersion | null | undefined]>): Tree {
  const next = new Map(tree);
  for (const [path, file] of changes) {
    if (file) next.set(path, file);
    else next.delete(path);
  }
  return next;
}

export type ChangeKind = 'new' | 'modified' | 'deleted';
export interface Change {
  readonly path: Path;
  readonly kind: ChangeKind;
  readonly from: FileVersion | null;
  readonly to: FileVersion | null;
}

function changeKind(from: FileVersion | null, to: FileVersion | null): ChangeKind {
  if (!from) return 'new';
  return to ? 'modified' : 'deleted';
}

export function compareTrees(from: Tree, to: Tree): readonly Change[] {
  return allPaths(from, to)
    .filter((path) => !same(from.get(path), to.get(path)))
    .map((path) => {
      const before = from.get(path) ?? null;
      const after = to.get(path) ?? null;
      return { path, kind: changeKind(before, after), from: before, to: after };
    });
}

export const NO_CONFLICTS: ReadonlyMap<Path, Conflict> = new Map();

export function conflictsOf(repo: Repo): ReadonlyMap<Path, Conflict> {
  return repo.inProgress?.conflicts ?? NO_CONFLICTS;
}

/** Every path Git knows about: staged, or waiting in a conflict. */
export function trackedPaths(repo: Repo): readonly Path[] {
  return allPaths(repo.index, conflictsOf(repo));
}

/** Ignore patterns have no slash here, so they match a file's name in any folder. */
export function matchesIgnore(repo: Repo, path: Path): boolean {
  return repo.ignore.some((pattern) => globMatches(pattern, path.slice(path.lastIndexOf('/') + 1)));
}

function notInIndex(repo: Repo): readonly Path[] {
  const conflicts = conflictsOf(repo);
  return [...repo.workingTree.keys()].filter((path) => !repo.index.has(path) && !conflicts.has(path)).sort();
}

/** Ignoring only applies to files Git isn't tracking yet. */
export const untrackedPaths = (repo: Repo): readonly Path[] => notInIndex(repo).filter((path) => !matchesIgnore(repo, path));
export const ignoredPaths = (repo: Repo): readonly Path[] => notInIndex(repo).filter((path) => matchesIgnore(repo, path));

export interface Status {
  readonly staged: readonly Change[];
  readonly unstaged: readonly Change[];
  readonly untracked: readonly Path[];
  readonly ignored: readonly Path[];
  readonly unmerged: readonly Path[];
}

export function statusOf(repo: Repo, headTree: Tree): Status {
  const conflicts = conflictsOf(repo);
  const untracked = untrackedPaths(repo);
  const ignored = ignoredPaths(repo);
  const hidden = new Set([...untracked, ...ignored, ...conflicts.keys()]);
  return {
    staged: compareTrees(headTree, repo.index).filter(({ path }) => !conflicts.has(path)),
    unstaged: compareTrees(repo.index, repo.workingTree).filter(({ path }) => !hidden.has(path)),
    untracked,
    ignored,
    unmerged: [...conflicts.keys()].sort(),
  };
}
