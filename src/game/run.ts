import { COMMAND_NAMES, closest, currentBranch, executeWords, quoteWords, tokenize } from '../engine/index';
import type { ExecResult } from '../engine/index';
import { enemyDef, endTurn, focusCost, settle, startFight, startTurn, unmask } from './fight';
import { chosenRoom, clearRoom, keepsPaths, openFork, startMap } from './map';
import { MAX_LINE, MAX_MESSAGE, MODES } from './modes';
import { startStreams } from './random';
import type { Action, Content, DeathCause, FightState, GameEvent, LoggedCommit, Mode, Outcome, Refusal, RunCore, RunState, Secret } from './types';

interface Step {
  readonly core: RunCore;
  readonly events: readonly GameEvent[];
  readonly ok: boolean; // false stops a chain of && commands
  readonly newTurn: boolean; // undo can't go back past this
}

const step = (core: RunCore, events: readonly GameEvent[], ok = true, newTurn = false): Step => ({ core, events, ok, newTurn });

const withUndo = (core: RunCore): RunState => ({ ...core, undo: { base: core, lines: [], used: 0 } });

function coreOf({ undo: _undo, ...core }: RunState): RunCore {
  return core;
}

export function startRun(content: Content, seed: string, mode: Mode): Outcome {
  const streams = startStreams(seed);
  const begun = startFight(content, content.firstEnemy, content.deck, streams);
  const core: RunCore = {
    seed,
    mode,
    hp: MODES[mode].hp,
    streams: begun.streams,
    deck: content.deck,
    map: startMap(),
    room: 'main',
    remaining: content.path,
    beaten: [],
    phase: { kind: 'fight', fight: begun.fight },
    commits: [],
    lost: { lost: [], lostTo: null },
    gudUsed: false,
  };
  return { state: withUndo(core), events: [{ type: 'entered', enemy: content.firstEnemy }, ...begun.events] };
}

// ---- Between fights ----

function enterRoom(content: Content, core: RunCore, enemy: string, branch: string): Step {
  const begun = startFight(content, enemy, core.deck, core.streams);
  const next: RunCore = {
    ...core,
    streams: begun.streams,
    room: branch,
    remaining: core.remaining.filter((id) => id !== enemy),
    phase: { kind: 'fight', fight: begun.fight },
    lost: { lost: [], lostTo: null },
  };
  return step(next, [{ type: 'entered', enemy }, ...begun.events], true, true);
}

function winFight(content: Content, core: RunCore, fight: FightState): Step {
  const enemy = fight.enemies[0]?.def ?? content.firstEnemy;
  const map = clearRoom(core.map, core.room, enemyDef(content, enemy).name);
  const won: GameEvent = { type: 'won', enemy, fight };
  const beaten = [...core.beaten, enemy];
  if (core.remaining.length === 0) {
    return step({ ...core, map, beaten, phase: { kind: 'cleared' } }, [won, { type: 'cleared' }], true, true);
  }
  const fork = openFork(content, map, core.remaining, core.streams.map);
  const { options } = fork;
  const next: RunCore = { ...core, map: fork.map, beaten, streams: { ...core.streams, map: fork.stream }, phase: { kind: 'fork', options } };
  return step(next, [won, { type: 'fork', options }], true, true);
}

function commandEvent(line: string, result: ExecResult, changed: boolean, cost: number): GameEvent {
  return { type: 'command', line, ok: result.ok, changed, cost, output: result.output, problem: result.problem };
}

function walkMap(content: Content, core: RunCore, words: readonly string[], line: string): Step {
  if (core.phase.kind !== 'fork') return step(core, []);
  const result = executeWords(core.map, words);
  if (!keepsPaths(core.map, result.repo)) return step(core, [{ type: 'refused', line, why: 'path-fixed' }], false);
  const event = commandEvent(line, result, result.repo !== core.map, 0);
  const next = { ...core, map: result.repo };
  const room = chosenRoom(result.repo, core.phase.options);
  if (!room) return step(next, [event], result.ok);
  const entered = enterRoom(content, next, room.enemy, room.branch);
  return { ...entered, events: [event, ...entered.events] };
}

// ---- In a fight ----

function logCommits(core: RunCore, fight: FightState, events: readonly GameEvent[]): readonly LoggedCommit[] {
  const enemy = fight.enemies[0]?.def ?? '';
  const landed = events.flatMap((event) => (event.type === 'landed' ? event.commits : []));
  return [...core.commits, ...landed.map(({ id, message }) => ({ id, message: message.split('\n')[0] ?? '', enemy }))];
}

