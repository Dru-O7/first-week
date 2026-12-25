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
  static before(room: Room, { seed = 'TEST', mode = 'standard', relics = [], files = [], start = VETERAN }: Setup = {}): Player {
    const player = new Player(seed, mode, { ...start, firstRun: false });
    const found = [...files, ...relics.map((id) => ({ path: relicPath(id), line: id }))];
    const map = found.length === 0 ? startMap(CONTENT.deck) : execute(lay(startMap(CONTENT.deck), found), 'git add . && git commit -m found').repo;
    const { undo: _undo, ...core } = player.state;
    const next = openFork({ ...core, map, plan: [[room], [room]] }).core;
    player.state = { ...next, undo: { base: next, lines: [], used: 0 } };
    return player;
  }

  static in(room: Room, setup: Setup = {}): Player {
    return Player.before(room, setup).type(`git switch ${room.branch}`);
  }
}

export const boss: Room = { kind: 'boss', branch: 'monolith-hall', enemy: 'monolith' };
export const fightWith = (enemy: string): Room => ({ kind: 'fight', branch: 'here', enemy });
