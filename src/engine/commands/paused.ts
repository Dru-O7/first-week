import { carryOver } from '../carry';
import type { TreeMerge } from '../graph';
import { headId, headTree, logMove } from '../repo';
import { recall } from '../rerere';
import { done, fail } from '../result';
import { conflictsOf, matchesIgnore, withFiles } from '../trees';
import type { ExecResult, InProgress, Repo, StashEntry } from '../types';
import { commit } from './commit';
import { forgetPaused, wouldOverwrite } from './shared';
import { bringBack, conflictLine } from './stash';

// What merge, revert, cherry-pick and rebase share: stopping halfway, going on, and giving up.

type Paused = 'merge' | 'revert' | 'cherry-pick';

/** Git treats a paused revert and a paused cherry-pick alike, so either command ends both. */
const isPaused = ({ inProgress }: Repo, kind: Paused): boolean =>
  kind === 'merge' ? inProgress?.kind === 'merge' : inProgress?.kind === 'revert' || inProgress?.kind === 'cherry-pick';

/** `git merge --abort`: like `git reset --merge`. Changes that were never part of the merge survive. */
export function abortPaused(repo: Repo, kind: Paused): ExecResult {
  if (!repo.inProgress || !isPaused(repo, kind)) return notPaused(repo, kind, 'abort');
  const head = headTree(repo);
  const settled = [...conflictsOf(repo).keys()].map((path) => [path, head.get(path)] as const);
  const index = withFiles(repo.index, settled);
  const workingTree = withFiles(repo.workingTree, settled);
  const back = carryOver(index, head, index, workingTree, (path) => matchesIgnore(repo, path));
  if (!back.ok) {
    const paths = back.paths;
    return fail(repo, { kind: 'would-overwrite', by: kind, paths, untracked: back.untracked }, ...paths.map((path) => `error: Entry '${path}' not uptodate. Cannot merge.`), 'fatal: Could not reset index file to revision \'HEAD\'.');
  }
  const reflog = logMove(repo, headId(repo), 'reset: moving to HEAD');
  const aside = repo.inProgress.autostash;
  const cleared = forgetPaused({ ...repo, index: back.index, workingTree: back.workingTree, inProgress: { ...repo.inProgress, autostash: null }, reflog });
  const restored = bringBack(cleared, aside);
  return done(restored.repo, restored.output);
}

function notPaused(repo: Repo, kind: Paused, verb: 'abort' | 'continue'): ExecResult {
  const problem = { kind: 'nothing-in-progress', operation: kind } as const;
  if (kind !== 'merge') return fail(repo, problem, 'error: no cherry-pick or revert in progress', `fatal: ${kind} failed`);
  return fail(repo, problem, verb === 'abort' ? 'fatal: There is no merge to abort (MERGE_HEAD missing).' : 'fatal: There is no merge in progress (MERGE_HEAD missing).');
}

export function resumePaused(repo: Repo, kind: Paused): ExecResult {
  return isPaused(repo, kind) ? commit(repo, ['--no-edit']) : notPaused(repo, kind, 'continue');
}

export function pause(repo: Repo, state: InProgress, base: ReadonlyMap<string, unknown>, last: readonly string[]): ExecResult {
  const lines = [...state.conflicts].map(([path, conflict]) => conflictLine(path, conflict, base.has(path), state.label));
  const { repo: next, output } = recall({ ...repo, inProgress: state });
  const left = [...conflictsOf(next).keys()];
  const problem = left.length > 0 ? ({ kind: 'conflict', paths: left } as const) : ({ kind: 'solved-before', paths: [...state.conflicts.keys()] } as const);
  return fail(next, problem, ...lines, ...output, ...last);
}

/** Puts a merge result in the index and working tree. Conflicted paths stay out of the index. */
export function lay(repo: Repo, merged: TreeMerge, by: Paused | 'rebase'): Repo | ExecResult {
  const carried = carryOver(headTree(repo), merged.tree, repo.index, repo.workingTree, (path) => matchesIgnore(repo, path));
  if (!carried.ok) return wouldOverwrite(repo, by, carried);
  const unmerged = [...merged.conflicts.keys()].map((path) => [path, null] as const);
  return { ...repo, index: withFiles(carried.index, unmerged), workingTree: carried.workingTree };
}

/** A merge that didn't pause gives the changes it put aside straight back, whether it worked or not. */
export function giveBack(result: ExecResult, aside: StashEntry | null): ExecResult {
  if (!aside) return result;
  const { repo, output } = bringBack(result.repo, aside);
  return { ...result, repo, output: [...result.output, ...output] };
}
