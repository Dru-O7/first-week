import { commitById, createRepo, editFiles, executeWords, headCommit, headId, headTree, reachable, statusOf, tokenize } from '../engine/index';
import type { CommitId, ExecResult, FileVersion, Path, Repo, VersionId } from '../engine/index';
import { bugsIn, damageHistory, oneTimeEffect } from './combat';
import type { Hit } from './combat';
import { effect, shiftLine } from './lines';
import { FILES_PER_TURN, FOCUS, MAX_CHANGED, strikeStrength } from './modes';
import { pickSome } from './random';
import type { Content, EnemyDef, EnemyState, FightState, GameEvent, Mode, Move, Streams } from './types';

export function enemyDef(content: Content, id: string): EnemyDef {
  const def = content.enemies[id];
  if (!def) throw new Error(`No enemy ${id}`);
  return def;
}

export function hitsOn(content: Content, repo: Repo, enemy: EnemyState): readonly Hit[] {
  return damageHistory(repo, enemy.branch, new Set(enemy.start), enemyDef(content, enemy.def).armour);
}

const sum = (hits: readonly Hit[]): number => hits.reduce((all, { damage }) => all + damage, 0);

export function enemyHp(content: Content, repo: Repo, enemy: EnemyState): number {
  return enemy.beaten ? 0 : Math.max(0, enemyDef(content, enemy.def).hp - sum(hitsOn(content, repo, enemy)));
}

export function nextMove(content: Content, enemy: EnemyState): Move {
  const { moves } = enemyDef(content, enemy.def);
  const move = moves[enemy.step % moves.length];
  if (!move) throw new Error(`${enemy.def} has no moves`);
  return move;
}

/** Every path with an uncommitted change, bugs included. */
export function changedPaths(repo: Repo): readonly Path[] {
  const { staged, unstaged, untracked, unmerged } = statusOf(repo, headTree(repo));
  return [...new Set([...staged.map((c) => c.path), ...unstaged.map((c) => c.path), ...untracked, ...unmerged])].sort();
}

// ---- Starting a fight and a turn ----

export function startFight(content: Content, id: string, runDeck: FightState['deck'], streams: Streams): FightStep {
  const def = enemyDef(content, id);
  const deck = def.opening?.deck ?? runDeck;
  const files = new Map(deck.map(({ path, line }, i) => [path, { id: `v${i}`, line: def.opening?.start ?? line }] as const));
  const repo = createRepo(files, `meet the ${def.name.toLowerCase()}`);
  const start = headId(repo);
  const fight: FightState = {
    repo,
    enemies: [{ def: id, branch: 'main', start: [start], beaten: false, step: 0, chill: 0, chillSeen: [] }],
    deck,
    turn: 1,
    focus: FOCUS,
    block: 0,
    blockSeen: [...files.values()].map((file) => file.id),
    hidden: [],
    disguise: null,
    nextVersion: deck.length,
  };
  const opening = def.opening?.draw;
  if (!opening) return draw(fight, streams);
  const drawn = opening.reduce((next, { path, line }) => writeFile(next, path, line).fight, fight);
  return { fight: drawn, streams, events: [{ type: 'drawn', paths: opening.map(({ path }) => path) }] };
}

export interface FightStep {
  readonly fight: FightState;
  readonly streams: Streams;
  readonly events: readonly GameEvent[];
}

/** An edit in the working tree. Every edit is a new version, even when the text is the same. */
function writeFile(fight: FightState, path: Path, line: string): { readonly fight: FightState; readonly id: VersionId } {
  const file: FileVersion = { id: `v${fight.nextVersion}`, line };
  return { fight: { ...fight, repo: editFiles(fight.repo, [[path, file]]), nextVersion: fight.nextVersion + 1 }, id: file.id };
}

/** Four random deck files change, as long as there's room for them. */
export function draw(fight: FightState, streams: Streams): FightStep {
  const changed = changedPaths(fight.repo);
  const room = Math.min(FILES_PER_TURN, Math.max(0, MAX_CHANGED - changed.length));
  const free = fight.deck.filter(({ path }) => !changed.includes(path));
  const [picked, afterPick] = pickSome(streams.draws, free, room);
  let next = fight;
  let draws = afterPick;
  for (const { path, line } of picked) {
    const committed = headTree(fight.repo).get(path)?.line;
    const choices = [-1, 0, 1].map((by) => shiftLine(line, by)).filter((text) => text !== committed);
    const [[chosen = line], after] = pickSome(draws, choices, 1);
    draws = after;
    next = writeFile(next, path, chosen).fight;
  }
  const masked = wearDisguise(next, picked.map(({ path }) => path), streams.enemies);
  const paths = picked.map(({ path }) => path).sort();
  return { fight: masked.fight, streams: { ...streams, draws, enemies: masked.enemies }, events: [{ type: 'drawn', paths }] };
}

