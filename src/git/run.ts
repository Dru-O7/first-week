import { showClash, showDiff } from './diff';
import { branch, merge, switchTo } from './branches';
import { amend, cherryPick, noCommit, rebase, reset, revert, stash } from './change';
import { bisect, blame, describe, graph, labelOf, reflog, show } from './past';
import { folderChanges, get, historyOf, isOpen, lastCommit, put, resolve, savedFiles, stagedChanges, titleOf } from './repo';
import type { Files, Repo } from './repo';
import { NOT_HERE, badName, beyond, done, hasStar, look, noFile, plainName, refuse } from './result';
import type { Result, Runner } from './result';
import { save } from './save';
import { clone, fetch, pull, push, remote } from './remote';
import { status } from './status';
import { closest, joined, split } from './words';

export const COMMANDS = ['init', 'status', 'add', 'commit', 'diff', 'log', 'restore', 'switch', 'branch', 'merge', 'remote', 'push', 'pull', 'clone', 'stash', 'revert', 'reset', 'show', 'fetch', 'tag', 'rebase', 'cherry-pick', 'blame', 'bisect', 'reflog'] as const;
export type Command = (typeof COMMANDS)[number];
const isCommand = (word: string): word is Command => (COMMANDS as readonly string[]).includes(word);

/** Real commands the game doesn't need, so they aren't mistaken for typos. */
const OTHERS = [
  'am', 'apply', 'archive', 'checkout', 'clean', 'config', 'describe', 'format-patch', 'gc', 'grep', 'help', 'mv', 'notes', 'rm', 'shortlog', 'submodule', 'worktree',
];

