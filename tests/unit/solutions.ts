import { afterEach, describe, expect, test } from 'vitest';
import { historyOf, lastCommit, savedFiles, tipOf, titleOf } from '../../src/git/index';
import type { Repo } from '../../src/git/index';
import { isAct, tip } from '../../src/github/site';
import { keepLine, take, wayTo } from '../../src/plan';
import { begin, isList, namesFor, taskFor } from '../../src/tasks';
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
  messages: repo.commits.filter(({ id }) => historyOf(repo, lastCommit(repo)?.id).has(id)).map(titleOf).sort(),
  branch: repo.head,
  branches: Object.keys(repo.branches).sort().map((name) => `${name}: ${titleOf(tipOf(repo, name) ?? { message: '' })}`),
});

const subjects = (branches: Readonly<Record<string, string>>, commits: Repo['commits']): string[] => Object.keys(branches).sort().map((name) => `${name}: ${titleOf(commits.find(({ id }) => id === branches[name]) ?? { message: '' })}`);
const seenMore = (repo: Repo): unknown => ({ tags: subjects(repo.tags, repo.commits), stash: repo.stash.map(({ title }) => title.replace(/\b[0-9a-f]{7}\b/, 'ID')) });
/** The same line with the id that real Git gave to that commit. */
const translated = (line: string, repo: Repo, git: RealGit): string => line.replace(/\b[0-9a-f]{7}$/, (id) => git.idOf(titleOf(repo.commits.find((commit) => commit.id.startsWith(id)) ?? { message: '' })));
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
    let output: readonly string[] = [];
    expect(task.done(repo, null)).toBe(false);
    let opened = '';
    for (const step of task.solution) {
      if (isList(step)) expect(git.rebase(opened, step.list).output).toContain('Successfully rebased');
      else if (typeof step === 'object' && isAct(step)) git.act(step, repo.online);
      else if (typeof step === 'object') git.write({ [step.file]: keepLine(repo, step).folder[step.file] ?? '' });
      // The list opens in the next step.
      if (typeof step === 'string' && step.startsWith('git rebase -i')) opened = step;
      const ok = typeof step === 'string' && step !== opened ? git.type(translated(step, repo, git)).ok : true;
      const was = repo;
      ({ repo, command, output } = take(repo, step));
      expect(ok, JSON.stringify(step)).toBe(was.merging !== null || repo.merging === null); // Git calls a conflict a failure
    }
    expect(task.done(repo, command, output)).toBe(true);
    const truth = git.read();
    if (repo.started) expect(seen(repo)).toEqual({ ...truth, messages: truth.messages.sort() });
    expect(seenMore(repo)).toEqual(git.readMore());
    expect(seenOnline(repo)).toEqual(git.readOnline(repo.online));
    expect(wayTo(task, begin(task.start))).toEqual(task.solution);
  });
}
