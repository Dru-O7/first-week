import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { learned, newGame, nextStep, nextTask, restartDay, startDay, type } from '../../src/game';
import type { Game } from '../../src/game';
import { split } from '../../src/git/index';
import { FRESH, loadSettings } from '../../src/settings';
import { CHECKLIST, SHEET, plainLine } from '../../src/sheet';
import { DAYS, SKILLS, WORDS, isTyped } from '../../src/tasks';
import { soundFor } from '../../src/ui/sound';

describe('cheat sheet', () => {
  test('every command has a line that starts the way the game teaches it', () => {
    for (const skill of SKILLS) {
      expect(SHEET[skill].length, skill).toBeGreaterThan(0);
      if (isTyped(skill)) for (const { name } of SHEET[skill]) expect(plainLine(name).startsWith(WORDS[skill]), name).toBe(true);
    }
  });
  test('a new command appears once its task is solved, and stays after a day starts again', () => {
    const first = startDay(newGame());
    expect(learned(newGame())).toEqual([]);
    expect(learned(first)).toEqual([]);
    const solved = type(first, 'git init');
    expect(learned(solved)).toEqual(['init']);
    expect(learned(nextTask(solved))).toEqual(['init']);
    let game: Game = first;
    while (game.screen !== 'day-done') game = game.screen === 'solved' ? nextTask(game) : type(game, String(nextStep(game)));
    expect(learned(game)).toEqual(['init', 'status', 'add', 'commit', 'diff', 'log', 'restore', 'unstage']);
    expect(learned(restartDay(game))).toContain('add');
    expect(learned(first, DAYS.length)).toEqual(SKILLS);
    expect(learned(first, 3)).not.toContain('stash');
  });
});

describe('checklist', () => {
  const root = mkdtempSync(join(tmpdir(), 'first-week-list-'));
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  test('its commands work in real Git, from an empty computer to a project on GitHub', () => {
    // A home of its own, so `--global` never touches the settings of this computer.
    const [home, server] = [join(root, 'home'), join(root, 'server')];
    const project = join(home, 'your-project-folder');
    for (const folder of [home, server, project]) mkdirSync(folder);
    writeFileSync(join(project, 'index.html'), '<h1>Mine</h1>\n');
    const env = { PATH: process.env['PATH'], HOME: home, LC_ALL: 'C', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: join(home, '.gitconfig'), GIT_TERMINAL_PROMPT: '0' };
    const git = (cwd: string, words: readonly string[]): { status: number | null; stdout: string; stderr: string } => spawnSync('git', words, { cwd, env, encoding: 'utf8' });
    expect(git(server, ['init', '--bare', '-q', 'your-project.git']).status).toBe(0);
    expect(git(home, ['config', '--global', `url.${server}/.insteadOf`, 'https://github.com/you/']).status).toBe(0);

    let cwd = home;
    for (const line of CHECKLIST.flatMap(({ lines }) => lines).map(plainLine)) {
      const [program, ...words] = split(line).words;
      if (program === 'cd') {
        cwd = join(cwd, words[0] ?? '');
        continue;
      }
      const { status, stderr } = git(cwd, words);
      expect(status, `${line}: ${stderr}`).toBe(0);
    }
    expect(git(join(server, 'your-project.git'), ['log', 'main', '--format=%an <%ae> %s']).stdout).toBe('Your Name <you@example.com> First commit\n');
    expect(git(project, ['status', '-sb']).stdout).toBe('## main...origin/main\n');
  });
});

describe('settings', () => {
  test.each([null, '', '{', '[]', '5', 'null'])('broken settings start fresh: %s', (text) => expect(loadSettings(text)).toEqual(FRESH));
  test('good ones come back, and wrong parts are left out', () => {
    const settings = { sound: false, days: 5, ticks: [0, 2] };
    expect(loadSettings(JSON.stringify(settings))).toEqual(settings);
    expect(loadSettings('{"sound":"loud","days":99,"ticks":[2,2,9,"x"]}')).toEqual({ sound: true, days: 0, ticks: [2] });
    // From before Day 4.
    expect(loadSettings('{"sound":true,"launched":true,"ticks":[]}')).toEqual({ sound: true, days: 3, ticks: [] });
  });
});

describe('sounds', () => {
  const start = startDay(newGame());
  const choose = ((): Game => {
    let game = start;
    while (game.task !== 'choose' || game.screen !== 'task') game = game.screen === 'solved' ? nextTask(game) : type(game, String(nextStep(game)));
    return game;
  })();
  test('each thing that happens has its own', () => {
    expect(soundFor(newGame(), start)).toBeNull();
    expect(soundFor(start, type(start, 'git init'))).toBe('solved');
    expect(soundFor(start, type(start, 'git nonsense'))).toBe('oops');
    expect(soundFor(choose, type(choose, 'git status'))).toBe('move');
    const costly = type(choose, 'git init');
    expect(soundFor(choose, costly)).toBe('cup');
    expect(soundFor({ ...costly, patience: 1 }, type({ ...costly, patience: 1 }, 'git init'))).toBe('home');
    const done = (day: number): Game => ({ ...start, day, step: (DAYS[day]?.steps.length ?? 1) - 1, screen: 'day-done' });
    expect(soundFor({ ...done(0), screen: 'solved' }, done(0))).toBe('day');
    for (const day of [2, DAYS.length - 1]) expect(soundFor({ ...done(day), screen: 'solved' }, done(day))).toBe('launch');
  });
});
