import { carryOver } from '../carry';
import { ancestors, isAncestor, mergeCommits, mergeTrees } from '../graph';
import type { TreeMerge } from '../graph';
import { parseOptions } from '../options';
import { commitById, currentBranch, headId, headTree, logMove, moveHead, storeCommit } from '../repo';
import { recall } from '../rerere';
import { done, fail } from '../result';
import { resolveRevision } from '../revisions';
import { EMPTY_TREE, compareTrees, conflictsOf, matchesIgnore, sameTree, withFiles } from '../trees';
import type { CommitId, ExecResult, InProgress, Path, Repo, StashEntry } from '../types';
import { commit, describeCommit } from './commit';
import { badOption, badRevision, forgetPaused, plural, subject, wouldOverwrite } from './shared';
import type { Command } from './shared';
import { bringBack, conflictLine, putAside } from './stash';
import { statusLines } from './status';

type Paused = 'merge' | 'revert';

/** `git merge --abort`: like `git reset --merge`. Changes that were never part of the merge survive. */
function abort(repo: Repo, kind: Paused): ExecResult {
  if (repo.inProgress?.kind !== kind) return notPaused(repo, kind, 'abort');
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
  if (kind === 'revert') return fail(repo, problem, 'error: no cherry-pick or revert in progress', 'fatal: revert failed');
  return fail(repo, problem, verb === 'abort' ? 'fatal: There is no merge to abort (MERGE_HEAD missing).' : 'fatal: There is no merge in progress (MERGE_HEAD missing).');
}

function resume(repo: Repo, kind: Paused): ExecResult {
  return repo.inProgress?.kind === kind ? commit(repo, ['--no-edit']) : notPaused(repo, kind, 'continue');
}

function pause(repo: Repo, state: InProgress, base: ReadonlyMap<Path, unknown>, last: readonly string[]): ExecResult {
  const lines = [...state.conflicts].map(([path, conflict]) => conflictLine(path, conflict, base.has(path), state.label));
  const { repo: next, output } = recall({ ...repo, inProgress: state });
  const left = [...conflictsOf(next).keys()];
  const problem = left.length > 0 ? ({ kind: 'conflict', paths: left } as const) : ({ kind: 'solved-before', paths: [...state.conflicts.keys()] } as const);
  return fail(next, problem, ...lines, ...output, ...last);
}

/** Puts a merge result in the index and working tree. Conflicted paths stay out of the index. */
function lay(repo: Repo, merged: TreeMerge, by: Paused): Repo | ExecResult {
  const carried = carryOver(headTree(repo), merged.tree, repo.index, repo.workingTree, (path) => matchesIgnore(repo, path));
  if (!carried.ok) return wouldOverwrite(repo, by, carried);
  const unmerged = [...merged.conflicts.keys()].map((path) => [path, null] as const);
  return { ...repo, index: withFiles(carried.index, unmerged), workingTree: carried.workingTree };
}

/** A merge that didn't pause gives the changes it put aside straight back, whether it worked or not. */
function giveBack(result: ExecResult, aside: StashEntry | null): ExecResult {
  if (!aside) return result;
  const { repo, output } = bringBack(result.repo, aside);
  return { ...result, repo, output: [...result.output, ...output] };
}

function fastForward(repo: Repo, name: string, target: CommitId): ExecResult {
  const { repo: ready, aside } = putAside(repo);
  return giveBack(forwardTo(ready, name, target), aside);
}

function forwardTo(repo: Repo, name: string, target: CommitId): ExecResult {
  const { tree } = commitById(repo, target);
  const carried = carryOver(headTree(repo), tree, repo.index, repo.workingTree, (path) => matchesIgnore(repo, path));
  if (!carried.ok) return wouldOverwrite(repo, 'merge', carried);
  const from = headId(repo);
  const changed = compareTrees(headTree(repo), tree).length;
  const moved = moveHead(repo, target, `merge ${name}: Fast-forward`);
  return done({ ...moved, index: carried.index, workingTree: carried.workingTree }, [
    `Updating ${from}..${target}`,
    'Fast-forward',
    ` ${plural(changed, 'file')} changed`,
  ]);
}

