import { mergeTrees } from '../graph';
import { parseOptions } from '../options';
import { commitById, headId, headTree, moveHead, storeCommit } from '../repo';
import { done, fail } from '../result';
import { resolveRevision } from '../revisions';
import { EMPTY_TREE, conflictsOf, sameTree } from '../trees';
import type { Author, CommitId, ExecResult, InProgress, Repo, Tree } from '../types';
import { describeCommit, emptyPick } from './commit';
import { abortPaused, lay, pause, resumePaused } from './paused';
import { badOption, badRevision, subject } from './shared';
import type { Command } from './shared';
import { statusLines } from './status';

type Picker = 'revert' | 'cherry-pick' | 'rebase';

/** One commit's change, ready to be put on top of HEAD. A revert is the same change backwards. */
export interface Patch {
  readonly kind: Picker;
  readonly target: CommitId;
  readonly from: Tree;
  readonly to: Tree;
  readonly label: string; // what Git calls this side of a conflict
  readonly message: string;
  readonly author: Author;
}

export type Patched =
  | { readonly kind: 'done'; readonly repo: Repo; readonly tree: Tree } // laid out, and still to be committed
  | { readonly kind: 'empty' }
  | { readonly kind: 'stopped'; readonly result: ExecResult };

const REFUSED: Record<Picker, string> = { revert: 'could not revert', 'cherry-pick': 'could not apply', rebase: 'could not apply' };

export function applyPatch(repo: Repo, { kind, target, from, to, label, message }: Patch): Patched {
  const merged = mergeTrees(from, headTree(repo), to);
  const laid = lay(repo, merged, kind);
  if ('ok' in laid) return { kind: 'stopped', result: laid };
  if (merged.conflicts.size > 0) {
    const state: InProgress = { kind, conflicts: merged.conflicts, other: target, label, message, autostash: null };
    const title = subject(commitById(repo, target).message);
    return { kind: 'stopped', result: pause(laid, state, from, [`error: ${REFUSED[kind]} ${target}... ${title}`]) };
  }
  return sameTree(merged.tree, headTree(repo)) ? { kind: 'empty' } : { kind: 'done', repo: laid, tree: merged.tree };
}

export function commitPatch(repo: Repo, tree: Tree, { message, author }: Patch, action: string): Repo {
  const [stored, id] = storeCommit(repo, { parents: [headId(repo)], tree, message, author });
  return moveHead(stored, id, `${action}: ${subject(message)}`);
}

export function treeBefore(repo: Repo, id: CommitId): Tree {
  const parent = commitById(repo, id).parents[0];
  return parent === undefined ? EMPTY_TREE : commitById(repo, parent).tree;
}

export function copyOf(repo: Repo, target: CommitId, kind: 'cherry-pick' | 'rebase'): Patch {
  const { tree, message, author } = commitById(repo, target);
  return { kind, target, from: treeBefore(repo, target), to: tree, label: `${target} (${subject(message)})`, message, author };
}

function undoOf(repo: Repo, target: CommitId): Patch {
  const { tree, message } = commitById(repo, target);
  const title = subject(message);
  const again = /^Revert "(.*)"$/.exec(title);
  const next = again && !title.startsWith('Revert "Revert "') ? `Reapply "${again[1] ?? ''}"` : `Revert "${title}"`;
  return {
    kind: 'revert', target, from: tree, to: treeBefore(repo, target), label: `parent of ${target} (${title})`,
    message: `${next}\n\nThis reverts commit ${target}.`, author: 'player',
  };
}

function blocked(repo: Repo, kind: 'revert' | 'cherry-pick'): ExecResult | null {
  const paths = [...conflictsOf(repo).keys()];
  const failed = `fatal: ${kind} failed`;
  if (paths.length > 0) {
    const doing = kind === 'revert' ? 'Reverting' : 'Cherry-picking';
    return fail(repo, { kind: 'unmerged', paths }, `error: ${doing} is not possible because you have unmerged files.`, failed);
  }
  const paused = repo.inProgress?.kind;
  if (paused === 'merge' || paused === 'cherry-pick' || (paused === 'revert' && kind === 'cherry-pick')) {
    return fail(repo, { kind: 'in-progress', operation: paused }, `This dungeon pauses one thing at a time. Finish the ${paused} or run git ${paused} --abort first.`);
  }
  if (sameTree(repo.index, headTree(repo))) return null;
  return fail(repo, { kind: 'index-not-clean', command: kind }, `error: your local changes would be overwritten by ${kind}.`, 'hint: commit your changes or stash them to proceed.', failed);
}

function run(repo: Repo, kind: 'revert' | 'cherry-pick', target: CommitId): ExecResult {
  if (commitById(repo, target).parents.length > 1) {
    return fail(repo, { kind: kind === 'revert' ? 'revert-merge' : 'pick-merge' }, `error: commit ${target} is a merge but no -m option was given.`, `fatal: ${kind} failed`);
  }
  const patch = kind === 'revert' ? undoOf(repo, target) : copyOf(repo, target, kind);
  const applied = applyPatch(repo, patch);
  if (applied.kind === 'stopped') return applied.result;
  if (applied.kind === 'done') {
    const next = commitPatch(applied.repo, applied.tree, patch, kind);
    return done(next, describeCommit(next));
  }
  if (kind === 'revert') return fail(repo, { kind: 'empty-revert' }, ...statusLines(repo));
  const { label, message } = patch;
  return emptyPick({ ...repo, inProgress: { kind, conflicts: new Map(), other: target, label, message, autostash: null } });
}

const picker = (kind: 'revert' | 'cherry-pick'): Command => (repo, words) => {
  const names = { '--abort': 'abort', '--continue': 'continue', '--skip': 'skip', ...(kind === 'revert' ? { '--no-edit': 'no-edit' } : {}) };
  const options = parseOptions(words, { names });
  if (!options.ok) return badOption(repo, kind, options.option, options.missingValue);
  const { flags, args } = options.parsed;
  if (flags.has('abort') || flags.has('skip')) return abortPaused(repo, kind);
  if (flags.has('continue')) return resumePaused(repo, kind);
  const [name, extra] = args;
  if (name === undefined) return fail(repo, { kind: 'usage', command: kind }, `usage: git ${kind} <commit>`);
  if (extra !== undefined || name.includes('..')) {
    const does = kind === 'revert' ? 'reverts' : 'picks';
    return fail(repo, { kind: 'usage', command: kind }, `This dungeon ${does} one commit at a time.`);
  }
  const target = resolveRevision(repo, name);
  if (target === null) return kind === 'revert' ? badRevision(repo, name) : fail(repo, { kind: 'bad-revision', name }, `fatal: bad revision '${name}'`);
  return blocked(repo, kind) ?? run(repo, kind, target);
};

export const revert = picker('revert');
export const cherryPick = picker('cherry-pick');
