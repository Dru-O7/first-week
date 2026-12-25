import { editFiles, executeWords } from '../engine/index';
import type { Path } from '../engine/index';
import { enemyDef, startFight } from './fight';
import { clearRoom, deckOf, keepLines, lay, openPaths, relicPath, relicsOf, rivalPushes, starsOf } from './map';
import { REWARD_FILES } from './modes';
import { planAct } from './plan';
import { puzzleDef, startPuzzle } from './puzzle';
import { pickSome } from './random';
import { rulesFor, settingsFor } from './relics';
import type { Content, DeckFile, EnemyId, FightState, GameEvent, LostWork, PuzzleId, Room, RunCore } from './types';

export interface Step {
  readonly core: RunCore;
  readonly events: readonly GameEvent[];
  readonly ok: boolean; // false stops a chain of && commands
  readonly newTurn: boolean; // undo can't go back past this
}

export const step = (core: RunCore, events: readonly GameEvent[], ok = true, newTurn = false): Step => ({ core, events, ok, newTurn });

/** The player is somewhere else now, so the rest of the line is dropped and undo starts over. */
const moved = (core: RunCore, events: readonly GameEvent[]): Step => step(core, events, false, true);
const after = (events: readonly GameEvent[], next: Step): Step => ({ ...next, events: [...events, ...next.events] });

export const NOTHING_LOST: LostWork = { lost: [], lostTo: null, turn: 0 };

const STARS: Readonly<Record<Room['kind'], number>> = { fight: 1, elite: 2, incident: 2, chest: 1, boss: 3, camp: 0 };

/** Drafted files stop being new once they've turned up in a fight. */
export function stillFresh(fresh: readonly Path[], events: readonly GameEvent[]): readonly Path[] {
  const drawn = events.flatMap((event) => (event.type === 'drawn' ? event.paths : []));
  return fresh.filter((path) => !drawn.includes(path));
}

// ---- Walking in ----

export function beginFight(content: Content, core: RunCore, enemy: EnemyId): Step {
  const relics = relicsOf(core.map);
  const extra = core.room.kind === 'elite' ? core.room.extra : null;
  const rules = rulesFor(content, relics, core.focus);
  const setup = { enemy, extra, deck: deckOf(core.map), fresh: core.fresh, rules, settings: settingsFor(content, relics, core.solved) };
  const begun = startFight(content, setup, core.streams);
  const next: RunCore = {
    ...core,
    streams: begun.streams,
    fresh: stillFresh(core.fresh, begun.events),
    phase: { kind: 'fight', fight: begun.fight },
    entry: { hp: core.hp, streams: core.streams, fresh: core.fresh },
    lost: NOTHING_LOST,
  };
  return moved(next, [{ type: 'entered', enemy, elite: extra !== null }, ...begun.events]);
}

function openPuzzle(content: Content, core: RunCore, id: PuzzleId): Step {
  // The roll is read, not used up. Otherwise the next act would depend on which lessons a player still needs.
  const puzzle = startPuzzle(content, id, core.streams.map);
  return moved({ ...core, phase: { kind: 'puzzle', puzzle } }, [{ type: 'puzzle', id }]);
}

/** A lesson waits in front of an enemy that needs something the player hasn't learned. */
export function meetEnemy(content: Content, core: RunCore, enemy: EnemyId): Step {
  const lesson = enemyDef(content, enemy).needs.find((id) => !core.learned.includes(id));
  if (lesson !== undefined) return openPuzzle(content, core, lesson);
  if (core.start.practice !== null) return moved({ ...core, phase: { kind: 'practised' } }, [{ type: 'practised' }]);
  return beginFight(content, core, enemy);
}

const notOwned = (content: Content, core: RunCore): readonly DeckFile[] => {
  const owned = deckOf(core.map).map(({ path }) => path);
  return content.drafts.filter(({ path, stars }) => stars <= core.start.stars && !owned.includes(path)).map(({ path, line }) => ({ path, line }));
};

/** Where rivals are about, one of them has pushed to `origin` before the player's first camp of the act. */
function enterCamp(content: Content, core: RunCore, room: Room): Step {
  const map = clearRoom(core.map, room, 'Reach the camp', 0);
  const phase = { kind: 'camp', pushed: false } as const;
  const met = [...map.commits.values()].some(({ author }) => author === 'teammate');
  if (!content.acts[core.act]?.rival || met) return moved({ ...core, map, phase }, [{ type: 'camp' }]);
  const [[gift], rewards] = pickSome(core.streams.rewards, notOwned(content, core), 1);
  const shared = gift ? rivalPushes(map, gift) : map;
  return moved({ ...core, map: shared, phase, streams: { ...core.streams, rewards } }, [{ type: 'camp' }]);
}

export function enterRoom(content: Content, before: RunCore, room: Room): Step {
  const core = { ...before, room };
  switch (room.kind) {
    case 'camp':
      return enterCamp(content, core, room);
    case 'chest':
      return offerRelic(content, core);
    case 'incident':
      return openPuzzle(content, core, room.puzzle);
    default:
      return meetEnemy(content, core, room.enemy);
  }
}

// ---- Walking out ----

export function openFork(core: RunCore): Step {
  const options = core.plan[core.cleared] ?? [];
  return moved({ ...core, map: openPaths(core.map, options), phase: { kind: 'fork', options } }, [{ type: 'fork', options }]);
}

