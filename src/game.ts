import { NOT_HERE, closeList, commitById, folderChanges, get, historyOf, lastCommit, refuse, run, split, stagedChanges } from './git/index';
import type { Commit, Repo, Result } from './git/index';
import { isAct, perform } from './github/site';
import type { Act } from './github/site';
import { keepLine, keyOf, wayTo } from './plan';
import { DAYS, FIRST_HINT, LAUNCH, PRACTICE, SKILLS, WORDS, begin, clicksOf, isList, isTaskId, isTyped, namesFor, skillIn, taskFor } from './tasks';
import type { Day, Keep, List, Mood, Skill, Step, Task, TaskId, Who } from './tasks';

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
  /** The last practice tasks, so the same one doesn't come back right away. */
  readonly recent: readonly TaskId[];
  /** The commits marked `squash` in the list that's open. */
  readonly joins: readonly string[];
  readonly said: Bubble | null;
  readonly shown: Shown | null;
  /** Goes up with every command, so the screen knows when to move. */
  readonly beat: number;
}

const knownOf = (game: Game, skill: Skill): Known => game.skills[skill] ?? { shaky: 0, alone: 0 };
export const dayOf = (game: Game): Day => DAYS[game.day] ?? (DAYS[0] as Day);
export const isLastDay = (game: Game): boolean => game.day === DAYS.length - 1;
/** How many days are behind the player for good. */
export const daysDone = (game: Game): number => (game.screen === 'day-done' ? game.day + 1 : game.day);
/** The app goes live at the end of this day. */
export const isLaunchDay = (game: Game): boolean => game.day === LAUNCH;

/** Practice tasks take other names from the lists, so they never use the same files as the day's own tasks. */
const placeOf = (game: Game): number => (PRACTICE.includes(game.task) ? 2 * dayOf(game).steps.slice(0, game.step + 1).filter((step) => step === 'practice').length : 0);
export const taskOf = (game: Game): Task => taskFor(game.task, namesFor(game.turn, placeOf(game)));

export const taught = (steps: Day['steps']): readonly Skill[] => steps.flatMap((step) => (step === 'practice' ? [] : (taskFor(step, namesFor(0)).teaches ?? [])));
const taughtToday = (game: Game): readonly Skill[] => taught(dayOf(game).steps.slice(0, game.step + 1));
/** What the player has met so far, in the order it was taught. */
export const known = (game: Game): readonly Skill[] => [...DAYS.slice(0, game.day).flatMap(({ steps }) => taught(steps)), ...taughtToday(game)];

/** What the cheat sheet shows. A command that's still being taught stays out until its task is solved, unless its day was finished before. */
export function learned(game: Game, finished = 0): readonly Skill[] {
  const now = ['solved', 'day-done'].includes(game.screen) ? undefined : taskOf(game).teaches;
  const before = [...known(game).filter((skill) => skill !== now), ...DAYS.slice(0, finished).flatMap(({ steps }) => taught(steps))];
  return SKILLS.filter((skill) => before.includes(skill) || (game.skills[skill]?.alone ?? 0) > 0);
}

const WORDS_AT_ONCE = 5;
/** The commands to offer for tapping: the ones this task needs, filled up with others, newest first. */
export function offered(game: Game): readonly Skill[] {
  const next = skillIn(nextStep(game));
  const needed = new Set<Skill>([...taskOf(game).uses, ...(next ? [next] : [])].filter(isTyped));
  const newest: readonly Skill[] = [...known(game)].reverse().filter(isTyped);
  const extra = newest.filter((skill) => !needed.has(skill)).slice(0, Math.max(0, WORDS_AT_ONCE - needed.size));
  const words = SKILLS.filter((skill) => needed.has(skill) || extra.includes(skill)).reverse();
  // Where Priya names the next step anyway, its button comes first. On a phone the others can be out of sight.
  return next && words.includes(next) && taskOf(game).guide ? [next, ...words.filter((skill) => skill !== next)] : words;
}

const REST = 2;
const SHAKY = 1;
/** Shaky commands first, then ones that were never used without being shown. Today's go before older ones.
 *  Being shaky counts once, however often it happened, or one hard command would push out all the new ones. */
