import { folderChanges, get, run, stagedChanges } from './git/index';
import type { Repo, Result } from './git/index';
import { isAct, perform } from './github/site';
import type { Act } from './github/site';
import { keepLine, wayTo } from './plan';
import { DAYS, FIRST_HINT, PRACTICE, SKILLS, begin, clicksOf, isTaskId, isTyped, namesFor, skillIn, taskFor } from './tasks';
import type { Day, Keep, Mood, Skill, Step, Task, TaskId, Who } from './tasks';

// The whole game as plain data and pure functions. The screen only shows it and passes on what the player types.

export const PATIENCE = 5;

/** How well the player knows a command. */
interface Known {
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
  readonly screen: 'intro' | 'day-intro' | 'task' | 'solved' | 'sent-home' | 'day-done';
  readonly day: number;
  /** How many times a day was started again. File names and messages follow from it. */
  readonly turn: number;
  readonly step: number;
  readonly task: TaskId;
  readonly repo: Repo;
  readonly patience: number;
  readonly hints: 0 | 1 | 2;
  /** Commands of this task that needed the answer or cost patience. */
  readonly stumbled: readonly Skill[];
  readonly skills: Readonly<Partial<Record<Skill, Known>>>;
  readonly said: Bubble | null;
  readonly shown: Shown | null;
  /** Goes up with every command, so the screen knows when to move. */
  readonly beat: number;
}

const knownOf = (game: Game, skill: Skill): Known => game.skills[skill] ?? { shaky: 0, alone: 0 };
export const dayOf = (game: Game): Day => DAYS[game.day] ?? (DAYS[0] as Day);
export const isLastDay = (game: Game): boolean => game.day === DAYS.length - 1;
/** The app is out, and the player has done every day. */
export const isLaunched = (game: Game): boolean => isLastDay(game) && game.screen === 'day-done';

/** Practice tasks take other names from the lists, so they never use the same files as the day's own tasks. */
const placeOf = (game: Game): number => (PRACTICE.includes(game.task) ? 2 * dayOf(game).steps.slice(0, game.step + 1).filter((step) => step === 'practice').length : 0);
export const taskOf = (game: Game): Task => taskFor(game.task, namesFor(game.turn, placeOf(game)));

export const taught = (steps: Day['steps']): readonly Skill[] => steps.flatMap((step) => (step === 'practice' ? [] : (taskFor(step, namesFor(0)).teaches ?? [])));
const taughtToday = (game: Game): readonly Skill[] => taught(dayOf(game).steps.slice(0, game.step + 1));
/** What the player has met so far, in the order it was taught. */
export const known = (game: Game): readonly Skill[] => [...DAYS.slice(0, game.day).flatMap(({ steps }) => taught(steps)), ...taughtToday(game)];

/** What the cheat sheet shows. A command that's still being taught stays out until its task is solved. */
export function learned(game: Game, everything = false): readonly Skill[] {
  if (everything) return SKILLS;
  const now = ['solved', 'day-done'].includes(game.screen) ? undefined : taskOf(game).teaches;
  const before = known(game).filter((skill) => skill !== now);
  return SKILLS.filter((skill) => before.includes(skill) || (game.skills[skill]?.alone ?? 0) > 0);
}

const WORDS_AT_ONCE = 5;
/** The commands to offer for tapping: the ones this task needs, filled up with others, newest first. */
export function offered(game: Game): readonly Skill[] {
  const next = skillIn(nextStep(game));
  const needed = new Set<Skill>([...taskOf(game).uses, ...(next ? [next] : [])].filter(isTyped));
  const newest: readonly Skill[] = [...known(game)].reverse().filter(isTyped);
  const extra = newest.filter((skill) => !needed.has(skill)).slice(0, Math.max(0, WORDS_AT_ONCE - needed.size));
  return SKILLS.filter((skill) => needed.has(skill) || extra.includes(skill)).reverse();
}

