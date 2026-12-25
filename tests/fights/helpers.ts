import { CONTENT } from '../../src/content/index';
import { dispatch, situationOf, startRun } from '../../src/game/index';
import type { FightState, GameEvent, Mode, RunState, Situation } from '../../src/game/index';

export class Player {
  state: RunState;
  events: readonly GameEvent[];
  readonly all: GameEvent[] = [];

  constructor(seed = 'TEST', mode: Mode = 'standard') {
    const begun = startRun(CONTENT, seed, mode);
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

  /** Beats the slime, then walks to the room of this enemy, clearing others on the way if it has to. */
  static facing(enemy: string, seed = 'TEST', mode: Mode = 'standard'): Player {
    for (let i = 0; i < 40; i += 1) {
      const player = new Player(`${seed}-${i}`, mode).type('git add . && git commit -m "hi"');
      const room = player.s.options.find((option) => option.enemy === enemy);
      if (room) return player.type(`git switch ${room.branch}`);
    }
    throw new Error(`No fork offers ${enemy}`);
  }
}
