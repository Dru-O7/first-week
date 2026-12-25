import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { emptyFolder, folderChanges, run, split, write } from '../../src/git/index';
import type { Files, Repo } from '../../src/git/index';
import { isAct, perform, siteAt, urlOf } from '../../src/github/site';
import type { Act, Team } from '../../src/github/site';

// Types random commands into the pretend Git and into real Git, and compares everything they do and say.
// RUNS=400 npx vitest run random  tries more of them.

const RUNS = Number(process.env['RUNS'] ?? 60);
const STEPS = 24;

type Step = string | Files | Act | Team;
const URL_ = urlOf('app');

/** Repeatable random numbers. */
function dice(seed: number): (sides: number) => number {
  let state = (seed * 2654435761) >>> 0 || 1;
  return (sides) => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state % sides;
  };
}

function nextStep(roll: (sides: number) => number, repo: Repo, online: boolean): Step {
  const file = ['a.txt', 'b.txt', 'c.txt'][roll(3)] ?? '';
  const branch = ['main', 'side', 'other'][roll(3)] ?? '';
  // In a file that clashed, a player can only keep one of the two sides.
  const sides = repo.merging?.files[file];
  const edit = (): Step => ({ [file]: sides ? (roll(2) === 0 ? sides.ours : sides.theirs) : `top\nline ${roll(4)}\nend\n` });
  const options: readonly (() => Step)[] = [
    edit,
    edit,
    () => `git add ${file}`,
    () => 'git add .',
    () => `git commit -m "step ${roll(100)}"`,
    () => `git commit -m "step ${roll(100)}"`,
    () => `git restore ${roll(4) === 0 ? '.' : file}`,
    () => `git restore --staged ${roll(4) === 0 ? '.' : file}`,
    () => `git switch ${branch}`,
    () => `git switch ${branch}`,
    () => `git switch -c ${branch}`,
    () => `git branch ${branch}`,
    () => 'git branch',
    () => `git merge ${branch}`,
    () => `git merge ${branch}`,
    () => 'git merge --abort',
    () => 'git diff',
  ];
  const site = siteAt(repo.online, URL_)?.[1];
  const wide: readonly (() => Step)[] = [
    () => `git push -u origin ${roll(3) === 0 ? branch : repo.head}`,
    () => 'git push',
    () => 'git push',
    () => `git push origin ${branch}`,
    () => 'git pull',
    () => 'git pull',
    () => 'git pull',
    () => (roll(3) === 0 ? 'git pull origin' : `git pull origin ${branch}`),
    () => `git remote add origin ${URL_}`,
    () => `git switch origin/${branch}`,
    // A coworker saves something, and somebody merges a pull request.
    ...(site?.branches['main'] === undefined ? [] : [(): Step => ({ act: 'commit', url: URL_, by: 'priya', message: `team ${roll(100)}`, files: { [roll(3) === 0 ? file : 'd.txt']: `top\nteam ${repo.commits.length}-${roll(1000)}\nend\n` } })]),
    ...(['side', 'other'].includes(branch) && site?.branches[branch] !== undefined ? [(): Step => ({ act: 'open-pull', url: URL_, branch, title: 'Look' })] : []),
    ...(site?.pulls ?? []).filter(({ merged }) => !merged).map(({ number }) => (): Step => ({ act: 'merge-pull', url: URL_, number })),
  ];
  const all = online && roll(2) === 0 ? wide : options;
  return (all[roll(all.length)] ?? (() => 'git status'))();
}

const FILES: Files = { 'a.txt': 'top\nline 0\nend\n', 'b.txt': 'top\nline 0\nend\n' };
/** Every other session has a repository on GitHub too. */
const isOnline = (seed: number): boolean => seed % 2 === 0;
const ONLINE: readonly Step[] = [FILES, 'git init', 'git add .', 'git commit -m "first"', 'git push', 'git pull', 'git push -u origin main', `git remote add origin ${URL_}`, 'git push', 'git pull', 'git push -u origin main'];
const world = (seed: number): Repo => (isOnline(seed) ? perform(emptyFolder, { act: 'new-repo', name: 'app' }) : emptyFolder);
const doStep = (repo: Repo, step: Step): Repo => (typeof step === 'string' ? run(repo, step).repo : isAct(step) ? perform(repo, step) : write(repo, step));
/** Most of the others start with two branches, so there's something to merge. */
const startOf = (seed: number): readonly Step[] => (isOnline(seed) ? ONLINE : seed % 8 === 7 ? [FILES, 'git init', 'git add a.txt'] : [FILES, 'git init', 'git add a.txt', 'git commit -m "first"', 'git switch -c side', { 'a.txt': 'top\nline 1\nend\n' }, 'git add .', 'git commit -m "second"', 'git switch main', ...(seed % 4 === 1 ? [{ 'a.txt': 'top\nline 2\nend\n' }, 'git add a.txt', 'git commit -m "third"', 'git merge side'] : [])]);

