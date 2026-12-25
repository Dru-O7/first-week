import { afterEach, describe, expect, test } from 'vitest';
import { emptyFolder, historyOf, lastCommit, run, savedFiles, tipOf, write } from '../../src/git/index';
import type { Repo } from '../../src/git/index';
import { PATIENCE, hint, keep, known, load, newGame, nextStep, nextTask, offered, restartDay, save, startDay, taskOf, type } from '../../src/game';
import type { Game } from '../../src/game';
import { keepLine, take, wayTo } from '../../src/plan';
import { DAYS, PRACTICE, SKILLS, begin, namesFor, taskFor } from '../../src/tasks';
import type { Step, TaskId } from '../../src/tasks';
import { RealGit } from './real-git';

const NEW: readonly TaskId[] = DAYS.flatMap(({ steps }) => steps.filter((step) => step !== 'practice'));
const ALL: readonly TaskId[] = [...NEW, ...PRACTICE];
const each = ALL.flatMap((id) => [0, 1, 2, 3, 4, 5].map((turn) => [id, turn] as const));

let real: RealGit | undefined;
afterEach(() => {
  real?.remove();
  real = undefined;
});

const play = (game: Game, step: Step): Game => (typeof step === 'string' ? type(game, step) : keep(game, step));
const next = (game: Game): Game => play(game, nextStep(game));
const dayWith = (id: TaskId): number => (['practice-branch', 'practice-merge'].includes(id) ? 1 : DAYS.findIndex(({ steps }) => (steps as readonly string[]).includes(id)));

/** Day 2 the way a player reaches it: with Day 1 behind them. */
const SECOND_DAY = ((): Game => {
  let game = startDay(newGame());
  while (game.screen !== 'day-done') game = game.screen === 'solved' ? nextTask(game) : next(game);
  return startDay(game, 1);
})();

/** Solves tasks the shortest way until this one starts. */
function reach(id: TaskId, from?: Game): Game {
  let now = from ?? (dayWith(id) === 1 ? SECOND_DAY : startDay(newGame()));
  while (now.task !== id || now.screen !== 'task') {
    if (now.screen === 'day-done') throw new Error(`${id} never came`);
    now = now.screen === 'solved' ? nextTask(now) : next(now);
  }
  return now;
}

/** What the game and real Git should agree on. */
const seen = (repo: Repo): unknown => ({
  folder: repo.folder,
  staged: repo.staged,
  saved: savedFiles(repo),
  messages: repo.commits.filter(({ id }) => historyOf(repo, lastCommit(repo)?.id).has(id)).map(({ message }) => message).sort(),
  branch: repo.head,
  branches: Object.keys(repo.branches).sort().map((name) => `${name}: ${tipOf(repo, name)?.message ?? ''}`),
});

describe('every task', () => {
  // Three turns cover every way a task can be told. The other three only have other file names.
  test.each(each.filter(([, turn]) => turn < 3))('%s, turn %i: the written solution works, here and in real Git', (id, turn) => {
    const task = taskFor(id, namesFor(turn, 2));
    const git = new RealGit();
    real = git;
    for (const step of task.start) {
      if (typeof step === 'string') git.type(step);
      else git.write(step);
    }
    let repo = begin(task.start);
    let command: string | null = null;
    expect(task.done(repo, null)).toBe(false);
    for (const step of task.solution) {
      if (typeof step === 'object') git.write({ [step.file]: keepLine(repo, step).folder[step.file] ?? '' });
      const ok = typeof step === 'string' ? git.type(step).ok : true;
      const was = repo;
      ({ repo, command } = take(repo, step));
      expect(ok, JSON.stringify(step)).toBe(was.merging !== null || repo.merging === null); // Git calls a conflict a failure
    }
    expect(task.done(repo, command)).toBe(true);
    const truth = git.read();
    expect(seen(repo)).toEqual({ ...truth, messages: truth.messages.sort() });
    expect(wayTo(task, begin(task.start))).toEqual(task.solution);
  });
  test.each(each)('%s, turn %i: short texts, nothing left blank', (id, turn) => {
    const { message, goal, reply, lesson } = taskFor(id, namesFor(turn, 2));
    for (const text of [message, goal, reply, lesson]) {
      expect(text).not.toMatch(/undefined|\{|\}/);
      expect(text.match(/[.!?](\s|$)/g)?.length ?? 0, text).toBeLessThanOrEqual(2);
    }
    expect(lesson.match(/[.!?](\s|$)/g), lesson).toHaveLength(1);
  });
});

