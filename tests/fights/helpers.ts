import { execute } from '../../src/engine/index';
import { lay, relicPath, startMap } from '../../src/game/map';
import { openFork } from '../../src/game/rooms';
import { CONTENT } from '../../src/content/index';
import { NEW_PLAYER, dispatch, situationOf, startRun } from '../../src/game/index';
import type { DeckFile, FightState, GameEvent, Mode, Room, RunStart, RunState, Situation } from '../../src/game/index';

/** Has met the Slime and finished every lesson. */
export const VETERAN: RunStart = { firstRun: false, learned: Object.keys(CONTENT.puzzles), stars: 0, practice: null };

export interface Setup {
  readonly seed?: string;
  readonly mode?: Mode;
  readonly relics?: readonly string[];
  readonly files?: readonly DeckFile[]; // more files in the deck
  readonly start?: RunStart;
  readonly act?: number; // 0 for the first. Act 2 starts with 3 focus
}

export class Player {
  state: RunState;
  events: readonly GameEvent[];
  readonly all: GameEvent[] = [];

  constructor(seed = 'TEST', mode: Mode = 'standard', start: RunStart = NEW_PLAYER) {
    const begun = startRun(CONTENT, seed, mode, start);
    this.state = begun.state;
    this.events = begun.events;
  }

  type(line: string): this {
    const { state, events } = dispatch(CONTENT, this.state, { type: 'line', text: line });
    this.state = state;
    this.events = events;
    this.all.push(...events);
    return this;
  }

  undo(): this {
    const { state, events } = dispatch(CONTENT, this.state, { type: 'undo' });
    this.state = state;
    this.events = events;
    return this;
  }

  get s(): Situation {
    return situationOf(CONTENT, this.state);
  }

  get fight(): FightState {
    if (this.state.phase.kind !== 'fight') throw new Error(`Not in a fight: ${this.state.phase.kind}`);
    return this.state.phase.fight;
  }

  get hp(): number {
    return this.s.enemies[0]?.hp ?? 0;
  }

  /** Walks into the first fork's room with this enemy, on the first seed that offers one. */
  static facing(enemy: string, seed = 'TEST', mode: Mode = 'standard'): Player {
    for (let i = 0; i < 40; i += 1) {
      const player = new Player(`${seed}-${i}`, mode, VETERAN);
      const room = player.s.options.find((option) => 'enemy' in option && option.enemy === enemy);
      if (room) return player.type(`git switch ${room.branch}`);
    }
    throw new Error(`No fork offers ${enemy}`);
  }

  /** Stands at a fork whose only path is this room, with some things already collected. */
  static before(room: Room, { seed = 'TEST', mode = 'standard', relics = [], files = [], start = VETERAN, act = 0 }: Setup = {}): Player {
    const player = new Player(seed, mode, { ...start, firstRun: false });
    const found = [...files, ...relics.map((id) => ({ path: relicPath(id), line: id }))];
    const map = found.length === 0 ? startMap(CONTENT.deck) : execute(lay(startMap(CONTENT.deck), found), 'git add . && git commit -m found').repo;
    const { undo: _undo, ...core } = player.state;
    const next = openFork({ ...core, map, act, focus: core.focus + Math.min(act, 1), plan: [[room], [room]] }).core;
    player.state = { ...next, undo: { base: next, lines: [], used: 0 } };
    return player;
  }

  static in(room: Room, setup: Setup = {}): Player {
    return Player.before(room, setup).type(`git switch ${room.branch}`);
  }
}

export const boss: Room = { kind: 'boss', branch: 'monolith-hall', enemy: 'monolith' };
export const king: Room = { kind: 'boss', branch: 'throne-of-main', enemy: 'king' };
export const fightWith = (enemy: string): Room => ({ kind: 'fight', branch: 'here', enemy });
export const act2 = (enemy: string, setup: Setup = {}): Player => Player.in(fightWith(enemy), { act: 1, ...setup });
export const act3 = (enemy: string, setup: Setup = {}): Player => Player.in(fightWith(enemy), { act: 2, ...setup });

const has = (player: Player, folder: string): boolean => player.s.files.some((f) => f.folder === folder && !f.hidden && f.state !== 'staged');

/** Commits one folder at a time, until focus or files run out or the enemy falls. */
export function commitByFolder(player: Player, order: readonly string[], spare = 0): void {
  for (const folder of order) {
    if (player.state.phase.kind === 'fight' && player.fight.focus > spare && has(player, folder)) {
      player.type(`git add ${folder}/ && git commit -m "${folder}"`);
    }
  }
}

export function playUntilOver(player: Player, turn: (player: Player) => void): Player {
  for (let i = 0; i < 40 && player.state.phase.kind === 'fight'; i += 1) {
    turn(player);
    if (player.state.phase.kind === 'fight') player.type('end');
  }
  return player;
}

/** A rebase that stopped at a conflict: one file changed on a side branch and on `main`. */
export function pausedRebase(): Player {
  for (let i = 0; i < 60; i += 1) {
    const player = act3('magpie', { mode: 'guided', seed: `REBASE-${i}` });
    player.type('git switch -c side').type('git add . && git commit -m mine').type('git switch main').type('end');
    player.type('git add . && git commit -m theirs').type('git switch side').type('git rebase main');
    if (player.s.paused === 'rebase') return player;
  }
  throw new Error('No seed pauses a rebase');
}

/** Beats the King with a deck nobody could draft, then types this. */
export function tagged(line: string): Player {
  const files = ['sun', 'star', 'nova'].map((name) => ({ path: `fire/${name}`, line: 'burn 99' }));
  const player = Player.in(king, { mode: 'guided', act: 2, files });
  for (let i = 0; i < 60 && player.state.phase.kind === 'fight'; i += 1) player.type('git add fire/ && git commit -m blaze').type('git switch main').type('end');
  return line === '' ? player : player.type(line);
}

/** A few finds that make the King's fight winnable without luck. */
export const STRONG: readonly DeckFile[] = [{ path: 'fire/meteor', line: 'burn 8' }, { path: 'fire/comet', line: 'burn 7' }, { path: 'fire/lava', line: 'burn 7' }, { path: 'guard/bastion', line: 'block 8' }, { path: 'guard/tower', line: 'block 8' }];
