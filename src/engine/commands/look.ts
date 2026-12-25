import { isConflictMarker, reachable } from '../graph';
import { parseOptions } from '../options';
import { isWildcard, matchAll } from '../pathspec';
import { commitById, commitChanges, currentBranch, headId, headTree } from '../repo';
import { done } from '../result';
import { resolveRevision } from '../revisions';
import { allPaths, compareTrees, conflictsOf, ignoredPaths, untrackedPaths, withFiles } from '../trees';
import type { Change } from '../trees';
import type { Commit, CommitId, ExecResult, Path, Repo, Tree } from '../types';
import { badOption, badRevision, subject } from './shared';
import type { Command } from './shared';

export const init: Command = (repo) => done(repo, ['Reinitialized existing Git repository in /dungeon/.git/']);

/** The names shown after a commit id, as in `(HEAD -> main, origin/main)`. */
export function refNames(repo: Repo, id: CommitId): readonly string[] {
  const here = currentBranch(repo);
  const names = [...repo.branches].filter(([name, at]) => at === id && name !== here).map(([name]) => name);
  const remote = [...repo.tracking].filter(([, at]) => at === id).map(([name]) => `origin/${name}`);
  const tags = [...repo.tags].filter(([, at]) => at === id).map(([name]) => `tag: ${name}`);
  const head = headId(repo) === id ? [here === null ? 'HEAD' : `HEAD -> ${here}`] : [];
  return [...head, ...tags, ...remote, ...names];
}

function oneLine(repo: Repo, commit: Commit): string {
  const refs = refNames(repo, commit.id);
  return `${commit.id} ${refs.length > 0 ? `(${refs.join(', ')}) ` : ''}${subject(commit.message)}`;
}

export const log: Command = (repo, words) => {
  const shortCount = words.map((word) => (/^-\d{1,4}$/.test(word) ? `-n${word.slice(1)}` : word));
  const options = parseOptions(shortCount, {
    names: { '--oneline': 'oneline', '--graph': 'graph', '--all': 'all', '--decorate': 'decorate', '-n': 'count' },
    takes: ['count'],
  });
  if (!options.ok) return badOption(repo, 'log', options.option, options.missingValue);
  const { flags, values, args } = options.parsed;
  const from: CommitId[] = [];
  for (const name of args) {
    const id = resolveRevision(repo, name);
    if (id === null) return badRevision(repo, name);
    from.push(id);
  }
  if (flags.has('all')) from.push(headId(repo), ...repo.branches.values(), ...repo.tracking.values(), ...repo.tags.values());
  if (from.length === 0) from.push(headId(repo));
  const limit = Number(values.get('count')?.at(-1) ?? Infinity);
  const commits = [...reachable(repo, ...from)].reverse().slice(0, Number.isNaN(limit) ? undefined : limit);
  const mark = (commit: Commit): string => (flags.has('graph') ? `${commit.parents.length > 1 ? '*-.' : '*  '} ` : '');
  return done(repo, commits.map((commit) => mark(commit) + oneLine(repo, commit)));
};

function diffLines(changes: readonly Change[]): readonly string[] {
  return changes.flatMap(({ path, from, to }) => [
    path,
    ...(from ? [`-${from.line}`] : []),
    ...(to ? [`+${to.line}`] : []),
  ]);
}

function showChanges(repo: Repo, changes: readonly Change[], before: readonly string[] = []): ExecResult {
  const shown = changes.flatMap(({ from, to }) => [from, to].flatMap((file) => (file ? [file.id] : [])));
  return done(repo, [...before, ...diffLines(changes)], shown);
}

interface DiffSides {
  readonly from: Tree;
  readonly to: Tree;
}

/** The working tree as `git diff` sees it: untracked and ignored files are left out. */
function visibleWorkingTree(repo: Repo): Tree {
  return withFiles(repo.workingTree, [...untrackedPaths(repo), ...ignoredPaths(repo)].map((path) => [path, null] as const));
}

function diffSides(repo: Repo, revisions: readonly CommitId[], staged: boolean): DiffSides {
  const [first, second] = revisions.map((id) => commitById(repo, id).tree);
  if (staged) return { from: first ?? headTree(repo), to: repo.index };
  if (first && second) return { from: first, to: second };
  return { from: first ?? repo.index, to: visibleWorkingTree(repo) };
}

export const diff: Command = (repo, words) => {
  const options = parseOptions(words, { names: { '--staged': 'staged', '--cached': 'staged' } });
  if (!options.ok) return badOption(repo, 'diff', options.option, options.missingValue);
  const { flags, args, paths } = options.parsed;
  const ids = args.map((name) => resolveRevision(repo, name));
  const firstPath = ids.indexOf(null);
  const revisions = (firstPath < 0 ? ids : ids.slice(0, firstPath)).filter((id) => id !== null).slice(0, 2);
  const sides = diffSides(repo, revisions, flags.has('staged'));
  const specs = [...args.slice(revisions.length), ...(paths ?? [])];
  let wanted: ReadonlySet<Path> | null = null;
  if (specs.length > 0) {
    const match = matchAll(specs, allPaths(repo.workingTree, repo.index, sides.from, sides.to));
    const lost = args.slice(revisions.length).find((spec) => !isWildcard(spec) && !matchAll([spec], [...repo.workingTree.keys()], true).ok);
    if (lost !== undefined) return badRevision(repo, lost);
    wanted = new Set(match.ok ? match.paths : []);
  }
  const conflicts = conflictsOf(repo);
  const changes = compareTrees(sides.from, sides.to).filter(({ path }) => wanted?.has(path) ?? true);
  return showChanges(repo, changes.map((change) => {
    const conflict = conflicts.get(change.path);
    return conflict && change.to && isConflictMarker(change.to)
      ? { path: change.path, kind: 'modified', from: conflict.ours, to: conflict.theirs }
      : change;
  }));
};

export const show: Command = (repo, words) => {
  const options = parseOptions(words, { names: { '--oneline': 'oneline' } });
  if (!options.ok) return badOption(repo, 'show', options.option, options.missingValue);
  const name = options.parsed.args[0] ?? 'HEAD';
  const id = resolveRevision(repo, name);
  if (id === null) return badRevision(repo, name);
  const commit = commitById(repo, id);
  const changes = commit.parents.length > 1 ? [] : commitChanges(repo, commit);
  return showChanges(repo, changes, [`commit ${oneLine(repo, commit)}`]);
};

export const reflog: Command = (repo) =>
  done(repo, repo.reflog.map(({ commit, action }, i) => `${commit} HEAD@{${i}}: ${action}`));