/** Shaky commands first, then ones that were never used without being shown. Today's go before older ones. */
function pickPractice(game: Game): TaskId {
  const [met, today] = [known(game), taughtToday(game)];
  const usesOf = (id: TaskId): readonly Skill[] => taskFor(id, namesFor(0)).uses;
  const score = (id: TaskId): number =>
    usesOf(id).reduce((sum, skill) => sum + knownOf(game, skill).shaky * 3 + (knownOf(game, skill).alone === 0 ? 1 : 0) + (today.includes(skill) ? 0.4 : 0), 0);
  const open = PRACTICE.filter((id) => usesOf(id).every((skill) => met.includes(skill)));
  return open.reduce((best, id) => (score(id) > score(best) ? id : best), open[0] ?? 'practice-init');
}

function enter(game: Game, step: number): Game {
  const kind = dayOf(game).steps[step];
  if (kind === undefined) return { ...game, screen: 'day-done', said: null, shown: null };
  const placed: Game = { ...game, step };
  const task = kind === 'practice' ? pickPractice(placed) : kind;
  const next: Game = { ...placed, screen: 'task', task, hints: 0, stumbled: [], said: null, shown: null };
  return { ...next, repo: begin(taskOf(next).start) };
}

export function newGame(): Game {
  const game: Game = { version: 1, screen: 'intro', day: 0, turn: 0, step: 0, task: 'init', repo: begin([]), patience: PATIENCE, hints: 0, stumbled: [], skills: {}, said: null, shown: null, beat: 0 };
  return { ...enter(game, 0), screen: 'intro' };
}

export const startDay = (game: Game, day = game.day): Game => enter({ ...game, day, patience: PATIENCE }, 0);
/** The first time, some days have something to explain before they start. */
export const openDay = (game: Game, day: number): Game => ({ ...startDay(game, day), screen: DAYS[day]?.intro === undefined ? 'task' : 'day-intro' });
/** The same day with other files and messages. What the player finds hard is remembered. */
export const restartDay = (game: Game, day = game.day): Game => startDay({ ...game, turn: game.turn + 1 }, day);
export const nextTask = (game: Game): Game => (game.screen === 'solved' ? enter(game, game.step + 1) : game);

const stumble = (game: Game, skill: Skill | undefined): readonly Skill[] => (skill === undefined || game.stumbled.includes(skill) ? game.stumbled : [...game.stumbled, skill]);

/** The step that helps right now. */
export const nextStep = (game: Game): Step => wayTo(taskOf(game), game.repo)?.[0] ?? taskOf(game).solution[0] ?? 'git status';

const priya = (mood: Mood, text: string, fix?: string): Bubble => ({ who: 'priya', mood, text, ...(fix === undefined ? {} : { fix }) });

export function hint(game: Game): Game {
  if (game.screen !== 'task') return game;
  const step = nextStep(game);
  const skill = skillIn(step);
  if (game.hints === 0 && skill) return { ...game, hints: 1, said: priya('calm', FIRST_HINT[skill]) };
  const stumbled = taskOf(game).teaches ? game.stumbled : stumble(game, skill);
  if (typeof step === 'object' && isAct(step)) return { ...game, hints: 2, stumbled, said: priya('happy', clicksOf(step)) };
  if (typeof step === 'object') return { ...game, hints: 2, stumbled, said: priya('happy', `Tap "${get({ ...game.repo.merging?.files[step.file] }, step.keep)?.trim() ?? ''}".`) };
  return { ...game, hints: 2, stumbled, said: priya('happy', 'Here is the whole command.', step) };
}

/** In a task with several new steps, Priya says what comes next. The command itself stays behind the Hint button. */
function guided(game: Game, task: Task): Game {
  if (!task.guide) return game;
  return { ...game, said: priya('calm', task.guide(nextStep(game))) };
}

/** Keeps one of two lines that clashed. This is an edit, not a command, so it never costs anything. */
export function keep(game: Game, choice: Keep): Game {
  if (game.screen !== 'task' || !game.repo.merging) return game;
  return guided({ ...game, repo: keepLine(game.repo, choice), hints: 0, said: null }, taskOf(game));
}

