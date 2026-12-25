import { moveTo } from './branches';
import { changes, commitById, folderChanges, get, historyOf, lastCommit, noted, put, resolve, savedFiles, stagedChanges, titleOf } from './repo';
import type { Commit, Files, Repo } from './repo';
import { NOT_HERE, beyond, done, look, refuse } from './result';
import type { Help, Result, Runner } from './result';
import { again, clock, commitOf, idFor, madeAgain } from './save';
import { status } from './status';

// The commands that undo, put aside and rewrite.

const short = ({ id }: Commit): string => id.slice(0, 7);
const LOST = (name: string): readonly string[] => [`fatal: ambiguous argument '${name}': unknown revision or path not in the working tree.`];
export const noCommit = (repo: Repo, command: string, name: string, output = LOST(name)): Result => {
  if (/^HEAD@\{/.test(name)) return beyond(repo, command, "Git doesn't remember a step like that. Look at `git reflog`.");
  const deep = /^(HEAD|@)[~^]/.test(name);
  return refuse(repo, command, output, { say: deep ? `There aren't that many commits before this one.` : `There's no commit called \`${name}\` here.` });
};

/** Moves the branch you're on to another commit. */
const moveBranch = (repo: Repo, to: Commit): Repo => ({ ...repo, branches: { ...repo.branches, [repo.head]: to.id } });

/** Repeats a change from one set of files to another on top of a third. Null when it touches something that's different there. */
function repeat(from: Files, to: Files, on: Files): Files | null {
  let files = on;
  for (const { name } of changes(from, to)) {
    const [before, after, now] = [get(from, name), get(to, name), get(on, name)];
    if (now !== before && now !== after) return null;
    files = put(files, name, after);
  }
  return files;
}
const parentFiles = (repo: Repo, { parents }: Commit): Files => commitById(repo, parents[0])?.files ?? {};
const CLASH = 'That would end in a conflict, and we don\'t need one here.';

// ---- Changing the last commit ----

export function amend(repo: Repo, message: string | null): Result {
  const old = lastCommit(repo);
  if (!old) return refuse(repo, 'commit', ['fatal: You have nothing to amend.'], { say: 'There is no commit yet that you could change.' });
  if (repo.merging) return refuse(repo, 'commit', ['fatal: You are in the middle of a merge -- cannot amend.'], { say: 'Finish the merge first.' });
  const before = parentFiles(repo, old);
  if (old.parents.length === 1 && changes(before, repo.staged).length === 0) return beyond(repo, 'commit', 'That would leave an empty commit.');
  const commit = again(repo, old, { parents: old.parents, files: repo.staged, message: message ?? old.message });
  const next = noted(moveBranch({ ...repo, commits: [...repo.commits, commit] }, commit), `commit (amend): ${titleOf(commit)}`);
  return done(next, 'commit', old.parents.length > 1 ? madeAgain(repo, commit, commit.files) : madeAgain(repo, commit, before));
}

export const reset: Runner = (repo, words) => {
  const flags = words.filter((word) => word.startsWith('--'));
  const [name = 'HEAD', extra] = words.filter((word) => !word.startsWith('--'));
  const how = flags[0] ?? '--mixed';
  if (!['--soft', '--mixed', '--hard'].includes(how) || flags.length > 1 || extra !== undefined) return refuse(repo, 'reset', [], NOT_HERE);
  if (get(repo.folder, name) !== undefined || name === '.') return refuse(repo, 'reset', [], { say: 'To take a file out of the next save, use `git restore --staged`.', fix: `git restore --staged ${name}` });
  if (!lastCommit(repo)) return beyond(repo, 'reset', 'There is no commit yet to go back to.');
  const to = resolve(repo, name);
  if (!to) return noCommit(repo, 'reset', name);
  if (how === '--soft') {
    if (repo.merging) return refuse(repo, 'reset', ['fatal: Cannot do a soft reset in the middle of a merge.'], { say: 'Finish the merge first, or stop it.', fix: 'git merge --abort' });
    return done(noted(moveBranch(repo, to), `reset: moving to ${name}`), 'reset');
  }
  const moved = noted(moveBranch({ ...repo, staged: to.files, merging: null }, to), `reset: moving to ${name}`);
  if (how === '--hard') {
    const tracked = { ...savedFiles(repo), ...repo.staged, ...to.files };
    const folder = Object.keys(tracked).reduce((all, file) => put(all, file, get(to.files, file)), repo.folder);
    return done({ ...moved, folder }, 'reset', [`HEAD is now at ${short(to)} ${titleOf(to)}`]);
  }
  const left = folderChanges(moved).filter(({ kind }) => kind !== 'new');
  return done(moved, 'reset', left.length > 0 ? ['Unstaged changes after reset:', ...left.map(({ name: file, kind }) => `${kind === 'deleted' ? 'D' : 'M'}\t${file}`)] : []);
};

/** Repeats a commit's change here, or its opposite, and saves that. */
function apply(repo: Repo, command: 'revert' | 'cherry-pick', name: string | undefined): Result {
  if (name === undefined) return beyond(repo, command, `Say which commit you mean, after \`git ${command}\`.`);
  const commit = resolve(repo, name);
  if (!commit) return noCommit(repo, command, name, [`fatal: bad revision '${name}'`]);
  if (repo.merging) return beyond(repo, command, 'Finish the merge first.');
  if (commit.parents.length > 1) return beyond(repo, command, 'That commit is a merge, and those need extra care. Pick a normal one.');
  if (stagedChanges(repo).length > 0) return refuse(repo, command, [`error: your local changes would be overwritten by ${command}.`, `fatal: ${command} failed`], { say: 'Something is still staged. Commit it or put it aside first.' });
  const [before, after] = [parentFiles(repo, commit), commit.files];
  const back = command === 'revert';
  const now = savedFiles(repo);
  const files = back ? repeat(after, before, now) : repeat(before, after, now);
  if (files === null) return beyond(repo, command, CLASH);
  if (changes(now, files).length === 0) return beyond(repo, command, back ? 'That change is already gone here.' : 'That change is already here.');
  const move = moveTo(repo, files);
  if (move.changed.length + move.fresh.length > 0) return beyond(repo, command, `You would lose your changes in \`${[...move.changed, ...move.fresh][0] ?? ''}\`. Save them first.`);
  const parents = [lastCommit(repo)?.id ?? ''];
  const title = undoing(titleOf(commit));
  const made = back ? commitOf({ parents, message: `${title}\n\nThis reverts commit ${commit.id}.`, files, branch: repo.head }, clock(repo)) : again(repo, commit, { parents, files });
  const next = noted(moveBranch({ ...repo, commits: [...repo.commits, made], folder: move.folder, staged: move.staged }, made), `${command}: ${titleOf(made)}`);
  return done(next, command, madeAgain(repo, made, now));
}
/** Undoing an undo has a name of its own. */
const undoing = (title: string): string => (title.startsWith('Revert "') && !title.startsWith('Revert "Revert "') ? `Reapply "${title.slice(8)}` : `Revert "${title}"`);
export const revert: Runner = (repo, words) => {
  const names = words.filter((word) => word !== '--no-edit');
  return names.length > 1 || names[0]?.startsWith('-') ? refuse(repo, 'revert', [], NOT_HERE) : apply(repo, 'revert', names[0]);
};
export const cherryPick: Runner = (repo, words) => (words.length > 1 || words[0]?.startsWith('-') ? refuse(repo, 'cherry-pick', [], NOT_HERE) : apply(repo, 'cherry-pick', words[0]));

// ---- Putting work aside ----

export const stash: Runner = (repo, words) => {
  const [verb = 'push', extra] = words;
  if (extra !== undefined || !['push', 'pop', 'list'].includes(verb)) return refuse(repo, 'stash', [], NOT_HERE);
  if (verb === 'list') return look(repo, 'stash', repo.stash.map(({ title }, i) => `stash@{${i}}: ${title}`));
  if (verb === 'pop') return pop(repo);
  const last = lastCommit(repo);
  if (!last) return refuse(repo, 'stash', ['You do not have the initial commit yet'], { say: 'Make a first commit before you put work aside.' });
  if (repo.merging) return beyond(repo, 'stash', 'Finish the merge first.');
  const tracked = Object.keys({ ...last.files, ...repo.staged });
  const folder = Object.fromEntries(tracked.flatMap((name) => { const now = get(repo.folder, name); return now === undefined ? [] : [[name, now]]; }));
  if (changes(last.files, folder).length === 0 && changes(last.files, repo.staged).length === 0) {
    return done(repo, 'stash', ['No local changes to save']);
  }
  if (stagedChanges(repo).some(({ name, kind }) => kind === 'new' && get(repo.folder, name) === undefined)) return beyond(repo, 'stash', 'A staged file is missing in your folder. Take it out of the next save first.');
  const title = `WIP on ${repo.head}: ${short(last)} ${titleOf(last)}`;
  const kept = tracked.reduce((all, name) => put(all, name, get(last.files, name)), repo.folder);
  const entry = { id: idFor(JSON.stringify([title, folder, repo.staged, repo.reflog.length])), title, base: last.files, folder, staged: repo.staged };
  return done(noted({ ...repo, folder: kept, staged: last.files, stash: [entry, ...repo.stash] }, 'reset: moving to HEAD'), 'stash', [`Saved working directory and index state ${title}`]);
};

function pop(repo: Repo): Result {
  const [entry, ...rest] = repo.stash;
  if (!entry) return refuse(repo, 'stash', ['No stash entries found.'], { say: 'Nothing is put aside right now.' });
  if (repo.merging) return beyond(repo, 'stash', 'Finish the merge first.');
  const touched = changes(entry.base, entry.folder);
  const dirty = touched.map(({ name }) => name).filter((name) => get(repo.folder, name) !== get(savedFiles(repo), name));
  if (dirty.length > 0 || stagedChanges(repo).length > 0) return beyond(repo, 'stash', `Save your changes${dirty[0] === undefined ? '' : ` in \`${dirty[0]}\``} first. They would get mixed up.`);
  const folder = repeat(entry.base, entry.folder, savedFiles(repo));
  if (folder === null) return beyond(repo, 'stash', CLASH);
  const next = touched.reduce<Repo>((all, { name, kind }) => ({ ...all, folder: put(all.folder, name, get(folder, name)), staged: kind === 'new' ? put(all.staged, name, get(folder, name)) : all.staged }), { ...repo, stash: rest });
  return done(next, 'stash', [...status(next), ...(status(next).at(-1)?.startsWith('n') ? [] : ['']), `Dropped refs/stash@{0} (${entry.id})`]);
}

// ---- Rebasing ----

export type Word = 'pick' | 'squash';

function dirty(repo: Repo): Result | null {
  const [loose, staged] = [folderChanges(repo).some(({ kind }) => kind !== 'new'), stagedChanges(repo).length > 0];
  if (!loose && !staged) return null;
  const help: Help = { say: 'You have changes that aren\'t saved. Commit them, or put them aside first.', fix: 'git stash' };
  return refuse(repo, 'rebase', [`error: cannot rebase: ${loose ? 'You have unstaged changes.' : 'Your index contains uncommitted changes.'}`, ...(loose && staged ? ['error: additionally, your index contains uncommitted changes.'] : []), 'error: Please commit or stash them.'], help);
}

/** Makes these commits again, one after the other, on top of another one. */
function replay(repo: Repo, onto: Commit, commits: readonly { commit: Commit; word: Word }[], name: string): Result {
  let now = repo;
  let tip = onto;
  let start = onto.id;
  const steps: { id: string; what: string }[] = [];
  for (const [i, { commit, word }] of commits.entries()) {
    const files = repeat(parentFiles(repo, commit), commit.files, tip.files);
    if (files === null) return beyond(repo, 'rebase', CLASH);
    if (changes(tip.files, files).length === 0) return beyond(repo, 'rebase', 'One of these changes is already there, and we don\'t need that here.');
    // A commit that already sits in the right place stays as it is.
    if (word === 'pick' && steps.length === 0 && commit.parents[0] === tip.id) {
      [start, tip] = [commit.id, commit];
      continue;
    }
    const next = word === 'squash' ? again(now, tip, { parents: tip.parents, files, message: `${tip.message}\n\n${commit.message}` }) : again(now, commit, { parents: [tip.id], files });
    now = { ...now, commits: [...now.commits, next] };
    const last = commits[i + 1]?.word !== 'squash';
    steps.push({ id: next.id, what: word === 'squash' ? (last ? `rebase (squash): ${titleOf(next)}` : `rebase (squash): # This is a combination of ${squashed(commits, i)} commits.`) : `rebase (pick): ${titleOf(next)}` });
    tip = next;
  }
  const move = moveTo(repo, tip.files);
  if (move.fresh.length > 0) return beyond(repo, 'rebase', `The new file \`${move.fresh[0] ?? ''}\` is in the way. Save it first.`);
  const end = { id: tip.id, what: `rebase (finish): returning to refs/heads/${repo.head}` };
  const moved = moveBranch({ ...now, folder: move.folder, staged: move.staged, list: null }, tip);
  return done({ ...moved, reflog: [end, ...steps.reverse(), { id: start, what: `rebase (start): checkout ${name}` }, ...repo.reflog] }, 'rebase', [`Successfully rebased and updated refs/heads/${repo.head}.`]);
}
const squashed = (commits: readonly { word: Word }[], i: number): number => {
  let count = 1;
  for (let j = i; commits[j]?.word === 'squash'; j -= 1) count += 1;
  return count;
};

