import { hintFor } from '../src/app/duck';
import { CONTENT } from '../src/content/index';
import { dispatch, situationOf, startRun } from '../src/game/index';
import type { DeckFile, FileFact, GameEvent, Mode, Room, RunStart, RunState, Situation } from '../src/game/index';

/** Looks at the state and says what to type next. */
export type Bot = (run: RunState, s: Situation) => string;

const VETERAN: RunStart = { firstRun: false, learned: Object.keys(CONTENT.puzzles), stars: 0, practice: null };
const BEGINNER: RunStart = { firstRun: true, learned: [], stars: 0, practice: null };

const followDuck: Bot = (run, s) => hintFor(run, s)?.command ?? 'end';

const loose = (s: Situation): readonly FileFact[] => s.files.filter((file) => file.state === 'unstaged' || file.state === 'untracked');
const staged = (s: Situation): readonly FileFact[] => s.files.filter((file) => file.state === 'staged');

/** The same habit where enemies stand on several branches: one commit a turn, and the Duck's help with merging. */
const stageAllOnBranches: Bot = (run, s) => {
  const hint = hintFor(run, s);
  if (hint && /^(conflict|rebase|rescue|fetch|pull|pick|bring-in|deliver|off-branch|stash-pop)/.test(hint.id)) return hint.command;
  if (s.focus < run.focus) return 'end';
  if (staged(s).length > 0) return 'git commit -m "stuff"';
  return loose(s).length > 0 ? 'git add .' : 'end';
};

function stageAllInFight(run: RunState, s: Situation): string {
  if (s.paused !== null || s.act > 0) return stageAllOnBranches(run, s);
  if (staged(s).length > 0 && s.focus === run.focus) return 'git commit -m "stuff"';
  return loose(s).length > 0 && s.focus === run.focus ? 'git add .' : 'end';
}

/** Stages everything and commits once per turn. Never reads a card or a warning. */
const stageAll: Bot = (run, s) => {
  switch (s.phase) {
    case 'fight':
      return stageAllInFight(run, s);
    case 'fork':
      return `git switch ${s.options[0]?.branch ?? ''}`;
    case 'reward':
      return `git add ${s.offers[0]?.path ?? ''}`;
    case 'camp':
      return s.camp?.pushed ? 'rest' : (s.camp?.behind ? 'git pull' : 'git push');
    default:
      return followDuck(run, s);
  }
};

// ---- The bot that reads enemy moves and stages by folder ----

const folders = (files: readonly FileFact[]): readonly string[] => [...new Set(files.map((file) => file.folder))];
const sumOf = (files: readonly FileFact[], name: 'burn' | 'block' | 'chill'): number => {
  const bonus = files.length > 1 && folders(files).length === 1 ? 1.5 : 1;
  return Math.ceil(files.reduce((all, file) => all + file[name], 0) * bonus);
};

interface Pending {
  readonly files: readonly FileFact[];
  readonly worth: number;
}

/** What's left to do: damage nobody has prepared yet, and HP the coming strikes will cost. */
interface Task {
  readonly hp: number;
  readonly armour: number;
  readonly loss: number;
}

function taskOf(s: Situation): Task {
  const alive = s.enemies.filter(({ beaten }) => !beaten);
  const hp = Math.max(0, ...alive.map((enemy) => (enemy.branch === s.branch ? enemy.hp : enemy.hp - (enemy.waiting?.damage ?? 0))));
  return { hp, armour: alive[0]?.armour ?? 0, loss: s.incoming };
}

/** Damage counts once, HP saved from the coming strike counts more, and block with no strike coming counts nothing. */
function worth(files: readonly FileFact[], { hp, armour, loss }: Task): number {
  const damage = Math.min(hp, Math.max(0, sumOf(files, 'burn') - armour));
  return (hp > 0 && damage === hp ? 100 : 0) + damage + 1.3 * Math.min(loss, sumOf(files, 'block') + sumOf(files, 'chill'));
}

const willRun = (s: Situation, command: string): boolean => s.enemies.some(({ beaten, next }) => !beaten && next.kind === 'git' && next.command === command);

function bestCommit(good: readonly FileFact[], enemy: Task): Pending {
  const groups = [...folders(good).map((name) => good.filter((file) => file.folder === name)), good];
  return groups.map((files) => ({ files, worth: worth(files, enemy) })).reduce((top, next) => (next.worth > top.worth ? next : top), { files: [], worth: 0 });
}

const commit = (files: readonly FileFact[]): string => {
  const paths = files.map((file) => file.path).join(' ');
  return `git restore --staged . && git add ${paths} && git commit -m "plan"`;
};

/** Merging, conflicts and stashing follow one right order, and the Duck knows it. Choosing commits is the bot's own work. */
const ROUTINE = /^(conflict|rebase|rescue|fetch|pull|pick|bring-in|deliver|off-branch|stash|step-aside|committed-bug)/;

/** Unread cards and bugs come first. */
function tidyUp(s: Situation): string | null {
  const hidden = s.files.find((file) => file.hidden);
  if (hidden) return `git diff ${hidden.path}`;
  const bug = s.files.find((file) => file.hurt > 0);
  if (bug) return bug.state === 'untracked' ? `git clean -f ${bug.path}` : `git restore --staged --worktree ${bug.path}`;
  return null;
}

