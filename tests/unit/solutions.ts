import { afterEach, describe, expect, test } from 'vitest';
import { historyOf, lastCommit, savedFiles, tipOf } from '../../src/git/index';
import type { Repo } from '../../src/git/index';
import { isAct, tip } from '../../src/github/site';
import { keepLine, take, wayTo } from '../../src/plan';
import { begin, namesFor, taskFor } from '../../src/tasks';
import type { TaskId } from '../../src/tasks';
import { RealGit } from './real-git';

let real: RealGit | undefined;
afterEach(() => {
  real?.remove();
  real = undefined;
});

/** What the game and real Git should agree on. */
const seen = (repo: Repo): unknown => ({
  folder: repo.folder,
  staged: repo.staged,
  saved: savedFiles(repo),
  messages: repo.commits.filter(({ id }) => historyOf(repo, lastCommit(repo)?.id).has(id)).map(({ message }) => message).sort(),
  branch: repo.head,
  branches: Object.keys(repo.branches).sort().map((name) => `${name}: ${tipOf(repo, name)?.message ?? ''}`),
});

const subjects = (branches: Readonly<Record<string, string>>, commits: Repo['commits']): string[] => Object.keys(branches).sort().map((name) => `${name}: ${commits.find(({ id }) => id === branches[name])?.message ?? ''}`);
const seenOnline = (repo: Repo): unknown => ({
  origin: repo.origin,
  tracking: subjects(repo.tracking, repo.commits),
  upstream: [...repo.upstream].sort(),
  sites: Object.fromEntries(Object.entries(repo.online).map(([url, site]) => [url, [...subjects(site.branches, site.commits), ...Object.keys(site.branches).sort().flatMap((branch) => Object.entries(tip(site, branch)?.files ?? {}).map(([file, text]) => `${branch}/${file}: ${text}`))]])),
});

/** Plays each task's written solution here and in real Git, and compares what's left. */
export function checkSolutions(ids: readonly TaskId[]): void {
  // Three turns cover every way a task can be told. The other three only have other file names.
  test.each(ids.flatMap((id) => [0, 1, 2].map((turn) => [id, turn] as const)))('%s, turn %i: the written solution works, here and in real Git', (id, turn) => {
    const task = taskFor(id, namesFor(turn, 2));
    const git = new RealGit();
    real = git;
    for (const [i, step] of task.start.entries()) {
      if (typeof step === 'string') expect(git.type(step).ok, step).toBe(true);
      else if (isAct(step)) git.act(step, begin(task.start.slice(0, i)).online);
      else git.write(step);
    }
    let repo = begin(task.start);
    let command: string | null = null;
    expect(task.done(repo, null)).toBe(false);
    for (const step of task.solution) {
      if (typeof step === 'object' && isAct(step)) git.act(step, repo.online);
      else if (typeof step === 'object') git.write({ [step.file]: keepLine(repo, step).folder[step.file] ?? '' });
      const ok = typeof step === 'string' ? git.type(step).ok : true;
      const was = repo;
      ({ repo, command } = take(repo, step));
      expect(ok, JSON.stringify(step)).toBe(was.merging !== null || repo.merging === null); // Git calls a conflict a failure
    }
    expect(task.done(repo, command)).toBe(true);
    const truth = git.read();
    if (repo.started) expect(seen(repo)).toEqual({ ...truth, messages: truth.messages.sort() });
    expect(seenOnline(repo)).toEqual(git.readOnline(repo.online));
    expect(wayTo(task, begin(task.start))).toEqual(task.solution);
  });
}
