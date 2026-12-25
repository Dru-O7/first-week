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
}

export const emptyFolder: Repo = { started: false, folder: {}, staged: {}, commits: [], branches: {}, head: 'main' };

export const get = (files: Files, name: string): string | undefined => (Object.hasOwn(files, name) ? files[name] : undefined);

export function put(files: Files, name: string, content: string | undefined): Files {
  const rest = Object.entries(files).filter(([key]) => key !== name);
  const next: [string, string][] = content === undefined ? rest : [...rest, [name, content]];
  return Object.fromEntries(next.sort(([a], [b]) => (a < b ? -1 : 1)));
}

export const lastCommit = (repo: Repo): Commit | undefined => repo.commits.find(({ id }) => id === repo.branches[repo.head]);

/** The files in the newest commit of the branch you are on. */
export const savedFiles = (repo: Repo): Files => lastCommit(repo)?.files ?? {};

export type ChangeKind = 'new' | 'changed' | 'deleted';
export interface Change {
  readonly name: string;
  readonly kind: ChangeKind;
}

function changes(before: Files, after: Files): readonly Change[] {
  const names = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();
  return names.flatMap((name): Change[] => {
    const [old, now] = [get(before, name), get(after, name)];
    if (old === now) return [];
    return [{ name, kind: old === undefined ? 'new' : now === undefined ? 'deleted' : 'changed' }];
  });
}

/** What the next commit would save. */
export const stagedChanges = (repo: Repo): readonly Change[] => (repo.started ? changes(savedFiles(repo), repo.staged) : []);
/** What changed in the folder and isn't staged. */
export const folderChanges = (repo: Repo): readonly Change[] => (repo.started ? changes(repo.staged, repo.folder) : []);

/** Writes files into the folder, the way an editor would. */
export const write = (repo: Repo, files: Files): Repo => ({ ...repo, folder: Object.entries(files).reduce((all, [name, content]) => put(all, name, content), repo.folder) });
