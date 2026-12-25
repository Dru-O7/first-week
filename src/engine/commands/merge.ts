import { carryOver } from '../carry';
import { ancestors, isAncestor, mergeCommits } from '../graph';
import { parseOptions } from '../options';
import { commitById, currentBranch, headId, headTree, logMove, moveHead, storeCommit } from '../repo';
import { done, fail } from '../result';
import { resolveRevision } from '../revisions';
import { compareTrees, conflictsOf, matchesIgnore } from '../trees';
import type { CommitId, ExecResult, InProgress, Path, Repo } from '../types';
import { abortPaused, giveBack, lay, pause, resumePaused } from './paused';
import { badOption, plural, wouldOverwrite } from './shared';
import type { Command } from './shared';
import { putAside } from './stash';

function fastForward(repo: Repo, incoming: Incoming): ExecResult {
  const { repo: ready, aside } = putAside(repo);
  return giveBack(forwardTo(ready, incoming), aside);
}

function forwardTo(repo: Repo, { target, action }: Incoming): ExecResult {
  const { tree } = commitById(repo, target);
  const carried = carryOver(headTree(repo), tree, repo.index, repo.workingTree, (path) => matchesIgnore(repo, path));
  if (!carried.ok) return wouldOverwrite(repo, 'merge', carried);
  const from = headId(repo);
  const changed = compareTrees(headTree(repo), tree).length;
  const moved = moveHead(repo, target, `${action}: Fast-forward`);
  return done({ ...moved, index: carried.index, workingTree: carried.workingTree }, [
    `Updating ${from}..${target}`,
    'Fast-forward',
    ` ${plural(changed, 'file')} changed`,
  ]);
}

/** How a merge names the other side. `git pull` has its own words for it. */
export interface Incoming {
  readonly name: string;
  readonly target: CommitId;
  readonly message: string;
  readonly action: string; // for the reflog
}

function mergeMessage(repo: Repo, name: string): string {
  const what = repo.branches.has(name) ? 'branch' : repo.tags.has(name) ? 'tag' : 'commit';
  const into = currentBranch(repo) ?? 'HEAD';
  const remote = name.startsWith('origin/') && !repo.branches.has(name) ? 'remote-tracking branch' : what;
  return `Merge ${remote} '${name}'${into === 'main' ? '' : ` into ${into}`}`;
}

function trueMerge(before: Repo, incoming: Incoming): ExecResult {
  const { repo, aside } = putAside(before);
  const result = mergeInto(repo, incoming);
  const { inProgress } = result.repo;
  if (aside && inProgress) return { ...result, repo: { ...result.repo, inProgress: { ...inProgress, autostash: aside } } };
  return giveBack(result, aside);
}

function mergeInto(repo: Repo, { name, target, message, action }: Incoming): ExecResult {
  const staged = compareTrees(headTree(repo), repo.index).map(({ path }) => path);
  if (staged.length > 0) {
    // Git gives up only after it has started, and that leaves a line in the reflog.
    const reflog = logMove(repo, headId(repo), `${action}: updating HEAD`);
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
  return done(moveHead(stored, id, `${action}: Merge made by the 'ort' strategy.`), [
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

export function mergeBlocked(repo: Repo): ExecResult | null {
  const paths = [...conflictsOf(repo).keys()];
  if (paths.length > 0) {
    return fail(repo, { kind: 'unmerged', paths }, 'error: Merging is not possible because you have unmerged files.', 'fatal: Exiting because of an unresolved conflict.');
  }
  const kind = repo.inProgress?.kind;
  if (kind !== 'merge' && kind !== 'cherry-pick') return null;
  const file = kind === 'merge' ? 'MERGE_HEAD' : 'CHERRY_PICK_HEAD';
  return fail(repo, { kind: 'in-progress', operation: kind }, `fatal: You have not concluded your ${kind} (${file} exists).`, 'Please, commit your changes before you merge.');
}

/** Merges a commit that has already been looked up. Shared by `git merge` and `git pull`. */
export function bringIn(repo: Repo, incoming: Incoming, flags: ReadonlySet<string>): ExecResult {
  const { target } = incoming;
  if (isAncestor(repo, target, headId(repo))) return done(repo, ['Already up to date.']);
  if (!areRelated(repo, target)) return fail(repo, { kind: 'unrelated-histories' }, 'fatal: refusing to merge unrelated histories');
  const canForward = isAncestor(repo, headId(repo), target);
  if (canForward && !flags.has('no-ff')) return fastForward(repo, incoming);
  if (flags.has('ff-only')) return fail(repo, { kind: 'not-fast-forward' }, 'fatal: Not possible to fast-forward, aborting.');
  return trueMerge(repo, incoming);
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
  if (flags.has('abort')) return abortPaused(repo, 'merge');
  if (flags.has('continue')) return resumePaused(repo, 'merge');
  const blocked = mergeBlocked(repo);
  if (blocked) return blocked;
  const [name, extra] = args;
  if (name === undefined || extra !== undefined) {
    return fail(repo, { kind: 'usage', command: 'merge' }, 'usage: git merge <branch>');
  }
  const target = resolveRevision(repo, name);
  if (target === null) return fail(repo, { kind: 'bad-revision', name }, `merge: ${name} - not something we can merge`);
  const message = values.get('message')?.join('\n\n').trim() || mergeMessage(repo, name);
  return bringIn(repo, { name, target, message, action: `merge ${name}` }, flags);
};
