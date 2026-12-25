import { CONTENT, REFUSALS, SECRETS, explainProblem } from '../content/index';
import type { Help } from '../content/index';
import { COMMAND_NAMES, closest, quoteWords, situationOf, tokenize } from '../game/index';
import type { GameEvent, GitProblem, RunState } from '../game/index';
import { knownPaths, repoOf } from './lookups';

export interface LogEntry {
  readonly id: number;
  readonly beat: number; // the action it belongs to
  readonly prompt: string; // "$", or an enemy's "gremlin $". Empty for the game's own lines
  readonly line: string;
  readonly output: readonly string[];
  readonly tone: 'ok' | 'error' | 'enemy' | 'game';
  readonly help: Help | null;
}
export type NewEntry = Omit<LogEntry, 'id' | 'beat'>;

function replaceWord(line: string, from: string, to: string): string {
  const tokens = tokenize(line);
  return tokens.ok ? tokens.commands.map((words) => quoteWords(words.map((word) => (word === from ? to : word)))).join(' && ') : line;
}

function helpFor(run: RunState, problem: GitProblem, line: string): Help {
  const repo = repoOf(run);
  return explainProblem(problem, {
    situation: situationOf(CONTENT, run),
    line,
    nearestCommand: (typed) => closest(typed, COMMAND_NAMES),
    nearestPath: (typed) => closest(typed, knownPaths(repo)),
    nearestBranch: (typed) => closest(typed, [...repo.branches.keys()]),
    replace: (from, to) => replaceWord(line, from, to),
  });
}

const game = (...output: string[]): NewEntry => ({ prompt: '', line: '', output, tone: 'game', help: null });

type EventOf<T extends GameEvent['type']> = Extract<GameEvent, { type: T }>;

function strikeText({ amount, absorbed, chilled }: EventOf<'strike'>, name: string): string {
  const parts = [absorbed > 0 ? `block took ${absorbed}` : '', chilled > 0 ? `chill took ${chilled}` : ''].filter(Boolean);
  const softened = parts.length > 0 ? ` (${parts.join(', ')})` : '';
  return amount === 0 ? `The ${name} strikes, and you lose nothing${softened}.` : `The ${name} strikes. You lose ${amount} HP${softened}.`;
}

interface Teller {
  readonly run: RunState;
  readonly name: string; // the enemy's name
  readonly prompt: string;
}
type Tell<T extends GameEvent['type']> = (event: EventOf<T>, teller: Teller) => readonly NewEntry[];

const silent = (): readonly NewEntry[] => [];

/** One entry per event type. Events that only matter to the animation stay silent. */
const TELL: { readonly [T in GameEvent['type']]: Tell<T> } = {
  command: (event, { run }) => {
    const help = event.problem ? helpFor(run, event.problem, event.line) : null;
    return [{ prompt: '$', line: event.line, output: event.output, tone: event.ok ? 'ok' : 'error', help }];
  },
  refused: ({ line, why }) => [
    { prompt: '$', line, output: [], tone: 'error', help: { say: REFUSALS[why], fix: why === 'no-focus' ? 'end' : null } },
  ],
  secret: ({ line, secret }) => [{ prompt: '$', line, output: [SECRETS[secret]], tone: 'game', help: null }],
  hit: ({ damage }, { name }) => [game(`${damage} damage to the ${name}.`)],
  healed: ({ amount }, { name }) => [game(`Commits left the branch. ${amount} damage on the ${name} healed.`)],
  block: ({ amount }) => [game(`${amount} block until your next turn.`)],
  chill: ({ amount }, { name }) => [game(`The ${name}'s next strike is ${amount} weaker.`)],
  beaten: (_, { name }) => [game(`The ${name} is beaten.`)],
  'bug-pain': ({ amount, paths }) => [game(`Bugs in your current commit cost ${amount} HP: ${paths.join(', ')}.`)],
  strike: (event, { name }) => [game(strikeText(event, name))],
  'enemy-command': ({ line, lost, ok, output }, { prompt }) => {
    const result = lost.length > 0 ? [`Undone: ${lost.join(', ')}`] : ['Nothing was lost.'];
    return [{ prompt, line, output: ok ? result : output, tone: 'enemy', help: null }];
  },
  dropped: ({ path }, { name }) => [
    game(path === null ? `The ${name} has no room to drop a bug.` : `The ${name} drops ${path} into your working tree.`),
  ],
  disguised: (_, { name }) => [game(`The ${name} hides a bug among your next cards.`)],
  entered: ({ enemy }) => [game(`The ${CONTENT.enemies[enemy]?.name ?? 'enemy'} stands on main.`)],
  undone: ({ line }) => [game(`Undid: ${line}`)],
  landed: silent,
  unmasked: silent,
  'turn-ended': silent,
  drawn: silent,
  won: silent,
  fork: silent,
  died: silent,
  cleared: silent,
};

function enemyOf(run: RunState, events: readonly GameEvent[]): string {
  const won = events.find((event) => event.type === 'won');
  if (won) return won.enemy;
  return run.phase.kind === 'fight' || run.phase.kind === 'dead' ? (run.phase.fight.enemies[0]?.def ?? '') : '';
}

/** Turns events into log lines. */
export function describeEvents(run: RunState, events: readonly GameEvent[]): readonly NewEntry[] {
  const def = CONTENT.enemies[enemyOf(run, events)];
  const teller: Teller = { run, name: def?.name ?? 'enemy', prompt: `${def?.prompt ?? 'enemy'} $` };
  return events.flatMap((event) => (TELL[event.type] as Tell<GameEvent['type']>)(event, teller));
}