/** Does something on the GitHub page. Clicks never cost anything, and one that would ruin the task is taken back. */
export function click(game: Game, act: Act): Game {
  if (game.screen !== 'task') return game;
  const task = taskOf(game);
  const repo = perform(game.repo, act);
  if (repo === game.repo) return game;
  const next: Game = { ...game, repo, shown: null, said: null, beat: game.beat + 1 };
  if (task.done(repo, null)) return solve(next, task);
  const stop = task.stop?.(repo) ?? (wayTo(task, repo) === null ? "We don't need that right now." : null);
  if (stop !== null) return { ...game, said: priya('calm', stop) };
  return guided({ ...next, hints: 0 }, task);
}

/** Says in one sentence what a command that didn't help has done. */
function whyNot(task: Task, before: Repo, after: Repo, command: string | null): string {
  if (task.look) return "That's a real command, but this time we only need a look.";
  if (command === 'init') return 'Git was already watching this folder.';
  if (command === 'remote') return 'GitHub has no repository at that address.';
  if (command === 'push') return JSON.stringify(before.online) === JSON.stringify(after.online) ? 'GitHub already has all of that.' : `That sent something else than we need.`;
  if (command === 'pull') return 'There was nothing new that we need.';
  if (command === 'clone') return 'That copied another project.';
  if (command === 'merge' && JSON.stringify(before.branches) === JSON.stringify(after.branches)) return before.merging ? 'That stopped the merge.' : 'There was nothing new to bring in.';
  if (command === 'merge') return `That changed \`${after.head}\`, which isn't what we want.`;
  if (command === 'switch' && before.head === after.head) return `You already were on \`${after.head}\`.`;
  if (command === 'switch') return `Now you're on \`${after.head}\`, and we need you somewhere else.`;
  if (command === 'branch') return "That made a branch we don't need.";
  const code = (names: readonly string[]): string => names.map((name) => `\`${name}\``).join(' and ');
  const extra = stagedChanges(after).map(({ name }) => name).filter((name) => !task.wanted.includes(name));
  if (command === 'commit') {
    const saved = stagedChanges(before).map(({ name }) => name).filter((name) => !task.wanted.includes(name));
    if (saved.length > 0) return `That saved ${code(saved)} too.`;
    return before.merging ? 'That saved the wrong line.' : `That saved it on \`${before.head}\`, the wrong branch.`;
  }
  const same = JSON.stringify([before.folder, before.staged]) === JSON.stringify([after.folder, after.staged]);
  if (same) return command === 'add' ? 'That was already staged, so nothing changed.' : 'That changed nothing.';
  if (command === 'add' && extra.length > 0) return `Now ${code(extra)} ${extra.length > 1 ? 'are' : 'is'} staged, and we don't want that in this save.`;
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
  if (help) return { ...base, said: priya('calm', help.say, help.fix) };
  if (kind !== 'refused' && task.done(repo, command)) return solve(base, task);
  if (kind !== 'done') return base;

  const [was, now] = [wayTo(task, before), wayTo(task, repo)];
  const stuck = now === null;
  const wasted = stuck || task.look !== undefined || now.length > (was?.length ?? 0) || JSON.stringify(before) === JSON.stringify(repo);
  if (!wasted) return guided({ ...base, hints: 0 }, task);
  const settled: Game = { ...base, repo: stuck ? begin(task.start) : repo, hints: 0 };
  const why = whyNot(task, before, repo, command);
  const back = stuck ? ' I put the files back, so try again.' : '';
  if (task.teaches) return { ...settled, said: priya('calm', why + back) };
  const patience = game.patience - 1;
  const hurt: Game = { ...settled, patience, stumbled: stumble(game, skillIn(was?.[0])) };
  if (patience <= 0) return { ...hurt, skills: learn(hurt, task, false), screen: 'sent-home' };
  const cost = stuck ? ' I put the files back, and it cost one coffee.' : ' It cost Maya one coffee.';
  return { ...hurt, said: priya('worried', why + cost) };
}

function learn(game: Game, task: Task, solved: boolean): Game['skills'] {
  const skills = { ...game.skills };
  for (const skill of new Set([...task.uses, ...game.stumbled])) {
    const { shaky, alone } = knownOf(game, skill);
    if (game.stumbled.includes(skill)) skills[skill] = { shaky: shaky + 1, alone };
    else if (solved && !task.teaches) skills[skill] = { shaky: Math.max(0, shaky - 1), alone: alone + 1 };
  }
  return skills;
}

