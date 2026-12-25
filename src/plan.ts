import { closeList, commitById, folderChanges, lastCommit, run, stagedChanges, write } from './git/index';
import type { Commit, Repo, Result } from './git/index';
import { isList } from './tasks';
import { isAct, perform, siteAt, waiting } from './github/site';
import type { Keep, Skill, Step, Task } from './tasks';

// Works out the shortest way to a task's goal from wherever the player is. That's how the game knows whether a
// command helped, and how hints stay right after a detour.

const LONGEST = 7;
const SPARE = 2;

/** Keeps one side of a line that clashed, the way an editor would. */
export function keepLine(repo: Repo, { file, keep }: Keep): Repo {
  const sides = repo.merging?.files[file];
  return sides ? write(repo, { [file]: sides[keep] }) : repo;
}

export function take(repo: Repo, step: Step): Pick<Result, 'repo' | 'kind' | 'command' | 'output'> {
  if (typeof step === 'string') return run(repo, step);
  if (isList(step)) return closeList(repo, step.list);
  const next = isAct(step) ? perform(repo, step) : keepLine(repo, step);
  return { repo: next, kind: next === repo ? 'refused' : 'done', command: null, output: [] };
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
  if (repo.list) return [...task.solution.filter((step) => isList(step) && step.list.length === repo.list?.commits.length), { list: repo.list.commits.map((_, i) => (i === 0 ? 'pick' : 'squash')) }, { list: repo.list.commits.map(() => 'pick') }];
  if (repo.bisect) return ['git bisect good', 'git bisect bad', ...(repo.loose === null ? ['git bisect good v1.0'] : []), 'git bisect reset'];
  const uses = (skill: Skill): boolean => task.uses.includes(skill);
  const loose = folderChanges(repo);
  const others = Object.keys(repo.branches).filter((name) => name !== repo.head);
  const clashed = Object.keys(repo.merging?.files ?? {});
  // Saving a file that should stay out never helps, even if the goal is still in reach afterwards.
  const spoilt = task.wanted.length > 0 && stagedChanges(repo).some(({ name }) => !task.wanted.includes(name));
  return [
    // The search has to come first. Without it, nobody knows which commit to undo.
    ...task.solution.filter((step) => !(uses('bisect') && uses('revert') && typeof step === 'string' && step.startsWith('git revert') && !repo.found?.startsWith(step.slice(-7)))),
    ...(uses('reset-soft') || uses('squash') ? ['git reset --soft HEAD~1'] : []),
    ...(uses('amend') || uses('squash') ? [`git commit --amend -m "${task.note ?? 'Save my work'}"`] : []),
    ...(uses('stash') ? ['git stash'] : []),
    ...(repo.stash.length > 0 ? ['git stash pop'] : []),
    ...[...loose.map(({ name }) => name), ...(repo.merging?.open ?? [])].map((name) => `git add ${name}`),
    ...(loose.length > 1 && (task.wanted.length === 0 || loose.every(({ name }) => task.wanted.includes(name))) ? ['git add .'] : []),
    ...(lastCommit(repo) ? stagedChanges(repo).map(({ name }) => `git restore --staged ${name}`) : []),
    ...loose.filter(({ kind }) => kind !== 'new').map(({ name }) => `git restore ${name}`),
    ...clashed.flatMap((file): Step[] => [{ file, keep: 'ours' }, { file, keep: 'theirs' }]),
    ...(repo.merging ? ['git merge --abort'] : []),
    ...(spoilt ? [] : [`git commit -m "${task.note ?? 'Save my work'}"`]),
    ...others.map((name) => `git switch ${name}`),
    ...onlineChoices(task, repo),
    ...others.map((name) => `git merge ${name}`),
  ];
}

/** Two commits with the same content and the same past count as the same, whatever their ids are. */
const kinds = new Map<string, number>();
const kindOf = new WeakMap<Commit, number>();
function kind(from: Pick<Repo, 'commits'>, id: string | null | undefined): number {
  if (id === null || id === undefined) return -1;
  const commit = commitById(from, id);
  if (!commit) return -1;
  const known = kindOf.get(commit);
  if (known !== undefined) return known;
  const key = JSON.stringify([commit.parents.map((parent) => kind(from, parent)), commit.message.split('\n')[0], commit.files, commit.branch]);
  const found = kinds.get(key) ?? kinds.size;
  kinds.set(key, found);
  kindOf.set(commit, found);
  return found;
}
const all = (from: Pick<Repo, 'commits'>, refs: Readonly<Record<string, string>>): unknown => Object.keys(refs).sort().map((name) => [name, kind(from, refs[name])]);
/** What matters about a repository. Two with the same key are as good as equal. */
export const keyOf = (repo: Repo): string =>
  JSON.stringify([
    repo.started, repo.folder, repo.staged, all(repo, repo.branches), repo.head, repo.merging?.open, repo.origin, all(repo, repo.tracking), repo.upstream, all(repo, repo.tags),
    repo.stash.map(({ folder, staged }) => [folder, staged]), repo.list?.commits.length, repo.bisect && [kind(repo, repo.bisect.bad), repo.bisect.good.map((id) => kind(repo, id))], kind(repo, repo.loose), kind(repo, repo.found),
    Object.values(repo.online).map((site) => [all(site, site.branches), site.issues, site.pulls]),
  ]);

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