function messageFor(content: Content, room: Room): string {
  switch (room.kind) {
    case 'camp':
      return 'Reach the camp';
    case 'chest':
      return 'Open the chest';
    case 'incident':
      return `Fix the ${puzzleDef(content, room.puzzle).name.toLowerCase()}`;
    default:
      return `Beat the ${enemyDef(content, room.enemy).name}`;
  }
}

/** Commits the room to the map and opens the next fork. A staged reward goes into the same commit. */
export function leaveRoom(content: Content, core: RunCore): Step {
  const map = clearRoom(core.map, core.room, messageFor(content, core.room), STARS[core.room.kind]);
  return openFork({ ...core, map, cleared: core.cleared + 1 });
}

function offer(content: Content, core: RunCore, files: readonly DeckFile[], rewards: number): Step {
  const next = { ...core, streams: { ...core.streams, rewards } };
  if (files.length === 0) return leaveRoom(content, next);
  const paths = files.map(({ path }) => path);
  return moved({ ...next, map: lay(core.map, files), phase: { kind: 'reward', paths } }, [{ type: 'reward', paths }]);
}

function offerFiles(content: Content, core: RunCore): Step {
  const [files, rewards] = pickSome(core.streams.rewards, notOwned(content, core), REWARD_FILES);
  return offer(content, core, files, rewards);
}

/** One relic to take. Later relics come beside a starting one, so having them never makes the starting ones rarer. */
export function offerRelic(content: Content, core: RunCore): Step {
  const owned = relicsOf(core.map);
  const open = Object.values(content.relics).filter(({ id, stars }) => stars <= core.start.stars && !owned.includes(id));
  if (open.length === 0) return offerFiles(content, core);
  const [first, streams] = pickSome(core.streams.rewards, open.filter(({ stars }) => stars === 0), 1);
  const [later, rewards] = pickSome(streams, open.filter(({ stars }) => stars > 0), 1);
  return offer(content, core, [...first, ...later].map(({ id, name }) => ({ path: relicPath(id), line: name })), rewards);
}

/** Takes one of the things on the floor, or none, and moves on. */
export function takeReward(content: Content, core: RunCore, taken: Path | null): Step {
  if (core.phase.kind !== 'reward') return step(core, []);
  const left = core.phase.paths.filter((path) => path !== taken);
  const map = editFiles(core.map, left.map((path) => [path, null]));
  const line = taken === null ? undefined : map.index.get(taken)?.line;
  const isFile = content.drafts.some(({ path }) => path === taken);
  const fresh = taken !== null && isFile ? [...core.fresh, taken] : core.fresh;
  const event: GameEvent = taken === null || line === undefined ? { type: 'skipped' } : { type: 'took', path: taken, line };
  return after([event], leaveRoom(content, { ...core, map, fresh }));
}

function winBoss(content: Content, core: RunCore): Step {
  const saved = clearRoom(core.map, core.room, messageFor(content, core.room), STARS.boss);
  const map = executeWords(saved, ['git', 'push']).repo;
  const stars = starsOf(map).pushed - starsOf(core.map).pushed;
  const won: RunCore = { ...core, map, cleared: core.cleared + 1, focus: core.focus + (content.acts[core.act]?.focus ?? 0) };
  const banked: GameEvent = { type: 'banked', stars };
  const next = content.acts[core.act + 1];
  if (!next) return moved({ ...won, phase: { kind: 'release' } }, [banked, { type: 'release' }]);
  const act = core.act + 1;
  const past = [...core.past, ...core.plan.flat().map(({ branch }) => branch)];
  const [plan, stream] = planAct(content, next, core.streams.map, past);
  const ahead: RunCore = { ...won, act, plan, past, cleared: 0, streams: { ...core.streams, map: stream } };
  return after([banked, { type: 'act', act, focus: won.focus }], openFork(ahead));
}

export function winFight(content: Content, before: RunCore, fight: FightState): Step {
  const enemy = fight.enemies[0]?.def ?? content.firstEnemy;
  const solved = [...(fight.repo.rerere?.known ?? [])].map(([key, { line }]) => [key, line] as const);
  const core: RunCore = { ...before, map: keepLines(before.map, fight.deck), beaten: [...before.beaten, enemy], entry: null, solved: solved.length > 0 ? solved : before.solved };
  const won: GameEvent = { type: 'won', enemy, fight };
  if (enemy === content.firstEnemy) {
    const map = clearRoom(core.map, core.room, messageFor(content, core.room), 0);
    return after([won], openFork({ ...core, map }));
  }
  if (core.room.kind === 'boss') return after([won], winBoss(content, core));
  return after([won], core.room.kind === 'elite' ? offerRelic(content, core) : offerFiles(content, core));
}

export function finishPuzzle(content: Content, core: RunCore, id: PuzzleId): Step {
  const lesson = puzzleDef(content, id).kind === 'lesson';
  const solved: GameEvent = { type: 'solved', id, learned: lesson };
  if (!lesson) return after([solved], offerRelic(content, core));
  const next = { ...core, learned: [...core.learned, id] };
  return after([solved], 'enemy' in core.room ? meetEnemy(content, next, core.room.enemy) : openFork(next));
}