function pickPractice(game: Game): TaskId {
  const [met, today] = [known(game), taughtToday(game)];
  const usesOf = (id: TaskId): readonly Skill[] => taskFor(id, namesFor(0)).uses;
  const score = (id: TaskId): number =>
    usesOf(id).reduce((sum, skill) => sum + (knownOf(game, skill).alone === 0 ? 1 : 0) + (today.includes(skill) ? 0.4 : 0), 0) + (usesOf(id).some((skill) => knownOf(game, skill).shaky > 0) ? SHAKY : 0);
  const fitting = PRACTICE.filter((id) => usesOf(id).every((skill) => met.includes(skill)));
  const rested = fitting.filter((id) => !game.recent.includes(id));
  // After an old command, one from today has its turn.
  const isNew = (id: TaskId | undefined): boolean => id !== undefined && usesOf(id).some((skill) => today.includes(skill));
  const turn = isNew(game.recent[0]) ? rested : rested.filter(isNew);
  const open = [turn, rested, fitting].find((ids) => ids.length > 0) ?? [];
  return open.reduce((best, id) => (score(id) > score(best) ? id : best), open[0] ?? 'practice-init');
}

function enter(game: Game, step: number): Game {
  const kind = dayOf(game).steps[step];
  if (kind === undefined) return { ...game, screen: 'day-done', said: null, shown: null };
  const placed: Game = { ...game, step };
  const task = kind === 'practice' ? pickPractice(placed) : kind;
  const recent = kind === 'practice' ? [task, ...game.recent].slice(0, REST) : game.recent;
  const next: Game = { ...placed, screen: 'task', task, recent, joins: [], hints: 0, stumbled: [], said: null, shown: null };
  return { ...next, repo: begin(taskOf(next).start) };
}

export function newGame(): Game {
  const game: Game = { version: 1, screen: 'intro', day: 0, turn: 0, step: 0, task: 'init', repo: begin([]), patience: PATIENCE, hints: 0, stumbled: [], skills: {}, recent: [], joins: [], said: null, shown: null, beat: 0 };
  return { ...enter(game, 0), screen: 'intro' };
}

export const startDay = (game: Game, day = game.day): Game => enter({ ...game, day, patience: PATIENCE }, 0);
/** The first time, some days have something to explain before they start. */
export const openDay = (game: Game, day: number): Game => ({ ...startDay(game, day), screen: DAYS[day]?.intro === undefined ? 'task' : 'day-intro' });
/** Starts later than Day 1. The commands of the days before count as known, so they don't come up for practice first. */
export function skipTo(game: Game, day: number): Game {
  const skills = Object.fromEntries(DAYS.slice(0, day).flatMap(({ steps }) => taught(steps)).map((skill) => [skill, { shaky: 0, alone: 1 }]));
  return openDay({ ...game, skills: { ...skills, ...game.skills } }, day);
}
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
  if (isList(step)) return { ...game, hints: 2, stumbled, said: priya('happy', step.list.includes('squash') ? `Tap \`pick\` to change it to \`squash\`${step.list.filter((word) => word === 'squash').length > 1 ? ' everywhere except in the first line' : ' in the last line'}. Then save and close the list.` : 'Save and close the list as it is.') };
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

/** Changes the word in front of a commit in the list, from `pick` to `squash` and back. */
export function flip(game: Game, id: string): Game {
  if (game.screen !== 'task' || !game.repo.list?.commits.slice(1).includes(id)) return game;
  return { ...game, joins: game.joins.includes(id) ? game.joins.filter((one) => one !== id) : [...game.joins, id] };
}

