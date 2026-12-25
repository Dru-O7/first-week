import { ancestors } from './graph';
import { commitById, headId } from './repo';
import type { CommitId, Repo } from './types';

const MOVE = 'checkout: moving from ';

/** The branch or commit HEAD was on before the last switch, which Git writes as `-` or `@{-1}`. */
export function previousPlace(repo: Repo): string | null {
  const entry = repo.reflog.find(({ action }) => action.startsWith(MOVE));
  return entry?.action.slice(MOVE.length).split(' to ')[0] ?? null;
}

/** Commits a teammate pushed that nobody has fetched yet. This repository doesn't have them. */
export function unfetched(repo: Repo): ReadonlySet<CommitId> {
  const news = [...(repo.origin ?? [])].filter(([name, at]) => repo.tracking.get(name) !== at).map(([, at]) => at);
  if (news.length === 0) return new Set();
  const { branches, tracking, tags, reflog, stash } = repo;
  const known = ancestors(repo, headId(repo), ...branches.values(), ...tracking.values(), ...tags.values(), ...reflog.map(({ commit }) => commit), ...stash.map(({ base }) => base));
  return new Set([...ancestors(repo, ...news)].filter((id) => !known.has(id)));
}

function byShortId(repo: Repo, name: string): CommitId | null {
  if (!/^[0-9a-f]{4,40}$/i.test(name)) return null;
  const hidden = unfetched(repo);
  const found = [...repo.commits.keys()].filter((id) => id.startsWith(name.toLowerCase()) && !hidden.has(id));
  return found.length === 1 ? (found[0] ?? null) : null;
}

function baseRevision(repo: Repo, name: string): CommitId | null {
  if (name === 'HEAD' || name === '@') return headId(repo);
  const remote = name.startsWith('origin/') ? repo.tracking.get(name.slice('origin/'.length)) : undefined;
  return repo.tags.get(name) ?? repo.branches.get(name) ?? remote ?? byShortId(repo, name);
}

function fromReflog(repo: Repo, name: string, inside: string): CommitId | null {
  if (inside === '-1' && name === '') {
    const place = previousPlace(repo);
    return place === null ? null : baseRevision(repo, place);
  }
  if ((name !== 'HEAD' && name !== '' && name !== '@') || !/^\d{1,4}$/.test(inside)) return null;
  return repo.reflog[Number(inside)]?.commit ?? null;
}

function parentOf(repo: Repo, id: CommitId, which: number): CommitId | null {
  return which === 0 ? id : (commitById(repo, id).parents[which - 1] ?? null);
}

function goBack(repo: Repo, id: CommitId, steps: number): CommitId | null {
  let at: CommitId | null = id;
  for (let i = 0; i < steps && at !== null; i += 1) at = parentOf(repo, at, 1);
  return at;
}

/** Finds the commit meant by `HEAD`, `HEAD~2`, `HEAD^`, `HEAD@{1}`, a branch, a tag or a short id. */
export function resolveRevision(repo: Repo, text: string): CommitId | null {
  const parts = /^([^~^]*?)(?:@\{(-?\d+)\})?((?:[~^]\d{0,4})*)$/.exec(text);
  if (!parts) return null;
  const [, name = '', inside, steps = ''] = parts;
  let id = inside === undefined ? baseRevision(repo, name) : fromReflog(repo, name, inside);
  for (const [, mark, digits] of steps.matchAll(/([~^])(\d*)/g)) {
    if (id === null) return null;
    const count = digits ? Number(digits) : 1;
    id = mark === '~' ? goBack(repo, id, count) : parentOf(repo, id, count);
  }
  return id;
}

const FORBIDDEN = /[\s~^:?*[\\\p{Cc}]|\.\.|@\{|\/\/|\/\.|\.lock(\/|$)/u;

/** The rules of `git check-ref-format --branch`. */
export function isValidBranchName(name: string): boolean {
  if (name === '' || name === '@' || name === 'HEAD' || FORBIDDEN.test(name)) return false;
  return !/^[-./]/.test(name) && !/[./]$/.test(name);
}

/** `a` and `a/b` can't both be branches, because Git stores them as a file and a folder. */
export function clashingBranch(repo: Repo, name: string): string | null {
  return [...repo.branches.keys()].find((other) => other.startsWith(`${name}/`) || name.startsWith(`${other}/`)) ?? null;
}
