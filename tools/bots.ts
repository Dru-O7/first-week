import { hintFor } from '../src/app/duck';
import { CONTENT } from '../src/content/index';
import { dispatch, situationOf, startRun } from '../src/game/index';
import type { DeckFile, EnemyFact, FileFact, GameEvent, Mode, Room, RunStart, RunState, Situation } from '../src/game/index';

/** Looks at the state and says what to type next. */
export type Bot = (run: RunState, s: Situation) => string;

const VETERAN: RunStart = { firstRun: false, learned: Object.keys(CONTENT.puzzles), stars: 0, practice: null };
const BEGINNER: RunStart = { firstRun: true, learned: [], stars: 0, practice: null };

const followDuck: Bot = (run, s) => hintFor(run, s)?.command ?? 'end';

const loose = (s: Situation): readonly FileFact[] => s.files.filter((file) => file.state === 'unstaged' || file.state === 'untracked');
const staged = (s: Situation): readonly FileFact[] => s.files.filter((file) => file.state === 'staged');

/** Stages everything and commits once per turn. Never reads a card or a warning. */
const stageAll: Bot = (run, s) => {
  switch (s.phase) {
    case 'fight':
      if (staged(s).length > 0 && s.focus === 2) return 'git commit -m "stuff"';
      return loose(s).length > 0 && s.focus === 2 ? 'git add .' : 'end';
    case 'fork':
      return `git switch ${s.options[0]?.branch ?? ''}`;
    case 'reward':
      return `git add ${s.offers[0]?.path ?? ''}`;
    case 'camp':
      return s.camp?.pushed ? 'rest' : 'git push';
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

/** Damage counts once, HP saved from the coming strike counts more, and block with no strike coming counts nothing. */
function worth(files: readonly FileFact[], enemy: EnemyFact): number {
  const damage = Math.min(enemy.hp, Math.max(0, sumOf(files, 'burn') - enemy.armour));
  const loss = enemy.next.kind === 'strike' ? enemy.next.loss : 0;
  return (damage === enemy.hp ? 100 : 0) + damage + 1.3 * Math.min(loss, sumOf(files, 'block') + sumOf(files, 'chill'));
}

const willRun = (enemy: EnemyFact, command: string): boolean => enemy.next.kind === 'git' && enemy.next.command === command;

function bestCommit(good: readonly FileFact[], enemy: EnemyFact): Pending {
  const groups = [...folders(good).map((name) => good.filter((file) => file.folder === name)), good];
  return groups.map((files) => ({ files, worth: worth(files, enemy) })).reduce((top, next) => (next.worth > top.worth ? next : top), { files: [], worth: 0 });
}

const commit = (files: readonly FileFact[]): string => {
  const paths = files.map((file) => file.path).join(' ');
  return `git restore --staged . && git add ${paths} && git commit -m "plan"`;
};

function readMoves(s: Situation): string {
  const enemy = s.enemies.find(({ beaten }) => !beaten);
  if (!enemy) return 'end';
  const hidden = s.files.find((file) => file.hidden);
  if (hidden) return `git diff ${hidden.path}`;
  const bug = s.files.find((file) => file.hurt > 0);
  if (bug) return bug.state === 'untracked' ? `git clean -f ${bug.path}` : `git restore --staged --worktree ${bug.path}`;
  const good = s.files.filter((file) => !file.deleted);
  const wiped = willRun(enemy, 'git reset --hard');
  if (s.focus > 0 && good.length > 0) {
    if (wiped && s.focus === 1) return commit(good);
    const { files, worth: value } = bestCommit(good, enemy);
    const crowded = good.length > 5;
    if (value > 0) return commit(files);
    if (wiped || crowded) return commit(files.length > 0 ? files : good);
  }
  return willRun(enemy, 'git restore .') && loose(s).length > 0 ? 'git add .' : 'end';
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
      return readMoves(s);
    case 'fork':
      return `git switch ${pickPath(s)}`;
    case 'reward':
      return `git add ${strongest(s.offers)?.path ?? ''}`;
    case 'camp':
      if (!s.camp?.pushed) return 'git push';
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
}

export const TRIALS: readonly Trial[] = [
  { name: 'Stages everything', mode: 'guided', bot: stageAll, start: VETERAN, target: [70, 85] },
  { name: 'Stages everything', mode: 'standard', bot: stageAll, start: VETERAN, target: [0, 19.9] },
  { name: 'Only follows the Duck', mode: 'guided', bot: followDuck, start: BEGINNER, target: [90, 100] },
  { name: 'Reads enemy moves', mode: 'standard', bot: planner, start: VETERAN, target: [95, 100] },
  { name: 'Reads enemy moves', mode: 'hard', bot: planner, start: VETERAN, target: [55, 75] },
];

export interface FightTally {
  readonly enemy: string;
  readonly turns: number;
  readonly commands: number;
}

export interface Played {
  readonly cleared: boolean;
  readonly state: RunState;
  readonly fights: readonly FightTally[];
  readonly diedTo: string | null;
  readonly commands: number;
}

const MOST_LINES = 1500;

/** Plays one run to its end. A bot that gets stuck is a bug, so that throws. */
export function play({ bot, mode, start }: Pick<Trial, 'bot' | 'mode' | 'start'>, seed: string): Played {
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
      return { cleared: phase.kind === 'cleared', state, fights, diedTo: enemy, commands };
    }
    const line = bot(state, situationOf(CONTENT, state));
    const before = state;
    const outcome = dispatch(CONTENT, state, { type: 'line', text: line });
    ({ state } = outcome);
    const typed = line.split('&&').length;
    commands += typed;
    inFight = phase.kind === 'fight' ? inFight + typed : 0;
    const won = outcome.events.find((event): event is Extract<GameEvent, { type: 'won' }> => event.type === 'won');
    if (won) fights.push({ enemy: nameOf(before), turns: won.fight.turn, commands: inFight });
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
