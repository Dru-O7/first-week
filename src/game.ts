import { COMMANDS, folderChanges, run, stagedChanges } from './git/index';
import type { Command, Repo, Result } from './git/index';
import { wayTo } from './plan';
import { DAY_ONE, FIRST_HINT, PRACTICE, begin, isTaskId, namesFor, taskFor } from './tasks';
import type { Mood, Task, TaskId, Who } from './tasks';

// The whole game as plain data and pure functions. The screen only shows it and passes on what the player types.

export const PATIENCE = 5;
export const day = DAY_ONE;

/** How well the player knows a command. */
interface Skill {
  /** Goes up when the answer was needed or patience was lost, and down when it's used without help. */
  readonly shaky: number;
  /** How often it was used without being shown. */
  readonly alone: number;
}
export interface Bubble {
  readonly who: Who;
  readonly mood: Mood;
  readonly text: string;
  readonly fix?: string;
}
export interface Shown {
  readonly line: string;
  readonly output: readonly string[];
  readonly kind: Result['kind'];
  readonly command: string | null;
}
export interface Game {
  readonly version: 1;
  readonly screen: 'intro' | 'task' | 'solved' | 'sent-home' | 'finished';
  /** How many times the day was started. File names and messages follow from it. */
  readonly turn: number;
  readonly step: number;
  readonly task: TaskId;
  readonly repo: Repo;
  readonly patience: number;
  readonly hints: 0 | 1 | 2;
  /** Commands of this task that needed the answer or cost patience. */
  readonly stumbled: readonly Command[];
  readonly skills: Readonly<Partial<Record<Command, Skill>>>;
  readonly said: Bubble | null;
  readonly shown: Shown | null;
  /** Goes up with every command, so the screen knows when to move. */
  readonly beat: number;
}

const skillOf = (game: Game, command: Command): Skill => game.skills[command] ?? { shaky: 0, alone: 0 };

/** Practice tasks take the next two pages in the list, so they never use the same files as the day's own tasks. */
const placeOf = (game: Game): number => (PRACTICE.includes(game.task) ? 2 * day.steps.slice(0, game.step + 1).filter((step) => step === 'practice').length : 0);
export const taskOf = (game: Game): Task => taskFor(game.task, namesFor(game.turn, placeOf(game)));

/** Commands the player has met so far, in the order they were taught. */
export function known(game: Game): readonly Command[] {
  const taught = day.steps.slice(0, game.step + 1).flatMap((step) => (step === 'practice' ? [] : (taskFor(step, namesFor(0)).teaches ?? [])));
  return COMMANDS.filter((command) => taught.includes(command)).sort((a, b) => taught.indexOf(a) - taught.indexOf(b));
}

/** Shaky commands first, then ones that were never used without being shown. */
function pickPractice(game: Game): TaskId {
  const met = known(game);
  const score = (id: TaskId): number =>
    taskFor(id, namesFor(0)).uses.reduce((sum, command) => sum + skillOf(game, command).shaky * 3 + (skillOf(game, command).alone === 0 ? 1 : 0), 0);
  const open = PRACTICE.filter((id) => taskFor(id, namesFor(0)).uses.every((command) => met.includes(command)));
  return open.reduce((best, id) => (score(id) > score(best) ? id : best), open[0] ?? 'practice-init');
}

function enter(game: Game, step: number): Game {
  const kind = day.steps[step];
  if (kind === undefined) return { ...game, screen: 'finished', said: null, shown: null };
  const placed: Game = { ...game, step };
  const task = kind === 'practice' ? pickPractice(placed) : kind;
  const next: Game = { ...placed, screen: 'task', task, hints: 0, stumbled: [], said: null, shown: null };
  return { ...next, repo: begin(taskOf(next).start) };
}

export function newGame(): Game {
  const game: Game = { version: 1, screen: 'intro', turn: 0, step: 0, task: 'init', repo: begin([]), patience: PATIENCE, hints: 0, stumbled: [], skills: {}, said: null, shown: null, beat: 0 };
  return { ...enter(game, 0), screen: 'intro' };
}

export const startDay = (game: Game): Game => enter({ ...game, patience: PATIENCE }, 0);
/** The same day with other files and messages. What the player finds hard is remembered. */
export const restartDay = (game: Game): Game => startDay({ ...game, turn: game.turn + 1 });
export const nextTask = (game: Game): Game => (game.screen === 'solved' ? enter(game, game.step + 1) : game);

const stumble = (game: Game, command: Command | undefined): readonly Command[] => (command === undefined || game.stumbled.includes(command) ? game.stumbled : [...game.stumbled, command]);
const commandIn = (line: string | undefined): Command | undefined => COMMANDS.find((command) => line?.split(' ')[1] === command);

/** The command that helps right now. */
export const nextLine = (game: Game): string => wayTo(taskOf(game), game.repo)?.[0] ?? taskOf(game).solution[0] ?? 'git status';

export function hint(game: Game): Game {
  if (game.screen !== 'task') return game;
  const line = nextLine(game);
  const command = commandIn(line);
  if (game.hints === 0 && command) return { ...game, hints: 1, said: { who: 'priya', mood: 'calm', text: FIRST_HINT[command] } };
  return { ...game, hints: 2, stumbled: taskOf(game).teaches ? game.stumbled : stumble(game, command), said: { who: 'priya', mood: 'happy', text: 'Here is the whole command.', fix: line } };
}

