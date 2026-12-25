import { count, diffLines } from './diff';
import { changes, get, lastCommit, noted, savedFiles, titleOf } from './repo';
import type { Commit, Files, Repo } from './repo';

/** A made-up id that looks like Git's: the same commit always gets the same one. */
export function idFor(text: string): string {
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

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

export function total(before: Files, after: Files): string {
  const { files, added, removed } = count(before, after);
  const parts = [`${plural(files, 'file')} changed`];
  if (added > 0 || removed === 0) parts.push(`${plural(added, 'insertion')}(+)`);
  if (removed > 0) parts.push(`${plural(removed, 'deletion')}(-)`);
  return ` ${parts.join(', ')}`;
}

export const modes = (before: Files, after: Files): readonly string[] =>
  changes(before, after).flatMap(({ name, kind }) => (kind === 'changed' ? [] : [` ${kind === 'new' ? 'create' : 'delete'} mode 100644 ${name}`]));

/** The list of files with plus and minus signs that a merge prints. */
export function stat(before: Files, after: Files): readonly string[] {
  const rows = changes(before, after).map(({ name }) => {
    const lines = diffLines(get(before, name) ?? '', get(after, name) ?? '');
    return { name, plus: lines.filter(({ sign }) => sign === '+').length, minus: lines.filter(({ sign }) => sign === '-').length };
  });
  if (rows.length === 0) return [];
  const wide = Math.max(...rows.map(({ name }) => name.length));
  const deep = Math.max(...rows.map(({ plus, minus }) => String(plus + minus).length));
  return [...rows.map(({ name, plus, minus }) => ` ${name.padEnd(wide)} | ${String(plus + minus).padStart(deep)} ${'+'.repeat(plus)}${'-'.repeat(minus)}`), total(before, after), ...modes(before, after)];
}

/** How many commits there are, here and on GitHub. Each new one is later than all of them. */
export const clock = (repo: Repo): number => new Set([repo, ...Object.values(repo.online)].flatMap(({ commits }) => commits.map(({ id }) => id))).size;

export const commitOf = (parts: Omit<Commit, 'id' | 'date'>, number: number): Commit => ({ id: idFor(JSON.stringify([parts.parents, parts.message, parts.files, number])), date: dateOf(number), ...parts });

/** Makes a commit of what's staged and moves the branch to it. */
export function save(repo: Repo, message: string, extraParent?: string, what?: string): { repo: Repo; output: readonly string[] } {
  const parent = lastCommit(repo);
  const parents = [...(parent ? [parent.id] : []), ...(extraParent === undefined ? [] : [extraParent])];
  const commit = commitOf({ parents, message, files: repo.staged, branch: repo.head }, clock(repo));
  const title = `[${repo.head}${parent ? '' : ' (root-commit)'} ${commit.id.slice(0, 7)}] ${message}`;
  const before = savedFiles(repo);
  const made: Repo = { ...repo, commits: [...repo.commits, commit], branches: { ...repo.branches, [repo.head]: commit.id }, merging: null };
  return {
    repo: noted(made, what ?? `commit${extraParent === undefined ? (parent ? '' : ' (initial)') : ' (merge)'}: ${message}`),
    output: extraParent === undefined ? [title, total(before, repo.staged), ...modes(before, repo.staged)] : [title],
  };
}

/** Coworkers are called by their name, and the player is "You". */
export function authorOf({ by }: Pick<Commit, 'by'>): string {
  const name = by ?? 'you';
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} <${name}@example.com>`;
}

/** Makes an older commit again with other files or another parent. Who wrote it, and when, stays the same. */
export function again(repo: Repo, old: Commit, parts: Pick<Commit, 'parents' | 'files'> & { readonly message?: string }): Commit {
  const { date, written, by } = old;
  return commitOf({ message: old.message, ...parts, branch: repo.head, written: written ?? date, ...(by === undefined ? {} : { by }) }, clock(repo));
}

/** What Git prints after making a commit from another one. */
export function madeAgain(repo: Repo, commit: Commit, before: Files): readonly string[] {
  const author = commit.by === undefined ? [] : [` Author: ${authorOf(commit)}`];
  const same = changes(before, commit.files).length === 0;
  return [`[${repo.head} ${commit.id.slice(0, 7)}] ${titleOf(commit)}`, ...author, ` Date: ${commit.written ?? commit.date} +0000`, ...(same ? [] : [total(before, commit.files), ...modes(before, commit.files)])];
}