function mergeMessage(repo: Repo, name: string): string {
  const what = repo.branches.has(name) ? 'branch' : repo.tags.has(name) ? 'tag' : 'commit';
  const into = currentBranch(repo) ?? 'HEAD';
  const remote = name.startsWith('origin/') && !repo.branches.has(name) ? 'remote-tracking branch' : what;
  return `Merge ${remote} '${name}'${into === 'main' ? '' : ` into ${into}`}`;
}

function trueMerge(before: Repo, name: string, target: CommitId, message: string): ExecResult {
  const { repo, aside } = putAside(before);
  const result = mergeInto(repo, name, target, message);
  const { inProgress } = result.repo;
  if (aside && inProgress) return { ...result, repo: { ...result.repo, inProgress: { ...inProgress, autostash: aside } } };
  return giveBack(result, aside);
}

function mergeInto(repo: Repo, name: string, target: CommitId, message: string): ExecResult {
  const staged = compareTrees(headTree(repo), repo.index).map(({ path }) => path);
  if (staged.length > 0) {
    // Git gives up only after it has started, and that leaves a line in the reflog.
    const reflog = logMove(repo, headId(repo), `merge ${name}: updating HEAD`);
    return wouldOverwrite({ ...repo, reflog }, 'merge', { paths: staged, untracked: false });
  }
  const merged = mergeCommits(repo, headId(repo), target);
  const laid = lay(repo, merged, 'merge');
  if ('ok' in laid) return laid;
  if (merged.conflicts.size > 0) {
    const state: InProgress = { kind: 'merge', conflicts: merged.conflicts, other: target, label: name, message, autostash: null };
    const base = new Map([...headTree(repo)].filter(([path]) => !isAddedOnBoth(repo, path, target)));
    return pause(laid, state, base, ['Automatic merge failed; fix conflicts and then commit the result.']);
  }
  const [stored, id] = storeCommit(laid, { parents: [headId(repo), target], tree: merged.tree, message, author: 'player' });
  const changed = compareTrees(headTree(repo), merged.tree).length;
  return done(moveHead(stored, id, `merge ${name}: Merge made by the 'ort' strategy.`), [
    "Merge made by the 'ort' strategy.",
    ` ${plural(changed, 'file')} changed`,
  ]);
}

/** True when no shared ancestor has the file, which Git reports as "add/add". */
function isAddedOnBoth(repo: Repo, path: Path, target: CommitId): boolean {
  const mine = headId(repo);
  return ![...repo.commits.values()].some(
    (c) => c.tree.has(path) && isAncestor(repo, c.id, mine) && isAncestor(repo, c.id, target),
  );
}

function areRelated(repo: Repo, target: CommitId): boolean {
  const mine = ancestors(repo, headId(repo));
  return [...ancestors(repo, target)].some((id) => mine.has(id));
}

function mergeBlocked(repo: Repo): ExecResult | null {
  const paths = [...conflictsOf(repo).keys()];
  if (paths.length > 0) {
    return fail(repo, { kind: 'unmerged', paths }, 'error: Merging is not possible because you have unmerged files.', 'fatal: Exiting because of an unresolved conflict.');
  }
  if (repo.inProgress?.kind !== 'merge') return null;
  return fail(repo, { kind: 'in-progress', operation: 'merge' }, 'fatal: You have not concluded your merge (MERGE_HEAD exists).', 'Please, commit your changes before you merge.');
}

export const merge: Command = (repo, words) => {
  const options = parseOptions(words, {
    names: {
      '--abort': 'abort', '--continue': 'continue', '--no-ff': 'no-ff', '--ff-only': 'ff-only', '--ff': 'ff',
      '--no-edit': 'no-edit', '-m': 'message',
    },
    takes: ['message'],
  });
  if (!options.ok) return badOption(repo, 'merge', options.option, options.missingValue);
  const { flags, values, args } = options.parsed;
  if (flags.has('abort')) return abort(repo, 'merge');
  if (flags.has('continue')) return resume(repo, 'merge');
  const blocked = mergeBlocked(repo);
  if (blocked) return blocked;
  const [name, extra] = args;
  if (name === undefined || extra !== undefined) {
    return fail(repo, { kind: 'usage', command: 'merge' }, 'usage: git merge <branch>');
  }
  const target = resolveRevision(repo, name);
  if (target === null) return fail(repo, { kind: 'bad-revision', name }, `merge: ${name} - not something we can merge`);
  if (isAncestor(repo, target, headId(repo))) return done(repo, ['Already up to date.']);
  if (!areRelated(repo, target)) return fail(repo, { kind: 'unrelated-histories' }, 'fatal: refusing to merge unrelated histories');
  const canForward = isAncestor(repo, headId(repo), target);
  if (canForward && !flags.has('no-ff')) return fastForward(repo, name, target);
  if (flags.has('ff-only')) return fail(repo, { kind: 'not-fast-forward' }, 'fatal: Not possible to fast-forward, aborting.');
  return trueMerge(repo, name, target, values.get('message')?.join('\n\n').trim() || mergeMessage(repo, name));
};

