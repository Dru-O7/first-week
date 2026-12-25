import { carryOver } from '../carry';
import { ancestors, isAncestor } from '../graph';
import { parseOptions } from '../options';
import { commitById, commitChanges, currentBranch, headId, headTree, logMove, moveHead, returnTo } from '../repo';
import { record } from '../rerere';
import { done, fail } from '../result';
import { resolveRevision } from '../revisions';
import { compareTrees, conflictsOf, matchesIgnore, sameTree, statusOf } from '../trees';
import type { Commit, CommitId, ExecResult, Rebase, Repo } from '../types';
import { giveBack } from './paused';
import { applyPatch, commitPatch, copyOf, treeBefore } from './pick';
import { badOption, forgetPaused, wipe, wouldOverwrite } from './shared';
import type { Command } from './shared';
import { putAside } from './stash';

/** The commits only HEAD has, oldest first, in Git's `--topo-order`. Merge commits are left out. */
function ownCommits(repo: Repo, upstream: CommitId): readonly CommitId[] {
  const theirs = ancestors(repo, upstream);
  const mine = [...ancestors(repo, headId(repo))].filter((id) => !theirs.has(id));
  const waiting = new Map<CommitId, number>();
  for (const id of mine) for (const parent of commitById(repo, id).parents) waiting.set(parent, (waiting.get(parent) ?? 0) + 1);
  const order: CommitId[] = [];
  const stack = mine.includes(headId(repo)) ? [headId(repo)] : [];
  for (let id = stack.pop(); id !== undefined; id = stack.pop()) {
    order.push(id);
    for (const parent of commitById(repo, id).parents) {
      const left = (waiting.get(parent) ?? 0) - 1;
      waiting.set(parent, left);
      if (left === 0 && !theirs.has(parent)) stack.push(parent);
    }
  }
  return order.reverse().filter((id) => commitById(repo, id).parents.length < 2);
}

/** Two commits with the same change have the same patch id, wherever they sit. */
function patchId(repo: Repo, commit: Commit): string {
  return commitChanges(repo, commit).map(({ path, from, to }) => JSON.stringify([path, from?.line, to?.line])).join('\n');
}

/** What a rebase has to copy: Git leaves out changes the other side already has. */
function picksFor(repo: Repo, upstream: CommitId): readonly CommitId[] {
  const mine = ancestors(repo, headId(repo));
  const known = new Set(
    [...ancestors(repo, upstream)].filter((id) => !mine.has(id)).map((id) => commitById(repo, id))
      .filter(({ parents }) => parents.length < 2).map((commit) => patchId(repo, commit)),
  );
  known.delete('');
  return ownCommits(repo, upstream).filter((id) => !known.has(patchId(repo, commitById(repo, id))));
}

function isLinear(repo: Repo, from: CommitId, to: CommitId): boolean {
  let at: CommitId | undefined = to;
  while (at !== undefined && at !== from) {
    const { parents }: Commit = commitById(repo, at);
    if (parents.length > 1) return false;
    at = parents[0];
  }
  return true;
}

function finish(repo: Repo, state: Rebase, output: readonly string[]): ExecResult {
  const name = state.branch;
  const back = name === null ? repo : returnTo(repo, name, headId(repo), `rebase (finish): returning to refs/heads/${name}`);
  const last = `Successfully rebased and updated ${name === null ? 'detached HEAD' : `refs/heads/${name}`}.`;
  return giveBack(done({ ...back, rebase: null }, [...output, last]), state.autostash);
}

type Step = { readonly repo: Repo; readonly line: string | null } | { readonly stopped: ExecResult };

