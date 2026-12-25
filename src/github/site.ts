import { changes, get, historyOf, put } from '../git/repo';
import type { Commit, Files, Repo } from '../git/repo';
import { clock, commitOf } from '../git/save';

// The practice GitHub: repositories, issues and pull requests as plain data, and what a click does to them.

export type Person = 'you' | 'maya' | 'leo' | 'priya' | 'sam';

export interface Issue {
  readonly number: number;
  readonly title: string;
  readonly body: string;
  readonly by: Person;
  readonly open: boolean;
}
export interface Pull {
  readonly number: number;
  readonly title: string;
  readonly body: string;
  readonly by: Person;
  /** The branch that should go into `main`. New commits on it show up in the pull request by themselves. */
  readonly branch: string;
  readonly review: { readonly by: Person; readonly text: string } | null;
  /** Set once it's merged: the two commits it was made of. */
  readonly merged: { readonly base: string; readonly head: string } | null;
}
/** One repository on the practice GitHub. */
export interface Site {
  readonly name: string;
  readonly commits: readonly Commit[];
  readonly branches: Readonly<Record<string, string>>;
  readonly issues: readonly Issue[];
  readonly pulls: readonly Pull[];
}
/** Every repository by its address. */
export type Online = Readonly<Record<string, Site>>;

/** Something done on the page. */
export type Act =
  | { readonly act: 'new-repo'; readonly name: string }
  | { readonly act: 'open-issue'; readonly url: string; readonly title: string; readonly body?: string; readonly by?: Person }
  | { readonly act: 'open-pull'; readonly url: string; readonly branch: string; readonly title: string; readonly body?: string; readonly by?: Person }
  | { readonly act: 'merge-pull'; readonly url: string; readonly number: number };
/** Something a coworker does while a task is being set up. */
export type Team =
  | { readonly act: 'commit'; readonly url: string; readonly by: Person; readonly message: string; readonly files: Files }
  | { readonly act: 'review'; readonly url: string; readonly number: number; readonly by: Person; readonly text: string };

export const isAct = (step: unknown): step is Act | Team => typeof step === 'object' && step !== null && 'act' in step;

/** A made-up address that can't belong to anyone. */
export const urlOf = (name: string): string => `https://github.example/team/${name}.git`;
/** GitHub turns spaces and other signs into dashes. */
export const repoName = (typed: string): string => typed.trim().replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '');

const tidy = (url: string): string => url.trim().replace(/\/+$/, '').replace(/\.git$/, '');
/** Finds a repository by its address, with or without `.git` at the end. */
export const siteAt = (online: Online, url: string | null): readonly [string, Site] | undefined => (url === null ? undefined : Object.entries(online).find(([key]) => tidy(key) === tidy(url)));

const find = (commits: readonly Commit[], id: string | undefined): Commit | undefined => commits.find((commit) => commit.id === id);
export const tip = (site: Site, branch: string): Commit | undefined => (Object.hasOwn(site.branches, branch) ? find(site.commits, site.branches[branch]) : undefined);
/** Issues and pull requests share one row of numbers. */
const nextNumber = (site: Site): number => site.issues.length + site.pulls.length + 1;

/** The commits a branch has and `main` doesn't, oldest first, and the files on both sides. */
export function compare(site: Site, base: string | undefined, head: string | undefined): { readonly commits: readonly Commit[]; readonly from: Files; readonly to: Files } {
  const [mains, theirs] = [historyOf(site, base), historyOf(site, head)];
  const shared = site.commits.filter(({ id }) => mains.has(id) && theirs.has(id)).at(-1);
  return { commits: site.commits.filter(({ id }) => theirs.has(id) && !mains.has(id)), from: shared?.files ?? {}, to: find(site.commits, head)?.files ?? {} };
}
export const comparePull = (site: Site, pull: Pull): ReturnType<typeof compare> => compare(site, pull.merged?.base ?? site.branches['main'], pull.merged?.head ?? site.branches[pull.branch]);

/** Branches with work that isn't in `main` and has no pull request yet. */
export const waiting = (site: Site): readonly string[] =>
  Object.keys(site.branches).filter((branch) => branch !== 'main' && !site.pulls.some((pull) => pull.branch === branch && !pull.merged) && compare(site, site.branches['main'], site.branches[branch]).commits.length > 0);

