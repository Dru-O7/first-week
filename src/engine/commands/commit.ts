import { parseOptions } from '../options';
import { matchAll } from '../pathspec';
import { commitById, currentBranch, headCommit, headId, moveHead, storeCommit } from '../repo';
import { record } from '../rerere';
import { done, fail } from '../result';
import { EMPTY_TREE, allPaths, conflictsOf, sameTree, statusOf, trackedPaths, withFiles } from '../trees';
import type { Commit, ExecResult, Repo, Tree } from '../types';
import { badOption, badPathspec, stage, subject } from './shared';
import type { Command } from './shared';
import { bringBack } from './stash';
import { statusLines } from './status';

interface Plan {
  readonly repo: Repo; // with the index as it will be after the commit
  readonly tree: Tree; // what goes into the commit
}

function unmergedRefusal(repo: Repo): ExecResult {
  const paths = [...conflictsOf(repo).keys()];
  return fail(
    repo,
    { kind: 'unmerged', paths },
    'error: Committing is not possible because you have unmerged files.',
    'fatal: Exiting because of an unresolved conflict.',
  );
}

function planPaths(repo: Repo, specs: readonly string[], all: boolean): Plan | ExecResult {
  if (all) {
    return fail(repo, { kind: 'usage', command: 'commit' }, `fatal: paths '${specs[0] ?? ''} ...' with -a does not make sense`);
  }
  const match = matchAll(specs, allPaths(repo.index, conflictsOf(repo), headCommit(repo).tree));
  if (!match.ok) return badPathspec(repo, 'commit', match);
  if (repo.inProgress?.kind === 'merge') {
    return fail(repo, { kind: 'in-progress', operation: 'merge' }, 'fatal: cannot do a partial commit during a merge.');
  }
  const files = match.paths.map((path) => [path, repo.workingTree.get(path)] as const);
  return { repo: stage(repo, files), tree: withFiles(headCommit(repo).tree, files) };
}

function plan(repo: Repo, specs: readonly string[], all: boolean): Plan | ExecResult {
  if (specs.length > 0) return planPaths(repo, specs, all);
  const next = all ? stage(repo, trackedPaths(repo).map((path) => [path, repo.workingTree.get(path)] as const)) : repo;
  return conflictsOf(next).size > 0 ? unmergedRefusal(repo) : { repo: next, tree: next.index };
}

function nothingToCommit(repo: Repo, amend: boolean): ExecResult {
  if (amend) {
    return fail(repo, { kind: 'amend-empty' }, 'You asked to amend the most recent commit, but doing so would make it empty.');
  }
  const { unstaged, untracked } = statusOf(repo, headCommit(repo).tree);
  return fail(
    repo,
    { kind: 'nothing-staged', unstaged: unstaged.length, untracked: untracked.length },
    ...statusLines(repo),
  );
}

function wouldBeEmpty(repo: Repo, tree: Tree, amend: boolean): boolean {
  const head = headCommit(repo);
  if (amend) {
    if (head.parents.length > 1) return false;
    const parent = head.parents[0];
    return sameTree(tree, parent === undefined ? EMPTY_TREE : commitById(repo, parent).tree);
  }
  return repo.inProgress?.kind !== 'merge' && sameTree(tree, head.tree);
}

function parentsFor(repo: Repo, amend: boolean): Commit['parents'] {
  if (amend) return headCommit(repo).parents;
  return repo.inProgress?.kind === 'merge' ? [headId(repo), repo.inProgress.other] : [headId(repo)];
}

export function describeCommit(repo: Repo): readonly string[] {
  const head = headCommit(repo);
  const place = currentBranch(repo) ?? 'detached HEAD';
  const line = `[${place} ${head.id}] ${subject(head.message)}`;
  return [line];
}

function reflogAction(repo: Repo, message: string, amend: boolean): string {
  if (amend) return `commit (amend): ${subject(message)}`;
  return `commit${repo.inProgress?.kind === 'merge' ? ' (merge)' : ''}: ${subject(message)}`;
}

/** Committing one path during a conflict is allowed, and leaves the other conflicts where they are. */
function leftOver({ inProgress }: Repo): Repo['inProgress'] {
  return inProgress && inProgress.conflicts.size > 0 ? { ...inProgress, kind: 'stash', autostash: null } : null;
}

function finish({ repo, tree }: Plan, message: string, amend: boolean): ExecResult {
  const author = amend ? headCommit(repo).author : 'player';
  const [stored, id] = storeCommit(repo, { parents: parentsFor(repo, amend), tree, message, author });
  const aside = repo.inProgress?.autostash ?? null;
  const recorded = record({ ...moveHead(stored, id, reflogAction(repo, message, amend)), inProgress: leftOver(repo) });
  const restored = bringBack(recorded.repo, aside);
  return done(restored.repo, [...recorded.output, ...describeCommit(recorded.repo), ...restored.output]);
}

export const commit: Command = (repo, words) => {
  const options = parseOptions(words, {
    names: {
      '-m': 'message', '--message': 'message', '-a': 'all', '--all': 'all', '--amend': 'amend',
      '--no-edit': 'no-edit', '--allow-empty': 'allow-empty',
    },
    takes: ['message'],
  });
  if (!options.ok) return badOption(repo, 'commit', options.option, options.missingValue);
  const { flags, values, args, paths } = options.parsed;
  const amend = flags.has('amend');
  if (amend && repo.inProgress?.kind === 'merge') {
    return fail(repo, { kind: 'in-progress', operation: 'merge' }, 'fatal: You are in the middle of a merge -- cannot amend.');
  }
  const planned = plan(repo, [...args, ...(paths ?? [])], flags.has('all'));
  if ('ok' in planned) return planned;
  if (!flags.has('allow-empty') && wouldBeEmpty(repo, planned.tree, amend)) return nothingToCommit(repo, amend);
  const fallback = amend ? headCommit(repo).message : (repo.inProgress?.message ?? '');
  const message = (values.get('message')?.join('\n\n') ?? fallback).trim();
  if (message === '') return fail(repo, { kind: 'empty-message' }, 'Aborting commit due to empty commit message.');
  return finish(planned, message, amend);
};
