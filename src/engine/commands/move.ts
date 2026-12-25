import { carryOver } from '../carry';
import { isAncestor } from '../graph';
import { parseOptions } from '../options';
import type { Parsed } from '../options';
import { isWildcard, matchAll } from '../pathspec';
import { commitById, currentBranch, headId, headTree, logMove, moveHead } from '../repo';
import { done, fail } from '../result';
import { clashingBranch, isValidBranchName, previousPlace, resolveRevision } from '../revisions';
import { allPaths, conflictsOf, matchesIgnore, statusOf } from '../trees';
import type { CommitId, ExecResult, Head, Repo } from '../types';
import { checkoutFiles, restoreFromIndex, takeSide } from './files';
import { badOption, badPathspec, badRevision, forgetPaused, subject, unstage, wipe, wouldOverwrite } from './shared';
import type { Command } from './shared';

const OPERATION = { merge: 'merging', 'cherry-pick': 'cherry-picking', revert: 'reverting', rebase: 'rebasing' } as const;

const placeName = (repo: Repo): string => currentBranch(repo) ?? headId(repo);

function moveTo(repo: Repo, target: CommitId, head: Head, label: string, output: string): ExecResult {
  const carried = carryOver(headTree(repo), commitById(repo, target).tree, repo.index, repo.workingTree, (path) => matchesIgnore(repo, path));
  if (!carried.ok) return wouldOverwrite(repo, 'checkout', carried);
  const action = `checkout: moving from ${placeName(repo)} to ${label}`;
  const reflog = head.kind === 'detached' ? logMove(repo, target, action) : [{ commit: target, action }, ...repo.reflog];
  const { index, workingTree } = carried;
  return done({ ...forgetPaused(repo), head, index, workingTree, reflog }, [output]);
}

function toBranch(repo: Repo, name: string, target: CommitId): ExecResult {
  const same = currentBranch(repo) === name;
  return moveTo(repo, target, { kind: 'branch', name }, name, `${same ? 'Already on' : 'Switched to branch'} '${name}'`);
}

function detachAt(repo: Repo, name: string): ExecResult {
  const target = resolveRevision(repo, name);
  if (target === null) return fail(repo, { kind: 'bad-revision', name }, `fatal: invalid reference: ${name}`);
  const { message } = commitById(repo, target);
  return moveTo(repo, target, { kind: 'detached', commit: target }, name === 'HEAD' ? target : name, `HEAD is now at ${target} ${subject(message)}`);
}

/** Checks a new branch name and where it should start. */
function newBranch(repo: Repo, name: string, start: string): ExecResult | CommitId {
  if (!isValidBranchName(name)) {
    return fail(repo, { kind: 'bad-branch-name', name }, `fatal: '${name}' is not a valid branch name`);
  }
  if (repo.branches.has(name)) {
    return fail(repo, { kind: 'branch-exists', name }, `fatal: a branch named '${name}' already exists`);
  }
  const target = resolveRevision(repo, start);
  if (target === null) {
    return fail(repo, { kind: 'bad-revision', name: start }, `fatal: not a valid object name: '${start}'`);
  }
  const clash = clashingBranch(repo, name);
  return clash === null
    ? target
    : fail(repo, { kind: 'branch-exists', name: clash }, `fatal: cannot lock ref 'refs/heads/${name}': 'refs/heads/${clash}' exists`);
}

/** Without a start point nothing has to move, so Git doesn't even look at conflicts. They stay, and a paused merge is forgotten. */
function branchHere(repo: Repo, name: string): ExecResult {
  const target = newBranch(repo, name, 'HEAD');
  if (typeof target !== 'string') return target;
  const conflicts = conflictsOf(repo).size > 0 && repo.inProgress ? { ...repo.inProgress, kind: 'stash' as const, autostash: null } : null;
  const reflog = [{ commit: target, action: `checkout: moving from ${placeName(repo)} to ${name}` }, ...repo.reflog];
  const branches = new Map(repo.branches).set(name, target);
  return done({ ...forgetPaused(repo), head: { kind: 'branch', name }, branches, reflog, inProgress: conflicts }, [`Switched to a new branch '${name}'`]);
}

function createAndSwitch(repo: Repo, name: string, start: string | undefined): ExecResult {
  if (start === undefined) return branchHere(repo, name);
  const target = newBranch(repo, name, start);
  if (typeof target !== 'string') return target;
  const moved = moveTo(repo, target, { kind: 'branch', name }, name, `Switched to a new branch '${name}'`);
  return moved.ok ? { ...moved, repo: { ...moved.repo, branches: new Map(repo.branches).set(name, target) } } : moved;
}

/** Why `git switch` won't leave: something is paused, or a conflict is in the way. */
function stuck(repo: Repo, staysHere: boolean): ExecResult | null {
  const paused = repo.inProgress?.kind ?? 'stash';
  const operation = paused === 'stash' && repo.rebase ? 'rebase' : paused;
  if (operation === 'stash') return staysHere ? null : unresolvedFirst(repo);
  return fail(repo, { kind: 'in-progress', operation }, `fatal: cannot switch branch while ${OPERATION[operation]}`);
}