function readMoves(run: RunState, s: Situation): string {
  const hint = s.act > 0 ? hintFor(run, s) : null;
  if (hint && ROUTINE.test(hint.id)) return hint.command;
  const tidy = tidyUp(s);
  if (tidy !== null) return tidy;
  return strikeOrSave(s);
}

function strikeOrSave(s: Situation): string {
  const task = taskOf(s);
  const good = s.files.filter((file) => !file.deleted);
  const wiped = s.act === 0 && willRun(s, 'git reset --hard'); // later on there's the stash
  if (s.focus > 0 && good.length > 0) {
    if (wiped && s.focus === 1) return commit(good);
    const { files, worth: value } = bestCommit(good, task);
    const crowded = good.length > 5;
    if (value > 0) return commit(files);
    if (wiped || crowded) return commit(files.length > 0 ? files : good);
  }
  return willRun(s, 'git restore .') && loose(s).length > 0 ? 'git add .' : 'end';
}

const numbers = (line: string): number => (line.match(/\d+/g) ?? []).reduce((all, number) => all + Number(number), 0);
const strongest = (files: readonly DeckFile[]): DeckFile | undefined => [...files].sort((a, b) => numbers(b.line) - numbers(a.line))[0];

function pickPath(s: Situation): string {
  const health = s.hp / s.maxHp;
  const rank: Readonly<Record<Room['kind'], number>> = { chest: 0, incident: 1, camp: health < 0.7 ? -1 : 3, fight: 4, elite: 5, boss: 6 };
  return [...s.options].sort((a, b) => rank[a.kind] - rank[b.kind])[0]?.branch ?? '';
}

const planner: Bot = (run, s) => {
  switch (s.phase) {
    case 'fight':
      return readMoves(run, s);
    case 'fork':
      return `git switch ${pickPath(s)}`;
    case 'reward':
      return `git add ${strongest(s.offers)?.path ?? ''}`;
    case 'camp':
      if (!s.camp?.pushed) return s.camp?.behind ? 'git pull' : 'git push';
      return s.hp < s.maxHp * 0.85 ? 'rest' : `edit ${strongest(s.camp.deck.filter(({ path }) => path.startsWith('fire/')))?.path ?? ''}`;
    default:
      return followDuck(run, s);
  }
};

export interface Trial {
  readonly name: string;
  readonly mode: Mode;
  readonly bot: Bot;
  readonly start: RunStart;
  readonly target: readonly [number, number]; // percent of runs that clear Act 1
  readonly whole?: readonly [number, number]; // percent of runs that clear everything
}

export const TRIALS: readonly Trial[] = [
  { name: 'Stages everything', mode: 'guided', bot: stageAll, start: VETERAN, target: [70, 85] },
  { name: 'Stages everything', mode: 'standard', bot: stageAll, start: VETERAN, target: [0, 19.9] },
  { name: 'Only follows the Duck', mode: 'guided', bot: followDuck, start: BEGINNER, target: [90, 100] },
  { name: 'Reads enemy moves', mode: 'standard', bot: planner, start: VETERAN, target: [95, 100], whole: [35, 50] },
  { name: 'Reads enemy moves', mode: 'hard', bot: planner, start: VETERAN, target: [55, 75] },
];

export interface FightTally {
  readonly act: number;
  readonly enemy: string;
  readonly turns: number;
  readonly commands: number;
}

export interface Played {
  readonly acts: number; // cleared
  readonly state: RunState;
  readonly fights: readonly FightTally[];
  readonly diedTo: string | null;
  readonly commands: number;
}

const MOST_LINES = 3000;

/** Plays one run to its end. A bot that gets stuck is a bug, so that throws. */
export function play({ bot, mode, start }: Pick<Trial, 'bot' | 'mode' | 'start'>, seed: string, onAct?: (state: RunState) => void): Played {
  let { state } = startRun(CONTENT, seed, mode, start);
  const fights: FightTally[] = [];
  let commands = 0;
  let inFight = 0;
  let last = '';
  let stuck = 0;
  for (let i = 0; i < MOST_LINES; i += 1) {
    const { phase } = state;
    if (phase.kind === 'dead' || phase.kind === 'cleared') {
      const enemy = phase.kind === 'dead' ? nameOf(state) : null;
      return { acts: phase.kind === 'cleared' ? CONTENT.acts.length : state.act, state, fights, diedTo: enemy, commands };
    }
    const line = bot(state, situationOf(CONTENT, state));
    const before = state;
    const outcome = dispatch(CONTENT, state, { type: 'line', text: line });
    ({ state } = outcome);
    if (state.act > before.act) onAct?.(state);
    const typed = line.split('&&').length;
    commands += typed;
    inFight = phase.kind === 'fight' ? inFight + typed : 0;
    const won = outcome.events.find((event): event is Extract<GameEvent, { type: 'won' }> => event.type === 'won');
    if (won) fights.push({ act: before.act, enemy: nameOf(before), turns: won.fight.turn, commands: inFight });
    stuck = state === before || line === last ? stuck + 1 : 0;
    last = line;
    if (stuck > 30) throw new Error(`Stuck on seed ${seed}: ${line} -> ${JSON.stringify(outcome.events).slice(0, 400)}`);
  }
  throw new Error(`Seed ${seed} never ended. Last line: ${last}`);
}

function nameOf({ room }: RunState): string {
  if (!('enemy' in room)) return room.kind;
  return room.kind === 'elite' ? `${room.enemy} (elite)` : room.enemy;
}
