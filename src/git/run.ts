import { count, showDiff } from './diff';
import { folderChanges, get, lastCommit, put, savedFiles, stagedChanges } from './repo';
import type { Change, Commit, Files, Repo } from './repo';
import { closest, split } from './words';

/** One plain sentence about what went wrong, and what to type instead. */
export interface Help {
  readonly say: string;
  readonly fix?: string;
}

export interface Result {
  readonly repo: Repo;
  /** `done` ran, `look` ran and only shows something, `refused` did nothing. */
  readonly kind: 'done' | 'look' | 'refused';
  readonly command: string | null;
  /** What Git prints. */
  readonly output: readonly string[];
  readonly help?: Help;
}

export const COMMANDS = ['init', 'status', 'add', 'commit', 'diff', 'log', 'restore'] as const;
export type Command = (typeof COMMANDS)[number];
const isCommand = (word: string): word is Command => (COMMANDS as readonly string[]).includes(word);

/** Real commands the game doesn't need, so they aren't mistaken for typos. */
const OTHERS = [
  'am', 'apply', 'archive', 'bisect', 'blame', 'branch', 'checkout', 'cherry-pick', 'clean', 'clone', 'config', 'describe', 'fetch', 'format-patch', 'gc', 'grep',
  'help', 'merge', 'mv', 'notes', 'pull', 'push', 'rebase', 'reflog', 'remote', 'reset', 'revert', 'rm', 'shortlog', 'show', 'stash', 'submodule', 'switch', 'tag', 'worktree',
];
const NOT_HERE: Help = { say: "That's a real Git command, but you don't need it here." };

const refuse = (repo: Repo, command: string | null, output: readonly string[], help: Help): Result => ({ repo, kind: 'refused', command, output, help });
const done = (repo: Repo, command: string, output: readonly string[] = []): Result => ({ repo, kind: 'done', command, output });
const look = (repo: Repo, command: string, output: readonly string[]): Result => ({ repo, kind: 'look', command, output });

/** A made-up id that looks like Git's: the same commit always gets the same one. */
function idFor(text: string): string {
  let id = '';
  for (let part = 0; id.length < 40; part += 1) {
    let hash = 2166136261 ^ part;
    for (const letter of text) hash = Math.imul(hash ^ (letter.codePointAt(0) ?? 0), 16777619);
    id += (hash >>> 0).toString(16).padStart(8, '0');
  }
  return id;
}

/** The first commit is made on Monday morning, and each one after that 20 minutes later. */
function dateOf(number: number): string {
  const minutes = 9 * 60 + 5 + number * 20;
  const two = (n: number): string => String(n).padStart(2, '0');
  return `Mon Jan 5 ${two(Math.floor(minutes / 60) % 24)}:${two(minutes % 60)}:00 2026`;
}

const HEADINGS = {
  staged: 'Changes to be committed:',
  loose: 'Changes not staged for commit:',
  fresh: 'Untracked files:',
};
const statusLine = ({ name, kind }: Change): string => `\t${{ new: 'new file:   ', changed: 'modified:   ', deleted: 'deleted:    ' }[kind]}${name}`;

export function status(repo: Repo): readonly string[] {
  const staged = stagedChanges(repo);
  const loose = folderChanges(repo).filter(({ kind }) => kind !== 'new');
  const fresh = folderChanges(repo).filter(({ kind }) => kind === 'new');
  const first = repo.commits.length === 0;
  const out = [`On branch ${repo.head}`];
  if (first) out.push('', 'No commits yet', '');
  if (staged.length > 0) out.push(HEADINGS.staged, `  (use "git ${first ? 'rm --cached' : 'restore --staged'} <file>..." to unstage)`, ...staged.map(statusLine), '');
  if (loose.length > 0) {
    const verb = loose.some(({ kind }) => kind === 'deleted') ? 'add/rm' : 'add';
    out.push(HEADINGS.loose, `  (use "git ${verb} <file>..." to update what will be committed)`, '  (use "git restore <file>..." to discard changes in working directory)', ...loose.map(statusLine), '');
  }
  if (fresh.length > 0) out.push(HEADINGS.fresh, '  (use "git add <file>..." to include in what will be committed)', ...fresh.map(({ name }) => `\t${name}`), '');
  if (staged.length === 0) out.push(nothingStaged(first, loose.length > 0, fresh.length > 0));
  return out.at(-1) === '' ? out.slice(0, -1) : out;
}

function nothingStaged(first: boolean, loose: boolean, fresh: boolean): string {
  if (loose) return 'no changes added to commit (use "git add" and/or "git commit -a")';
  if (fresh) return 'nothing added to commit but untracked files present (use "git add" to track)';
  return first ? 'nothing to commit (create/copy files and use "git add" to track)' : 'nothing to commit, working tree clean';
}