function switchParsed(repo: Repo, { flags, values, args }: Parsed): ExecResult {
  const created = values.get('create')?.at(-1);
  const held = stuck(repo, created !== undefined && args[0] === undefined);
  if (held) return held;
  if (created !== undefined) return createAndSwitch(repo, created, args[0]);
  const typed = args[0];
  if (flags.has('detach')) return detachAt(repo, typed ?? 'HEAD');
  if (typed === undefined) return fail(repo, { kind: 'usage', command: 'switch' }, 'fatal: missing branch or commit argument');
  const name = typed === '-' ? (previousPlace(repo) ?? '@{-1}') : typed;
  const target = repo.branches.get(name);
  if (target !== undefined) return toBranch(repo, name, target);
  const kind = repo.tags.has(name) ? 'tag' : name.startsWith('origin/') ? 'remote branch' : 'commit';
  return resolveRevision(repo, name) === null
    ? fail(repo, { kind: 'bad-revision', name }, `fatal: invalid reference: ${name}`)
    : fail(repo, { kind: 'needs-detach', name }, `fatal: a branch is expected, got ${kind} '${name}'`, 'hint: If you want to detach HEAD at the commit, try again with the --detach option.');
}

export const switchTo: Command = (repo, words) => {
  const options = parseOptions(words, {
    names: { '-c': 'create', '--create': 'create', '-d': 'detach', '--detach': 'detach' },
    takes: ['create'],
  });
  return options.ok ? switchParsed(repo, options.parsed) : badOption(repo, 'switch', options.option, options.missingValue);
};

function unresolvedFirst(repo: Repo): ExecResult | null {
  const paths = [...conflictsOf(repo).keys()];
  if (paths.length === 0) return null;
  return fail(repo, { kind: 'unmerged', paths }, ...paths.map((path) => `${path}: needs merge`), 'error: you need to resolve your current index first');
}

function checkoutPlace(repo: Repo, typed: string): ExecResult | null {
  if (typed === 'HEAD' || typed === '@') return unresolvedFirst(repo) ?? done(repo.inProgress ? forgetPaused(repo) : repo);
  const name = typed === '-' ? (previousPlace(repo) ?? '@{-1}') : typed;
  const branch = repo.branches.get(name);
  if (branch === undefined && resolveRevision(repo, name) === null) return null;
  return unresolvedFirst(repo) ?? (branch === undefined ? detachAt(repo, name) : toBranch(repo, name, branch));
}

function checkoutArgs(repo: Repo, args: readonly string[], paths: readonly string[] | null): ExecResult {
  const [first, ...rest] = args;
  if (paths !== null && paths.length > 0) {
    if (rest[0] !== undefined) return badRevision(repo, rest[0]);
    return first === undefined ? restoreFromIndex(repo, paths, 'checkout') : checkoutFiles(repo, first, paths);
  }
  if (first === undefined) return done(repo);
  if (rest.length > 0) {
    return resolveRevision(repo, first) === null ? restoreFromIndex(repo, args, 'checkout') : checkoutFiles(repo, first, rest);
  }
  return checkoutPlace(repo, first) ?? restoreFromIndex(repo, args, 'checkout');
}

function checkoutParsed(repo: Repo, { flags, values, args, paths }: Parsed): ExecResult {
  const created = values.get('create')?.at(-1);
  if (created !== undefined) return (args[0] === undefined ? null : unresolvedFirst(repo)) ?? createAndSwitch(repo, created, args[0]);
  if (flags.has('detach')) return unresolvedFirst(repo) ?? detachAt(repo, args[0] ?? 'HEAD');
  const side = flags.has('ours') ? 'ours' : 'theirs';
  if (flags.has(side)) {
    const specs = [...args, ...(paths ?? [])];
    return specs.length === 0
      ? fail(repo, { kind: 'usage', command: 'checkout' }, `fatal: '--ours/--theirs' cannot be used with switching branches`)
      : takeSide(repo, specs, side, 'checkout');
  }
  return checkoutArgs(repo, args, paths);
}

export const checkout: Command = (repo, words) => {
  const options = parseOptions(words, {
    names: { '-b': 'create', '--detach': 'detach', '--ours': 'ours', '--theirs': 'theirs' },
    takes: ['create'],
  });
  return options.ok ? checkoutParsed(repo, options.parsed) : badOption(repo, 'checkout', options.option, options.missingValue);
};

function deleteBranches(repo: Repo, names: readonly string[], force: boolean): ExecResult {
  let next = repo;
  const output: string[] = [];
  for (const name of names) {
    const target = next.branches.get(name);
    if (currentBranch(repo) === name || repo.rebase?.branch === name) {
      return { ...fail(next, { kind: 'branch-in-use', name }, `error: cannot delete branch '${name}' used by worktree at '/dungeon'`) };
    }
    if (target === undefined) return fail(next, { kind: 'bad-revision', name }, `error: branch '${name}' not found`);
    if (!force && !isAncestor(repo, target, repo.tracking.get(name) ?? headId(repo))) {
      return fail(next, { kind: 'branch-not-merged', name }, `error: the branch '${name}' is not fully merged`);
    }
    const branches = new Map(next.branches);
    branches.delete(name);
    next = { ...next, branches };
    output.push(`Deleted branch ${name} (was ${target}).`);
  }
  return done(next, output);
}

