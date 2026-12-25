import { isWildcard, matchAll, parsePathspec } from '../pathspec';
import { commitById, headTree } from '../repo';
import { done, fail } from '../result';
import { parseOptions } from '../options';
import type { Parsed } from '../options';
import { resolveRevision } from '../revisions';
import { allPaths, conflictsOf, ignoredPaths, same, sameTree, trackedPaths, untrackedPaths, withFiles } from '../trees';
import type { ExecResult, Path, Repo, Tree } from '../types';
import { badOption, badPathspec, badRevision, stage, unstage } from './shared';
import type { Command } from './shared';

const unchanged = (repo: Repo, next: Repo): Repo =>
  sameTree(repo.index, next.index) &&
  sameTree(repo.workingTree, next.workingTree) &&
  conflictsOf(repo).size === conflictsOf(next).size
    ? repo
    : next;

export const add: Command = (repo, words) => {
  const options = parseOptions(words, {
    names: { '-A': 'all', '--all': 'all', '-u': 'update', '--update': 'update', '-v': 'verbose', '--verbose': 'verbose' },
  });
  if (!options.ok) return badOption(repo, 'add', options.option, options.missingValue);
  const { flags, args, paths } = options.parsed;
  const specs = [...args, ...(paths ?? [])];
  if (specs.length === 0 && !flags.has('all') && !flags.has('update')) {
    return fail(repo, { kind: 'usage', command: 'add' }, 'Nothing specified, nothing added.');
  }
  const ignored = new Set(ignoredPaths(repo));
  const named = specs.map((spec) => parsePathspec(spec)?.path).find((path) => path !== undefined && ignored.has(path));
  const candidates = flags.has('update') ? trackedPaths(repo) : allPaths(repo.workingTree, repo.index, conflictsOf(repo));
  const wanted = specs.filter((spec) => !ignored.has(parsePathspec(spec)?.path ?? ''));
  const match = matchAll(specs.length === 0 ? ['.'] : wanted, candidates.filter((path) => !ignored.has(path)), true);
  if (!match.ok) return badPathspec(repo, 'add', match, true);
  const next = unchanged(repo, stage(repo, match.paths.map((path) => [path, repo.workingTree.get(path)] as const)));
  if (named === undefined) return done(next);
  return fail(next, { kind: 'ignored-path', path: named }, 'The following paths are ignored by one of your .gitignore files:', named);
};

function unmergedError(repo: Repo, paths: readonly Path[]): ExecResult | null {
  const unmerged = paths.filter((path) => conflictsOf(repo).has(path));
  if (unmerged.length === 0) return null;
  return fail(repo, { kind: 'unmerged', paths: unmerged }, ...unmerged.map((path) => `error: path '${path}' is unmerged`));
}

/** `--ours` and `--theirs`: puts one side of a conflict in the working tree. */
export function takeSide(repo: Repo, specs: readonly string[], side: 'ours' | 'theirs', command: string): ExecResult {
  const match = matchAll(specs, trackedPaths(repo));
  if (!match.ok) return badPathspec(repo, command, match);
  const conflicts = conflictsOf(repo);
  const missing = match.paths.filter((path) => conflicts.has(path) && !conflicts.get(path)?.[side]);
  if (missing.length > 0) {
    const lines = missing.map((path) => `error: path '${path}' does not have ${side === 'ours' ? 'our' : 'their'} version`);
    return fail(repo, { kind: 'unmerged', paths: missing }, ...lines);
  }
  const files = match.paths.map((path) => [path, conflicts.get(path)?.[side] ?? repo.index.get(path)] as const);
  return done(unchanged(repo, { ...repo, workingTree: withFiles(repo.workingTree, files) }), [
    `Updated ${match.paths.length === 1 ? '1 path' : `${match.paths.length} paths`} from the index`,
  ]);
}

/** `git restore <path>`: the working tree gets the staged version back. */
export function restoreFromIndex(repo: Repo, specs: readonly string[], command: string): ExecResult {
  const match = matchAll(specs, trackedPaths(repo));
  if (!match.ok) return badPathspec(repo, command, match);
  const unmerged = unmergedError(repo, match.paths);
  if (unmerged) return unmerged;
  const files = match.paths.map((path) => [path, repo.index.get(path)] as const);
  return done(unchanged(repo, { ...repo, workingTree: withFiles(repo.workingTree, files) }));
}

function restoreFromCommit(repo: Repo, specs: readonly string[], source: Tree, flags: ReadonlySet<string>): ExecResult {
  const match = matchAll(specs, allPaths(source, repo.index, conflictsOf(repo)));
  if (!match.ok) return badPathspec(repo, 'restore', match);
  const unmerged = unmergedError(repo, match.paths.filter((path) => !source.has(path)));
  if (unmerged) return unmerged;
  const toIndex = flags.has('staged');
  const toWorking = flags.has('worktree') || !toIndex;
  let next = repo;
  if (toWorking) {
    const files = match.paths.map((path) => [path, source.get(path)] as const);
    next = { ...next, workingTree: withFiles(next.workingTree, files) };
  }
  if (toIndex) next = unstage(next, match.paths, source);
  return done(unchanged(repo, next));
}

function restoreParsed(repo: Repo, { flags, values, args, paths }: Parsed): ExecResult {
  const specs = [...args, ...(paths ?? [])];
  if (specs.length === 0) {
    return fail(repo, { kind: 'usage', command: 'restore' }, 'fatal: you must specify path(s) to restore');
  }
  if (flags.has('ours') || flags.has('theirs')) return takeSide(repo, specs, flags.has('ours') ? 'ours' : 'theirs', 'restore');
  const named = values.get('source')?.at(-1);
  if (named === undefined) {
    return flags.has('staged') ? restoreFromCommit(repo, specs, headTree(repo), flags) : restoreFromIndex(repo, specs, 'restore');
  }
  const source = resolveRevision(repo, named);
  if (source === null) return fail(repo, { kind: 'bad-revision', name: named }, `fatal: could not resolve ${named}`);
  return restoreFromCommit(repo, specs, commitById(repo, source).tree, flags);
}