const noFile = (repo: Repo, name: string, command: string): Help => {
  const near = closest(name, [...new Set([...Object.keys(repo.folder), ...Object.keys(repo.staged)])]);
  return { say: `There's no file called \`${name}\` here.`, ...(near === undefined ? {} : { fix: `${command} ${near}` }) };
};

type Runner = (repo: Repo, words: readonly string[]) => Result;

const RUN: Record<Command, Runner> = {
  init: (repo, words) => {
    if (words.length > 0) return refuse(repo, 'init', [], NOT_HERE);
    return done({ ...repo, started: true }, 'init', [`${repo.started ? 'Reinitialized existing' : 'Initialized empty'} Git repository in ~/project/.git/`]);
  },
  status: (repo, words) => (words.length > 0 ? refuse(repo, 'status', [], NOT_HERE) : look(repo, 'status', status(repo))),
  add: (repo, words) => {
    if (words.length === 0) return refuse(repo, 'add', ['Nothing specified, nothing added.'], { say: 'Put a file name after `git add`.' });
    const missing = words.find((name) => name !== '.' && get(repo.folder, name) === undefined && get(repo.staged, name) === undefined);
    if (missing?.startsWith('-')) return refuse(repo, 'add', [], NOT_HERE);
    if (missing !== undefined) return refuse(repo, 'add', [`fatal: pathspec '${missing}' did not match any files`], noFile(repo, missing, 'git add'));
    const names = words.includes('.') ? folderChanges(repo).map(({ name }) => name) : words;
    return done({ ...repo, staged: names.reduce((all, name) => put(all, name, get(repo.folder, name)), repo.staged) }, 'add');
  },
  commit: (repo, words) => {
    const joined = words[0]?.startsWith('-m') && words[0].length > 2 ? ['-m', words[0].slice(2), ...words.slice(1)] : words;
    const [flag, message, extra] = joined;
    const example = 'git commit -m "Say what you did"';
    if (flag !== undefined && flag !== '-m' && flag !== '--message') return refuse(repo, 'commit', [], flag.startsWith('-') ? NOT_HERE : { say: 'Put `-m` before the message.', fix: example });
    if (extra !== undefined) return refuse(repo, 'commit', [`error: pathspec '${extra}' did not match any file(s) known to git`], { say: 'Put the whole message in quotes.', fix: `git commit -m "${joined.slice(1).join(' ')}"` });
    if (stagedChanges(repo).length === 0) {
      const last = status(repo).at(-1) ?? '';
      if (folderChanges(repo).length > 0) return refuse(repo, 'commit', [last], { say: 'Nothing is staged yet. Use `git add` first.' });
      return refuse(repo, 'commit', [last], { say: 'Everything here is already saved.' });
    }
    if (message === undefined || message.trim() === '') return refuse(repo, 'commit', ['Aborting commit due to empty commit message.'], { say: 'Git wants a short note about what you saved.', fix: example });
    return save(repo, message.trim());
  },
  diff: (repo, words) => {
    const missing = words.find((name) => get(repo.folder, name) === undefined && get(repo.staged, name) === undefined);
    if (missing?.startsWith('-')) return refuse(repo, 'diff', [], NOT_HERE);
    if (missing !== undefined) return refuse(repo, 'diff', [`fatal: ambiguous argument '${missing}': unknown revision or path not in the working tree.`], noFile(repo, missing, 'git diff'));
    const seen = folderChanges(repo).filter(({ name, kind }) => kind !== 'new' && (words.length === 0 || words.includes(name)));
    return look(repo, 'diff', seen.flatMap(({ name }) => showDiff(name, get(repo.staged, name) ?? '', get(repo.folder, name))));
  },
  log: (repo, words) => {
    if (words.length > 0 && words.join(' ') !== '--oneline') return refuse(repo, 'log', [], NOT_HERE);
    const last = lastCommit(repo);
    if (!last) return refuse(repo, 'log', [`fatal: your current branch '${repo.head}' does not have any commits yet`], { say: "There are no saves to show yet." });
    const label = ({ id }: Commit): string => (id === last.id ? ` (HEAD -> ${repo.head})` : '');
    const newest = [...repo.commits].reverse();
    if (words.length > 0) return look(repo, 'log', newest.map((commit) => `${commit.id.slice(0, 7)}${label(commit)} ${commit.message}`));
    return look(repo, 'log', newest.flatMap((commit, i) => [...(i > 0 ? [''] : []), `commit ${commit.id}${label(commit)}`, 'Author: You <you@example.com>', `Date:   ${commit.date} +0000`, '', `    ${commit.message}`]));
  },
  restore: (repo, words) => {
    const unstage = words.includes('--staged');
    const names = words.filter((word) => word !== '--staged');
    const command = unstage ? 'git restore --staged' : 'git restore';
    if (names.some((name) => name.startsWith('-'))) return refuse(repo, 'restore', [], NOT_HERE);
    if (names.length === 0) return refuse(repo, 'restore', ['fatal: you must specify path(s) to restore'], { say: `Put a file name after \`${command}\`.` });
    if (unstage && !lastCommit(repo)) return refuse(repo, 'restore', ["fatal: could not resolve 'HEAD'"], { say: 'Git can only do this after the first commit.' });
    const source = unstage ? savedFiles(repo) : repo.staged;
    const known: Files = unstage ? { ...repo.staged, ...source } : source;
    const missing = names.find((name) => name !== '.' && get(known, name) === undefined);
    if (missing !== undefined) {
      const help = get(repo.folder, missing) === undefined ? noFile(repo, missing, command) : { say: `\`${missing}\` is new, so Git has no older version of it.` };
      return refuse(repo, 'restore', [`error: pathspec '${missing}' did not match any file(s) known to git`], help);
    }
    const all = names.includes('.') ? Object.keys(known) : names;
    const put_ = (files: Files): Files => all.reduce((sum, name) => put(sum, name, get(source, name)), files);
    return done(unstage ? { ...repo, staged: put_(repo.staged) } : { ...repo, folder: put_(repo.folder) }, 'restore');
  },
};