function copyNext(repo: Repo, state: Rebase, id: CommitId): Step {
  const commit = commitById(repo, id);
  const patch = copyOf(repo, id, 'rebase');
  const applied = applyPatch(repo, patch);
  if (applied.kind === 'stopped') {
    // A conflict takes the commit off the list. A file in the way leaves it there, to be tried again.
    const paused = applied.result.repo.inProgress?.kind === 'rebase';
    const rebase = paused ? { ...state, current: id, todo: state.todo.slice(1) } : { ...state, current: null };
    return { stopped: { ...applied.result, repo: { ...applied.result.repo, rebase } } };
  }
  const wasEmpty = sameTree(commit.tree, treeBefore(repo, id));
  if (applied.kind === 'empty' && !wasEmpty) return { repo, line: `dropping ${id} ${commit.message.split('\n')[0] ?? ''} -- patch contents already upstream` };
  const [ready, tree] = applied.kind === 'done' ? [applied.repo, applied.tree] : [repo, headTree(repo)];
  return { repo: commitPatch(ready, tree, patch, 'rebase (pick)'), line: null };
}

function goOn(from: Repo, before: Rebase): ExecResult {
  let repo = from;
  let state = before;
  const output: string[] = [];
  for (let id = state.todo[0]; id !== undefined; id = state.todo[0]) {
    const step = copyNext(repo, state, id);
    if ('stopped' in step) return { ...step.stopped, output: [...output, ...step.stopped.output] };
    if (step.line !== null) output.push(step.line);
    state = { ...state, current: null, todo: state.todo.slice(1) };
    repo = { ...step.repo, rebase: state };
  }
  return finish(repo, state, output);
}

function detach(repo: Repo, onto: CommitId, name: string): Repo | ExecResult {
  const carried = carryOver(headTree(repo), commitById(repo, onto).tree, repo.index, repo.workingTree, (path) => matchesIgnore(repo, path));
  if (!carried.ok) return wouldOverwrite(repo, 'checkout', carried);
  const reflog = logMove(repo, onto, `rebase (start): checkout ${name}`);
  return { ...forgetPaused(repo), head: { kind: 'detached', commit: onto }, index: carried.index, workingTree: carried.workingTree, reflog };
}

function notClean(repo: Repo, command: 'rebase' | 'pull'): ExecResult | null {
  const { staged, unstaged, unmerged } = statusOf(repo, headTree(repo));
  if (staged.length + unstaged.length + unmerged.length === 0) return null;
  const inIndex = unstaged.length + unmerged.length === 0;
  const doing = command === 'rebase' ? 'rebase' : 'pull with rebase';
  const what = inIndex ? 'Your index contains uncommitted changes.' : 'You have unstaged changes.';
  return fail(repo, { kind: 'not-clean', command, staged: inIndex }, `error: cannot ${doing}: ${what}`, 'error: Please commit or stash them.');
}

/** Why a rebase can't start, apart from a branch that doesn't exist. */
export function rebaseBlocked(repo: Repo, command: 'rebase' | 'pull'): ExecResult | null {
  if (repo.rebase) {
    return fail(repo, { kind: 'in-progress', operation: 'rebase' }, 'fatal: It seems that there is already a rebase-merge directory.', '    git rebase (--continue | --abort | --skip)');
  }
  const paused = repo.inProgress?.kind;
  if (paused && paused !== 'stash' && conflictsOf(repo).size === 0) {
    return fail(repo, { kind: 'in-progress', operation: paused }, `This dungeon pauses one thing at a time. Finish the ${paused} or run git ${paused} --abort first.`);
  }
  return repo.autostash && conflictsOf(repo).size === 0 ? null : notClean(repo, command);
}

/** Copies this branch's own commits on top of another one. Shared by `git rebase` and `git pull --rebase`. */
export function rebaseOnto(before: Repo, upstream: CommitId, name: string): ExecResult {
  const { repo, aside } = putAside(before);
  const branch = currentBranch(repo);
  if (isAncestor(repo, upstream, headId(repo)) && isLinear(repo, upstream, headId(repo))) {
    return giveBack(done(repo, [branch === null ? 'HEAD is up to date.' : `Current branch ${branch} is up to date.`]), aside);
  }
  const todo = [...picksFor(repo, upstream)];
  let onto = upstream;
  // Commits that already sit in the right place don't need a copy.
  for (let next = todo[0]; next !== undefined && commitById(repo, next).parents[0] === onto; next = todo[0]) {
    onto = next;
    todo.shift();
  }
  const moved = detach(repo, onto, name);
  if ('ok' in moved) return giveBack(moved, aside);
  const state: Rebase = { branch, start: headId(repo), onto: upstream, current: null, todo, autostash: aside };
  return goOn({ ...moved, rebase: state }, state);
}

