import type { Online } from '../github/site';

// What the pretend Git remembers. Everything is plain data, so it can be saved and compared.

/** File name to content. */
export type Files = Readonly<Record<string, string>>;

export interface Commit {
  readonly id: string;
  readonly parents: readonly string[];
  readonly message: string;
  /** Every file as it was in this commit. */
  readonly files: Files;
  /** When it was made. The commits in a repository are in this order. */
  readonly date: string;
  /** When it was first written, if it was made again later: amended, copied or rebased. */
  readonly written?: string;
  /** The branch it was made on. Real Git doesn't keep this. The picture uses it, and so do some goals. */
  readonly branch: string;
  /** Set when a coworker made it. */
  readonly by?: string;
}

/** A merge that stopped because both branches changed the same line. */
export interface Merging {
  /** The commit being merged in, and the name it was given. */
  readonly other: string;
  readonly name: string;
  /** Both whole versions of every file that clashed. */
  readonly files: Readonly<Record<string, { readonly base?: string; readonly ours: string; readonly theirs: string }>>;
  /** Files Git still waits for. `git add` settles them. */
  readonly open: readonly string[];
}

/** Unsaved work that `git stash` put aside. */
export interface Stash {
  readonly id: string;
  /** What Git calls it, like `WIP on main: 1a2b3c4 Add page`. */
  readonly title: string;
  /** The files it started from, as they were in the folder, and as they were staged. */
  readonly base: Files;
  readonly folder: Files;
  readonly staged: Files;
}
/** Where you were at some point, and the command that brought you there. */
export interface Trace {
  readonly id: string;
  readonly what: string;
}

export interface Repo {
  /** False until `git init`. */
  readonly started: boolean;
  /** The files on the computer. */
  readonly folder: Files;
  /** Every file as the next commit would save it. */
  readonly staged: Files;
  /** Oldest first. */
  readonly commits: readonly Commit[];
  /** Branch name to commit id. A branch without commits isn't listed. */
  readonly branches: Readonly<Record<string, string>>;
  /** The branch you are on. */
  readonly head: string;
  readonly merging: Merging | null;
  readonly tags: Readonly<Record<string, string>>;
  /** Newest first, like the two lists below. */
  readonly stash: readonly Stash[];
  readonly reflog: readonly Trace[];
  /** The list `git rebase -i` opened in the editor: the commits to go through, oldest first, and the one below them. */
  readonly list: { readonly onto: string; /** The way it was typed. */ readonly name: string; readonly commits: readonly string[] } | null;
  /** A search for the commit that broke something. */
  readonly bisect: { readonly bad: string | null; readonly good: readonly string[] } | null;
  /** The commit you're looking at during a search. You are on no branch then, and `head` is the one to go back to. */
  readonly loose: string | null;
  /** The commit the last search ended at. Real Git only says so. Some goals look at it. */
  readonly found: string | null;
  /** The address called `origin`, once this folder is connected. */
  readonly origin: string | null;
  /** Where each branch on GitHub was, the last time Git looked. Git calls them `origin/main` and so on. */
  readonly tracking: Readonly<Record<string, string>>;
  /** The branches that know their partner on GitHub, so `git push` and `git pull` need no names. */
  readonly upstream: readonly string[];
  /** Everything on the practice GitHub. It's here so that one value holds the whole world of a task. */
  readonly online: Online;
}

export const emptyFolder: Repo = { started: false, folder: {}, staged: {}, commits: [], branches: {}, head: 'main', merging: null, tags: {}, stash: [], reflog: [], list: null, bisect: null, loose: null, found: null, origin: null, tracking: {}, upstream: [], online: {} };

export const get = (files: Files, name: string): string | undefined => (Object.hasOwn(files, name) ? files[name] : undefined);

export function put(files: Files, name: string, content: string | undefined): Files {
  const rest = Object.entries(files).filter(([key]) => key !== name);
  const next: [string, string][] = content === undefined ? rest : [...rest, [name, content]];
  return Object.fromEntries(next.sort(([a], [b]) => (a < b ? -1 : 1)));
}

