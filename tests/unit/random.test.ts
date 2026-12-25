import { execFile } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { emptyFolder, folderChanges, run, split, write } from '../../src/git/index';
import type { Files, Repo } from '../../src/git/index';

// Types random commands into the pretend Git and into real Git, and compares everything they do and say.
// RUNS=400 npx vitest run random  tries more of them.

const RUNS = Number(process.env['RUNS'] ?? 60);
const STEPS = 24;

type Step = string | Files;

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

function nextStep(roll: (sides: number) => number, repo: Repo): Step {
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
  return (options[roll(options.length)] ?? (() => 'git status'))();
}

const FILES: Files = { 'a.txt': 'top\nline 0\nend\n', 'b.txt': 'top\nline 0\nend\n' };
/** Most sessions start with two branches, so there's something to merge. */
const startOf = (seed: number): readonly Step[] => (seed % 4 === 0 ? [FILES, 'git init', 'git add a.txt'] : [FILES, 'git init', 'git add a.txt', 'git commit -m "first"', 'git switch -c side', { 'a.txt': 'top\nline 1\nend\n' }, 'git add .', 'git commit -m "second"', 'git switch main', ...(seed % 4 === 1 ? [{ 'a.txt': 'top\nline 2\nend\n' }, 'git add a.txt', 'git commit -m "third"', 'git merge side'] : [])]);

/** More than one starting point for a merge is possible in real Git, but not with the game's tasks. */
const tooTangled = (repo: Repo): boolean => repo.commits.filter(({ parents }) => parents.length > 1).length > 1;

async function compare(seed: number): Promise<string | null> {
  const folder = await mkdtemp(join(tmpdir(), 'first-week-random-'));
  let clock = 1767603900;
  const real = (line: string): Promise<{ ok: boolean; output: string }> =>
    new Promise((resolve) => {
      clock += 60;
      const date = `${clock} +0000`;
      const env = {
        PATH: process.env['PATH'], HOME: folder, LC_ALL: 'C', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_EDITOR: 'true', GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date,
        GIT_CONFIG_COUNT: '4', GIT_CONFIG_KEY_0: 'init.defaultBranch', GIT_CONFIG_VALUE_0: 'main', GIT_CONFIG_KEY_1: 'user.name', GIT_CONFIG_VALUE_1: 'You', GIT_CONFIG_KEY_2: 'user.email', GIT_CONFIG_VALUE_2: 'you@example.com', GIT_CONFIG_KEY_3: 'log.decorate', GIT_CONFIG_VALUE_3: 'short',
      };
      execFile('git', split(line).words.slice(1), { cwd: folder, env }, (error, stdout, stderr) => resolve({ ok: !error, output: stdout + stderr }));
    });
  const tidy = (lines: readonly string[]): string[] =>
    lines.filter((line) => !/^(index |hint: )/.test(line)).map((line) => line.replace(/\b[0-9a-f]{7,40}\b/g, 'ID').replace(/^Date:.*/, 'Date').replaceAll("'", '').trimEnd());
  const linesOf = (text: string): string[] => tidy(text.trimEnd().split('\n').filter((line, i, all) => line !== '' || all.length > 1));

  const roll = dice(seed);
  let repo = emptyFolder;
  const told: string[] = [];
  try {
    const steps = startOf(seed);
    for (let i = 0; i < STEPS && !tooTangled(repo); i += 1) {
      const step = steps[i] ?? nextStep(roll, repo);
      told.push(JSON.stringify(step));
      if (typeof step === 'string') {
        const [mine, truth] = [run(repo, step), await real(step)];
        const stopped = mine.repo.merging !== null && repo.merging === null;
        if ((mine.kind !== 'refused' && !stopped) !== truth.ok) return `${told.join('\n')}\ngame: ${mine.kind}\n${mine.output.join('\n')}\nreal: ${truth.ok}\n${truth.output}`;
        const [said, meant] = [tidy(mine.output), linesOf(truth.output)];
        const same = mine.kind === 'refused' ? said.every((line) => meant.some((one) => one.trim() === line.trim())) : JSON.stringify([...said].sort()) === JSON.stringify([...meant].sort());
        if (!same && !step.startsWith('git init')) return `${told.join('\n')}\ngame says:\n${said.join('\n')}\nreal says:\n${meant.join('\n')}`;
        repo = mine.repo;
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
    await rm(folder, { recursive: true, force: true });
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
  let [merges, conflicts, dirty] = [0, 0, 0];
  for (let seed = 1; seed <= 60; seed += 1) {
    const roll = dice(seed);
    let repo = emptyFolder;
    for (let i = 0; i < STEPS && !tooTangled(repo); i += 1) {
      const step = startOf(seed)[i] ?? nextStep(roll, repo);
      const next = typeof step === 'string' ? run(repo, step).repo : write(repo, step);
      if (next.merging && !repo.merging) conflicts += 1;
      if (next.commits.some(({ parents }) => parents.length > 1) && !repo.commits.some(({ parents }) => parents.length > 1)) merges += 1;
      if (next.head !== repo.head && folderChanges(next).length > 0) dirty += 1;
      repo = next;
    }
  }
  expect(Math.min(merges, conflicts, dirty), JSON.stringify({ merges, conflicts, dirty })).toBeGreaterThan(1);
});