function notRebasing(repo: Repo): ExecResult {
  return fail(repo, { kind: 'nothing-in-progress', operation: 'rebase' }, 'fatal: no rebase in progress');
}

function abort(repo: Repo): ExecResult {
  const state = repo.rebase;
  if (!state) return notRebasing(repo);
  const clean = { ...forgetPaused(wipe(repo, commitById(repo, state.start).tree)), rebase: null };
  const back = state.branch === null
    ? moveHead({ ...clean, head: repo.head.kind === 'detached' ? repo.head : { kind: 'detached', commit: headId(repo) } }, state.start, `rebase (abort): returning to ${state.start}`)
    : returnTo(clean, state.branch, state.start, `rebase (abort): returning to refs/heads/${state.branch}`);
  return giveBack(done(back), state.autostash);
}

function skip(repo: Repo): ExecResult {
  return repo.rebase ? goOn(forgetPaused(wipe(repo)), repo.rebase) : notRebasing(repo);
}

function resume(repo: Repo): ExecResult {
  const state = repo.rebase;
  if (!state) return notRebasing(repo);
  const paths = [...conflictsOf(repo).keys()];
  const kind = repo.inProgress?.kind ?? 'stash';
  if (paths.length > 0) {
    return fail(repo, { kind: 'unmerged', paths }, ...paths.map((path) => `${path}: needs merge`), 'You must edit all merge conflicts and then', 'mark them as resolved using git add');
  }
  if (kind !== 'rebase' && kind !== 'stash') {
    return fail(repo, { kind: 'in-progress', operation: kind }, `Finish the ${kind} or run git ${kind} --abort first.`);
  }
  if (statusOf(repo, headTree(repo)).unstaged.length > 0) return notClean(repo, 'rebase') ?? done(repo);
  if (compareTrees(headTree(repo), repo.index).length === 0) return goOn(forgetPaused(repo), state);
  if (state.current === null) {
    return fail(repo, { kind: 'not-clean', command: 'rebase', staged: true }, 'error: you have staged changes in your working tree', 'If these changes are meant to be a new commit, run: git commit');
  }
  const solved = record(repo).repo;
  const next = commitPatch(solved, repo.index, copyOf(repo, state.current, 'rebase'), 'rebase (continue)');
  return goOn(forgetPaused(next), state);
}

export const rebase: Command = (repo, words) => {
  const options = parseOptions(words, { names: { '--abort': 'abort', '--continue': 'continue', '--skip': 'skip' } });
  if (!options.ok) return badOption(repo, 'rebase', options.option, options.missingValue);
  const { flags, args } = options.parsed;
  if (flags.has('abort')) return abort(repo);
  if (flags.has('continue')) return resume(repo);
  if (flags.has('skip')) return skip(repo);
  const [typed, extra] = args;
  if (extra !== undefined) return fail(repo, { kind: 'usage', command: 'rebase' }, "This dungeon rebases the branch you're on: git rebase <branch>");
  const branch = currentBranch(repo);
  const name = typed ?? (branch !== null && repo.tracking.has(branch) ? `origin/${branch}` : null);
  if (name === null) return fail(repo, { kind: 'no-tracking', branch, command: 'rebase' }, 'There is no tracking information for the current branch.', "    git rebase '<branch>'");
  const upstream = resolveRevision(repo, name);
  if (upstream === null) return fail(repo, { kind: 'bad-revision', name }, `fatal: invalid upstream '${name}'`);
  return rebaseBlocked(repo, 'rebase') ?? rebaseOnto(repo, upstream, name);
};