function fightCommand(content: Content, core: RunCore, fight: FightState, words: readonly string[], line: string): Step {
  const result = executeWords(fight.repo, words);
  const cost = focusCost(fight.repo, result.repo);
  if (cost > fight.focus) return step(core, [{ type: 'refused', line, why: 'no-focus' }], false);
  const settled = settle(content, { ...fight, focus: fight.focus - cost }, result.repo);
  const seen = unmask(settled.fight, result.shown);
  const events = [commandEvent(line, result, result.repo !== fight.repo, cost), ...settled.events, ...seen.events];
  const next: RunCore = { ...core, commits: logCommits(core, fight, settled.events), phase: { kind: 'fight', fight: seen.fight } };
  if (!seen.fight.enemies.every((enemy) => enemy.beaten)) return step(next, events, result.ok);
  const won = winFight(content, next, seen.fight);
  return { ...won, events: [...events, ...won.events] };
}

function deathCause(core: RunCore, fight: FightState, events: readonly GameEvent[]): DeathCause {
  const struck = events.some((event) => event.type === 'strike');
  const here = currentBranch(fight.repo) ?? 'a detached HEAD';
  const away = fight.enemies.some((enemy) => enemy.branch === here) ? null : here;
  return { enemy: fight.enemies[0]?.def ?? '', by: struck ? 'strike' : 'bugs', away, ...core.lost };
}

function finishTurn(content: Content, core: RunCore): Step {
  if (core.phase.kind !== 'fight') return step(core, [{ type: 'refused', line: 'end', why: 'no-turn' }], false);
  const { fight } = core.phase;
  const ended = endTurn(content, core.mode, fight, core.hp);
  let lost = core.lost;
  for (const event of ended.events) {
    if (event.type === 'enemy-command' && event.lost.length > 0) lost = { lost: event.lost, lostTo: event.line };
  }
  const after: RunCore = { ...core, hp: ended.hp, lost };
  if (ended.hp === 0) {
    const cause = deathCause(after, fight, ended.events);
    return step({ ...after, phase: { kind: 'dead', cause, fight: ended.fight } }, [...ended.events, { type: 'died', cause }], false, true);
  }
  const begun = startTurn(ended.fight, core.streams);
  const next: RunCore = { ...after, streams: begun.streams, phase: { kind: 'fight', fight: begun.fight } };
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

function runWords(content: Content, core: RunCore, typed: readonly string[]): Step {
  if (core.phase.kind === 'dead' || core.phase.kind === 'cleared') {
    return step(core, [{ type: 'refused', line: quoteWords(typed), why: 'run-over' }], false);
  }
  if (typed.length === 1 && typed[0]?.toLowerCase() === 'end') return finishTurn(content, core);
  const secret = findSecret(typed);
  if (secret) return tellSecret(core, secret, quoteWords(typed));
  const words = withGit(typed);
  const line = quoteWords(words);
  if (messageTooLong(words)) return step(core, [{ type: 'refused', line, why: 'message-too-long' }], false);
  return core.phase.kind === 'fork' ? walkMap(content, core, words, line) : fightCommand(content, core, core.phase.fight, words, line);
}

const refuse = (state: RunState, line: string, why: Refusal): Outcome => ({ state, events: [{ type: 'refused', line, why }] });

/** Keeps the list of lines that undo has to replay. */
function remember(state: RunState, result: Step, line: string): RunState {
  if (result.newTurn) return withUndo(result.core);
  const changed = result.events.some((e) => (e.type === 'command' && e.changed) || (e.type === 'secret' && e.secret === 'gud'));
  return { ...result.core, undo: changed ? { ...state.undo, lines: [...state.undo.lines, line] } : state.undo };
}

function runLine(content: Content, state: RunState, text: string): Outcome {
  if (text.length > MAX_LINE) return refuse(state, `${text.slice(0, 40)}...`, 'too-long');
  const tokens = tokenize(text);
  if (!tokens.ok) {
    const output = ['unexpected end of line while looking for a matching quote'];
    return { state, events: [{ type: 'command', line: text, ok: false, changed: false, cost: 0, output, problem: { kind: 'bad-quotes' } }] };
  }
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
  return state.phase.kind === 'fight' && state.undo.lines.length > 0 && state.undo.used < MODES[state.mode].undos;
}

/** Undo takes back a change, not what the player has already read. */
function keepSecretsOut(core: RunCore, now: RunState): RunCore {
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
