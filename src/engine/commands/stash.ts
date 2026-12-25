import { carryOver } from '../carry';
import { mergeTrees } from '../graph';
import { parseOptions } from '../options';
import { commitById, currentBranch, headId, headTree } from '../repo';
import { recall } from '../rerere';
import { done, fail } from '../result';
import { allPaths, conflictsOf, matchesIgnore, statusOf, withFiles } from '../trees';
import type { Conflict, ExecResult, Path, Repo, StashEntry, Tree } from '../types';
import { reset } from './move';
import { badOption, subject, wipe, wouldOverwrite } from './shared';
import type { Command } from './shared';
import { statusLines } from './status';

/** The tracked files as they are in the working tree, which is what the stash's own commit holds. */
function trackedFiles(repo: Repo): Tree {
  const head = headTree(repo);
  // A file that was staged and then deleted again counts as it was staged.
  const files = allPaths(head, repo.index).map((path) => [path, repo.workingTree.get(path) ?? (head.has(path) ? null : repo.index.get(path))] as const);
  return withFiles(repo.index, files);
}

/** What `git stash` would save, or null when no tracked file has changed. */
function entryFor(repo: Repo, message: string | null): StashEntry | null {
  const { staged, unstaged } = statusOf(repo, headTree(repo));
  if (staged.length + unstaged.length === 0) return null;
  const place = currentBranch(repo) ?? '(no branch)';
  const { id, message: last } = commitById(repo, headId(repo));
  const label = message === null ? `WIP on ${place}: ${id} ${subject(last)}` : `On ${place}: ${message}`;
  return { label, base: headId(repo), index: repo.index, workingTree: trackedFiles(repo) };
}

export function conflictLine(path: Path, { ours, theirs }: Conflict, base: boolean, label: string): string {
  if (ours && theirs) return `CONFLICT (${base ? 'content' : 'add/add'}): Merge conflict in ${path}`;
  const [gone, kept] = ours ? [label, 'HEAD'] : ['HEAD', label];
  return `CONFLICT (modify/delete): ${path} deleted in ${gone} and modified in ${kept}.`;
}

type Applied =
  | { readonly kind: 'clean'; readonly repo: Repo }
  | { readonly kind: 'conflict'; readonly repo: Repo; readonly output: readonly string[]; readonly paths: readonly Path[] }
  | { readonly kind: 'refused'; readonly result: ExecResult };

/** Merges a stash entry into the working tree. Nothing it brings is staged, except files Git didn't know. */
function apply(repo: Repo, entry: StashEntry): Applied {
  const base = commitById(repo, entry.base).tree;
  const merged = mergeTrees(base, repo.index, entry.workingTree);
  const carried = carryOver(repo.index, merged.tree, repo.index, repo.workingTree, (path) => matchesIgnore(repo, path));
  if (!carried.ok) return { kind: 'refused', result: wouldOverwrite(repo, 'stash', carried) };
  const { workingTree } = carried;
  if (merged.conflicts.size === 0) {
    const added = [...carried.index].filter(([path]) => !repo.index.has(path));
    return { kind: 'clean', repo: { ...repo, index: withFiles(repo.index, added), workingTree } };
  }
  const paths = [...merged.conflicts.keys()];
  const index = withFiles(carried.index, paths.map((path) => [path, null] as const));
  const { conflicts } = merged;
  const inProgress = repo.inProgress
    ? { ...repo.inProgress, conflicts }
    : { kind: 'stash' as const, conflicts, other: entry.base, label: 'Stashed changes', message: '', autostash: null };
  const recalled = recall({ ...repo, index, workingTree, inProgress });
  const lines = [...conflicts].map(([path, conflict]) => conflictLine(path, conflict, base.has(path), 'Stashed changes'));
  return { kind: 'conflict', repo: recalled.repo, output: [...lines, ...recalled.output], paths };
}

// ---- merge.autostash ----

/** Puts changes aside before a merge, when the setting is on. */
export function putAside(repo: Repo): { readonly repo: Repo; readonly aside: StashEntry | null } {
  const entry = repo.autostash ? entryFor(repo, null) : null;
  return entry ? { repo: wipe(repo), aside: { ...entry, label: 'autostash' } } : { repo, aside: null };
}

