import { allPaths, commitById, commitElsewhere, createRepo, currentBranch, editFiles, executeWords, headCommit, headId, headTree, matchesIgnore, mergeCommits, reachable, same, statusOf, tokenize } from '../engine/index';
import type { Commit, CommitId, ExecResult, FileVersion, Path, Repo, RepoOptions, VersionId } from '../engine/index';
import { bugsIn, changedFiles, damageHistory, newBugs, oneTimeEffect } from './combat';
import type { Hit } from './combat';
import { effect, readEffects, shiftLine } from './lines';
import { ELITE_HP, strikeStrength } from './modes';
import { pickSome } from './random';
import type { Content, DeckFile, EnemyDef, EnemyState, FightRules, FightState, GameEvent, Mode, Move, Streams } from './types';

export function enemyDef(content: Content, id: string): EnemyDef {
  const def = content.enemies[id];
  if (!def) throw new Error(`No enemy ${id}`);
  return def;
}

export function hitsOn(fight: FightState, repo: Repo, enemy: EnemyState): readonly Hit[] {
  return damageHistory(repo, enemy.branch, new Set(enemy.start), enemy.armour, fight.rules.signed);
}

const sum = (hits: readonly Hit[]): number => hits.reduce((all, { damage }) => all + damage, 0);

export function enemyHp(fight: FightState, repo: Repo, enemy: EnemyState): number {
  return enemy.beaten ? 0 : Math.max(0, enemy.maxHp + enemy.regrown - sum(hitsOn(fight, repo, enemy)));
}

/** The damage an enemy would take if this branch were merged into its own. */
export function waitingDamage(fight: FightState, enemy: EnemyState, from: string): number {
  const { repo, rules } = fight;
  const [tip, other] = [repo.branches.get(enemy.branch), repo.branches.get(from)];
  if (tip === undefined || other === undefined || enemy.beaten) return 0;
  const hits = damageHistory(repo, enemy.branch, new Set(enemy.start), enemy.armour, rules.signed, [other]);
  return sum(hits) - sum(hitsOn(fight, repo, enemy));
}

/** The move it has announced, or one further ahead. */
export function nextMove(enemy: EnemyState, ahead = 0): Move {
  const move = enemy.moves[(enemy.step + ahead) % enemy.moves.length];
  if (!move) throw new Error(`${enemy.def} has no moves`);
  return move;
}

/** Every path with an uncommitted change, bugs included. */
export function changedPaths(repo: Repo): readonly Path[] {
  const { staged, unstaged, untracked, unmerged } = statusOf(repo, headTree(repo));
  return [...new Set([...staged.map((c) => c.path), ...unstaged.map((c) => c.path), ...untracked, ...unmerged])].sort();
}

/** Files whose changes sit in the stash. They're still unfinished work, so they don't change again. */
function stashedPaths(repo: Repo): readonly Path[] {
  return repo.stash.flatMap(({ base, index, workingTree }) => {
    const before = commitById(repo, base).tree;
    return allPaths(before, index, workingTree).filter((path) => !same(before.get(path), index.get(path)) || !same(before.get(path), workingTree.get(path)));
  });
}

// ---- Starting a fight and a turn ----

export interface FightSetup {
  readonly enemy: string;
  readonly extra: Move | null; // an elite's extra move
  readonly deck: readonly DeckFile[];
  readonly fresh: readonly Path[]; // not tracked yet
  readonly rules: FightRules;
  readonly settings: RepoOptions;
}

