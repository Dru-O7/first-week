import { folderChanges, lastCommit, run, savedFiles, stagedChanges } from './git/index';
import type { Repo } from './git/index';
import type { Task } from './tasks';

// Works out the shortest way to a task's goal from wherever the player is. That's how the game knows whether a
// command helped, and how hints stay right after a detour.

const LONGEST = 7;

function choices(task: Task, repo: Repo): readonly string[] {
  if (!repo.started) return ['git init'];
  const loose = folderChanges(repo);
  return [
    ...task.solution,
    ...loose.map(({ name }) => `git add ${name}`),
    ...(lastCommit(repo) ? stagedChanges(repo).map(({ name }) => `git restore --staged ${name}`) : []),
    ...loose.filter(({ kind }) => kind !== 'new').map(({ name }) => `git restore ${name}`),
    `git commit -m "${task.note ?? 'Save my work'}"`,
  ];
}

const keyOf = (repo: Repo): string => JSON.stringify([repo.started, repo.folder, repo.staged, savedFiles(repo), repo.head]);

/** The commands still needed, or null when the goal is out of reach. */
export function wayTo(task: Task, from: Repo): readonly string[] | null {
  if (task.look) return task.solution;
  if (task.done(from, null)) return [];
  const seen = new Set([keyOf(from)]);
  let edge: readonly { repo: Repo; path: readonly string[] }[] = [{ repo: from, path: [] }];
  for (let depth = 0; depth < LONGEST; depth += 1) {
    const next: { repo: Repo; path: readonly string[] }[] = [];
    for (const { repo, path } of edge) {
      for (const line of choices(task, repo)) {
        const after = run(repo, line);
        const key = keyOf(after.repo);
        if (after.kind !== 'done' || seen.has(key)) continue;
        if (task.done(after.repo, after.command)) return [...path, line];
        seen.add(key);
        next.push({ repo: after.repo, path: [...path, line] });
      }
    }
    edge = next;
  }
  return null;
}