/** Brings them back. If they no longer fit, they stay safe in the stash. */
export function bringBack(repo: Repo, aside: StashEntry | null): { readonly repo: Repo; readonly output: readonly string[] } {
  if (!aside) return { repo, output: [] };
  const applied = apply(repo, aside);
  if (applied.kind === 'clean') return { repo: applied.repo, output: ['Applied autostash.'] };
  const after = applied.kind === 'conflict' ? applied.repo : repo;
  return { repo: { ...after, stash: [aside, ...after.stash] }, output: ['Applying autostash resulted in conflicts.', 'Your changes are safe in the stash.'] };
}

// ---- git stash ----

function push(repo: Repo, message: string | null): ExecResult {
  const unmerged = [...conflictsOf(repo).keys()];
  if (unmerged.length > 0) {
    return fail(repo, { kind: 'unmerged', paths: unmerged }, 'error: could not write index', ...unmerged.map((path) => `${path}: needs merge`));
  }
  const entry = entryFor(repo, message);
  if (!entry) return done(repo, ['No local changes to save']);
  const { repo: next } = reset({ ...repo, stash: [entry, ...repo.stash] }, ['--hard']);
  return done(next, [`Saved working directory and index state ${entry.label}`]);
}

/** Accepts `stash@{1}` and plain `1`, as Git does. */
function readIndex(name: string | undefined): number | null {
  if (name === undefined) return 0;
  const found = /^(?:stash@\{(\d{1,4})\}|(\d{1,4}))$/.exec(name);
  return found ? Number(found[1] ?? found[2]) : null;
}

/** `pop` puts an entry back, and `drop` throws it away. */
function take(repo: Repo, name: string | undefined, use: 'pop' | 'drop'): ExecResult {
  if (repo.stash.length === 0) return fail(repo, { kind: 'no-stash' }, 'No stash entries found.');
  const at = readIndex(name);
  const entry = at === null ? undefined : repo.stash[at];
  if (!entry) return fail(repo, { kind: 'bad-revision', name: name ?? '' }, `error: ${name ?? ''} is not a valid reference`);
  const stash = repo.stash.filter((other) => other !== entry);
  const dropped = `Dropped stash@{${at ?? 0}}`;
  if (use === 'drop') return done({ ...repo, stash }, [dropped]);
  const unmerged = [...conflictsOf(repo).keys()];
  if (unmerged.length > 0) {
    return fail(repo, { kind: 'unmerged', paths: unmerged }, 'error: could not write index', ...unmerged.map((path) => `${path}: needs merge`));
  }
  const applied = apply(repo, entry);
  const kept = 'The stash entry is kept in case you need it again.';
  if (applied.kind === 'refused') return { ...applied.result, output: [...applied.result.output, kept] };
  if (applied.kind === 'conflict') return fail(applied.repo, { kind: 'conflict', paths: applied.paths }, ...applied.output, kept);
  const next = { ...applied.repo, stash };
  return done(next, [...statusLines(next), dropped]);
}

const list = (repo: Repo): ExecResult => done(repo, repo.stash.map(({ label }, i) => `stash@{${i}}: ${label}`));

function choose(repo: Repo, name: string, message: string | null, args: readonly string[]): ExecResult {
  if (name === 'push' && args.length === 0) return push(repo, message);
  if (message === null && name === 'list' && args.length === 0) return list(repo);
  if (message === null && (name === 'pop' || name === 'drop') && args.length <= 1) return take(repo, args[0], name);
  return fail(repo, { kind: 'usage', command: 'stash' }, 'usage: git stash [push | pop | drop | list]');
}

export const stash: Command = (repo, words) => {
  const [first, ...rest] = words;
  const named = first !== undefined && !first.startsWith('-');
  const name = named ? first : 'push';
  const options = parseOptions(named ? rest : words, { names: { '-m': 'message', '--message': 'message' }, takes: ['message'] });
  if (!options.ok) return badOption(repo, 'stash', options.option, options.missingValue);
  const { values, args, paths } = options.parsed;
  return choose(repo, name, values.get('message')?.at(-1) ?? null, [...args, ...(paths ?? [])]);
};