function revertMessage(message: string, id: CommitId): string {
  const title = subject(message);
  const again = /^Revert "(.*)"$/.exec(title);
  const next = again && !title.startsWith('Revert "Revert "') ? `Reapply "${again[1] ?? ''}"` : `Revert "${title}"`;
  return `${next}\n\nThis reverts commit ${id}.`;
}

function revertBlocked(repo: Repo): ExecResult | null {
  const paths = [...conflictsOf(repo).keys()];
  if (paths.length > 0) {
    return fail(repo, { kind: 'unmerged', paths }, 'error: Reverting is not possible because you have unmerged files.', 'fatal: revert failed');
  }
  if (repo.inProgress?.kind === 'merge') {
    return fail(repo, { kind: 'in-progress', operation: 'merge' }, 'This dungeon pauses one thing at a time. Finish the merge or run git merge --abort first.');
  }
  if (sameTree(repo.index, headTree(repo))) return null;
  return fail(repo, { kind: 'index-not-clean', command: 'revert' }, 'error: your local changes would be overwritten by revert.', 'hint: commit your changes or stash them to proceed.', 'fatal: revert failed');
}

function revertCommit(repo: Repo, target: CommitId): ExecResult {
  const undone = commitById(repo, target);
  if (undone.parents.length > 1) {
    return fail(repo, { kind: 'revert-merge' }, `error: commit ${target} is a merge but no -m option was given.`, 'fatal: revert failed');
  }
  const parent = undone.parents[0];
  const before = parent === undefined ? EMPTY_TREE : commitById(repo, parent).tree;
  const merged = mergeTrees(undone.tree, headTree(repo), before);
  const laid = lay(repo, merged, 'revert');
  if ('ok' in laid) return laid;
  const message = revertMessage(undone.message, target);
  const label = `parent of ${target} (${subject(undone.message)})`;
  const state: InProgress = { kind: 'revert', conflicts: merged.conflicts, other: target, label, message, autostash: null };
  if (merged.conflicts.size > 0) {
    return pause(laid, state, undone.tree, [`error: could not revert ${target}... ${subject(undone.message)}`]);
  }
  if (sameTree(merged.tree, headTree(repo))) {
    return fail(repo, { kind: 'empty-revert' }, ...statusLines(repo));
  }
  const [stored, id] = storeCommit(laid, { parents: [headId(repo)], tree: merged.tree, message, author: 'player' });
  const next = moveHead(stored, id, `revert: ${subject(message)}`);
  return done(next, describeCommit(next));
}

export const revert: Command = (repo, words) => {
  const options = parseOptions(words, {
    names: { '--abort': 'abort', '--continue': 'continue', '--no-edit': 'no-edit' },
  });
  if (!options.ok) return badOption(repo, 'revert', options.option, options.missingValue);
  const { flags, args } = options.parsed;
  if (flags.has('abort')) return abort(repo, 'revert');
  if (flags.has('continue')) return resume(repo, 'revert');
  const [name, extra] = args;
  if (name === undefined) return fail(repo, { kind: 'usage', command: 'revert' }, 'usage: git revert <commit>');
  if (extra !== undefined) return fail(repo, { kind: 'usage', command: 'revert' }, 'This dungeon reverts one commit at a time.');
  const target = resolveRevision(repo, name);
  if (target === null) return badRevision(repo, name);
  return revertBlocked(repo) ?? revertCommit(repo, target);
};

