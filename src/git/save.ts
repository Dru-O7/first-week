import { count, diffLines } from './diff';
import { changes, get, lastCommit, savedFiles } from './repo';
import type { Commit, Files, Repo } from './repo';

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

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

function total(before: Files, after: Files): string {
  const { files, added, removed } = count(before, after);
  const parts = [`${plural(files, 'file')} changed`];
  if (added > 0 || removed === 0) parts.push(`${plural(added, 'insertion')}(+)`);
  if (removed > 0) parts.push(`${plural(removed, 'deletion')}(-)`);
  return ` ${parts.join(', ')}`;
}

const modes = (before: Files, after: Files): readonly string[] =>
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
export function save(repo: Repo, message: string, extraParent?: string): { repo: Repo; output: readonly string[] } {
  const parent = lastCommit(repo);
  const parents = [...(parent ? [parent.id] : []), ...(extraParent === undefined ? [] : [extraParent])];
  const commit = commitOf({ parents, message, files: repo.staged, branch: repo.head }, clock(repo));
  const title = `[${repo.head}${parent ? '' : ' (root-commit)'} ${commit.id.slice(0, 7)}] ${message}`;
  const before = savedFiles(repo);
  return {
    repo: { ...repo, commits: [...repo.commits, commit], branches: { ...repo.branches, [repo.head]: commit.id }, merging: null },
    output: extraParent === undefined ? [title, total(before, repo.staged), ...modes(before, repo.staged)] : [title],
  };
}