describe('patience', () => {
  test.each(DAYS.map(({ name }, i) => [name, i] as const))('no step of a written solution costs any: %s', (_name, day) => {
    for (let turn = 0; turn < 6; turn += 1) {
      let game = startDay({ ...newGame(), turn }, day);
      while (game.screen !== 'day-done') {
        for (const step of taskOf(game).solution) game = play(game, step);
        expect(game, taskOf(game).id).toMatchObject({ screen: 'solved', patience: PATIENCE });
        game = nextTask(game);
      }
    }
  });
  test('nor does staging everything and taking the extra file back out', () => {
    let game = reach('choose');
    for (const line of ['git add .', 'git restore --staged lunch-order.txt', 'git commit -m "Homepage"']) game = type(game, line);
    expect(game).toMatchObject({ screen: 'solved', patience: PATIENCE });
  });
  test('typos, refused commands, looking and hints are free', () => {
    let game = reach('choose');
    for (const line of ['git comit', 'hello', 'git push', 'git commit -m "x"', 'git add nope', 'git status', 'git log', 'git diff']) game = type(game, line);
    expect(hint(hint(game)).patience).toBe(PATIENCE);
  });
  test('a command that does not help costs one, and says why', () => {
    const game = type(reach('choose'), 'git add lunch-order.txt');
    expect(game).toMatchObject({ screen: 'task', patience: PATIENCE - 1, said: { text: "Now `lunch-order.txt` is staged, and we don't want that in this save. It cost Maya one coffee." } });
    expect(hint(hint(game)).said?.fix).toBe('git add homepage.html');
  });
  test('saving the wrong file puts the task back to its start', () => {
    let game = reach('choose');
    const { repo } = game;
    game = type(type(game, 'git add .'), 'git commit -m "All of it"');
    expect(game).toMatchObject({ screen: 'task', patience: PATIENCE - 1, repo });
  });
  test('nothing costs any while a command is being shown', () => {
    const game = type(type(reach('commit'), 'git add lunch-order.txt'), 'git init');
    expect(game).toMatchObject({ screen: 'task', patience: PATIENCE });
  });
  test('when it runs out the day starts again, with other files', () => {
    let game = reach('choose');
    for (let i = 0; i < PATIENCE; i += 1) game = type(game, 'git init');
    expect(game).toMatchObject({ screen: 'sent-home', patience: 0 });
    const again = restartDay(game);
    expect(again).toMatchObject({ screen: 'task', task: 'init', patience: PATIENCE });
    expect(Object.keys(again.repo.folder)).not.toEqual(Object.keys(startDay(newGame()).repo.folder));
  });
});

describe('practice', () => {
  test('brings back every command that was only shown once', () => {
    const order: string[] = [];
    let game = startDay(newGame());
    for (let day = 0; day < DAYS.length; day += 1) {
      while (game.screen !== 'day-done') {
        if (PRACTICE.includes(game.task)) order.push(game.task);
        game = game.screen === 'solved' ? nextTask(game) : next(game);
      }
      game = startDay(game, Math.min(day + 1, DAYS.length - 1));
    }
    for (const skill of SKILLS) expect(game.skills[skill]?.alone ?? 0, skill).toBeGreaterThan(skill === 'conflict' ? -1 : 0);
    expect([...new Set(order)]).toEqual(['practice-init', 'practice-save', 'practice-status', 'practice-diff', 'practice-log', 'practice-branch', 'practice-merge', 'practice-unstage']);
  });
  const second = (game: Game): TaskId => nextTask(next(game)).task;
  test('starts with the oldest command, then the ones never used alone', () => {
    expect(reach('practice-init').step).toBe(2);
    expect(reach('practice-save').step).toBe(5);
  });
  test('a command that needed the answer comes back sooner', () => {
    let game = reach('practice-init');
    game = type(hint(hint(game)), 'git init');
    expect(game.skills.init?.shaky).toBe(1);
    game = reach('commit', nextTask(game));
    expect(second(game)).toBe('practice-init');
  });
});

describe('hints', () => {
  test('first name the command, then give the whole line', () => {
    const game = reach('choose');
    expect(hint(game).said?.text).toContain('`git add`');
    expect(hint(game).said?.fix).toBeUndefined();
    expect(hint(hint(game)).said?.fix).toBe('git add homepage.html');
  });
  test('say which line to keep', () => {
    const game = type(reach('conflict'), 'git merge new-slogan');
    expect(hint(hint(game)).said?.text).toBe('Tap "Drink more, leaf more".');
  });
  test('the words to tap always hold the one that is needed', () => {
    for (const { name } of DAYS) {
      let game = startDay(newGame(), DAYS.findIndex((day) => day.name === name));
      while (game.screen !== 'day-done') {
        const words = offered(game);
        for (const skill of taskOf(game).uses) if (skill !== 'conflict') expect(words, taskOf(game).id).toContain(skill);
        expect(words.length).toBeLessThanOrEqual(5);
        for (const word of words) expect(known(game)).toContain(word);
        game = game.screen === 'solved' ? nextTask(game) : next(game);
      }
    }
  });
  test('lead to the goal from wherever the player has wandered', () => {
    const early = ['git init', 'git add .', 'git add lunch-order.txt', 'git add homepage.html', 'git restore --staged .', 'git restore --staged lunch-order.txt', 'git restore .', 'git commit -m "x"', 'git status'];
    const late = [...early.slice(1), 'git add slogan.txt', 'git switch main', 'git switch new-slogan', 'git switch pricing', 'git switch -c pricing', 'git switch -c extra', 'git merge new-slogan', 'git merge pricing', 'git merge main', 'git merge --abort'];
    const places: readonly (readonly [TaskId, readonly string[]])[] = [['choose', early], ['practice-save', early], ['unstage', early], ['day-one-end', early], ['merge', late], ['conflict', late], ['day-two-end', late], ['practice-merge', late]];
    let random = 7;
    const roll = (sides: number): number => (random = (random * 48271) % 2147483647) % sides;
    for (const [id, lines] of places) {
      const start = reach(id);
      for (let round = 0; round < 15; round += 1) {
        let game = start;
        for (let i = 0; i < 4 && game.screen === 'task'; i += 1) {
          const file = Object.keys(game.repo.merging?.files ?? {})[0];
          game = file !== undefined && roll(3) === 0 ? keep(game, { file, keep: roll(2) === 0 ? 'ours' : 'theirs' }) : type(game, lines[roll(lines.length)] ?? '');
        }
        const left = game.patience;
        for (let i = 0; i < 8 && game.screen === 'task'; i += 1) game = next(game);
        expect(game, id).toMatchObject({ screen: 'solved', patience: left });
      }
    }
  });
});

