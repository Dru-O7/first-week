import { headTree } from '../repo';
import { fail } from '../result';
import type { SpecMatch } from '../pathspec';
import { conflictsOf, trackedPaths, withFiles } from '../trees';
import type { ExecResult, FileVersion, OverwriteCause, Path, Repo } from '../types';

export type Command = (repo: Repo, words: readonly string[]) => ExecResult;

export function badOption(repo: Repo, command: string, option: string, missingValue: boolean): ExecResult {
  return missingValue
    ? fail(repo, { kind: 'usage', command }, `error: option \`${option.replace(/^-+/, '')}' requires a value`)
    : fail(repo, { kind: 'unsupported-option', command, option }, `This dungeon's git ${command} doesn't use ${option}.`);
}

export function badPathspec(repo: Repo, command: string, match: SpecMatch & { ok: false }, fatal = false): ExecResult {
  const problem = { kind: 'pathspec', spec: match.spec, command } as const;
  if (match.outside) return fail(repo, problem, `fatal: '${match.spec}' is outside repository at '/dungeon'`);
  return fatal
    ? fail(repo, problem, `fatal: pathspec '${match.spec}' did not match any files`)
    : fail(repo, problem, `error: pathspec '${match.spec}' did not match any file(s) known to git`);
}

export function badRevision(repo: Repo, name: string): ExecResult {
  return fail(
    repo,
    { kind: 'bad-revision', name },
    `fatal: ambiguous argument '${name}': unknown revision or path not in the working tree.`,
  );
}

const ADVICE: Record<OverwriteCause, string> = {
  checkout: 'Please commit your changes or stash them before you switch branches.',
  merge: 'Please commit your changes or stash them before you merge.',
  revert: 'Please commit your changes or stash them before you merge.',
  'cherry-pick': 'Please commit your changes or stash them before you merge.',
  rebase: 'Please commit your changes or stash them before you merge.',
  stash: 'Please commit your changes or stash them before you merge.',
};

export function wouldOverwrite(
  repo: Repo,
  by: OverwriteCause,
  { paths, untracked }: { readonly paths: readonly Path[]; readonly untracked: boolean },
): ExecResult {
  const verb = by === 'checkout' ? 'checkout' : 'merge';
  const first = untracked
    ? `error: The following untracked working tree files would be overwritten by ${verb}:`
    : `error: Your local changes to the following files would be overwritten by ${verb}:`;
  const advice = untracked ? 'Please move or remove them first.' : ADVICE[by];
  return fail(repo, { kind: 'would-overwrite', by, paths, untracked }, first, ...paths.map((p) => `    ${p}`), advice, 'Aborting');
}

/** Puts files in the index. Any of them that were in conflict count as resolved. */
export function stage(repo: Repo, files: readonly (readonly [Path, FileVersion | undefined])[]): Repo {
  const index = withFiles(repo.index, files);
  if (!repo.inProgress || conflictsOf(repo).size === 0) return { ...repo, index };
  const conflicts = new Map(repo.inProgress.conflicts);
  for (const [path] of files) conflicts.delete(path);
  const over = repo.inProgress.kind === 'stash' && conflicts.size === 0;
  return { ...repo, index, inProgress: over ? null : { ...repo.inProgress, conflicts } };
}

/** Puts every tracked file back to `tree`. Untracked files stay. */
export function wipe(repo: Repo, tree = headTree(repo)): Repo {
  const removed = trackedPaths(repo).map((path) => [path, null] as const);
  return { ...repo, index: tree, workingTree: withFiles(withFiles(repo.workingTree, removed), tree) };
}

/** Forgets a paused operation. Changes it had put aside go to the stash. */
export function forgetPaused(repo: Repo): Repo {
  const aside = repo.inProgress?.autostash;
  return {
    ...repo,
    inProgress: null,
    stash: aside ? [aside, ...repo.stash] : repo.stash,
    rerere: repo.rerere && { ...repo.rerere, open: new Map() },
  };
}

/** What `git restore --staged` and `git reset <path>` do. */
export function unstage(repo: Repo, paths: readonly Path[], from = headTree(repo)): Repo {
  return stage(repo, paths.map((path) => [path, from.get(path)] as const));
}

export const subject = (message: string): string => message.split('\n')[0] ?? '';

export function plural(count: number, one: string): string {
  return `${count} ${one}${count === 1 ? '' : 's'}`;
}
