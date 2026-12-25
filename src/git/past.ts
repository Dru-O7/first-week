import { carried, moveTo } from './branches';
import { noCommit } from './change';
import { diffLines, showDiff } from './diff';
import { changes, commitById, get, historyOf, lastCommit, noted, resolve, titleOf } from './repo';
import type { Commit, Files, Repo } from './repo';
import { NOT_HERE, beyond, done, hasStar, look, noFile, refuse } from './result';
import { sinceGitHub } from './remote';
import type { Result, Runner } from './result';
import { authorOf, stat } from './save';

// The commands that look back: which commit did what, and where a lost one went.

const short = (id: string): string => id.slice(0, 7);

/** The names that point to a commit, the way `git log` puts them behind its id. */
export function labelOf(repo: Repo, id: string): string {
  const at = (refs: Readonly<Record<string, string>>): readonly string[] => Object.keys(refs).filter((name) => refs[name] === id).sort().reverse();
  const here = lastCommit(repo)?.id === id ? [repo.loose === null ? `HEAD -> ${repo.head}` : 'HEAD'] : [];
  const names = [...here, ...at(repo.tags).map((name) => `tag: ${name}`), ...at(repo.tracking).map((name) => `origin/${name}`), ...at(repo.branches).filter((name) => repo.loose !== null || name !== repo.head)];
  return names.length > 0 ? ` (${names.join(', ')})` : '';
}

/** One commit the way `git log` prints it. */
export function describe(repo: Repo, commit: Commit): readonly string[] {
  const both = commit.parents.length > 1 ? [`Merge: ${commit.parents.map(short).join(' ')}`] : [];
  return [`commit ${commit.id}${labelOf(repo, commit.id)}`, ...both, `Author: ${authorOf(commit)}`, `Date:   ${commit.written ?? commit.date} +0000`, '', ...commit.message.split('\n').map((line) => (line === '' ? '' : `    ${line}`))];
}
const before = (repo: Repo, { parents }: Commit): Files => commitById(repo, parents[0])?.files ?? {};