/** More than one starting point for a merge is possible in real Git, but not with the game's tasks. */
const tooTangled = (repo: Repo): boolean => repo.commits.filter(({ parents }) => parents.length > 1).length > 1;

async function compare(seed: number): Promise<string | null> {
  const root = await mkdtemp(join(tmpdir(), 'first-week-random-'));
  const [folder, server, team] = [join(root, 'me'), join(root, 'server'), join(root, 'team')];
  await Promise.all([mkdir(folder), mkdir(server)]);
  let clock = 1767603900;
  const git = (cwd: string, words: readonly string[], who = 'You'): Promise<{ ok: boolean; output: string }> =>
    new Promise((resolve) => {
      clock += 60;
      const date = `${clock} +0000`;
      const env = {
        PATH: process.env['PATH'], HOME: root, LC_ALL: 'C', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_EDITOR: 'true', GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date,
        GIT_CONFIG_COUNT: '6', GIT_CONFIG_KEY_0: 'init.defaultBranch', GIT_CONFIG_VALUE_0: 'main', GIT_CONFIG_KEY_1: 'user.name', GIT_CONFIG_VALUE_1: who, GIT_CONFIG_KEY_2: 'user.email', GIT_CONFIG_VALUE_2: `${who.toLowerCase()}@example.com`, GIT_CONFIG_KEY_3: 'log.decorate', GIT_CONFIG_VALUE_3: 'short',
        GIT_CONFIG_KEY_4: `url.${server}/.insteadOf`, GIT_CONFIG_VALUE_4: 'https://github.example/team/', GIT_CONFIG_KEY_5: 'remote.origin.followRemoteHEAD', GIT_CONFIG_VALUE_5: 'never',
      };
      execFile('git', [...words], { cwd, env }, (error, stdout, stderr) => resolve({ ok: !error, output: (stdout + stderr).replaceAll(`${server}/`, 'https://github.example/team/') }));
    });
  const real = (line: string): ReturnType<typeof git> => git(folder, split(line).words.slice(1));
  /** What a click on GitHub or a coworker does, done with a second copy of the project. */
  const elsewhere = async (step: Act | Team, before: Repo, after: Repo): Promise<string | null> => {
    if (before === after || step.act === 'open-pull') return null;
    if (step.act !== 'commit' && step.act !== 'merge-pull') throw new Error(step.act);
    const pull = step.act === 'merge-pull' ? siteAt(before.online, URL_)?.[1].pulls.find(({ number }) => number === step.number) : undefined;
    await git(root, ['clone', '-q', URL_, team]);
    if (step.act === 'commit') {
      for (const [name, content] of Object.entries(step.files)) await writeFile(join(team, name), content);
      await git(team, ['add', '.']);
      await git(team, ['commit', '-m', step.message], 'Priya');
    } else await git(team, ['merge', '--no-ff', '-m', `Merge pull request #${step.number} from team/${pull?.branch ?? ''}`, `origin/${pull?.branch ?? ''}`]);
    const sent = await git(team, ['push', 'origin', 'main']);
    await rm(team, { recursive: true });
    return sent.ok && !sent.output.includes('up-to-date') ? null : sent.output;
  };
  const tidy = (lines: readonly string[]): string[] =>
    lines.filter((line) => !/^(index |hint: )/.test(line)).map((line) => line.replace(/\b[0-9a-f]{7,40}\b/g, 'ID').replace(/^Date:.*/, 'Date').replaceAll("'", '').trimEnd());
  const linesOf = (text: string): string[] => tidy(text.trimEnd().split('\n').filter((line, i, all) => line !== '' || all.length > 1));

  const roll = dice(seed);
  let repo = world(seed);
  if (isOnline(seed)) await git(server, ['init', '--bare', '-q', 'app.git']);
  const told: string[] = [];
  try {
    const steps = startOf(seed);
    for (let i = 0; i < STEPS && !tooTangled(repo); i += 1) {
      const step = steps[i] ?? nextStep(roll, repo, isOnline(seed));
      told.push(JSON.stringify(step));
      if (typeof step === 'string') {
        const [mine, truth] = [run(repo, step), await real(step)];
        const stopped = mine.repo.merging !== null && repo.merging === null;
        if ((mine.kind !== 'refused' && !stopped) !== truth.ok) return `${told.join('\n')}\ngame: ${mine.kind}\n${mine.output.join('\n')}\nreal: ${truth.ok}\n${truth.output}`;
        const [said, meant] = [tidy(mine.output), linesOf(truth.output)];
        const same = mine.kind === 'refused' ? said.every((line) => meant.some((one) => one.trim() === line.trim())) : JSON.stringify([...said].sort()) === JSON.stringify([...meant].sort());
        if (!same && !step.startsWith('git init')) return `${told.join('\n')}\ngame says:\n${said.join('\n')}\nreal says:\n${meant.join('\n')}`;
        repo = mine.repo;
      } else if (isAct(step)) {
        const after = perform(repo, step);
        const problem = await elsewhere(step, repo, after);
        if (problem !== null) return `${told.join('\n')}\nthe other copy says: ${problem}`;
        repo = after;
      } else {
        for (const [name, content] of Object.entries(step)) await writeFile(join(folder, name), content);
        repo = write(repo, step);
      }
      if (!repo.started) continue;
      const names = (await readdir(folder)).filter((name) => name !== '.git').sort();
      const files = Object.fromEntries(await Promise.all(names.map(async (name) => [name, await readFile(join(folder, name), 'utf8')] as const)));
      if (JSON.stringify(files) !== JSON.stringify(repo.folder)) return `${told.join('\n')}\ngame folder: ${JSON.stringify(repo.folder)}\nreal folder: ${JSON.stringify(files)}`;
      for (const line of ['git status', 'git log', 'git diff']) {
        const [mine, truth] = [tidy(run(repo, line).output).join('\n'), linesOf((await real(line)).output).join('\n')];
        if (mine !== truth) return `${told.join('\n')}\nthen ${line}\ngame:\n${mine}\nreal:\n${truth}`;
      }
    }
    return null;
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test(`${RUNS} random sessions go the same way in real Git`, async () => {
  const open = Array.from({ length: RUNS }, (_, i) => i + 1);
  const wrong: string[] = [];
  const work = async (): Promise<void> => {
    for (let seed = open.shift(); seed !== undefined && wrong.length < 3; seed = open.shift()) {
      const problem = await compare(seed);
      if (problem !== null) wrong.push(`seed ${seed}\n${problem}`);
    }
  };
  await Promise.all(Array.from({ length: 6 }, work));
  expect(wrong.join('\n\n----\n\n')).toBe('');
}, 240_000);

test('the random sessions do reach merges and conflicts', () => {
  let [merges, conflicts, dirty, pulled, rejected] = [0, 0, 0, 0, 0];
  for (let seed = 1; seed <= 60; seed += 1) {
    const roll = dice(seed);
    let repo = world(seed);
    for (let i = 0; i < STEPS && !tooTangled(repo); i += 1) {
      const step = startOf(seed)[i] ?? nextStep(roll, repo, isOnline(seed));
      const next = doStep(repo, step);
      if (typeof step === 'string' && step.startsWith('git pull') && next.branches[next.head] !== repo.branches[repo.head]) pulled += 1;
      if (typeof step === 'string' && run(repo, step).output.some((line) => line.includes('[rejected]'))) rejected += 1;
      if (next.merging && !repo.merging) conflicts += 1;
      if (next.commits.some(({ parents }) => parents.length > 1) && !repo.commits.some(({ parents }) => parents.length > 1)) merges += 1;
      if (next.head !== repo.head && folderChanges(next).length > 0) dirty += 1;
      repo = next;
    }
  }
  expect(Math.min(merges, conflicts, dirty, pulled, rejected), JSON.stringify({ merges, conflicts, dirty, pulled, rejected })).toBeGreaterThan(1);
});