function listBranches(repo: Repo, all: boolean): ExecResult {
  const here = currentBranch(repo);
  const detached = here === null ? [`* (HEAD detached at ${headId(repo)})`] : [];
  const local = [...repo.branches.keys()].sort().map((name) => `${name === here ? '*' : ' '} ${name}`);
  const remote = all ? [...repo.tracking.keys()].sort().map((name) => `  remotes/origin/${name}`) : [];
  return done(repo, [...detached, ...local, ...remote]);
}

export const branch: Command = (repo, words) => {
  const options = parseOptions(words, {
    names: { '-d': 'delete', '--delete': 'delete', '-D': 'force-delete', '-a': 'all', '--all': 'all', '--list': 'list' },
  });
  if (!options.ok) return badOption(repo, 'branch', options.option, options.missingValue);
  const { flags, args } = options.parsed;
  if (flags.has('delete') || flags.has('force-delete')) {
    return args.length === 0
      ? fail(repo, { kind: 'usage', command: 'branch' }, 'fatal: branch name required')
      : deleteBranches(repo, args, flags.has('force-delete'));
  }
  const [name, start, extra] = args;
  if (name === undefined || flags.has('list')) return listBranches(repo, flags.has('all'));
  if (extra !== undefined) return fail(repo, { kind: 'usage', command: 'branch' }, 'usage: git branch <name> [<commit>]');
  const target = newBranch(repo, name, start ?? 'HEAD');
  return typeof target === 'string' ? done({ ...repo, branches: new Map(repo.branches).set(name, target) }) : target;
};

type ResetMode = 'soft' | 'mixed' | 'hard';

function resetPaths(repo: Repo, from: CommitId, specs: readonly string[]): ExecResult {
  const tree = commitById(repo, from).tree;
  const match = matchAll(specs, allPaths(repo.index, conflictsOf(repo), tree, repo.workingTree));
  if (!match.ok) return match.outside ? badPathspec(repo, 'reset', match) : done(repo);
  const next = unstage(repo, match.paths, tree);
  return done(next, unstagedLines(next));
}

function unstagedLines(repo: Repo): readonly string[] {
  const { unstaged } = statusOf(repo, headTree(repo));
  if (unstaged.length === 0) return [];
  return ['Unstaged changes after reset:', ...unstaged.map(({ kind, path }) => `${kind === 'deleted' ? 'D' : 'M'}   ${path}`)];
}

function resetCommit(repo: Repo, target: CommitId, mode: ResetMode, name: string): ExecResult {
  if (mode === 'soft' && (repo.inProgress?.kind === 'merge' || conflictsOf(repo).size > 0)) {
    return fail(repo, { kind: 'in-progress', operation: 'merge' }, 'fatal: Cannot do a soft reset in the middle of a merge.');
  }
  const { tree, message } = commitById(repo, target);
  const moved = moveHead(repo, target, `reset: moving to ${name}`);
  if (mode === 'soft') return done(forgetPaused(moved));
  if (mode === 'mixed') {
    const next = { ...forgetPaused(moved), index: tree };
    return done(next, unstagedLines(next));
  }
  return done(forgetPaused(wipe(moved, tree)), [`HEAD is now at ${target} ${subject(message)}`]);
}

function resetNamedPaths(repo: Repo, from: CommitId, specs: readonly string[], checked: boolean): ExecResult {
  const plain = specs.filter((spec) => !isWildcard(spec));
  const known = checked ? matchAll(plain, [...repo.workingTree.keys()], true) : null;
  return known && !known.ok ? badRevision(repo, known.spec) : resetPaths(repo, from, specs);
}

function resetParsed(repo: Repo, { args, paths }: Parsed, mode: ResetMode | undefined): ExecResult {
  const first = args[0];
  const named = first === undefined ? headId(repo) : resolveRevision(repo, first);
  const specs = [...(named === null ? args : args.slice(1)), ...(paths ?? [])];
  if (named === null && (specs.length === 0 || paths !== null)) return badRevision(repo, first ?? '');
  const target = named ?? headId(repo);
  if (specs.length === 0) return resetCommit(repo, target, mode ?? 'mixed', first ?? 'HEAD');
  if (mode === 'soft' || mode === 'hard') {
    return fail(repo, { kind: 'usage', command: 'reset' }, `fatal: Cannot do ${mode} reset with paths.`);
  }
  return resetNamedPaths(repo, target, specs, paths === null);
}

export const reset: Command = (repo, words) => {
  const options = parseOptions(words, { names: { '--soft': 'soft', '--mixed': 'mixed', '--hard': 'hard' } });
  if (!options.ok) return badOption(repo, 'reset', options.option, options.missingValue);
  const mode = (['hard', 'soft', 'mixed'] as const).find((name) => options.parsed.flags.has(name));
  return resetParsed(repo, options.parsed, mode);
};
