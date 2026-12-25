import { COMMAND_NAMES, currentBranch, deckOf, headId, quoteWords, reachable, tokenize } from '../game/index';
import type { Repo, RunState } from '../game/index';

export function repoOf(run: RunState): Repo {
  if (run.phase.kind === 'puzzle') return run.phase.puzzle.repo;
  return run.phase.kind === 'fight' || run.phase.kind === 'dead' ? run.phase.fight.repo : run.map;
}

const folders = (paths: readonly string[]): readonly string[] =>
  [...new Set(paths.filter((path) => path.includes('/')).map((path) => `${path.split('/')[0] ?? ''}/`))];

/** Every path and folder a command could name. */
export function knownPaths(repo: Repo): readonly string[] {
  const paths = [...new Set([...repo.workingTree.keys(), ...repo.index.keys()])].sort();
  return [...folders(paths), ...paths];
}

interface Loose {
  readonly loose: readonly string[];
  readonly staged: readonly string[];
}

function changed(run: RunState): Loose {
  const repo = repoOf(run);
  const tree = repo.commits.get(headId(repo))?.tree;
  const differs = (a: { id: string } | undefined, b: { id: string } | undefined): boolean => a?.id !== b?.id;
  const all = [...new Set([...repo.workingTree.keys(), ...repo.index.keys()])].sort();
  return {
    loose: all.filter((path) => differs(repo.workingTree.get(path), repo.index.get(path))),
    staged: all.filter((path) => differs(repo.index.get(path), tree?.get(path))),
  };
}

/** How many files the next commit would hold. */
export const stagedIn = (run: RunState): number => changed(run).staged.length;

const withFolders = (paths: readonly string[]): readonly string[] => [...folders(paths), ...paths];

type Candidates = (run: RunState, words: readonly string[]) => readonly string[];

const otherBranches = (run: RunState): readonly string[] => {
  const repo = repoOf(run);
  const here = currentBranch(repo);
  const wanted = run.phase.kind === 'fork' ? run.phase.options.map((option) => option.branch) : [];
  const names = [...repo.branches.keys()].filter((name) => name !== here);
  return [...new Set([...wanted, ...names])];
};
const recentCommits = (run: RunState): readonly string[] => {
  const repo = repoOf(run);
  return ['HEAD', ...reachable(repo, headId(repo)).map(({ id }) => id).reverse().slice(0, 8)];
};
/** Everything with a name, `origin`'s branches included. */
const otherTips = (run: RunState): readonly string[] => [...otherBranches(run), ...[...repoOf(run).tracking.keys()].map((name) => `origin/${name}`)];
/** Commits that HEAD doesn't have yet, newest first. */
const elsewhere = (run: RunState): readonly string[] => {
  const repo = repoOf(run);
  const mine = new Set(reachable(repo, headId(repo)).map(({ id }) => id));
  return reachable(repo, ...repo.branches.values(), ...repo.tracking.values()).map(({ id }) => id).filter((id) => !mine.has(id)).reverse().slice(0, 8);
};
const past = (run: RunState): readonly string[] => ['HEAD~1', ...repoOf(run).reflog.slice(1, 5).map((_, i) => `HEAD@{${i + 1}}`)];

const ARGUMENTS: Readonly<Record<string, Candidates>> = {
  add: (run) => (run.phase.kind === 'reward' ? run.phase.paths : ['.', ...withFolders(changed(run).loose)]),
  restore: (run, words) => (words.includes('--staged') ? ['.', ...withFolders(changed(run).staged)] : ['--staged', '.', ...changed(run).loose]),
  rm: (run) => (run.phase.kind === 'camp' ? deckOf(run.map).map(({ path }) => path) : knownPaths(repoOf(run))),
  clean: () => ['-f', '-n'],
  commit: () => ['-m', '-am', '--amend'],
  diff: (run) => ['--staged', ...changed(run).loose],
  show: recentCommits,
  log: () => ['--oneline', '--graph', '--all'],
  branch: (run) => ['-d', '-D', ...otherBranches(run)],
  switch: (run) => [...otherBranches(run), '-c', '-'],
  checkout: (run) => [...otherBranches(run), '--ours', '--theirs', ...changed(run).loose],
  stash: (run) => (repoOf(run).stash.length > 0 ? ['pop', 'list', 'drop', 'push'] : ['push', 'list']),
  merge: (run) => (repoOf(run).inProgress ? ['--abort', '--continue'] : otherTips(run)),
  revert: (run) => (repoOf(run).inProgress?.kind === 'revert' ? ['--abort', '--continue'] : recentCommits(run)),
  'cherry-pick': (run) => (repoOf(run).inProgress?.kind === 'cherry-pick' ? ['--abort', '--continue', '--skip'] : elsewhere(run)),
  rebase: (run) => (repoOf(run).rebase ? ['--continue', '--abort', '--skip'] : otherTips(run)),
  pull: () => ['--rebase'],
  tag: () => ['v1.0', '-d'],
  reset: (run) => ['--soft', '--mixed', '--hard', ...past(run)],
};

export interface Completion {
  readonly label: string;
  readonly text: string; // the whole input with this choice filled in
}

interface Typing {
  readonly done: readonly string[]; // finished words, without `git`
  readonly partial: string; // the word being typed
}

function readTyping(segment: string, atEnd: boolean): Typing | 'git' | null {
  const tokens = tokenize(segment);
  if (!tokens.ok) return null;
  const typed = tokens.commands[0] ?? [];
  const open = atEnd && typed.length > 0;
  if (open && typed.length === 1 && 'git'.startsWith(typed[0] ?? '')) return 'git';
  const words = typed[0] === 'git' ? typed.slice(1) : typed;
  return open ? { done: words.slice(0, -1), partial: words.at(-1) ?? '' } : { done: words, partial: '' };
}

function poolFor(run: RunState, done: readonly string[]): readonly string[] {
  const name = done[0];
  if (name === undefined) return COMMAND_NAMES;
  return Object.hasOwn(ARGUMENTS, name) ? (ARGUMENTS[name]?.(run, done) ?? []) : [];
}

/** What could come next, for the word being typed. Only the last command of a chain is completed. */
export function completions(run: RunState, input: string): readonly Completion[] {
  const edit = /^edit (\S*)$/.exec(input);
  if (edit) {
    const paths = deckOf(run.map).map(({ path }) => path);
    return paths.filter((path) => path.startsWith(edit[1] ?? '')).map((path) => ({ label: path, text: `edit ${path}` }));
  }
  const chain = input.lastIndexOf('&&');
  const start = chain < 0 ? 0 : chain + 2;
  const lead = chain < 0 ? '' : `${input.slice(0, start)} `;
  const typing = readTyping(input.slice(start), !/\s$/.test(input));
  if (typing === null) return [];
  if (typing === 'git') return [{ label: 'git', text: `${lead}git ` }];
  const { done, partial } = typing;
  return poolFor(run, done)
    .filter((option) => option.startsWith(partial) && option !== partial && !done.slice(1).includes(option))
    .map((option) => {
      const more = done.length === 0 || option.startsWith('-');
      return { label: option, text: `${lead}git ${quoteWords([...done, option])}${more ? ' ' : ''}` };
    });
}
