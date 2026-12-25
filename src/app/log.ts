import { CONTENT, REFUSALS, SECRETS, explainProblem } from '../content/index';
import type { Help } from '../content/index';
import { COMMAND_NAMES, closest, quoteWords, situationOf, tokenize } from '../game/index';
import type { FightState, GameEvent, GitProblem, RunState } from '../game/index';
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

const HOOK_HELP = 'Your pre-commit hook stopped this commit. It only does that once per fight, so take the bug out.';

interface Teller {
  readonly run: RunState;
  readonly name: (at: number) => string; // "Typo Gremlin", or "Echo Bat on bat-2"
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
  hit: ({ damage, enemy }, { name }) => [game(`${damage} damage to the ${name(enemy)}.`)],
  healed: ({ amount, enemy }, { name }) => [game(`${amount} damage on the ${name(enemy)} is gone again.`)],
  armour: ({ armour, enemy }, { name }) => [game(`The ${name(enemy)} has ${armour} armour now.`)],
  phase: ({ enemy, phase }, { name }) => [game(`The ${name(enemy)} changes his ways. Phase ${phase} begins.`)],
  pushed: ({ branch }) => [game(`A teammate pushed a commit to ${branch} on origin.`)],
  block: ({ amount }) => [game(`${amount} block until your next turn.`)],
  chill: ({ amount, enemy }, { name }) => [game(`The next strike from the ${name(enemy)} is ${amount} weaker.`)],
  beaten: ({ enemy }, { name }) => [game(`The ${name(enemy)} is beaten.`)],
  'bug-pain': ({ amount, paths }) => [game(`Bugs in your current commit cost ${amount} HP: ${paths.join(', ')}.`)],
  strike: (event, { name }) => [game(strikeText(event, name(event.enemy)))],
  'enemy-command': ({ line, lost, ok, output }, { prompt }) => {
    const result = lost.length > 0 ? [`Undone: ${lost.join(', ')}`] : ['Nothing was lost.'];
    return [{ prompt, line, output: ok ? result : output, tone: 'enemy', help: null }];
  },
  dropped: ({ path, ignored, enemy }, { name }) => {
    if (path === null) return [game(`The ${name(enemy)} has no room to drop a bug.`)];
    return [game(`The ${name(enemy)} drops ${path} into your working tree.${ignored ? ' Your .gitignore hides it.' : ''}`)];
  },
  disguised: ({ enemy }, { name }) => [game(`The ${name(enemy)} hides a bug among your next cards.`)],
  'enemy-commit': ({ enemy, line, branch, path, says, ok, output }, { name, prompt }) => {
    if (path === null) return [game(`The ${name(enemy)} finds nothing of yours to copy.`)];
    return [{ prompt, line, output: ok ? [`${path} on ${branch} now says ${says}`] : output, tone: 'enemy', help: null }];
  },
  regrown: ({ enemy }, { name }) => [game(`The ${name(enemy)} grows back.`)],
  kept: ({ path, line }) => [game(`You kept ${line}. From now on ${path} starts from that.`)],
  act: ({ act, focus }) => [game(`Act ${act + 1}: ${CONTENT.acts[act]?.name ?? ''}. You have ${focus} focus a turn${(CONTENT.acts[act - 1]?.focus ?? 0) > 0 ? ' now' : ''}.`)],
  entered: ({ enemy, elite }) => {
    const def = CONTENT.enemies[enemy];
    const stands = def?.stands ?? [];
    const where = stands.length > 1 ? `${stands.slice(0, -1).join(', ')} and ${stands.at(-1) ?? ''}` : (stands[0] ?? 'main');
    const home = def?.start ?? 'main';
    const rule = def?.rule === undefined ? [] : [def.rule.replaceAll('`', '')];
    return [game(`You face the ${elite ? 'elite ' : ''}${def?.name ?? 'enemy'} on ${where}.${where === home ? '' : ` You start on ${home}.`}`, ...rule)];
  },
  hooked: ({ line, paths }) => [
    { prompt: '$', line, output: [`pre-commit hook: bug found in ${paths.join(', ')}`], tone: 'error', help: { say: HOOK_HELP, fix: null } },
  ],
  rewound: () => [game('The reflog charm crumbles. You are back at the start of this fight.')],
  puzzle: ({ id }) => [game(CONTENT.puzzles[id]?.kind === 'incident' ? 'Something is broken in here. Nothing can hurt you.' : 'A safe room, with something to learn.')],
  solved: ({ learned }) => [game(learned ? 'That\'s it. You won\'t need this lesson again.' : 'Fixed. Something was hidden here.')],
  reward: ({ paths }) => {
    if (paths.length === 1) return [game('Something lies on the floor.')];
    return [game(paths.some((path) => path.startsWith('relics/')) ? 'Two relics lie on the floor. Take one.' : 'New files lie on the floor. Take one.')];
  },
  took: ({ path, line }) => [game(path.startsWith('relics/') ? `You carry a new relic: ${line}.` : `${path} (${line}) joins your deck.`)],
  skipped: () => [game('You leave it all on the floor.')],
  camp: () => [game('You reach a camp. There is a connection to origin here.')],
  banked: ({ stars }) => [game(stars === 0 ? 'Everything was already pushed.' : `${stars === 1 ? '1 star is' : `${stars} stars are`} safe on origin.`)],
  rested: ({ amount }) => [game(`You rest and get ${amount} HP back.`)],
  sharpened: ({ path, line }) => [game(`${path} now says ${line}.`)],
  'dropped-file': ({ path }) => [game(`${path} is out of your deck.`)],
  practised: silent,
  undone: ({ line }) => [game(`Undid: ${line}`)],
  landed: silent,
  arrived: silent,
  unmasked: silent,
  'turn-ended': silent,
  drawn: silent,
  won: silent,
  fork: silent,
  died: silent,
  release: () => [game('The dungeon is quiet. One command is left: git tag v1.0')],
  cleared: silent,
};

function fightOf(run: RunState, events: readonly GameEvent[]): FightState | null {
  const won = events.find((event) => event.type === 'won');
  if (won) return won.fight;
  return run.phase.kind === 'fight' || run.phase.kind === 'dead' ? run.phase.fight : null;
}

function tellerFor(run: RunState, fight: FightState | null): Teller {
  const enemies = fight?.enemies ?? [];
  const def = CONTENT.enemies[enemies[0]?.def ?? ''];
  const name = (at: number): string => {
    const one = def?.body ?? def?.name ?? 'enemy';
    return enemies.length > 1 ? `${one} on ${enemies[at]?.branch ?? '?'}` : one;
  };
  return { run, name, prompt: `${def?.prompt ?? 'enemy'} $` };
}

/** Turns events into log lines. */
export function describeEvents(run: RunState, events: readonly GameEvent[]): readonly NewEntry[] {
  const teller = tellerFor(run, fightOf(run, events));
  return events.flatMap((event) => (TELL[event.type] as Tell<GameEvent['type']>)(event, teller));
}
