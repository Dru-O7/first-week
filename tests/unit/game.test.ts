import { afterEach, describe, expect, test } from 'vitest';
import { emptyFolder, run, savedFiles, write } from '../../src/git/index';
import { PATIENCE, day, hint, load, newGame, nextLine, nextTask, restartDay, save, startDay, taskOf, type } from '../../src/game';
import type { Game } from '../../src/game';
import { wayTo } from '../../src/plan';
import { PRACTICE, begin, namesFor, taskFor } from '../../src/tasks';
import type { TaskId } from '../../src/tasks';
import { RealGit } from './real-git';

const NEW: readonly TaskId[] = day.steps.filter((step) => step !== 'practice');
const ALL: readonly TaskId[] = [...NEW, ...PRACTICE];
const each = ALL.flatMap((id) => [0, 1, 2, 3, 4, 5].map((turn) => [id, turn] as const));

let real: RealGit | undefined;
afterEach(() => {
  real?.remove();
  real = undefined;
});

/** Solves tasks the written way until this one starts. */
function reach(id: TaskId, game: Game = startDay(newGame())): Game {
  let now = game;
  while (now.task !== id || now.screen !== 'task') now = now.screen === 'solved' ? nextTask(now) : type(now, nextLine(now));
  return now;
}

describe('every task', () => {
  test.each(each)('%s, turn %i: the written solution works, here and in real Git', (id, turn) => {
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
    for (const line of task.solution) {
      expect(git.type(line).ok, line).toBe(true);
      ({ repo, command } = run(repo, line));
    }
    expect(task.done(repo, command)).toBe(true);
    expect({ folder: repo.folder, staged: repo.staged, saved: savedFiles(repo), messages: repo.commits.map(({ message }) => message), branch: repo.head }).toEqual(git.read());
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
  test('no step of a written solution costs any', () => {
    for (let turn = 0; turn < 6; turn += 1) {
      let game: Game = { ...startDay(newGame()), turn };
      while (game.screen !== 'finished') {
        for (const line of taskOf(game).solution) game = type(game, line);
        expect(game).toMatchObject({ screen: 'solved', patience: PATIENCE });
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
    expect(game).toMatchObject({ screen: 'task', patience: PATIENCE - 1, said: { text: "Now `lunch-order.txt` is staged too, and we don't want it in this save. It cost Maya one coffee." } });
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
  const second = (game: Game): TaskId => nextTask(type(type(game, 'git add login.html'), nextLine(game))).task;
  test('starts with the oldest command, then the ones never used alone', () => {
    expect(day.steps[2]).toBe('practice');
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
  test('lead to the goal from wherever the player has wandered', () => {
    const lines = ['git init', 'git add .', 'git add lunch-order.txt', 'git add homepage.html', 'git restore --staged .', 'git restore --staged lunch-order.txt', 'git restore .', 'git commit -m "x"', 'git status'];
    let random = 7;
    for (let round = 0; round < 60; round += 1) {
      let game: Game = { ...reach(round % 2 === 0 ? 'choose' : 'practice-save'), patience: PATIENCE };
      for (let i = 0; i < 4 && game.screen === 'task'; i += 1) {
        random = (random * 48271) % 2147483647;
        game = type(game, lines[random % lines.length] ?? '');
      }
      const left = game.patience;
      for (let i = 0; i < 8 && game.screen === 'task'; i += 1) game = type(game, nextLine(game));
      expect(game).toMatchObject({ screen: 'solved', patience: left });
    }
  });
});

describe('saving', () => {
  test('a reload brings everything back', () => {
    const game = type(type(reach('choose'), 'git add .'), 'git init');
    expect(load(save(game))).toEqual({ ...game, said: null, shown: null, beat: 0 });
  });
  test.each([null, '', '{', '[]', '{"version":1}', '{"version":2}'])('a broken save starts fresh: %s', (text) => expect(load(text)).toEqual(newGame()));
  test('so does one with a broken part', () => {
    const good = JSON.parse(save(startDay(newGame()))) as Record<string, unknown>;
    for (const key of ['screen', 'turn', 'step', 'task', 'repo', 'patience', 'hints', 'stumbled', 'skills']) expect(load(JSON.stringify({ ...good, [key]: 'no' })), key).toEqual(newGame());
  });
});

test('files are never changed in place', () => {
  const repo = write(emptyFolder, { a: '1' });
  run(run(repo, 'git init').repo, 'git add a');
  expect(repo).toEqual({ ...emptyFolder, folder: { a: '1' } });
});
