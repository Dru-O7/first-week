import { COMMAND_NAMES, closest, currentBranch, executeWords, headId, quoteWords, tokenize } from '../engine/index';
import type { Path, Repo } from '../engine/index';
import { newBugs } from './combat';
import { breaksProtection, enemyDef, endTurn, focusCost, settle, startTurn, unmask, waitingFrom } from './fight';
import { relicsOf, startMap } from './map';
import { FOCUS, MAX_LINE, MAX_MESSAGE, MODES } from './modes';
import { planAct } from './plan';
import { startStreams } from './random';
import { hasCharm } from './relics';
import { NOTHING_LOST, beginFight, meetEnemy, openFork, step, stillFresh, winFight } from './rooms';
import type { Step } from './rooms';
import type { Action, Content, DeathCause, FightState, GameEvent, LoggedCommit, Mode, Outcome, Refusal, RunCore, RunStart, RunState, Secret } from './types';
import { commandEvent, didChange, isRoomWord, refused, roomWord, solve, walkMap } from './walk';

const withUndo = (core: RunCore): RunState => ({ ...core, undo: { base: core, lines: [], used: 0 } });

function coreOf({ undo: _undo, ...core }: RunState): RunCore {
  return core;
}

export const NEW_PLAYER: RunStart = { firstRun: true, learned: [], stars: 0, practice: null };

/** The first room: the Slime on a first run, the lessons on a visit to practise, or else the first fork. */
export function startRun(content: Content, seed: string, mode: Mode, start: RunStart): Outcome {
  const streams = startStreams(seed);
  const [first] = content.acts;
  if (!first) throw new Error('No acts');
  const [plan, map] = planAct(content, first, streams.map);
  const { practice } = start;
  const again = practice === null ? [] : enemyDef(content, practice).needs;
  const core: RunCore = {
    seed,
    mode,
    start,
    hp: MODES[mode].hp,
    focus: FOCUS,
    streams: { ...streams, map },
    map: startMap(content.deck),
    act: 0,
    plan,
    past: [],
    cleared: 0,
    room: { kind: 'fight', branch: 'main', enemy: practice ?? content.firstEnemy },
    fresh: [],
    learned: start.learned.filter((id) => !again.includes(id)),
    beaten: [],
    phase: { kind: 'practised' },
    entry: null,
    charmUsed: false,
    commits: [],
    lost: NOTHING_LOST,
    solved: [],
    gudUsed: false,
  };
  const enemy = practice ?? (start.firstRun ? content.firstEnemy : null);
  const begun = enemy === null ? openFork(core) : meetEnemy(content, core, enemy);
  return { state: withUndo(begun.core), events: begun.events };
}

// ---- In a fight ----

function logCommits(core: RunCore, fight: FightState, events: readonly GameEvent[]): readonly LoggedCommit[] {
  const enemy = fight.enemies[0]?.def ?? '';
  const landed = events.flatMap((event) => (event.type === 'landed' ? event.commits : []));
  return [...core.commits, ...landed.map(({ id, message }) => ({ id, message: message.split('\n')[0] ?? '', enemy }))];
}

/** The bugs in the commits a command just made. */
function bugsAdded(before: Repo, after: Repo): readonly Path[] {
  const made = [...after.commits.values()].filter(({ id }) => !before.commits.has(id));
  return made.flatMap((commit) => newBugs(after, commit).map(([path]) => path));
}

function fightCommand(content: Content, core: RunCore, fight: FightState, words: readonly string[], line: string): Step {
  const result = executeWords(fight.repo, words);
  if (breaksProtection(fight, result.repo)) return refused(core, line, 'protected');
  const cost = focusCost(fight.repo, result.repo);
  if (cost > fight.focus) return refused(core, line, 'no-focus');
  const bugs = fight.rules.hook ? bugsAdded(fight.repo, result.repo) : [];
  if (bugs.length > 0) {
    const used = { ...fight, rules: { ...fight.rules, hook: false } };
    return step({ ...core, phase: { kind: 'fight', fight: used } }, [{ type: 'hooked', line, paths: bugs }], false);
  }
  const settled = settle({ ...fight, focus: fight.focus - cost }, result.repo);
  const seen = unmask(settled.fight, result.shown);
  const events = [commandEvent(line, result, didChange(fight.repo, result.repo), cost), ...settled.events, ...seen.events];
  const next: RunCore = { ...core, commits: logCommits(core, fight, settled.events), phase: { kind: 'fight', fight: seen.fight } };
  if (!seen.fight.enemies.every((enemy) => enemy.beaten)) return step(next, events, result.ok);
  const won = winFight(content, next, seen.fight);
  return { ...won, events: [...events, ...won.events] };
}