/** The Mimic swaps one of the new cards for its own line. Only tracked files, because Git can't restore others. */
function wearDisguise(fight: FightState, paths: readonly Path[], stream: number): { fight: FightState; enemies: number } {
  const tracked = paths.filter((path) => fight.repo.index.has(path));
  if (fight.disguise === null || tracked.length === 0) return { fight, enemies: stream };
  const [[path = ''], enemies] = pickSome(stream, tracked, 1);
  const written = writeFile(fight, path, fight.disguise);
  return { fight: { ...written.fight, hidden: [...fight.hidden, written.id], disguise: null }, enemies };
}

// ---- What a changed repository means for the fight ----

function newCommits(before: Repo, after: Repo): readonly CommitId[] {
  return [...after.commits.keys()].filter((id) => !before.commits.has(id));
}

/** 1 focus if the command made a commit or moved an existing branch. Nothing else costs anything. */
export function focusCost(before: Repo, after: Repo): number {
  if (before === after) return 0;
  const moved = [...before.branches].some(([name, id]) => after.branches.has(name) && after.branches.get(name) !== id);
  return moved || after.commits.size > before.commits.size ? 1 : 0;
}

function settleEnemy(content: Content, before: Repo, after: Repo, enemy: EnemyState, at: number): { enemy: EnemyState; events: GameEvent[] } {
  if (enemy.beaten) return { enemy, events: [] };
  const events: GameEvent[] = [];
  const old = hitsOn(content, before, enemy);
  const hits = hitsOn(content, after, enemy);
  for (const hit of hits.filter(({ commit }) => !old.some((o) => o.commit === commit))) events.push({ type: 'hit', enemy: at, ...hit });
  const gone = old.filter(({ commit }) => !hits.some((h) => h.commit === commit));
  if (gone.length > 0) events.push({ type: 'healed', enemy: at, amount: sum(gone) });

  const known = new Set(reachable(before, ...tipOf(before, enemy.branch)).map(({ id }) => id));
  const arrived = reachable(after, ...tipOf(after, enemy.branch)).map(({ id }) => id).filter((id) => !known.has(id));
  const chill = oneTimeEffect(after, arrived, 'chill', enemy.chillSeen);
  if (chill.amount > 0) events.push({ type: 'chill', enemy: at, amount: chill.amount });

  const beaten = enemyHp(content, after, enemy) === 0;
  if (beaten) events.push({ type: 'beaten', enemy: at });
  return { enemy: { ...enemy, beaten, chill: enemy.chill + chill.amount, chillSeen: chill.seen }, events };
}

const tipOf = (repo: Repo, branch: string): readonly CommitId[] => {
  const tip = repo.branches.get(branch);
  return tip === undefined ? [] : [tip];
};

/** Compares the repository before and after. It never asks which command made the change. */
export function settle(content: Content, fight: FightState, after: Repo): { readonly fight: FightState; readonly events: readonly GameEvent[] } {
  const before = fight.repo;
  if (before === after) return { fight, events: [] };
  const events: GameEvent[] = [];
  const made = newCommits(before, after);
  if (made.length > 0) {
    const commits = made.map((id) => commitById(after, id));
    events.push({ type: 'landed', commits: commits.map((c) => ({ id: c.id, message: c.message, bugs: bugsIn(c).length })) });
  }
  const block = oneTimeEffect(after, made, 'block', fight.blockSeen);
  if (block.amount > 0) events.push({ type: 'block', amount: block.amount });
  const enemies = fight.enemies.map((enemy, at) => {
    const settled = settleEnemy(content, before, after, enemy, at);
    events.push(...settled.events);
    return settled.enemy;
  });
  return { fight: { ...fight, repo: after, enemies, block: fight.block + block.amount, blockSeen: block.seen }, events };
}

/** Anything a command printed is no longer a secret. */
export function unmask(fight: FightState, shown: readonly VersionId[]): { readonly fight: FightState; readonly events: readonly GameEvent[] } {
  const seen = fight.hidden.filter((id) => shown.includes(id));
  if (seen.length === 0) return { fight, events: [] };
  const places = [fight.repo.workingTree, fight.repo.index, headTree(fight.repo)].flatMap((tree) => [...tree]);
  const paths = [...new Set(places.filter(([, file]) => seen.includes(file.id)).map(([path]) => path))];
  return { fight: { ...fight, hidden: fight.hidden.filter((id) => !seen.includes(id)) }, events: [{ type: 'unmasked', paths }] };
}