export function startFight(content: Content, setup: FightSetup, streams: Streams): FightStep {
  const def = enemyDef(content, setup.enemy);
  const deck = def.opening?.deck ?? setup.deck;
  const known = deck.filter(({ path }) => !setup.fresh.includes(path));
  const files = new Map(known.map(({ path, line }, i) => [path, { id: `v${i}`, line: def.opening?.start ?? line }] as const));
  const home = def.start ?? 'main';
  const paths = [...new Set([...def.stands, home])].filter((name) => name !== 'main').map((name) => `git branch ${name}`);
  const first = createRepo(files, `meet the ${def.name.toLowerCase()}`, setup.settings);
  const repo = [...paths, ...(home === 'main' ? [] : [`git switch ${home}`])].reduce((next, line) => runWords(next, line).repo, first);
  const enemies = def.stands.map((branch, at): EnemyState => ({
    def: def.id,
    branch,
    start: [headId(repo)],
    elite: setup.extra !== null,
    maxHp: setup.extra ? Math.round((def.hp * ELITE_HP) / 100) : def.hp,
    armour: def.armour,
    moves: setup.extra && at === 0 ? [...def.moves, setup.extra] : def.moves, // one of a group is enough
    always: def.always ?? null,
    regrows: def.regrows ?? false,
    regrown: 0,
    beaten: false,
    step: 0,
    chill: 0,
    chillSeen: [],
  }));
  const fight: FightState = {
    rules: setup.rules,
    repo,
    enemies,
    home,
    locked: def.locked ? def.stands : [],
    deck,
    turn: 1,
    focus: setup.rules.focus,
    block: 0,
    blockSeen: [...files.values()].map((file) => file.id),
    hidden: [],
    disguise: null,
    nextVersion: known.length,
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

/** A few random deck files change, as long as there's room for them. */
export function draw(fight: FightState, streams: Streams): FightStep {
  const changed = changedPaths(fight.repo);
  const room = Math.min(fight.rules.files, Math.max(0, fight.rules.space - changed.length));
  const aside = stashedPaths(fight.repo);
  const free = fight.deck.filter(({ path }) => !changed.includes(path) && !aside.includes(path));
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

/** A protected branch only takes commits that arrive by merge. */
export function breaksProtection(fight: FightState, after: Repo): boolean {
  return fight.locked.some((name) => {
    const tip = after.branches.get(name);
    return tip !== undefined && !fight.repo.commits.has(tip) && commitById(after, tip).parents.length < 2;
  });
}

/** The lines that came out of a merge conflict. Each one is its file's base from now on. */
function keptLines(repo: Repo, commit: Commit, deck: readonly DeckFile[]): readonly DeckFile[] {
  const [ours, theirs] = commit.parents;
  if (ours === undefined || theirs === undefined) return [];
  return [...mergeCommits(repo, ours, theirs).conflicts.keys()].flatMap((path) => {
    const line = commit.tree.get(path)?.line ?? '';
    const base = deck.find((file) => file.path === path);
    return base && base.line !== line && readEffects(line).length > 0 ? [{ path, line }] : [];
  });
}

function settleEnemy(fight: FightState, after: Repo, enemy: EnemyState, at: number): { enemy: EnemyState; events: GameEvent[] } {
  if (enemy.beaten) return { enemy, events: [] };
  const events: GameEvent[] = [];
  const before = fight.repo;
  const old = hitsOn(fight, before, enemy);
  const hits = hitsOn(fight, after, enemy);
  for (const hit of hits.filter(({ commit }) => !old.some((o) => o.commit === commit))) events.push({ type: 'hit', enemy: at, ...hit });
  const gone = old.filter(({ commit }) => !hits.some((h) => h.commit === commit));
  if (gone.length > 0) events.push({ type: 'healed', enemy: at, amount: sum(gone) });

  const known = new Set(reachable(before, ...tipOf(before, enemy.branch)).map(({ id }) => id));
  const arrived = reachable(after, ...tipOf(after, enemy.branch)).map(({ id }) => id).filter((id) => !known.has(id));
  const chill = oneTimeEffect(after, arrived, 'chill', enemy.chillSeen);
  if (chill.amount > 0) events.push({ type: 'chill', enemy: at, amount: chill.amount });

  const beaten = enemyHp(fight, after, enemy) === 0;
  if (beaten) events.push({ type: 'beaten', enemy: at });
  return { enemy: { ...enemy, beaten, chill: enemy.chill + chill.amount, chillSeen: chill.seen }, events };
}

const tipOf = (repo: Repo, branch: string): readonly CommitId[] => {
  const tip = repo.branches.get(branch);
  return tip === undefined ? [] : [tip];
};

/** Compares the repository before and after. It never asks which command made the change. */
export function settle(fight: FightState, after: Repo): { readonly fight: FightState; readonly events: readonly GameEvent[] } {
  const before = fight.repo;
  if (before === after) return { fight, events: [] };
  const events: GameEvent[] = [];
  const made = newCommits(before, after);
  if (made.length > 0) {
    const commits = made.map((id) => commitById(after, id));
    events.push({ type: 'landed', commits: commits.map((c) => ({ id: c.id, message: c.message, bugs: bugsIn(c).length, byEnemy: c.author === 'enemy' })) });
  }
  const block = oneTimeEffect(after, made, 'block', fight.blockSeen);
  const clean = made.map((id) => commitById(after, id)).filter((commit) => commit.author === 'player' && newBugs(after, commit).length === 0);
  const gained = block.amount + clean.length * fight.rules.ci;
  if (gained > 0) events.push({ type: 'block', amount: gained });
  const enemies = fight.enemies.map((enemy, at) => {
    const settled = settleEnemy(fight, after, enemy, at);
    events.push(...settled.events);
    return settled.enemy;
  });
  const kept = made.flatMap((id) => keptLines(after, commitById(after, id), fight.deck));
  events.push(...kept.map((file) => ({ type: 'kept' as const, ...file })));
  const deck = fight.deck.map((file) => kept.find(({ path }) => path === file.path) ?? file);
  return { fight: { ...fight, repo: after, enemies, deck, block: fight.block + gained, blockSeen: block.seen }, events };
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

export interface TurnState {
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

function typeCommand(turn: TurnState, at: number, line: string): TurnState {
  const before = turn.fight.repo;
  const result = runWords(before, line);
  const settled = settle(turn.fight, result.repo);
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
  if (changedPaths(turn.fight.repo).length >= turn.fight.rules.space) {
    return { ...turn, events: [...turn.events, { type: 'dropped', enemy: at, path: null, ignored: false }] };
  }
  const path = freeName(turn.fight.repo, name);
  const { fight } = writeFile(turn.fight, path, line);
  return { ...turn, fight, events: [...turn.events, { type: 'dropped', enemy: at, path, ignored: matchesIgnore(fight.repo, path) }] };
}

const asEnemy = (before: Repo, after: Repo): Repo => ({
  ...after,
  commits: new Map([...after.commits].map(([id, commit]) => [id, before.commits.has(id) ? commit : { ...commit, author: 'enemy' }])),
});

/** Commits a file of its own to whatever branch the player is on. Only that file, so staged work stays staged. */
function sabotage(turn: TurnState, at: number, move: Extract<Move, { kind: 'sabotage' }>): TurnState {
  const before = turn.fight.repo;
  const path = freeName(before, move.name);
  const written = writeFile(turn.fight, path, move.line);
  const line = `git commit -m "${move.message}" ${path}`;
  const added = runWords(written.fight.repo, `git add ${path}`);
  const result = added.ok ? runWords(added.repo, line) : added;
  const stopped = result.ok && breaksProtection(turn.fight, result.repo);
  const ok = result.ok && !stopped;
  const settled = ok ? settle({ ...written.fight, repo: before }, asEnemy(before, result.repo)) : { fight: turn.fight, events: [] };
  const output = stopped ? ['protected branch hook declined'] : result.output;
  const event: GameEvent = { type: 'enemy-commit', enemy: at, line, branch: currentBranch(before) ?? 'HEAD', path, says: move.line, ok, output };
  return { ...turn, fight: settled.fight, events: [...turn.events, event, ...settled.events] };
}

/** The files in the player's latest commit on the branch they started on. */
function latestWork(fight: FightState): readonly Path[] {
  const tip = fight.repo.branches.get(fight.home);
  const start = new Set(fight.enemies.flatMap((enemy) => enemy.start));
  const mine = tip === undefined ? [] : reachable(fight.repo, tip).filter((c) => c.author === 'player' && c.parents.length < 2 && !start.has(c.id));
  const last = mine.at(-1);
  return last ? changedFiles(fight.repo, last).filter(([, file]) => effect(file.line, 'hurt') === 0).map(([path]) => path) : [];
}

/** Copies one of those files, badly, and commits it from its own worktree. Git allows that only while nobody else is on the branch. */
function crack(turn: TurnState, at: number, line: string): TurnState {
  const { fight } = turn;
  const branch = fight.enemies[at]?.branch ?? '';
  const files = latestWork(fight);
  const path = files[fight.turn % Math.max(1, files.length)] ?? null;
  const event = { type: 'enemy-commit' as const, enemy: at, line: 'git commit -am "reflection"', branch, path, says: line, ok: path !== null, output: [] };
  if (path === null) return { ...turn, events: [...turn.events, event] };
  if (currentBranch(fight.repo) === branch || !fight.repo.branches.has(branch)) {
    const output = [`fatal: '${branch}' is already used by worktree at '/dungeon'`];
    return { ...turn, events: [...turn.events, { ...event, ok: false, output }] };
  }
  const file: FileVersion = { id: `v${fight.nextVersion}`, line };
  const after = commitElsewhere(fight.repo, branch, new Map([[path, file]]), 'reflection', 'enemy');
  const settled = settle({ ...fight, nextVersion: fight.nextVersion + 1 }, after);
  return { ...turn, fight: settled.fight, events: [...turn.events, event, ...settled.events] };
}

/** Fallen heads grow back unless every one of them is down. */
function regrow(turn: TurnState): TurnState {
  const { fight } = turn;
  const back = fight.enemies.flatMap((enemy, at) => (enemy.regrows && enemy.beaten ? [at] : []));
  if (back.length === 0 || turn.hp === 0 || fight.enemies.every((enemy) => enemy.beaten)) return turn;
  const enemies = fight.enemies.map((enemy, at) => (back.includes(at) ? { ...enemy, beaten: false, regrown: sum(hitsOn(fight, fight.repo, enemy)) } : enemy));
  return { ...turn, fight: { ...fight, enemies }, events: [...turn.events, ...back.map((enemy) => ({ type: 'regrown' as const, enemy }))] };
}

function takeTurn(mode: Mode, turn: TurnState, at: number): TurnState {
  const enemy = turn.fight.enemies[at];
  if (!enemy || enemy.beaten || turn.hp === 0) return turn;
  const enemies = turn.fight.enemies.map((e, i) => (i === at ? { ...e, step: e.step + 1 } : e));
  const moved = makeMove(mode, { ...turn, fight: { ...turn.fight, enemies } }, at, nextMove(enemy));
  return enemy.always && moved.hp > 0 ? makeMove(mode, moved, at, enemy.always) : moved;
}

function makeMove(mode: Mode, next: TurnState, at: number, move: Move): TurnState {
  const enemy = next.fight.enemies[at];
  if (!enemy) return next;
  switch (move.kind) {
    case 'strike':
      return strike(next, enemy, at, strikeStrength(mode, move.amount));
    case 'git':
      return typeCommand(next, at, move.command);
    case 'drop':
      return dropFile(next, at, move.name, move.line);
    case 'disguise':
      return { ...next, fight: { ...next.fight, disguise: move.line }, events: [...next.events, { type: 'disguised', enemy: at }] };
    case 'sabotage':
      return sabotage(next, at, move);
    case 'crack':
      return crack(next, at, move.line);
  }
}

/** Bugs hurt first, then every enemy makes the move it announced. */
export function endTurn(mode: Mode, fight: FightState, hp: number): TurnState {
  const bugs = bugsIn(headCommit(fight.repo));
  const pain = bugs.reduce((all, [, file]) => all + effect(file.line, 'hurt'), 0);
  const events: GameEvent[] = [{ type: 'turn-ended' }];
  if (pain > 0) events.push({ type: 'bug-pain', amount: pain, paths: bugs.map(([path]) => path) });
  let turn: TurnState = { fight, hp: Math.max(0, hp - pain), events };
  for (let at = 0; at < fight.enemies.length; at += 1) turn = takeTurn(mode, turn, at);
  return regrow(turn);
}

export function startTurn(fight: FightState, streams: Streams): FightStep {
  return draw({ ...fight, turn: fight.turn + 1, focus: fight.rules.focus, block: 0 }, streams);
}