function deathCause(core: RunCore, fight: FightState, events: readonly GameEvent[]): DeathCause {
  const strikes = events.filter((event) => event.type === 'strike');
  const strength = strikes.reduce((sum, { amount, absorbed, chilled }) => sum + amount + absorbed + chilled, 0);
  const here = currentBranch(fight.repo);
  const standing = fight.enemies.filter((enemy) => !enemy.beaten);
  const adrift = here === null && ![...fight.repo.branches.values()].includes(headId(fight.repo));
  const missed = adrift || standing.some((enemy) => here !== null && enemy.branch !== here && waitingFrom(fight, enemy, here).damage > 0);
  const away = !missed || standing.some((enemy) => enemy.branch === here) ? null : (here ?? 'a detached HEAD');
  const recent = fight.turn - core.lost.turn <= 1 ? core.lost : NOTHING_LOST;
  return { enemy: fight.enemies[0]?.def ?? '', by: strikes.length > 0 ? 'strike' : 'bugs', strength, away, stood: standing[0]?.branch ?? 'main', lost: recent.lost, lostTo: recent.lostTo };
}

/** The Reflog charm: once per run, dying goes back to how the fight began. */
function rewind(content: Content, core: RunCore, events: readonly GameEvent[]): Step | null {
  if (core.charmUsed || !core.entry || !('enemy' in core.room) || !hasCharm(content, relicsOf(core.map))) return null;
  const begun = beginFight(content, { ...core, ...core.entry, charmUsed: true }, core.room.enemy);
  return { ...begun, events: [...events, { type: 'rewound' }, ...begun.events] };
}

function finishTurn(content: Content, core: RunCore): Step {
  if (core.phase.kind !== 'fight') return refused(core, 'end', 'no-turn');
  const { fight } = core.phase;
  const ended = endTurn(core.mode, fight, core.hp);
  let lost = core.lost;
  for (const event of ended.events) {
    if (event.type === 'enemy-command' && event.lost.length > 0) lost = { lost: event.lost, lostTo: event.line, turn: fight.turn };
  }
  const after: RunCore = { ...core, hp: ended.hp, lost };
  if (ended.hp === 0) {
    const rewound = rewind(content, after, ended.events);
    if (rewound) return rewound;
    const cause = deathCause(after, fight, ended.events);
    return step({ ...after, phase: { kind: 'dead', cause, fight: ended.fight } }, [...ended.events, { type: 'died', cause }], false, true);
  }
  const begun = startTurn(ended.fight, core.streams);
  const fresh = stillFresh(core.fresh, begun.events);
  const next: RunCore = { ...after, streams: begun.streams, fresh, phase: { kind: 'fight', fight: begun.fight } };
  return step(next, [...ended.events, ...begun.events], true, true);
}

// ---- Typed input ----

function findSecret(words: readonly string[]): Secret | null {
  const [first = '', second = '', third = ''] = words;
  if (first === 'sudo') return 'sudo';
  if (first === 'git' && second === 'gud') return 'gud';
  return first === 'rm' && /^-(rf|fr)$/.test(second) && /^\/\*?$/.test(third) ? 'rm-rf' : null;
}

function tellSecret(core: RunCore, secret: Secret, line: string): Step {
  if (secret !== 'gud') return step(core, [{ type: 'secret', line, secret }], false);
  if (core.gudUsed || core.phase.kind !== 'fight') return step(core, [{ type: 'secret', line, secret: 'gud-again' }], false);
  const fight = { ...core.phase.fight, focus: core.phase.fight.focus + 1 };
  return step({ ...core, gudUsed: true, phase: { kind: 'fight', fight } }, [{ type: 'secret', line, secret }]);
}

/** `add .` works without `git` in front, and so does a near miss such as `comit`. */
function withGit(words: readonly string[]): readonly string[] {
  const first = words[0] ?? '';
  if (first === 'git' || closest(first, ['git']) !== null) return words;
  return closest(first, COMMAND_NAMES) === null ? words : ['git', ...words];
}

function messageTooLong(words: readonly string[]): boolean {
  return words[1] === 'commit' && words.some((word, i) => /^(-[a-z]*m|--message)$/.test(words[i - 1] ?? '') && word.length > MAX_MESSAGE);
}