function save(repo: Repo, message: string): Result {
  const parent = lastCommit(repo);
  const parents = parent ? [parent.id] : [];
  const commit: Commit = {
    id: idFor(JSON.stringify([parents, message, repo.staged, repo.commits.length])),
    parents,
    message,
    files: repo.staged,
    date: dateOf(repo.commits.length),
  };
  const { files, added, removed } = count(savedFiles(repo), repo.staged);
  const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;
  const parts = [`${plural(files, 'file')} changed`];
  if (added > 0 || removed === 0) parts.push(`${plural(added, 'insertion')}(+)`);
  if (removed > 0) parts.push(`${plural(removed, 'deletion')}(-)`);
  const created = stagedChanges(repo).flatMap(({ name, kind }) => (kind === 'changed' ? [] : [` ${kind === 'new' ? 'create' : 'delete'} mode 100644 ${name}`]));
  const next: Repo = { ...repo, commits: [...repo.commits, commit], branches: { ...repo.branches, [repo.head]: commit.id } };
  return done(next, 'commit', [`[${repo.head}${parent ? '' : ' (root-commit)'} ${commit.id.slice(0, 7)}] ${message}`, ` ${parts.join(', ')}`, ...created]);
}

/** Runs one line the way a terminal would. */
export function run(repo: Repo, line: string): Result {
  const { words, open } = split(line);
  const [git, command, ...rest] = words;
  if (open) return refuse(repo, null, [], { say: 'The message needs a quote at the end too.', fix: `${line.trim()}"` });
  if (git === undefined) return refuse(repo, null, [], { say: 'Type a command, or tap the words below.' });
  if (git !== 'git') {
    const meant = (closest(git, ['git']) || [...git.toLowerCase()].sort().join('') === 'git') ? words.slice(1).join(' ') : isCommand(git.toLowerCase()) ? [git.toLowerCase(), ...words.slice(1)].join(' ') : '';
    return refuse(repo, null, [`command not found: ${git}`], { say: 'Every command here starts with `git`.', ...(meant === '' ? {} : { fix: `git ${meant}` }) });
  }
  if (command === undefined) return refuse(repo, null, ['usage: git <command>'], { say: 'Tell Git what to do after the word `git`.' });
  if (!isCommand(command)) {
    if (OTHERS.includes(command)) return refuse(repo, null, [], NOT_HERE);
    const near = closest(command, COMMANDS);
    return refuse(repo, null, [`git: '${command}' is not a git command. See 'git --help'.`], near ? { say: 'That looks like a typo.', fix: [`git ${near}`, ...rest.map((word) => (/\s/.test(word) ? `"${word}"` : word))].join(' ') } : { say: "Git doesn't know that word." });
  }
  if (!repo.started && command !== 'init') return refuse(repo, command, ['fatal: not a git repository (or any of the parent directories): .git'], { say: "Git isn't watching this folder yet.", fix: 'git init' });
  if (rest.some((word) => word === '&&' || word === ';')) return refuse(repo, command, [], { say: 'Try one command at a time.' });
  return RUN[command](repo, rest);
}