/** Says in one sentence what a command that didn't help has done. */
function whyNot(task: Task, before: Repo, after: Repo, command: string | null): string {
  if (task.look) return "That's a real command, but this time we only need a look.";
  if (command === 'init') return 'Git was already watching this folder.';
  const code = (names: readonly string[]): string => names.map((name) => `\`${name}\``).join(' and ');
  const extra = stagedChanges(after).map(({ name }) => name).filter((name) => !task.wanted.includes(name));
  if (command === 'commit') {
    const saved = stagedChanges(before).map(({ name }) => name).filter((name) => !task.wanted.includes(name));
    return saved.length > 0 ? `That saved ${code(saved)} too.` : 'That saved the wrong thing.';
  }
  const same = JSON.stringify([before.folder, before.staged]) === JSON.stringify([after.folder, after.staged]);
  if (same) return command === 'add' ? 'That was already staged, so nothing changed.' : 'That changed nothing.';
  if (command === 'add' && extra.length > 0) return `Now ${code(extra)} is staged too, and we don't want it in this save.`;
  const gone = stagedChanges(before).filter(({ name }) => !stagedChanges(after).some((change) => change.name === name)).map(({ name }) => name);
  if (gone.length > 0) return `That took ${code(gone)} back out of the next save.`;
  const undone = folderChanges(before).filter(({ name }) => !folderChanges(after).some((change) => change.name === name)).map(({ name }) => name);
  return undone.length > 0 ? `That threw away the changes in ${code(undone)}.` : "That didn't get us closer.";
}

export function type(game: Game, line: string): Game {
  if (game.screen !== 'task' || line.trim() === '') return game;
  const task = taskOf(game);
  const before = game.repo;
  const result = run(before, line);
  const { repo, command, kind, output, help } = result;
  const shown: Shown = { line: line.trim(), output, kind, command };
  const base: Game = { ...game, repo, shown, beat: game.beat + 1, said: null };
  if (help) return { ...base, said: { who: 'priya', mood: 'calm', text: help.say, ...(help.fix === undefined ? {} : { fix: help.fix }) } };
  if (kind !== 'refused' && task.done(repo, command)) return solve(base, task);
  if (kind !== 'done') return base;

  const [was, now] = [wayTo(task, before), wayTo(task, repo)];
  const stuck = now === null;
  const wasted = stuck || task.look !== undefined || now.length > (was?.length ?? 0) || JSON.stringify(before) === JSON.stringify(repo);
  if (!wasted) return { ...base, hints: 0 };
  const settled: Game = { ...base, repo: stuck ? begin(task.start) : repo, hints: 0 };
  const why = whyNot(task, before, repo, command);
  const back = stuck ? ' I put the files back, so try again.' : '';
  if (task.teaches) return { ...settled, said: { who: 'priya', mood: 'calm', text: why + back } };
  const patience = game.patience - 1;
  const hurt: Game = { ...settled, patience, stumbled: stumble(game, commandIn(was?.[0])) };
  if (patience <= 0) return { ...hurt, skills: learn(hurt, task, false), screen: 'sent-home' };
  const cost = stuck ? ' I put the files back, and it cost one coffee.' : ' It cost Maya one coffee.';
  return { ...hurt, said: { who: 'priya', mood: 'worried', text: why + cost } };
}

function learn(game: Game, task: Task, solved: boolean): Game['skills'] {
  const skills = { ...game.skills };
  for (const command of task.uses) {
    const { shaky, alone } = skillOf(game, command);
    if (game.stumbled.includes(command)) skills[command] = { shaky: shaky + 1, alone };
    else if (solved && !task.teaches) skills[command] = { shaky: Math.max(0, shaky - 1), alone: alone + 1 };
  }
  return skills;
}

const solve = (game: Game, task: Task): Game => ({ ...game, screen: 'solved', hints: 0, skills: learn(game, task, true) });

// ---- Saving ----

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown): boolean => isRecord(value) && Object.values(value).every((entry) => typeof entry === 'string');
const isCount = (value: unknown, most: number): boolean => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= most;

function isRepo(value: unknown): boolean {
  if (!isRecord(value) || typeof value['started'] !== 'boolean' || typeof value['head'] !== 'string') return false;
  if (!isText(value['folder']) || !isText(value['staged']) || !isText(value['branches']) || !Array.isArray(value['commits'])) return false;
  return value['commits'].every((commit) => isRecord(commit) && isText(commit['files']) && Array.isArray(commit['parents']) && ['id', 'message', 'date'].every((key) => typeof commit[key] === 'string'));
}

export const save = (game: Game): string => JSON.stringify({ ...game, said: null, shown: null });

/** Reads a saved game. Anything that doesn't look right is ignored, and the game starts fresh. */
export function load(text: string | null): Game {
  try {
    const value: unknown = JSON.parse(text ?? 'null');
    if (!isRecord(value) || value['version'] !== 1 || !isTaskId(value['task']) || !isRepo(value['repo'])) return newGame();
    if (!isCount(value['step'], day.steps.length - 1) || !isCount(value['turn'], 1e6) || !isCount(value['patience'], PATIENCE) || !isCount(value['hints'], 2)) return newGame();
    if (!['intro', 'task', 'solved', 'sent-home', 'finished'].includes(value['screen'] as string)) return newGame();
    if (!Array.isArray(value['stumbled']) || !isRecord(value['skills'])) return newGame();
    if (!Object.values(value['skills']).every((skill) => isRecord(skill) && isCount(skill['shaky'], 1e6) && isCount(skill['alone'], 1e6))) return newGame();
    return { ...(value as unknown as Game), said: null, shown: null, beat: 0 };
  } catch {
    return newGame();
  }
}