/** Saves and closes the list of commits in the editor. This is free too, like every tap. */
export function edit(game: Game, { list }: List): Game {
  if (game.screen !== 'task' || !game.repo.list) return game;
  const task = taskOf(game);
  const { repo, output, kind, help } = closeList(game.repo, list);
  const next: Game = { ...game, repo, beat: game.beat + 1, hints: 0, joins: [], said: null, shown: { line: game.shown?.line ?? 'git rebase -i', output, kind, command: 'rebase' } };
  if (help) return { ...next, said: priya('calm', help.say) };
  if (task.done(repo, null)) return solve(next, task);
  if (wayTo(task, repo) === null) return { ...next, repo: begin(task.start), said: priya('calm', "That isn't what we need. I put the commits back, so try again.") };
  if (!list.includes('squash')) return { ...next, said: priya('calm', 'Nothing changed, because every line still says `pick`.') };
  return guided(next, task);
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
  const lost = (before.loose === null ? historyOf(before, lastCommit(before)?.id).size : 0) - historyOf(after, lastCommit(after)?.id).size;
  if (command === 'bisect' && before.bisect && task.app) return get(before.folder, task.app.file) === task.app.good ? 'The app works here, so that sent the search the wrong way.' : 'The app is broken here, so that sent the search the wrong way.';
  if (command === 'bisect') return "That search can't find it.";
  if (command === 'reset' && lost > 0) return lost === 1 ? 'That took away a commit, but not the way we need it.' : 'That went back too far.';
  if (command === 'reset') return 'That moved us to the wrong place.';
  if (command === 'revert') return "That undid a commit we want to keep.";
  if (command === 'cherry-pick') return `That copied "${titleOfLast(after)}", and we don't want that one.`;
  if (command === 'rebase') return 'That moved the commits, but not to where we need them.';
  if (command === 'stash') return after.stash.length > before.stash.length ? 'That put away something we need right now.' : after.stash.length < before.stash.length ? "That's back in your folder, and we don't need it yet." : 'There was nothing to put aside.';
  if (command === 'tag') return 'That name is on the wrong commit, or it is the wrong name.';
  if (command === 'branch-delete') return 'We still need that branch.';
  if (command === 'fetch') return 'There was nothing new that we need.';
  if (command === 'commit' && lost === 0 && lastCommit(before)) return 'That changed the last commit, but not the way we need it.';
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

const titleOfLast = (repo: Repo): string => (commitById(repo, lastCommit(repo)?.id)?.message ?? '').split('\n')[0] ?? '';

/** What the commands of the later days look like. Before their day, Git says that nobody needs them yet. */
const LATER: readonly (readonly [RegExp, number])[] = [
  [/^(stash|revert|reset)\b|^commit .*--amend/, 3],
  [/^(show|fetch|tag)\b|^diff .*--(staged|cached)|^log .*--graph|^branch (-d|--delete)|^merge origin/, 4],
  [/^(rebase|cherry-pick)\b|^push .*--force/, 5],
  [/^(blame|reflog|bisect)\b|^reset .*--hard/, 6],
];
function tooEarly(day: number, line: string): boolean {
  const { words } = split(line);
  const typed = words.filter((word) => !word.includes(' ')).slice(1).join(' ');
  return words[0] === 'git' && LATER.some(([look, from]) => day < from && look.test(typed));
}

/** The words after `git` that the player has met. Nothing else is suggested after a typo. */
function wordsKnown(game: Game): readonly string[] {
  const met = [...new Set([...known(game), ...taskOf(game).uses].filter(isTyped).map((skill) => WORDS[skill].split(' ')[1] ?? ''))];
  return met.includes('switch') ? [...met, 'branch'] : met;
}

export function type(game: Game, line: string): Game {
  if (game.screen !== 'task' || line.trim() === '') return game;
  const task = taskOf(game);
  const before = game.repo;
  const result = tooEarly(game.day, line) && before.started ? refuse(before, null, [], NOT_HERE) : run(before, line, wordsKnown(game));
  const { repo, command, kind, output, help } = result;
  const shown: Shown = { line: line.trim(), output, kind, command };
  const base: Game = { ...game, repo, shown, beat: game.beat + 1, joins: [], said: null };
  if (help) return { ...base, said: priya('calm', help.say, help.fix) };
  if (kind !== 'refused' && task.done(repo, command, output)) return solve(base, task);
  if (task.look !== undefined && command === task.look) return { ...base, said: priya('calm', "That's the right command, but it showed something else. Look at the goal again.") };
  if (kind !== 'done') return base;

  const [was, now] = [wayTo(task, before), wayTo(task, repo)];
  const stuck = now === null;
  const same = keyOf(before) === keyOf(repo);
  // A search that waits for its second commit is on its way.
  const started = repo.bisect !== null && repo.loose === null && !same;
  const wasted = stuck || task.look !== undefined || (now.length > (was?.length ?? 0) && !started) || same;
  // Another message for the last commit that still isn't the right one. A typo there costs nothing.
  const reworded = command === 'commit' && historyOf(before, lastCommit(before)?.id).size === historyOf(repo, lastCommit(repo)?.id).size && now?.length === was?.length;
  if (!wasted && reworded) return { ...base, hints: 0, said: priya('calm', whyNot(task, before, repo, command)) };
  if (!wasted) return guided({ ...base, hints: 0 }, task);
  // A task that only looks needs its files as they were. Once a command changed them, there would be nothing left to see.
  const reset = stuck || (task.look !== undefined && !same);
  const settled: Game = { ...base, repo: reset ? begin(task.start) : repo, hints: 0 };
  const why = whyNot(task, before, repo, command);
  const back = reset ? ' I put the files back, so try again.' : '';
  if (task.teaches) return { ...settled, said: priya('calm', why + back) };
  const patience = game.patience - 1;
  const hurt: Game = { ...settled, patience, stumbled: stumble(game, skillIn(was?.[0])) };
  if (patience <= 0) return { ...hurt, skills: learn(hurt, task, false), screen: 'sent-home' };
  const cost = reset ? ' I put the files back, and it cost one coffee.' : ' It cost Maya one coffee.';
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
  return isLater(value) && areCommits(value['commits']);
}

/** The parts that Days 4 to 7 added. */
function isLater({ tags, stash, reflog, list, bisect, loose, found }: Record<string, unknown>): boolean {
  const texts = (value: unknown): boolean => Array.isArray(value) && value.every((one) => typeof one === 'string');
  const maybe = (value: unknown): boolean => value === null || typeof value === 'string';
  if (!isText(tags) || !maybe(loose) || !maybe(found) || !Array.isArray(stash) || !Array.isArray(reflog) || !reflog.every(isText)) return false;
  if (!stash.every((one) => isRecord(one) && typeof one['id'] === 'string' && typeof one['title'] === 'string' && isText(one['base']) && isText(one['folder']) && isText(one['staged']))) return false;
  if (list !== null && !(isRecord(list) && typeof list['onto'] === 'string' && typeof list['name'] === 'string' && texts(list['commits']))) return false;
  return bisect === null || (isRecord(bisect) && maybe(bisect['bad']) && texts(bisect['good']));
}

const areCommits = (value: readonly unknown[]): boolean => areWhole(value) && noLoop(value as readonly Commit[]);
const areWhole = (value: readonly unknown[]): boolean => value.every((commit) => isRecord(commit) && isText(commit['files']) && Array.isArray(commit['parents']) && commit['parents'].every((id) => typeof id === 'string') && ['id', 'message', 'date', 'branch'].every((key) => typeof commit[key] === 'string'));

/** A commit that comes before itself would keep the game busy for ever. */
function noLoop(commits: readonly Commit[]): boolean {
  let left = commits;
  for (;;) {
    const open = new Set(left.map(({ id }) => id));
    const next = left.filter(({ parents }) => parents.some((id) => open.has(id)));
    if (next.length === left.length) return left.length === 0;
    left = next;
  }
}

function isOnline(value: unknown): boolean {
  if (!isRecord(value)) return false;
  const numbered = (list: unknown): boolean => Array.isArray(list) && list.every((one) => isRecord(one) && isCount(one['number'], 1e6) && typeof one['title'] === 'string' && typeof one['body'] === 'string' && typeof one['by'] === 'string');
  return Object.values(value).every((site) => isRecord(site) && typeof site['name'] === 'string' && isText(site['branches']) && Array.isArray(site['commits']) && areCommits(site['commits']) && numbered(site['issues']) && numbered(site['pulls']));
}

export const save = (game: Game): string => JSON.stringify({ ...game, shown: null });

const isBubble = (value: unknown): boolean =>
  value === null || (isRecord(value) && ['maya', 'leo', 'priya', 'sam'].includes(value['who'] as string) && ['calm', 'happy', 'worried'].includes(value['mood'] as string) && typeof value['text'] === 'string' && ['string', 'undefined'].includes(typeof value['fix']));

/** The first version of the game ended after task 5. Whoever finished it goes on with task 6. */
function older(value: unknown): unknown {
  // Before Day 3 there was no GitHub yet.
  if (isRecord(value) && isRecord(value['repo']) && value['repo']['online'] === undefined) return older({ ...value, repo: { ...value['repo'], origin: null, tracking: {}, upstream: [], online: {} } });
  // Before Day 4 there was nothing to put aside, tag or search.
  if (isRecord(value) && isRecord(value['repo']) && value['repo']['reflog'] === undefined) return older({ ...value, repo: { ...value['repo'], tags: {}, stash: [], reflog: [], list: null, bisect: null, loose: null, found: null } });
  // These were not remembered at first.
  if (isRecord(value) && value['day'] !== undefined && value['recent'] === undefined) return older({ ...value, recent: [], joins: [], said: null });
  // Day 1 had one more practice task, just before its last task.
  if (isRecord(value) && value['day'] === 0 && value['task'] === 'day-one-end' && value['step'] === 14) return { ...value, step: 13 };
  if (isRecord(value) && value['day'] === 0 && value['step'] === 13 && value['task'] !== 'day-one-end' && isCount(value['turn'], 1e6)) return { ...enter(value as unknown as Game, 13), screen: value['screen'] === 'sent-home' ? 'sent-home' : 'task' };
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
    const list = (name: 'recent' | 'joins'): readonly unknown[] => (Array.isArray(value[name]) ? value[name] : [null]);
    if (!isBubble(value['said']) || !list('recent').every(isTaskId) || !list('joins').every((id) => typeof id === 'string')) return newGame();
    return { ...(value as unknown as Game), shown: null, beat: 0 };
  } catch {
    return newGame();
  }
}