describe('a conflict', () => {
  test('is explained step by step the first time, and costs nothing', () => {
    let game = type(reach('conflict'), 'git merge new-slogan');
    expect(game.said?.text).toContain('Tap the line Maya picked.');
    game = keep(game, { file: 'slogan.txt', keep: 'ours' });
    expect(game.said?.text).toContain('Tap the line Maya picked.');
    game = keep(game, { file: 'slogan.txt', keep: 'theirs' });
    expect(game.said).toMatchObject({ fix: 'git add slogan.txt' });
    game = type(game, 'git add slogan.txt');
    expect(game.said).toMatchObject({ fix: 'git commit -m "Merge slogan"' });
    expect(type(game, 'git commit -m "Merged"')).toMatchObject({ screen: 'solved', patience: PATIENCE });
  });
  test('saved with the wrong line starts over', () => {
    let game = type(reach('conflict'), 'git merge new-slogan');
    game = type(keep(game, { file: 'slogan.txt', keep: 'ours' }), 'git add slogan.txt');
    game = type(game, 'git commit -m "Oops"');
    expect(game).toMatchObject({ screen: 'task', patience: PATIENCE, repo: { merging: null }, said: { text: 'That saved the wrong line. I put the files back, so try again.' } });
  });
});

describe('Day 2', () => {
  test('saving straight on main instead of the new branch does not count', () => {
    const game = type(type(reach('day-two-end'), 'git add pricing.html'), 'git commit -m "Add pricing page"');
    expect(game).toMatchObject({ screen: 'task', patience: PATIENCE - 1, said: { text: 'That saved it on `main`, the wrong branch. I put the files back, and it cost one coffee.' } });
  });
  test('losing patience starts Day 2 again, not Day 1', () => {
    let game = reach('day-two-end');
    for (let i = 0; i < PATIENCE; i += 1) game = type(game, 'git init');
    expect(restartDay(game)).toMatchObject({ day: 1, task: 'branch', screen: 'task', patience: PATIENCE });
  });
});

describe('saving', () => {
  test('a reload in the middle of a merge brings everything back', () => {
    const merging = type(reach('conflict'), 'git merge new-slogan');
    expect(load(save(merging)).repo).toEqual(merging.repo);
  });
  test('a reload brings everything back', () => {
    const game = type(type(reach('choose'), 'git add .'), 'git init');
    expect(load(save(game))).toEqual({ ...game, said: null, shown: null, beat: 0 });
  });
  test.each([null, '', '{', '[]', '{"version":1}', '{"version":2}'])('a broken save starts fresh: %s', (text) => expect(load(text)).toEqual(newGame()));
  test('someone who finished the first five tasks goes on with the sixth', () => {
    const old = { version: 1, screen: 'finished', turn: 3, step: 6, skills: { add: { shaky: 1, alone: 2 } } };
    expect(load(JSON.stringify(old))).toMatchObject({ screen: 'task', day: 0, turn: 3, task: 'diff', patience: PATIENCE, skills: old.skills });
  });
  test('so does one with a broken part', () => {
    const good = JSON.parse(save(startDay(newGame()))) as Record<string, unknown>;
    for (const key of ['screen', 'day', 'turn', 'step', 'task', 'repo', 'patience', 'hints', 'stumbled', 'skills']) expect(load(JSON.stringify({ ...good, [key]: 'no' })), key).toEqual(newGame());
  });
});

test('files are never changed in place', () => {
  const repo = write(emptyFolder, { a: '1' });
  run(run(repo, 'git init').repo, 'git add a');
  expect(repo).toEqual({ ...emptyFolder, folder: { a: '1' } });
});
