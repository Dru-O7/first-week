import { isConflictMarker } from './graph';
import { conflictsOf, withFiles } from './trees';
import type { Conflict, FileVersion, Path, Repo, Rerere } from './types';

// rerere: "reuse recorded resolution". Git remembers how a conflict was solved by its two lines, whatever
// file they were in, and solves the same conflict by itself the next time.

export const NO_MEMORY: Rerere = { open: new Map(), known: new Map() };

const keyOf = ({ ours, theirs }: Conflict): string | null => (ours && theirs ? [ours.line, theirs.line].sort().join('\n') : null);

export interface Recalled {
  readonly repo: Repo;
  readonly output: readonly string[];
}

/** Solves the conflicts Git has seen before, and notes the new ones. */
export function recall(repo: Repo): Recalled {
  if (!repo.rerere || !repo.inProgress) return { repo, output: [] };
  const solved: [Path, FileVersion][] = [];
  const open = new Map(repo.rerere.open);
  for (const [path, conflict] of conflictsOf(repo)) {
    const key = keyOf(conflict);
    const kept = key === null ? undefined : repo.rerere.known.get(key);
    if (kept) solved.push([path, [conflict.ours, conflict.theirs].find((side) => side?.line === kept.line) ?? kept]);
    else if (key !== null) open.set(path, key);
  }
  const done = new Set(solved.map(([path]) => path));
  const conflicts = new Map([...repo.inProgress.conflicts].filter(([path]) => !done.has(path)));
  const over = repo.inProgress.kind === 'stash' && conflicts.size === 0;
  const next: Repo = {
    ...repo,
    index: withFiles(repo.index, solved),
    workingTree: withFiles(repo.workingTree, solved),
    inProgress: over ? null : { ...repo.inProgress, conflicts },
    rerere: { ...repo.rerere, open },
  };
  return { repo: next, output: solved.map(([path]) => `Staged '${path}' using previous resolution.`) };
}

/** Remembers how the open conflicts were solved. Git does this when you commit. */
export function record(repo: Repo): Recalled {
  if (!repo.rerere || repo.rerere.open.size === 0) return { repo, output: [] };
  const open = new Map(repo.rerere.open);
  const known = new Map(repo.rerere.known);
  const output: string[] = [];
  for (const [path, key] of repo.rerere.open) {
    const file = repo.workingTree.get(path);
    if (!file || isConflictMarker(file)) continue;
    known.set(key, file);
    open.delete(path);
    output.push(`Recorded resolution for '${path}'.`);
  }
  return { repo: { ...repo, rerere: { open, known } }, output };
}
