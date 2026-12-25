import { showClash, showDiff } from './diff';
import { branch, merge, switchTo } from './branches';
import { folderChanges, get, historyOf, isOpen, lastCommit, put, savedFiles, stagedChanges } from './repo';
import type { Commit, Files, Repo } from './repo';
import { NOT_HERE, done, look, noFile, refuse } from './result';
import type { Result, Runner } from './result';
import { save } from './save';
import { clone, pull, push, remote } from './remote';
import { status } from './status';
import { closest, split } from './words';

export const COMMANDS = ['init', 'status', 'add', 'commit', 'diff', 'log', 'restore', 'switch', 'branch', 'merge', 'remote', 'push', 'pull', 'clone'] as const;
export type Command = (typeof COMMANDS)[number];
const isCommand = (word: string): word is Command => (COMMANDS as readonly string[]).includes(word);

/** Real commands the game doesn't need, so they aren't mistaken for typos. */
const OTHERS = [
  'am', 'apply', 'archive', 'bisect', 'blame', 'checkout', 'cherry-pick', 'clean', 'config', 'describe', 'fetch', 'format-patch', 'gc', 'grep',
  'help', 'mv', 'notes', 'rebase', 'reflog', 'reset', 'revert', 'rm', 'shortlog', 'show', 'stash', 'submodule', 'tag', 'worktree',
];

const RUN: Record<Command, Runner> = {
  switch: switchTo,
  branch,
  merge,
  remote,
  push,
  pull,
  clone,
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
    const names = words.includes('.') ? [...folderChanges(repo).map(({ name }) => name), ...(repo.merging?.open ?? [])] : words;
    const merging = repo.merging && { ...repo.merging, open: repo.merging.open.filter((name) => !names.includes(name)) };
    return done({ ...repo, merging, staged: names.reduce((all, name) => put(all, name, get(repo.folder, name)), repo.staged) }, 'add');
  },
  commit: (repo, words) => {
    const joined = words[0]?.startsWith('-m') && words[0].length > 2 ? ['-m', words[0].slice(2), ...words.slice(1)] : words;
    const [flag, message, extra] = joined;
    const example = 'git commit -m "Say what you did"';
    if (flag !== undefined && flag !== '-m' && flag !== '--message') return refuse(repo, 'commit', [], flag.startsWith('-') ? NOT_HERE : { say: 'Put `-m` before the message.', fix: example });
    if (extra !== undefined) return refuse(repo, 'commit', [`error: pathspec '${extra}' did not match any file(s) known to git`], { say: 'Put the whole message in quotes.', fix: `git commit -m "${joined.slice(1).join(' ')}"` });
    if (repo.merging && repo.merging.open.length > 0) {
      const file = repo.merging.open[0] ?? '';
      return refuse(repo, 'commit', ['error: Committing is not possible because you have unmerged files.'], { say: `Git still waits for you to settle \`${file}\`.` });
    }
    if (stagedChanges(repo).length === 0 && !repo.merging) {
      const last = status(repo).at(-1) ?? '';
      if (folderChanges(repo).length > 0) return refuse(repo, 'commit', [last], { say: 'Nothing is staged yet. Use `git add` first.' });
      return refuse(repo, 'commit', [last], { say: 'Everything here is already saved.' });
    }
    if (message === undefined || message.trim() === '') return refuse(repo, 'commit', ['Aborting commit due to empty commit message.'], { say: 'Git wants a short note about what you saved.', fix: example });
    const saved = save(repo, message.trim(), repo.merging?.other);
    return done(saved.repo, 'commit', saved.output);
  },
  diff: (repo, words) => {
    const missing = words.find((name) => get(repo.folder, name) === undefined && get(repo.staged, name) === undefined);
    if (missing?.startsWith('-')) return refuse(repo, 'diff', [], NOT_HERE);
    if (missing !== undefined) return refuse(repo, 'diff', [`fatal: ambiguous argument '${missing}': unknown revision or path not in the working tree.`], noFile(repo, missing, 'git diff'));
    const seen = folderChanges(repo).filter(({ name, kind }) => kind !== 'new' && (words.length === 0 || words.includes(name)));
    const open = (repo.merging?.open ?? []).filter((name) => words.length === 0 || words.includes(name));
    return look(repo, 'diff', [...open.flatMap((name) => showClash(name, repo)), ...seen.flatMap(({ name }) => showDiff(name, get(repo.staged, name) ?? '', get(repo.folder, name)))]);
  },
  log: (repo, words) => {
    if (words.length > 0 && words.join(' ') !== '--oneline') return refuse(repo, 'log', [], NOT_HERE);
    const last = lastCommit(repo);
    if (!last) return refuse(repo, 'log', [`fatal: your current branch '${repo.head}' does not have any commits yet`], { say: "There are no saves to show yet." });
    const at = (id: string): readonly string[] => [
      ...Object.keys(repo.tracking).filter((name) => repo.tracking[name] === id).sort().reverse().map((name) => `origin/${name}`),
      ...Object.keys(repo.branches).filter((name) => repo.branches[name] === id && name !== repo.head).sort().reverse(),
    ];
    const label = ({ id }: Commit): string => {
      const names = [...(id === last.id ? [`HEAD -> ${repo.head}`] : []), ...at(id)];
      return names.length > 0 ? ` (${names.join(', ')})` : '';
    };
    const history = historyOf(repo, last.id);
    const newest = repo.commits.filter(({ id }) => history.has(id)).reverse();
    if (words.length > 0) return look(repo, 'log', newest.map((commit) => `${commit.id.slice(0, 7)}${label(commit)} ${commit.message}`));
    const both = ({ parents }: Commit): readonly string[] => (parents.length > 1 ? [`Merge: ${parents.map((id) => id.slice(0, 7)).join(' ')}`] : []);
    return look(repo, 'log', newest.flatMap((commit, i) => [...(i > 0 ? [''] : []), `commit ${commit.id}${label(commit)}`, ...both(commit), `Author: ${authorOf(commit)}`, `Date:   ${commit.date} +0000`, '', `    ${commit.message}`]));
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
    const open = unstage ? undefined : all.find((name) => isOpen(repo, name));
    if (open !== undefined) return refuse(repo, 'restore', [`error: path '${open}' is unmerged`], { say: 'Settle the merge first, or stop it.', fix: 'git merge --abort' });
    const merging = repo.merging && { ...repo.merging, open: repo.merging.open.filter((name) => !all.includes(name)) };
    const put_ = (files: Files): Files => all.reduce((sum, name) => put(sum, name, get(source, name)), files);
    return done(unstage ? { ...repo, merging, staged: put_(repo.staged) } : { ...repo, folder: put_(repo.folder) }, 'restore');
  },
};