export const show: Runner = (repo, words) => {
  const [name = 'HEAD', extra] = words;
  if (name.startsWith('-') || extra !== undefined) return refuse(repo, 'show', [], NOT_HERE);
  if (!lastCommit(repo)) return beyond(repo, 'show', 'There are no saves to show yet.');
  const commit = resolve(repo, name);
  if (!commit && (name.includes(':') || get(lastCommit(repo)?.files ?? {}, name) !== undefined || get(repo.folder, name) !== undefined)) return beyond(repo, 'show', 'Real Git can show one file too, but here `git show` takes a commit.');
  if (!commit) return noCommit(repo, 'show', name);
  if (commit.parents.length > 1) {
    const mixed = Object.keys(commit.files).some((file) => commit.parents.every((id) => get(commitById(repo, id)?.files ?? {}, file) !== get(commit.files, file)));
    return mixed ? beyond(repo, 'show', 'That commit is a merge, and those are hard to read. Pick a normal one.') : look(repo, 'show', describe(repo, commit));
  }
  const [from, to] = [before(repo, commit), commit.files];
  return look(repo, 'show', [...describe(repo, commit), '', ...changes(from, to).flatMap(({ name: file }) => showDiff(file, get(from, file), get(to, file)))]);
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function clockOf({ date, written }: Commit): string {
  const [, month = '', day = '', time = '', year = ''] = (written ?? date).split(' ');
  return `${year}-${String(MONTHS.indexOf(month) + 1).padStart(2, '0')}-${day.padStart(2, '0')} ${time}`;
}

/** The commit each line of a file came from. */
function origins(repo: Repo, commit: Commit, file: string): readonly Commit[] {
  const text = get(commit.files, file) ?? '';
  const lines = diffLines('', text).map((): Commit | null => null);
  for (const id of commit.parents) {
    const parent = commitById(repo, id);
    const old = parent && get(parent.files, file);
    if (!parent || old === undefined) continue;
    const theirs = origins(repo, parent, file);
    let [mine, other] = [0, 0];
    for (const { sign } of diffLines(old, text)) {
      if (sign === ' ') lines[mine] ??= theirs[other] ?? null;
      if (sign !== '-') mine += 1;
      if (sign !== '+') other += 1;
    }
  }
  return lines.map((line) => line ?? commit);
}

export const blame: Runner = (repo, words) => {
  const [file, extra] = words;
  if (file === undefined) return beyond(repo, 'blame', 'Put a file name after `git blame`.');
  if (file.startsWith('-') || extra !== undefined) return refuse(repo, 'blame', [], NOT_HERE);
  if (hasStar(file)) return beyond(repo, 'blame', 'Look at one file at a time, and type its whole name.');
  const last = lastCommit(repo);
  if (!last || repo.merging) return beyond(repo, 'blame', repo.merging ? 'Finish the merge first.' : 'Nothing is saved yet.');
  const saved = get(last.files, file);
  if (saved === undefined && get(repo.staged, file) !== undefined) return beyond(repo, 'blame', `\`${file}\` isn't in a commit yet, so there is nobody to blame.`);
  if (saved === undefined) return refuse(repo, 'blame', [`fatal: no such path '${file}' in HEAD`], get(repo.folder, file) === undefined ? noFile(repo, file, 'git blame') : { say: `\`${file}\` was never saved, so there is nobody to blame.` });
  if (get(repo.folder, file) !== saved) return beyond(repo, 'blame', `\`${file}\` has changes that aren't saved yet. Save or undo them first.`);
  const from = origins(repo, last, file);
  const names = from.map((commit) => authorOf(commit).split(' <')[0] ?? '');
  const wide = Math.max(...names.map((name) => name.length));
  const deep = String(from.length).length;
  return look(repo, 'blame', diffLines('', saved).map(({ text }, i) => {
    const commit = from[i] ?? last;
    const id = commit.parents.length === 0 ? `^${short(commit.id)}` : commit.id.slice(0, 8);
    return `${id} (${(names[i] ?? '').padEnd(wide)} ${clockOf(commit)} +0000 ${String(i + 1).padStart(deep)}) ${text}`;
  }));
};

export const reflog: Runner = (repo, words) => {
  if (words.length > 0) return refuse(repo, 'reflog', [], NOT_HERE);
  if (repo.reflog.length === 0) return refuse(repo, 'reflog', [`fatal: your current branch '${repo.head}' does not have any commits yet`], { say: 'Nothing has happened here yet.' });
  return look(repo, 'reflog', repo.reflog.map(({ id, what }, i) => `${short(id)}${labelOf(repo, id)} HEAD@{${i}}: ${what}`));
};

// ---- Searching for the commit that broke something ----

/** Goes to a commit without being on any branch, or back to the branch. */
function goTo(repo: Repo, commit: Commit, loose: boolean): Repo | null {
  const move = moveTo(repo, commit.files);
  if (move.changed.length + move.fresh.length > 0) return null;
  const from = repo.loose ?? repo.head;
  const next: Repo = { ...repo, folder: move.folder, staged: move.staged, loose: loose ? commit.id : null };
  return noted(next, `checkout: moving from ${from} to ${loose ? commit.id : repo.head}`);
}

/** The commit in the middle, picked the way Git does it when all commits are in one row. */
function middle(count: number): number {
  for (let i = Math.min(2, count - 1); i < count; i += 1) if (Math.abs(2 * i - count) <= 1) return i;
  return 1;
}
function roughly(count: number): number {
  if (count < 3) return 0;
  const n = Math.floor(Math.log2(count));
  return 2 ** n < 3 * (count - 2 ** n) ? n : n - 1;
}
const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Goes on with the search, once there is a good and a bad commit. */
function search(repo: Repo): Result {
  const { bad = null, good = [] } = repo.bisect ?? {};
  if (bad === null || good.length === 0) return done(repo, 'bisect', [`status: waiting for ${bad === null && good.length === 0 ? 'both good and bad commits' : bad === null ? 'bad commit, 1 good commit known' : 'good commit(s), bad commit known'}`]);
  const known = new Set(good.flatMap((id) => [...historyOf(repo, id)]));
  const open = repo.commits.filter(({ id }) => historyOf(repo, bad).has(id) && !known.has(id));
  if (open.length === 0 || good.some((id) => !historyOf(repo, bad).has(id))) return beyond({ ...repo, bisect: null }, 'bisect', 'The broken commit has to be newer than the one that works. Start again.');
  if (open.some(({ parents }) => parents.length !== 1)) return beyond(repo, 'bisect', 'There is a merge in between, and we don\'t need that here.');
  if (open.length === 1) {
    const [found] = open as [Commit];
    return done({ ...repo, found: found.id }, 'bisect', [`${found.id} is the first bad commit`, ...describe(repo, found), '', ...stat(before(repo, found), found.files)]);
  }
  const count = middle(open.length);
  const next = open[count - 1] as Commit;
  const there = next.id === repo.loose ? repo : goTo(repo, next, true);
  if (!there) return beyond(repo, 'bisect', 'You have changes that would get lost. Save them first.');
  return done(there, 'bisect', [`Bisecting: ${plural(open.length - count - 1 < 0 ? 0 : open.length - count - 1, 'revision')} left to test after this (roughly ${plural(roughly(open.length), 'step')})`, `[${next.id}] ${titleOf(next)}`]);
}

export const bisect: Runner = (repo, words) => {
  const [verb, first, ...more] = words;
  if (verb === undefined) return beyond(repo, 'bisect', 'Put `start`, `good`, `bad` or `reset` after `git bisect`.');
  if (!['start', 'good', 'bad', 'reset'].includes(verb) || [first, ...more].some((word) => word?.startsWith('-'))) return refuse(repo, 'bisect', [], NOT_HERE);
  const last = lastCommit(repo);
  if (!last || repo.merging) return beyond(repo, 'bisect', repo.merging ? 'Finish the merge first.' : 'There is nothing to search yet.');
  if (verb === 'reset') {
    if (first !== undefined) return refuse(repo, 'bisect', [], NOT_HERE);
    if (!repo.bisect) return done(repo, 'bisect');
    const home = commitById(repo, repo.branches[repo.head]);
    if (repo.loose === null || !home) return done(noted({ ...repo, bisect: null }, `checkout: moving from ${repo.head} to ${repo.head}`), 'bisect', [...carried(repo), `Already on '${repo.head}'`, ...sinceGitHub(repo)]);
    const back = goTo({ ...repo, bisect: null }, home, false);
    return back ? done(back, 'bisect', [...carried(back), `Previous HEAD position was ${short(last.id)} ${titleOf(last)}`, `Switched to branch '${repo.head}'`, ...sinceGitHub(back)]) : beyond(repo, 'bisect', 'You have changes that would get lost. Save them first.');
  }
  if (verb === 'start') {
    if (repo.bisect) return beyond(repo, 'bisect', 'You are searching already. Say `good` or `bad`, or stop with `git bisect reset`.');
    const ids = [first, ...more].flatMap((name) => (name === undefined ? [] : [[name, resolve(repo, name)?.id] as const]));
    const missing = ids.find(([, id]) => id === undefined);
    if (missing) return noCommit(repo, 'bisect', missing[0], []);
    const [bad = null, ...good] = ids.flatMap(([, id]) => (id === undefined ? [] : [id]));
    return search({ ...repo, bisect: { bad, good }, found: null });
  }
  if (!repo.bisect) return refuse(repo, 'bisect', ['You need to start by "git bisect start"'], { say: 'Start the search first.', fix: 'git bisect start' });
  if (more.length > 0) return refuse(repo, 'bisect', [], NOT_HERE);
  const about = first === undefined ? last : resolve(repo, first);
  if (!about) return noCommit(repo, 'bisect', first ?? '', []);
  return search({ ...repo, bisect: verb === 'bad' ? { ...repo.bisect, bad: about.id } : { ...repo.bisect, good: [...repo.bisect.good, about.id] } });
};

// ---- The graph ----

/** The order `git log --graph` uses: no commit before the ones that build on it, and each line of work in one piece. */
function inLines(repo: Repo, ends: readonly string[]): readonly Commit[] {
  const kept = new Set(ends.flatMap((id) => [...historyOf(repo, id)]));
  const newest = repo.commits.filter(({ id }) => kept.has(id)).reverse();
  const waiting = new Map(newest.map(({ id }) => [id, newest.filter(({ parents }) => parents.includes(id)).length]));
  const open = newest.filter(({ id }) => waiting.get(id) === 0).reverse();
  const out: Commit[] = [];
  for (let next = open.pop(); next; next = open.pop()) {
    out.push(next);
    for (const id of next.parents) {
      const left = (waiting.get(id) ?? 1) - 1;
      waiting.set(id, left);
      const parent = commitById(repo, id);
      if (left === 0 && parent) open.push(parent);
    }
  }
  return out;
}

/** Draws at most two lines side by side. The game never needs more. */
export function graph(repo: Repo, all: boolean): Result {
  const last = lastCommit(repo);
  if (!last) return beyond(repo, 'graph', 'There are no saves to show yet.');
  if (all && repo.stash.length > 0) return beyond(repo, 'graph', 'Git would draw the work you put aside too. Try it without `--all`.');
  const ends = all ? [last.id, ...Object.values(repo.branches), ...Object.values(repo.tracking), ...Object.values(repo.tags)] : [last.id];
  const out: string[] = [];
  let lanes: string[] = [];
  for (const { id, parents, message } of inLines(repo, ends)) {
    if (!lanes.includes(id)) lanes = [...lanes, id];
    const at = lanes.indexOf(id);
    const text = `${short(id)}${labelOf(repo, id)} ${titleOf({ message })}`;
    const [first, second] = parents;
    if (lanes.length > 2 || (second !== undefined && lanes.length > 1) || (first === undefined && lanes.length > 1)) return beyond(repo, 'graph', 'These branches are too tangled to draw here.');
    if (first !== undefined && second !== undefined) {
      out.push(`*   ${text}`, '|\\  ');
      lanes = [first, second];
      continue;
    }
    out.push(`${lanes.map((_, i) => (i === at ? '*' : '|')).join(' ')} ${text}`);
    lanes = first === undefined ? [] : lanes.map((lane, i) => (i === at ? first : lane));
    if (lanes.length === 2 && lanes[0] === lanes[1]) {
      out.push('|/  ');
      lanes = lanes.slice(0, 1);
    }
  }
  return look(repo, 'graph', out);
}