export const rebase: Runner = (repo, words) => {
  const open = words.includes('-i') || words.includes('--interactive');
  const [name, extra] = words.filter((word) => word !== '-i' && word !== '--interactive');
  if (name === undefined) return beyond(repo, 'rebase', open ? 'Say how far to go back, like `HEAD~2`.' : 'Put a branch name after `git rebase`.');
  if (name.startsWith('-') || extra !== undefined) return refuse(repo, 'rebase', [], NOT_HERE);
  const [mine, onto] = [lastCommit(repo), resolve(repo, name)];
  if (repo.merging || !mine) return beyond(repo, 'rebase', repo.merging ? 'Finish the merge first.' : 'Make a commit first.');
  if (!onto) return noCommit(repo, 'rebase', name, [`fatal: invalid upstream '${name}'`]);
  const stop = dirty(repo);
  if (stop) return stop;
  const [here, there] = [historyOf(repo, mine.id), historyOf(repo, onto.id)];
  const commits = repo.commits.filter(({ id }) => here.has(id) && !there.has(id));
  if (commits.some(({ parents }) => parents.length > 1)) return beyond(repo, 'rebase', 'There is a merge in between, and that makes it tricky. We don\'t need that here.');
  if (open) {
    if (commits.length === 0) return beyond(repo, 'rebase', 'There are no commits to change after that one.');
    return done({ ...repo, list: { onto: onto.id, name, commits: commits.map(({ id }) => id) } }, 'rebase', ['hint: Waiting for your editor to close the file...']);
  }
  if (here.has(onto.id)) return done(repo, 'rebase', [`Current branch ${repo.head} is up to date.`]);
  return replay(repo, onto, commits.map((commit) => ({ commit, word: 'pick' })), name);
};

/** Saves and closes the list that `git rebase -i` opened, with a word in front of each commit. */
export function closeList(repo: Repo, words: readonly Word[]): Result {
  const onto = commitById(repo, repo.list?.onto);
  const commits = (repo.list?.commits ?? []).flatMap((id, i) => { const commit = commitById(repo, id); return commit ? [{ commit, word: words[i] ?? 'pick' }] : []; });
  if (!repo.list || !onto || commits[0]?.word === 'squash') return beyond(repo, 'rebase', 'The first commit has nothing before it to join.');
  return replay({ ...repo, list: null }, onto, commits, repo.list.name);
}
