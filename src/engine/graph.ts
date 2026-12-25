import { commitById } from './repo';
import { EMPTY_TREE, allPaths, same } from './trees';
import type { Commit, CommitId, Conflict, FileVersion, Path, Repo, Tree } from './types';

export function ancestors(repo: Repo, ...from: readonly CommitId[]): ReadonlySet<CommitId> {
  const seen = new Set<CommitId>();
  const queue = [...from];
  for (let id = queue.pop(); id !== undefined; id = queue.pop()) {
    if (seen.has(id)) continue;
    seen.add(id);
    queue.push(...commitById(repo, id).parents);
  }
  return seen;
}

export const isAncestor = (repo: Repo, older: CommitId, newer: CommitId): boolean => ancestors(repo, newer).has(older);

/** Commits reachable from the given ones, in creation order. */
export function reachable(repo: Repo, ...from: readonly CommitId[]): readonly Commit[] {
  const seen = ancestors(repo, ...from);
  return [...repo.commits.values()].filter((commit) => seen.has(commit.id));
}

/** The newest shared commits: those that no other shared commit builds on. */
function mergeBases(repo: Repo, heads: readonly CommitId[], other: CommitId): readonly CommitId[] {
  const mine = ancestors(repo, ...heads);
  const shared = [...ancestors(repo, other)].filter((id) => mine.has(id));
  return shared.filter((id) => !shared.some((next) => next !== id && isAncestor(repo, id, next)));
}

/** With several merge bases, Git merges those first and uses the result. */
function baseTree(repo: Repo, heads: readonly CommitId[], other: CommitId): Tree {
  const [first, ...rest] = mergeBases(repo, heads, other);
  if (first === undefined) return EMPTY_TREE;
  let tree = commitById(repo, first).tree;
  const merged = [first];
  for (const next of rest) {
    const base = baseTree(repo, merged, next);
    const result = mergeTrees(base, tree, commitById(repo, next).tree);
    const files = new Map(result.tree);
    for (const path of result.conflicts.keys()) {
      const { ours, theirs } = result.conflicts.get(path) ?? { ours: null, theirs: null };
      const original = base.get(path);
      if ((!ours || !theirs) && original) files.set(path, original);
    }
    tree = files;
    merged.push(next);
  }
  return tree;
}

export interface TreeMerge {
  readonly tree: Tree; // conflicted paths hold what Git leaves in the working tree
  readonly conflicts: ReadonlyMap<Path, Conflict>;
}

/** What Git writes into a file when both sides changed it. */
export function conflictMarker(ours: FileVersion, theirs: FileVersion): FileVersion {
  return { id: `conflict(${ours.id},${theirs.id})`, line: `<<<<<<< ${ours.line} ======= ${theirs.line} >>>>>>>` };
}

export const isConflictMarker = (file: FileVersion): boolean => file.id.startsWith('conflict(');

/** Git compares text, so the same line on both sides is no conflict, even when it was typed twice. */
const agree = (a: FileVersion | undefined, b: FileVersion | undefined): boolean => same(a, b) || (a !== undefined && a.line === b?.line);

/** A three-way merge of whole files. Every file has one line, so this finds the conflicts Git would. */
export function mergeTrees(base: Tree, ours: Tree, theirs: Tree): TreeMerge {
  const tree = new Map<Path, FileVersion>();
  const conflicts = new Map<Path, Conflict>();
  for (const path of allPaths(base, ours, theirs)) {
    const [from, mine, other] = [base.get(path), ours.get(path), theirs.get(path)];
    let result = same(from, mine) ? other : mine;
    if (!agree(mine, other) && !same(from, mine) && !same(from, other)) {
      conflicts.set(path, { ours: mine ?? null, theirs: other ?? null });
      result = mine && other ? conflictMarker(mine, other) : (mine ?? other);
    }
    if (result) tree.set(path, result);
  }
  return { tree, conflicts };
}

export function mergeCommits(repo: Repo, ours: CommitId, theirs: CommitId): TreeMerge {
  return mergeTrees(baseTree(repo, [ours], theirs), commitById(repo, ours).tree, commitById(repo, theirs).tree);
}
