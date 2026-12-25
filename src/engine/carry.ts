import { allPaths, same } from './trees';
import type { FileVersion, Path, Tree } from './types';

export type Carry =
  | { readonly ok: true; readonly index: Tree; readonly workingTree: Tree }
  | { readonly ok: false; readonly paths: readonly Path[]; readonly untracked: boolean };

interface Cell {
  readonly from: FileVersion | undefined;
  readonly to: FileVersion | undefined;
  readonly staged: FileVersion | undefined;
  readonly working: FileVersion | undefined;
  readonly expendable: boolean; // an ignored file, which Git overwrites without asking
}

type Verdict = 'keep' | 'take' | 'dirty' | 'untracked';

/** Git's two-way merge table (`git read-tree -m`), for one path. */
function judge({ from, to, staged, working, expendable }: Cell): Verdict {
  if (!staged) {
    if (from && to) return same(from, to) ? 'keep' : 'dirty';
    if (!to && !from) return 'keep';
    return working && !expendable ? 'untracked' : 'take';
  }
  if (same(from, to) || same(staged, to)) return 'keep';
  if (!same(staged, from)) return 'dirty';
  return !working || same(staged, working) ? 'take' : 'dirty';
}

/** Moves from one commit's files to another's and carries uncommitted changes along, or refuses. */
export function carryOver(from: Tree, to: Tree, index: Tree, workingTree: Tree, isIgnored: (path: Path) => boolean): Carry {
  const nextIndex = new Map(index);
  const nextWorking = new Map(workingTree);
  const dirty: Path[] = [];
  const untracked: Path[] = [];
  for (const path of allPaths(from, to, index)) {
    const target = to.get(path);
    const verdict = judge({
      from: from.get(path), to: target, staged: index.get(path), working: workingTree.get(path), expendable: isIgnored(path),
    });
    if (verdict === 'dirty') dirty.push(path);
    if (verdict === 'untracked') untracked.push(path);
    if (verdict !== 'take') continue;
    if (target) {
      nextIndex.set(path, target);
      nextWorking.set(path, target);
    } else {
      nextIndex.delete(path);
      nextWorking.delete(path);
    }
  }
  if (dirty.length > 0) return { ok: false, paths: dirty, untracked: false };
  if (untracked.length > 0) return { ok: false, paths: untracked, untracked: true };
  return { ok: true, index: nextIndex, workingTree: nextWorking };
}