const knows = (instead: string): string => `Real Git knows that one too. This game only takes ${instead}.`;
/** Other ways to do what the game teaches. They're right in real Git, so the game says which way it takes. */
function otherWay(command: string, words: readonly string[]): string | null {
  const [first = ''] = words;
  if (command === 'checkout') return knows(first === '-b' ? 'the newer `git switch -c`' : words.includes('--') ? 'the newer `git restore`' : 'the newer `git switch` and `git restore`');
  if (command === 'add' && ['-A', '--all'].includes(first)) return knows('`git add .`');
  if (command === 'commit' && /^(-a|-am|-ma|--all)$/.test(first)) return knows('`git add` first, and then `git commit -m`');
  if (command === 'commit' && words.filter((word) => word === '-m').length > 1) return knows('one `-m`');
  if (command === 'status' && /^(-s|-sb|--short)$/.test(first)) return knows('plain `git status`');
  if (command === 'switch' && ['--create', '-C'].includes(first)) return knows('`git switch -c`');
  if (command === 'restore' && words.includes('-S')) return knows('`git restore --staged`');
  return null;
}
/** The commands that take file names. */
const ON_FILES = ['add', 'diff', 'restore', 'blame'];
/** `./page.html` is the same as `page.html`, and `--` only says that file names follow. */
function namesOf(repo: Repo, words: readonly string[]): readonly string[] {
  return words.filter((word) => word !== '--').map((word) => { const bare = word.replace(/^\.\//, ''); return bare !== word && [repo.folder, repo.staged, savedFiles(repo)].some((files) => get(files, bare) !== undefined) ? bare : word; });
}
const STAR = 'Real Git understands the star, but here you type the whole file name.';

const RUN: Record<Command, Runner> = {
  switch: switchTo,
  branch,
  merge,
  remote,
  push,
  pull,
  clone,
  fetch,
  stash,
  revert,
  reset,
  show,
  rebase,
  'cherry-pick': cherryPick,
  blame,
  bisect,
  reflog,
  tag: (repo, words) => {
    const [name, at = 'HEAD', extra] = words;
    if (name === undefined) return look(repo, 'tag', Object.keys(repo.tags).sort());
    if (name.startsWith('-') || extra !== undefined) return refuse(repo, 'tag', [], NOT_HERE);
    if (!badName(name) && !/^[A-Za-z0-9][\w./-]*$/.test(name)) return plainName(repo, 'tag');
    if (badName(name)) return refuse(repo, 'tag', [`fatal: '${name}' is not a valid tag name.`], { say: 'A tag has no spaces or signs. Try something like `v1.0`.' });
    const commit = resolve(repo, at);
    if (!commit) return noCommit(repo, 'tag', at, [`fatal: Failed to resolve '${at}' as a valid ref.`]);
    if (Object.hasOwn(repo.tags, name)) return refuse(repo, 'tag', [`fatal: tag '${name}' already exists`], { say: `There already is a tag called \`${name}\`.` });
    return done({ ...repo, tags: { ...repo.tags, [name]: commit.id } }, 'tag');
  },
  init: (repo, words) => {
    const named = words.length === 2 && ['-b', '--initial-branch'].includes(words[0] ?? '') && words[1] === 'main';
    if (words.length > 0 && !named && words.join(' ') !== '--initial-branch=main') return refuse(repo, 'init', [], NOT_HERE);
    return done({ ...repo, started: true }, 'init', [...(repo.started && words.length > 0 ? ['warning: re-init: ignored --initial-branch=main'] : []), `${repo.started ? 'Reinitialized existing' : 'Initialized empty'} Git repository in ~/project/.git/`]);
  },
  status: (repo, words) => (words.length > 0 ? refuse(repo, 'status', [], NOT_HERE) : look(repo, 'status', status(repo))),
  add: (repo, words) => {
    if (words.length === 0) return refuse(repo, 'add', ['Nothing specified, nothing added.'], { say: 'Put a file name after `git add`.' });
    const missing = words.find((name) => name !== '.' && get(repo.folder, name) === undefined && get(repo.staged, name) === undefined);
    if (missing?.startsWith('-')) return refuse(repo, 'add', [], NOT_HERE);
    if (words.some(hasStar)) return beyond(repo, 'add', STAR);
    if (missing !== undefined) return refuse(repo, 'add', [`fatal: pathspec '${missing}' did not match any files`], noFile(repo, missing, 'git add'));
    const names = words.includes('.') ? [...folderChanges(repo).map(({ name }) => name), ...(repo.merging?.open ?? [])] : words;
    const merging = repo.merging && { ...repo.merging, open: repo.merging.open.filter((name) => !names.includes(name)) };
    return done({ ...repo, merging, staged: names.reduce((all, name) => put(all, name, get(repo.folder, name)), repo.staged) }, 'add');
  },
  commit: (repo, words) => {
    if (words.includes('--amend')) {
      const rest = words.filter((word) => word !== '--amend');
      if (rest[0] === '--no-edit' && rest.length === 1) return amend(repo, null);
      if (rest.length === 0) return beyond(repo, 'commit', 'That opens a text editor. Add `-m` and the new message to skip it.');
      if (rest[0] !== '-m') return refuse(repo, 'commit', [], NOT_HERE);
      if (rest[2] !== undefined) return refuse(repo, 'commit', [...unknown(repo, rest.slice(2))], { say: 'Put the whole message in quotes.', fix: `git commit --amend -m "${rest.slice(1).join(' ')}"` });
      if (rest[1] === undefined || rest[1].trim() === '') return refuse(repo, 'commit', [], { say: 'Put the new message in quotes after `-m`.' });
      return amend(repo, rest[1].trim());
    }
    const parts = words[0]?.startsWith('-m') && words[0].length > 2 ? ['-m', words[0].slice(2), ...words.slice(1)] : words;
    const [flag, message, extra] = parts;
    const example = 'git commit -m "Say what you did"';
    if (flag !== undefined && flag !== '-m' && flag !== '--message') return refuse(repo, 'commit', [], flag.startsWith('-') ? NOT_HERE : { say: 'Put `-m` before the message.', fix: example });
    if (extra !== undefined) return refuse(repo, 'commit', [...unknown(repo, parts.slice(2))], { say: 'Put the whole message in quotes.', fix: `git commit -m "${parts.slice(1).join(' ')}"` });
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
  diff: (repo, all) => {
    const picked = all.includes('--staged') || all.includes('--cached');
    const words = all.filter((word) => word !== '--staged' && word !== '--cached');
    const missing = words.find((name) => get(repo.folder, name) === undefined && get(repo.staged, name) === undefined);
    if (missing?.startsWith('-')) return refuse(repo, 'diff', [], NOT_HERE);
    if (words.some(hasStar)) return beyond(repo, 'diff', STAR);
    if (missing !== undefined && missing.split(/\.{2,3}/).every((end) => end === '' || resolve(repo, end))) return beyond(repo, 'diff', 'Real Git can compare commits too, but here `git diff` only looks at your files.');
    if (missing !== undefined) return refuse(repo, 'diff', [`fatal: ambiguous argument '${missing}': unknown revision or path not in the working tree.`], noFile(repo, missing, 'git diff'));
    if (picked) {
      const from = savedFiles(repo);
      const open = repo.merging?.open ?? [];
      const names = [...open, ...stagedChanges(repo).map(({ name }) => name)].filter((name) => words.length === 0 || words.includes(name)).sort();
      return look(repo, 'diff-staged', names.flatMap((name) => (open.includes(name) ? [`* Unmerged path ${name}`] : showDiff(name, get(from, name), get(repo.staged, name)))));
    }
    const seen = folderChanges(repo).filter(({ name, kind }) => kind !== 'new' && (words.length === 0 || words.includes(name)));
    const open = (repo.merging?.open ?? []).filter((name) => words.length === 0 || words.includes(name));
    return look(repo, 'diff', [...open.flatMap((name) => showClash(name, repo)), ...seen.flatMap(({ name }) => showDiff(name, get(repo.staged, name) ?? '', get(repo.folder, name)))]);
  },
  log: (repo, words) => {
    if (words.includes('--graph') && words.includes('--oneline') && words.every((word) => ['--graph', '--oneline', '--all'].includes(word))) return graph(repo, words.includes('--all'));
    if (words.length > 0 && words.join(' ') !== '--oneline') return refuse(repo, 'log', [], NOT_HERE);
    const last = lastCommit(repo);
    if (!last) return refuse(repo, 'log', [`fatal: your current branch '${repo.head}' does not have any commits yet`], { say: "There are no saves to show yet." });
    const history = historyOf(repo, last.id);
    const newest = repo.commits.filter(({ id }) => history.has(id)).reverse();
    if (words.length > 0) return look(repo, 'log', newest.map((commit) => `${commit.id.slice(0, 7)}${labelOf(repo, commit.id)} ${titleOf(commit)}`));
    return look(repo, 'log', newest.flatMap((commit, i) => [...(i > 0 ? [''] : []), ...describe(repo, commit)]));
  },
  restore: (repo, words) => {
    const unstage = words.includes('--staged');
    const names = words.filter((word) => word !== '--staged');
    const command = unstage ? 'git restore --staged' : 'git restore';
    if (names.some((name) => name.startsWith('-'))) return refuse(repo, 'restore', [], NOT_HERE);
    if (names.some(hasStar)) return beyond(repo, 'restore', STAR);
    if (names.length === 0) return refuse(repo, 'restore', ['fatal: you must specify path(s) to restore'], { say: `Put a file name after \`${command}\`.` });
    if (unstage && !lastCommit(repo)) return refuse(repo, 'restore', ["fatal: could not resolve 'HEAD'"], { say: 'Git can only do this after the first commit.' });
    const source = unstage ? savedFiles(repo) : repo.staged;
    const known: Files = unstage ? { ...repo.staged, ...source } : source;
    if (names.includes('.') && Object.keys(known).length === 0) return refuse(repo, 'restore', ["error: pathspec '.' did not match any file(s) known to git"], { say: "Git doesn't track any files yet, so there is nothing to bring back." });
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

/** What Git says about the words after a message without quotes. It takes them for files. */
const unknown = (repo: Repo, names: readonly string[]): readonly string[] => names.filter((name) => get(repo.staged, name) === undefined).map((name) => `error: pathspec '${name}' did not match any file(s) known to git`);

/** Runs one line the way a terminal would. After a typo it only suggests commands from `taught`. */
export function run(repo: Repo, line: string, taught: readonly string[] = COMMANDS): Result {
  const { words, open } = split(line);
  const [git, command, ...rest] = words;
  if (open) return refuse(repo, null, [], { say: 'The message needs a quote at the end too.', fix: `${line.trim()}${open}` });
  if (git === undefined) return refuse(repo, null, [], { say: 'Type a command, or tap the words below.' });
  if (git !== 'git') {
    const isGit = closest(git, ['git']) !== undefined || [...git.toLowerCase()].sort().join('') === 'git';
    const [verb = '', ...others] = isGit ? words.slice(1) : words;
    const near = isGit ? closest(verb, taught) : taught.find((one) => one === verb.toLowerCase());
    const address = /^https?:/.test(git) && repo.origin === null ? (repo.started ? 'remote' : 'clone') : '';
    const meant = near !== undefined ? joined([near, ...others]) : taught.includes(address) ? `${address === 'remote' ? 'remote add origin' : 'clone'} ${git}` : null;
    return refuse(repo, null, [`command not found: ${git}`], { say: 'Every command here starts with `git`.', ...(meant === null ? {} : { fix: `git ${meant}` }) });
  }
  if (command === undefined) return refuse(repo, null, ['usage: git <command>'], { say: 'Tell Git what to do after the word `git`.' });
  if (!isCommand(command)) {
    const other = otherWay(command, rest);
    if (other !== null) return beyond(repo, command, other);
    if (OTHERS.includes(command)) return refuse(repo, null, [], NOT_HERE);
    const near = closest(command, taught);
    return refuse(repo, null, [`git: '${command}' is not a git command. See 'git --help'.`], near ? { say: 'That looks like a typo.', fix: `git ${joined([near, ...rest])}` } : { say: "Git doesn't know that word." });
  }
  if (!repo.started && command !== 'init' && command !== 'clone') return refuse(repo, command, ['fatal: not a git repository (or any of the parent directories): .git'], { say: "Git isn't watching this folder yet.", fix: 'git init' });
  if (rest.some((word) => word === '&&' || word === ';')) return refuse(repo, command, [], { say: 'Try one command at a time.' });
  if (repo.list) return refuse(repo, command, [], { say: 'The list is still open in the editor. Save and close it first.' });
  if (repo.bisect && !['bisect', 'status', 'log', 'show', 'diff', 'blame', 'reflog'].includes(command)) return refuse(repo, command, [], { say: "You're in the middle of a search. Finish it first, or stop it.", fix: 'git bisect reset' });
  const other = otherWay(command, rest);
  if (other !== null) return beyond(repo, command, other);
  return RUN[command](repo, ON_FILES.includes(command) ? namesOf(repo, rest) : rest);
}