const solve = (game: Game, task: Task): Game => ({ ...game, screen: 'solved', hints: 0, skills: learn(game, task, true) });

// ---- Saving ----

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown): boolean => isRecord(value) && Object.values(value).every((entry) => typeof entry === 'string');
const isCount = (value: unknown, most: number): boolean => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= most;

function isMerging(value: unknown): boolean {
  if (value === null) return true;
  if (!isRecord(value) || typeof value['other'] !== 'string' || typeof value['name'] !== 'string' || !isRecord(value['files'])) return false;
  return Object.values(value['files']).every(isText) && Array.isArray(value['open']) && value['open'].every((name) => typeof name === 'string');
}

function isRepo(value: unknown): boolean {
  if (!isRecord(value) || !isMerging(value['merging']) || typeof value['started'] !== 'boolean' || typeof value['head'] !== 'string') return false;
  if (!isText(value['folder']) || !isText(value['staged']) || !isText(value['branches']) || !Array.isArray(value['commits'])) return false;
  if (!isOnline(value['online']) || (value['origin'] !== null && typeof value['origin'] !== 'string') || !isText(value['tracking']) || !Array.isArray(value['upstream'])) return false;
  return areCommits(value['commits']);
}

const areCommits = (value: readonly unknown[]): boolean => value.every((commit) => isRecord(commit) && isText(commit['files']) && Array.isArray(commit['parents']) && ['id', 'message', 'date', 'branch'].every((key) => typeof commit[key] === 'string'));

function isOnline(value: unknown): boolean {
  if (!isRecord(value)) return false;
  const numbered = (list: unknown): boolean => Array.isArray(list) && list.every((one) => isRecord(one) && isCount(one['number'], 1e6) && typeof one['title'] === 'string' && typeof one['body'] === 'string' && typeof one['by'] === 'string');
  return Object.values(value).every((site) => isRecord(site) && typeof site['name'] === 'string' && isText(site['branches']) && Array.isArray(site['commits']) && areCommits(site['commits']) && numbered(site['issues']) && numbered(site['pulls']));
}

export const save = (game: Game): string => JSON.stringify({ ...game, said: null, shown: null });

/** The first version of the game ended after task 5. Whoever finished it goes on with task 6. */
function older(value: unknown): unknown {
  // Before Day 3 there was no GitHub yet.
  if (isRecord(value) && isRecord(value['repo']) && value['repo']['online'] === undefined) return older({ ...value, repo: { ...value['repo'], origin: null, tracking: {}, upstream: [], online: {} } });
  if (!isRecord(value) || value['day'] !== undefined || value['version'] !== 1) return value;
  if (value['screen'] !== 'finished' || !isRecord(value['skills']) || !isCount(value['turn'], 1e6)) return null;
  return enter({ ...newGame(), turn: value['turn'] as number, skills: value['skills'] as Game['skills'], patience: PATIENCE }, 7);
}

/** Reads a saved game. Anything that doesn't look right is ignored, and the game starts fresh. */
export function load(text: string | null): Game {
  try {
    const value: unknown = older(JSON.parse(text ?? 'null'));
    if (!isRecord(value) || value['version'] !== 1 || !isTaskId(value['task']) || !isRepo(value['repo'])) return newGame();
    if (!isCount(value['day'], DAYS.length - 1) || !isCount(value['step'], (DAYS[value['day'] as number]?.steps.length ?? 0) - 1) || !isCount(value['turn'], 1e6) || !isCount(value['patience'], PATIENCE) || !isCount(value['hints'], 2)) return newGame();
    if (!['intro', 'day-intro', 'task', 'solved', 'sent-home', 'day-done'].includes(value['screen'] as string)) return newGame();
    if (!Array.isArray(value['stumbled']) || !isRecord(value['skills'])) return newGame();
    if (!Object.values(value['skills']).every((skill) => isRecord(skill) && isCount(skill['shaky'], 1e6) && isCount(skill['alone'], 1e6))) return newGame();
    return { ...(value as unknown as Game), said: null, shown: null, beat: 0 };
  } catch {
    return newGame();
  }
}