const isOver = ({ phase }: RunCore): boolean => phase.kind === 'dead' || phase.kind === 'cleared' || phase.kind === 'practised';

function runWords(content: Content, core: RunCore, typed: readonly string[]): Step {
  const { phase } = core;
  if (isOver(core)) return refused(core, quoteWords(typed), 'run-over');
  if (typed.length === 1 && typed[0]?.toLowerCase() === 'end') return finishTurn(content, core);
  const secret = findSecret(typed);
  if (secret) return tellSecret(core, secret, quoteWords(typed));
  if (isRoomWord(typed[0] ?? '')) return roomWord(content, core, typed, quoteWords(typed));
  const words = withGit(typed);
  const line = quoteWords(words);
  if (messageTooLong(words)) return refused(core, line, 'message-too-long');
  if (phase.kind === 'fight') return fightCommand(content, core, phase.fight, words, line);
  return phase.kind === 'puzzle' ? solve(content, core, words, line) : walkMap(content, core, words, line);
}

const refuse = (state: RunState, line: string, why: Refusal): Outcome => ({ state, events: [{ type: 'refused', line, why }] });

/** Keeps the list of lines that undo has to replay. */
function remember(state: RunState, result: Step, line: string): RunState {
  if (result.newTurn) return withUndo(result.core);
  const changed = result.events.some((e) => (e.type === 'command' && e.changed) || (e.type === 'secret' && e.secret === 'gud') || e.type === 'hooked');
  return { ...result.core, undo: changed ? { ...state.undo, lines: [...state.undo.lines, line] } : state.undo };
}

function runLine(content: Content, state: RunState, text: string): Outcome {
  if (text.length > MAX_LINE) return refuse(state, `${text.slice(0, 40)}...`, 'too-long');
  const tokens = tokenize(text);
  if (!tokens.ok) {
    const output = ['unexpected end of line while looking for a matching quote'];
    return { state, events: [{ type: 'command', line: text, ok: false, changed: false, cost: 0, output, problem: { kind: 'bad-quotes' } }] };
  }
  const [only = []] = tokens.commands;
  if (tokens.commands.length === 1 && only.length === 1 && only[0]?.toLowerCase() === 'undo') return undo(content, state);
  let current = state;
  const events: GameEvent[] = [];
  for (const words of tokens.commands) {
    if (words.length === 0) continue;
    const result = runWords(content, coreOf(current), words);
    events.push(...result.events);
    current = remember(current, result, quoteWords(words));
    if (!result.ok) break;
  }
  return { state: current, events };
}

export function canUndo(state: RunState): boolean {
  if (state.undo.lines.length === 0) return false;
  return state.phase.kind === 'puzzle' || (state.phase.kind === 'fight' && state.undo.used < MODES[state.mode].undos);
}

/** Undo takes back a change, not what the player has already read. */
function keepSecretsOut(core: RunCore, now: RunState): RunCore {
  if (core.phase.kind === 'puzzle' && now.phase.kind === 'puzzle') {
    return { ...core, phase: { kind: 'puzzle', puzzle: { ...core.phase.puzzle, hidden: now.phase.puzzle.hidden } } };
  }
  if (core.phase.kind !== 'fight' || now.phase.kind !== 'fight') return core;
  const still = now.phase.fight.hidden;
  const { fight } = core.phase;
  return { ...core, phase: { kind: 'fight', fight: { ...fight, hidden: fight.hidden.filter((id) => still.includes(id)) } } };
}

/** Goes back to the start of the turn and replays everything but the last change. */
function undo(content: Content, state: RunState): Outcome {
  if (!canUndo(state)) return refuse(state, 'undo', 'no-undo');
  const lines = state.undo.lines.slice(0, -1);
  let core = state.undo.base;
  for (const line of lines) {
    const tokens = tokenize(line);
    core = runWords(content, core, tokens.ok ? (tokens.commands[0] ?? []) : []).core;
  }
  core = keepSecretsOut(core, state);
  const last = state.undo.lines.at(-1) ?? '';
  return { state: { ...core, undo: { base: state.undo.base, lines, used: state.undo.used + 1 } }, events: [{ type: 'undone', line: last }] };
}

export function dispatch(content: Content, state: RunState, action: Action): Outcome {
  switch (action.type) {
    case 'line':
      return runLine(content, state, action.text);
    case 'end-turn':
      return runLine(content, state, 'end');
    case 'undo':
      return undo(content, state);
  }
}