export const restore: Command = (repo, words) => {
  const options = parseOptions(words, {
    names: {
      '-S': 'staged', '--staged': 'staged', '-W': 'worktree', '--worktree': 'worktree',
      '-s': 'source', '--source': 'source', '--ours': 'ours', '--theirs': 'theirs',
    },
    takes: ['source'],
  });
  return options.ok ? restoreParsed(repo, options.parsed) : badOption(repo, 'restore', options.option, options.missingValue);
};

/** Git won't `rm` a file whose changes would be lost for good. */
function rmRefusal(repo: Repo, path: Path, cached: boolean): string | null {
  if (conflictsOf(repo).has(path)) return null;
  const staged = repo.index.get(path);
  const working = repo.workingTree.get(path);
  if (!working) return null;
  const local = !same(staged, working);
  const inIndex = !same(staged, headTree(repo).get(path));
  if (local && inIndex) return 'has staged content different from both the file and the HEAD';
  if (cached) return null;
  if (inIndex) return 'has changes staged in the index';
  return local ? 'has local modifications' : null;
}

export const rm: Command = (repo, words) => {
  const options = parseOptions(words, {
    names: { '-f': 'force', '--force': 'force', '--cached': 'cached', '-r': 'recursive' },
  });
  if (!options.ok) return badOption(repo, 'rm', options.option, options.missingValue);
  const { flags, args, paths } = options.parsed;
  const specs = [...args, ...(paths ?? [])];
  if (specs.length === 0) {
    return fail(repo, { kind: 'usage', command: 'rm' }, 'fatal: No pathspec was given. Which files should I remove?');
  }
  const tracked = trackedPaths(repo);
  const match = matchAll(specs, tracked);
  if (!match.ok) return badPathspec(repo, 'rm', match, true);
  const folder = specs.find((spec) => !tracked.includes(spec.replace(/^\.\//, '')) && !isWildcard(spec));
  if (folder !== undefined && !flags.has('recursive')) {
    return fail(repo, { kind: 'usage', command: 'rm' }, `fatal: not removing '${folder}' recursively without -r`);
  }
  for (const path of flags.has('force') ? [] : match.paths) {
    const reason = rmRefusal(repo, path, flags.has('cached'));
    if (reason) {
      return fail(repo, { kind: 'rm-has-changes', path }, `error: the following file ${reason}:`, `    ${path}`, '(use --cached to keep the file, or -f to force removal)');
    }
  }
  const gone = match.paths.map((path) => [path, undefined] as const);
  const next = stage(repo, gone);
  const workingTree = flags.has('cached') ? repo.workingTree : withFiles(repo.workingTree, gone);
  return done({ ...next, workingTree }, match.paths.map((path) => `rm '${path}'`));
};

export const clean: Command = (repo, words) => {
  const options = parseOptions(words, {
    names: { '-n': 'dry', '--dry-run': 'dry', '-f': 'force', '--force': 'force', '-d': 'folders', '-x': 'ignored' },
  });
  if (!options.ok) return badOption(repo, 'clean', options.option, options.missingValue);
  const { flags, args, paths } = options.parsed;
  if (!flags.has('dry') && !flags.has('force')) {
    return fail(repo, { kind: 'clean-needs-force' }, 'fatal: clean.requireForce is true and -f not given: refusing to clean');
  }
  const tracked = trackedPaths(repo);
  const folderOf = (path: Path): string => path.slice(0, path.lastIndexOf('/') + 1);
  const isKnownFolder = (folder: string): boolean => folder === '' || tracked.some((path) => path.startsWith(folder));
  const specs = [...args, ...(paths ?? [])];
  let targets: readonly Path[] = [...untrackedPaths(repo), ...(flags.has('ignored') ? ignoredPaths(repo) : [])].sort();
  if (specs.length > 0) {
    const all = targets;
    const hits = specs.map((spec) => matchAll([spec], all));
    const outside = hits.find((hit) => !hit.ok && hit.outside);
    if (outside && !outside.ok) return badPathspec(repo, 'clean', outside, true);
    targets = allPaths(new Map(hits.flatMap((hit) => (hit.ok ? hit.paths.map((path) => [path, true] as const) : []))));
  } else if (!flags.has('folders')) {
    targets = targets.filter((path) => isKnownFolder(folderOf(path)));
  }
  if (flags.has('dry')) return done(repo, targets.map((path) => `Would remove ${path}`));
  if (targets.length === 0) return done(repo);
  const workingTree = withFiles(repo.workingTree, targets.map((path) => [path, null] as const));
  return done({ ...repo, workingTree }, targets.map((path) => `Removing ${path}`));
};

/** `git checkout <commit> -- <path>`: copies files from a commit into the index and the working tree. */
export function checkoutFiles(repo: Repo, from: string, specs: readonly string[]): ExecResult {
  const id = resolveRevision(repo, from);
  if (id === null) return badRevision(repo, from);
  const source = commitById(repo, id).tree;
  const match = matchAll(specs, [...source.keys()]);
  if (!match.ok) return badPathspec(repo, 'checkout', match);
  const files = match.paths.map((path) => [path, source.get(path)] as const);
  const next = stage({ ...repo, workingTree: withFiles(repo.workingTree, files) }, files);
  return done(unchanged(repo, next), [`Updated ${match.paths.length} path${match.paths.length === 1 ? '' : 's'} from ${id}`]);
}