// ---- The end of a turn ----

interface TurnState {
  readonly fight: FightState;
  readonly hp: number;
  readonly events: readonly GameEvent[];
}

/** Uncommitted versions that a command destroyed. */
function lostPaths(before: Repo, after: Repo): readonly Path[] {
  const kept = new Set([...after.workingTree.values(), ...after.index.values()].map((file) => file.id));
  const committed = new Set([...before.commits.values()].flatMap((c) => [...c.tree.values()].map((file) => file.id)));
  const had = [...before.index, ...before.workingTree].filter(([, file]) => !committed.has(file.id) && !kept.has(file.id));
  return [...new Set(had.map(([path]) => path))].sort();
}

export function runWords(repo: Repo, line: string): ExecResult {
  const tokens = tokenize(line);
  return executeWords(repo, tokens.ok ? (tokens.commands[0] ?? []) : []);
}

function strike(turn: TurnState, enemy: EnemyState, at: number, strength: number): TurnState {
  const left = Math.max(0, strength - enemy.chill);
  const absorbed = Math.min(turn.fight.block, left);
  const enemies = turn.fight.enemies.map((e, i) => (i === at ? { ...e, chill: 0 } : e));
  return {
    fight: { ...turn.fight, enemies, block: turn.fight.block - absorbed },
    hp: Math.max(0, turn.hp - (left - absorbed)),
    events: [...turn.events, { type: 'strike', enemy: at, amount: left - absorbed, absorbed, chilled: strength - left }],
  };
}

function typeCommand(content: Content, turn: TurnState, at: number, line: string): TurnState {
  const before = turn.fight.repo;
  const result = runWords(before, line);
  const settled = settle(content, turn.fight, result.repo);
  const lost = lostPaths(before, result.repo);
  const event: GameEvent = { type: 'enemy-command', enemy: at, line, ok: result.ok, output: result.output, lost };
  return { ...turn, fight: settled.fight, events: [...turn.events, event, ...settled.events] };
}

/** `typo.bug`, then `typo2.bug` and so on, so a new bug never overwrites an old one. */
function freeName(repo: Repo, name: string): Path {
  const [stem = name, ending = ''] = name.split('.');
  const taken = (path: Path): boolean => repo.workingTree.has(path) || repo.index.has(path) || headTree(repo).has(path);
  let path = name;
  for (let i = 2; taken(path); i += 1) path = `${stem}${i}.${ending}`;
  return path;
}

function dropFile(turn: TurnState, at: number, name: string, line: string): TurnState {
  if (changedPaths(turn.fight.repo).length >= MAX_CHANGED) {
    return { ...turn, events: [...turn.events, { type: 'dropped', enemy: at, path: null }] };
  }
  const path = freeName(turn.fight.repo, name);
  return { ...turn, fight: writeFile(turn.fight, path, line).fight, events: [...turn.events, { type: 'dropped', enemy: at, path }] };
}

function makeMove(content: Content, mode: Mode, turn: TurnState, at: number): TurnState {
  const enemy = turn.fight.enemies[at];
  if (!enemy || enemy.beaten || turn.hp === 0) return turn;
  const move = nextMove(content, enemy);
  const enemies = turn.fight.enemies.map((e, i) => (i === at ? { ...e, step: e.step + 1 } : e));
  const next = { ...turn, fight: { ...turn.fight, enemies } };
  switch (move.kind) {
    case 'strike':
      return strike(next, enemy, at, strikeStrength(mode, move.amount));
    case 'git':
      return typeCommand(content, next, at, move.command);
    case 'drop':
      return dropFile(next, at, move.name, move.line);
    case 'disguise':
      return { ...next, fight: { ...next.fight, disguise: move.line }, events: [...next.events, { type: 'disguised', enemy: at }] };
  }
}

/** Bugs hurt first, then every enemy makes the move it announced. */
export function endTurn(content: Content, mode: Mode, fight: FightState, hp: number): TurnState {
  const bugs = bugsIn(headCommit(fight.repo));
  const pain = bugs.reduce((all, [, file]) => all + effect(file.line, 'hurt'), 0);
  const events: GameEvent[] = [{ type: 'turn-ended' }];
  if (pain > 0) events.push({ type: 'bug-pain', amount: pain, paths: bugs.map(([path]) => path) });
  let turn: TurnState = { fight, hp: Math.max(0, hp - pain), events };
  for (let at = 0; at < fight.enemies.length; at += 1) turn = makeMove(content, mode, turn, at);
  return turn;
}

export function startTurn(fight: FightState, streams: Streams): FightStep {
  return draw({ ...fight, turn: fight.turn + 1, focus: FOCUS, block: 0 }, streams);
}
