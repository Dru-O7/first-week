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
  readonly date: string;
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
  /** The address called `origin`, once this folder is connected. */
  readonly origin: string | null;
  /** Where each branch on GitHub was, the last time Git looked. Git calls them `origin/main` and so on. */
  readonly tracking: Readonly<Record<string, string>>;
  /** The branches that know their partner on GitHub, so `git push` and `git pull` need no names. */
  readonly upstream: readonly string[];
  /** Everything on the practice GitHub. It's here so that one value holds the whole world of a task. */
  readonly online: Online;
}

export const emptyFolder: Repo = { started: false, folder: {}, staged: {}, commits: [], branches: {}, head: 'main', merging: null, origin: null, tracking: {}, upstream: [], online: {} };

export const get = (files: Files, name: string): string | undefined => (Object.hasOwn(files, name) ? files[name] : undefined);

export function put(files: Files, name: string, content: string | undefined): Files {
  const rest = Object.entries(files).filter(([key]) => key !== name);
  const next: [string, string][] = content === undefined ? rest : [...rest, [name, content]];
  return Object.fromEntries(next.sort(([a], [b]) => (a < b ? -1 : 1)));
}

const commitById = (repo: Pick<Repo, 'commits'>, id: string | undefined): Commit | undefined => repo.commits.find((commit) => commit.id === id);
/** The newest commit of a branch. */
export const tipOf = (repo: Repo, branch: string): Commit | undefined => (Object.hasOwn(repo.branches, branch) ? commitById(repo, repo.branches[branch]) : undefined);
export const lastCommit = (repo: Repo): Commit | undefined => tipOf(repo, repo.head);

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