/** The newest commit that changed a file, as the file list shows it. */
export function lastTouch(site: Site, branch: string, name: string): Commit | undefined {
  const history = historyOf(site, site.branches[branch]);
  const now = get(tip(site, branch)?.files ?? {}, name);
  const parentHas = (commit: Commit): boolean => commit.parents.some((id) => get(find(site.commits, id)?.files ?? {}, name) === now);
  return site.commits.filter(({ id, files }) => history.has(id) && get(files, name) === now).findLast((commit) => !parentHas(commit));
}

/** The files `main` would have after a merge, or null when both sides changed the same file. */
export function merged(site: Site, pull: Pull): Files | null {
  const { from, to } = comparePull(site, pull);
  const main = tip(site, 'main')?.files ?? {};
  const changed = changes(from, to).map(({ name }) => name);
  if (changed.some((name) => get(main, name) !== get(from, name) && get(main, name) !== get(to, name))) return null;
  return changed.reduce((all, name) => put(all, name, get(to, name)), main);
}

/** The issues a pull request closes, from words like "Fixes #1". */
const closedBy = (texts: readonly string[]): readonly number[] => texts.flatMap((text) => [...text.matchAll(/\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):?\s+#(\d+)\b/gi)].map((match) => Number(match[1])));

/** The issues that will be closed when this pull request is merged. */
export const closes = (site: Site, pull: Pull): readonly number[] => closedBy([pull.body, ...comparePull(site, pull).commits.map(({ message }) => message)]);

const swap = <T extends { readonly number: number }>(list: readonly T[], number: number, change: Partial<T>): readonly T[] => list.map((one) => (one.number === number ? { ...one, ...change } : one));

/** What a click does. The same repository comes back when it can't be done. */
export function perform(repo: Repo, step: Act | Team): Repo {
  const { online } = repo;
  if (step.act === 'new-repo') {
    const name = repoName(step.name);
    if (name === '' || siteAt(online, urlOf(name))) return repo;
    return { ...repo, online: { ...online, [urlOf(name)]: { name, commits: [], branches: {}, issues: [], pulls: [] } } };
  }
  const site = siteAt(online, step.url)?.[1];
  if (!site) return repo;
  const change = (next: Partial<Site>): Repo => ({ ...repo, online: { ...online, [step.url]: { ...site, ...next } } });
  const main = tip(site, 'main');
  switch (step.act) {
    case 'open-issue':
      if (step.title.trim() === '') return repo;
      return change({ issues: [...site.issues, { number: nextNumber(site), title: step.title.trim(), body: step.body?.trim() ?? '', by: step.by ?? 'you', open: true }] });
    case 'open-pull':
      if (step.title.trim() === '' || !waiting(site).includes(step.branch)) return repo;
      return change({ pulls: [...site.pulls, { number: nextNumber(site), title: step.title.trim(), body: step.body?.trim() ?? '', by: step.by ?? 'you', branch: step.branch, review: null, merged: null }] });
    case 'review':
      return change({ pulls: swap(site.pulls, step.number, { review: { by: step.by, text: step.text } }) });
    case 'commit': {
      const files = Object.entries(step.files).reduce((all, [name, content]) => put(all, name, content), main?.files ?? {});
      const commit = commitOf({ parents: main ? [main.id] : [], message: step.message, files, branch: 'main', by: step.by }, clock(repo));
      return change({ commits: [...site.commits, commit], branches: { ...site.branches, main: commit.id } });
    }
    case 'merge-pull': {
      const pull = site.pulls.find(({ number }) => number === step.number);
      const head = pull && tip(site, pull.branch);
      const files = pull && merged(site, pull);
      if (!pull || pull.merged || !head || !main || !files) return repo;
      const commit = commitOf({ parents: [main.id, head.id], message: `Merge pull request #${pull.number} from team/${pull.branch}`, files, branch: 'main' }, clock(repo));
      const closed = closes(site, pull);
      return change({
        commits: [...site.commits, commit],
        branches: { ...site.branches, main: commit.id },
        pulls: swap(site.pulls, pull.number, { merged: { base: main.id, head: head.id } }),
        issues: site.issues.map((issue) => (closed.includes(issue.number) ? { ...issue, open: false } : issue)),
      });
    }
  }
}