export const commitById = (repo: Pick<Repo, 'commits'>, id: string | undefined): Commit | undefined => repo.commits.find((commit) => commit.id === id);
/** The newest commit of a branch. */
export const tipOf = (repo: Repo, branch: string): Commit | undefined => (Object.hasOwn(repo.branches, branch) ? commitById(repo, repo.branches[branch]) : undefined);
/** The commit you're on. */
export const lastCommit = (repo: Repo): Commit | undefined => (repo.loose === null ? tipOf(repo, repo.head) : commitById(repo, repo.loose));
/** The first line of a message. */
export const titleOf = ({ message }: Pick<Commit, 'message'>): string => message.split('\n')[0] ?? '';
/** Writes down where you are now, for `git reflog`. */
export const noted = (repo: Repo, what: string): Repo => {
  const id = lastCommit(repo)?.id;
  return id === undefined ? repo : { ...repo, reflog: [{ id, what }, ...repo.reflog] };
};

/** The ids of a commit and everything before it. */
export function historyOf(repo: Pick<Repo, 'commits'>, id: string | undefined): ReadonlySet<string> {
  const found = new Set<string>();
  const open = id === undefined ? [] : [id];
  for (let next = open.pop(); next !== undefined; next = open.pop()) {
    if (found.has(next)) continue;
    found.add(next);
    open.push(...(commitById(repo, next)?.parents ?? []));
  }
  return found;
}

/** The commits that something still points to. The others are lost, and only `git reflog` remembers them. */
export function reachable(repo: Repo): readonly Commit[] {
  const ends = [...Object.values(repo.branches), ...Object.values(repo.tags), ...Object.values(repo.tracking), ...(repo.loose === null ? [] : [repo.loose])];
  return inUse(repo.commits, ends);
}
/** The commits some others lead back to, with those. */
export function inUse(commits: readonly Commit[], ends: readonly string[]): readonly Commit[] {
  const kept = new Set(ends.flatMap((id) => [...historyOf({ commits }, id)]));
  return commits.filter(({ id }) => kept.has(id));
}

/** Finds a commit by its id, a branch, a tag, or a way back like `HEAD~1`. */
export function resolve(repo: Repo, name: string): Commit | undefined {
  const [, start = '', back = ''] = /^(.*?)((?:~\d*|\^)*)$/.exec(name) ?? [];
  let found = named(repo, start);
  const steps = [...back.matchAll(/~(\d*)|\^/g)].reduce((sum, [all, count]) => sum + (all === '^' || count === '' ? 1 : Number(count)), 0);
  for (let i = 0; i < steps && found; i += 1) found = commitById(repo, found.parents[0]);
  return found;
}
function named(repo: Repo, name: string): Commit | undefined {
  if (name === 'HEAD' || name === '@') return lastCommit(repo);
  const past = /^HEAD@\{(\d+)\}$/.exec(name);
  if (past) return commitById(repo, repo.reflog[Number(past[1])]?.id);
  if (Object.hasOwn(repo.tags, name)) return commitById(repo, repo.tags[name]);
  if (Object.hasOwn(repo.branches, name)) return tipOf(repo, name);
  if (name.startsWith('origin/') && Object.hasOwn(repo.tracking, name.slice(7))) return commitById(repo, repo.tracking[name.slice(7)]);
  if (!/^[0-9a-f]{4,40}$/.test(name)) return undefined;
  const fitting = repo.commits.filter(({ id }) => id.startsWith(name));
  return fitting.length === 1 ? fitting[0] : undefined;
}

/** The files in the newest commit of the branch you are on. */
export const savedFiles = (repo: Repo): Files => lastCommit(repo)?.files ?? {};

export type ChangeKind = 'new' | 'changed' | 'deleted';
export interface Change {
  readonly name: string;
  readonly kind: ChangeKind;
}

export function changes(before: Files, after: Files): readonly Change[] {
  const names = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();
  return names.flatMap((name): Change[] => {
    const [old, now] = [get(before, name), get(after, name)];
    if (old === now) return [];
    return [{ name, kind: old === undefined ? 'new' : now === undefined ? 'deleted' : 'changed' }];
  });
}

/** What the next commit would save. */
export const stagedChanges = (repo: Repo): readonly Change[] => (repo.started ? changes(savedFiles(repo), repo.staged).filter(({ name }) => !isOpen(repo, name)) : []);
/** What changed in the folder and isn't staged. */
export const folderChanges = (repo: Repo): readonly Change[] => (repo.started ? changes(repo.staged, repo.folder).filter(({ name }) => !isOpen(repo, name)) : []);
/** True while a clash in this file isn't settled. */
export const isOpen = (repo: Repo, name: string): boolean => repo.merging?.open.includes(name) ?? false;

/** Writes files into the folder, the way an editor would. */
export const write = (repo: Repo, files: Files): Repo => ({ ...repo, folder: Object.entries(files).reduce((all, [name, content]) => put(all, name, content), repo.folder) });
