import { folderChanges, lastCommit, run, stagedChanges, write } from './git/index';
import type { Repo, Result } from './git/index';
import { isAct, perform, siteAt, waiting } from './github/site';
import type { Keep, Step, Task } from './tasks';

// Works out the shortest way to a task's goal from wherever the player is. That's how the game knows whether a
// command helped, and how hints stay right after a detour.

const LONGEST = 7;
const SPARE = 2;

/** Keeps one side of a line that clashed, the way an editor would. */
export function keepLine(repo: Repo, { file, keep }: Keep): Repo {
  const sides = repo.merging?.files[file];
  return sides ? write(repo, { [file]: sides[keep] }) : repo;
}

export function take(repo: Repo, step: Step): Pick<Result, 'repo' | 'kind' | 'command'> {
  if (typeof step === 'string') return run(repo, step);
  const next = isAct(step) ? perform(repo, step) : keepLine(repo, step);
  return { repo: next, kind: next === repo ? 'refused' : 'done', command: null };
}

/** What can be done with GitHub from here. */
function onlineChoices(task: Task, repo: Repo): readonly Step[] {
  const urls = Object.keys(repo.online);
  if (urls.length === 0) return [];
  const [url, site] = siteAt(repo.online, repo.origin) ?? [];
  if (url === undefined || site === undefined) return repo.origin === null ? urls.map((one) => `git remote add origin ${one}`) : [];
  const ask = task.solution.find((step) => typeof step === 'object' && isAct(step) && step.act === 'open-pull');
  return [
    `git push -u origin ${repo.head}`,
    'git pull',
    ...(typeof ask === 'object' && isAct(ask) && ask.act === 'open-pull' ? waiting(site).map((branch): Step => ({ ...ask, branch })) : []),
    ...(task.uses.includes('merge-pull') ? site.pulls.filter(({ merged }) => !merged).map(({ number }): Step => ({ act: 'merge-pull', url, number })) : []),
  ];
}

function choices(task: Task, repo: Repo): readonly Step[] {
  if (!repo.started) return ['git init', ...task.solution.filter((step) => typeof step === 'string')];
  const loose = folderChanges(repo);
  const others = Object.keys(repo.branches).filter((name) => name !== repo.head);
  const clashed = Object.keys(repo.merging?.files ?? {});
  return [
    ...task.solution,
    ...[...loose.map(({ name }) => name), ...(repo.merging?.open ?? [])].map((name) => `git add ${name}`),
    ...(lastCommit(repo) ? stagedChanges(repo).map(({ name }) => `git restore --staged ${name}`) : []),
    ...loose.filter(({ kind }) => kind !== 'new').map(({ name }) => `git restore ${name}`),
    ...clashed.flatMap((file): Step[] => [{ file, keep: 'ours' }, { file, keep: 'theirs' }]),
    ...(repo.merging ? ['git merge --abort'] : []),
    `git commit -m "${task.note ?? 'Save my work'}"`,
    ...others.map((name) => `git switch ${name}`),
    ...onlineChoices(task, repo),
    ...others.map((name) => `git merge ${name}`),
  ];
}

const keyOf = (repo: Repo): string => JSON.stringify([repo.started, repo.folder, repo.staged, repo.branches, repo.head, repo.merging?.open, repo.commits.map(({ branch }) => branch), repo.origin, repo.tracking, repo.upstream, Object.values(repo.online).map(({ branches, issues, pulls }) => [branches, issues, pulls])]);

/** The steps still needed, or null when the goal is out of reach. */
export function wayTo(task: Task, from: Repo): readonly Step[] | null {
  if (task.look) return task.solution;
  if (task.done(from, null)) return [];
  const seen = new Set([keyOf(from)]);
  let edge: readonly { repo: Repo; path: readonly Step[] }[] = [{ repo: from, path: [] }];
  for (let depth = 0; depth < Math.max(LONGEST, task.solution.length + SPARE); depth += 1) {
    const next: { repo: Repo; path: readonly Step[] }[] = [];
    for (const { repo, path } of edge) {
      for (const step of choices(task, repo)) {
        const after = take(repo, step);
        const key = keyOf(after.repo);
        if (after.kind !== 'done' || seen.has(key) || task.stop?.(after.repo)) continue;
        if (task.done(after.repo, after.command)) return [...path, step];
        seen.add(key);
        next.push({ repo: after.repo, path: [...path, step] });
      }
    }
    edge = next;
  }
  return null;
}