/** Coworkers are called by their name, and the player is "You". */
function authorOf({ by }: Commit): string {
  const name = by === undefined ? 'you' : by;
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} <${name}@example.com>`;
}

/** Runs one line the way a terminal would. */
export function run(repo: Repo, line: string): Result {
  const { words, open } = split(line);
  const [git, command, ...rest] = words;
  if (open) return refuse(repo, null, [], { say: 'The message needs a quote at the end too.', fix: `${line.trim()}"` });
  if (git === undefined) return refuse(repo, null, [], { say: 'Type a command, or tap the words below.' });
  if (git !== 'git') {
    const meant = (closest(git, ['git']) || [...git.toLowerCase()].sort().join('') === 'git') ? words.slice(1).join(' ') : isCommand(git.toLowerCase()) ? [git.toLowerCase(), ...words.slice(1)].join(' ') : /^https?:/.test(git) && repo.origin === null ? `${repo.started ? 'remote add origin' : 'clone'} ${git}` : '';
    return refuse(repo, null, [`command not found: ${git}`], { say: 'Every command here starts with `git`.', ...(meant === '' ? {} : { fix: `git ${meant}` }) });
  }
  if (command === undefined) return refuse(repo, null, ['usage: git <command>'], { say: 'Tell Git what to do after the word `git`.' });
  if (!isCommand(command)) {
    if (OTHERS.includes(command)) return refuse(repo, null, [], NOT_HERE);
    const near = closest(command, COMMANDS);
    return refuse(repo, null, [`git: '${command}' is not a git command. See 'git --help'.`], near ? { say: 'That looks like a typo.', fix: [`git ${near}`, ...rest.map((word) => (/\s/.test(word) ? `"${word}"` : word))].join(' ') } : { say: "Git doesn't know that word." });
  }
  if (!repo.started && command !== 'init' && command !== 'clone') return refuse(repo, command, ['fatal: not a git repository (or any of the parent directories): .git'], { say: "Git isn't watching this folder yet.", fix: 'git init' });
  if (rest.some((word) => word === '&&' || word === ';')) return refuse(repo, command, [], { say: 'Try one command at a time.' });
  return RUN[command](repo, rest);
}
