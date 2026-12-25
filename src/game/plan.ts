import { enemyDef } from './fight';
import { pickSome } from './random';
import type { Act, Content, EnemyId, Move, Room } from './types';

const FORKS = 5;
const MOST_PATHS = 3;
const MOST_INCIDENTS = 2;

type Special = 'camp' | 'chest' | 'elite' | 'incident';

/** Where the rooms that aren't plain fights may turn up. Elites wait until the deck has had time to grow. */
const PLACES: Readonly<Record<Special, readonly number[]>> = { camp: [1, 2, 3], chest: [1, 2, 3, 4], elite: [2, 3, 4], incident: [1, 2, 3, 4] };

/** Rolls that share one stream. */
class Dice {
  constructor(public stream: number) {}
  some<T>(items: readonly T[], count: number): readonly T[] {
    const [picked, next] = pickSome(this.stream, items, count);
    this.stream = next;
    return picked;
  }
}

class Names {
  private readonly used: Set<string>;
  constructor(taken: readonly string[]) {
    this.used = new Set(['main', ...taken]);
  }
  take(names: readonly string[]): string {
    let name = names.find((option) => !this.used.has(option));
    for (let i = 2; name === undefined; i += 1) {
      const next = `${names[0] ?? 'room'}-${i}`;
      if (!this.used.has(next)) name = next;
    }
    this.used.add(name);
    return name;
  }
}

function extraMove(content: Content, act: Act, enemy: EnemyId, dice: Dice): Move {
  const own = enemyDef(content, enemy).moves;
  const others = act.enemies.filter((id) => id !== enemy).flatMap((id) => enemyDef(content, id).moves);
  const [move] = dice.some(others, 1);
  return move ?? own[0] ?? { kind: 'strike', amount: 10 };
}

function placeSpecials(act: Act, dice: Dice): readonly (readonly Special[])[] {
  const forks: Special[][] = Array.from({ length: FORKS }, () => []);
  const all: readonly Special[] = ['camp', 'chest', 'elite', 'elite', ...act.incidents.slice(0, MOST_INCIDENTS).map(() => 'incident' as const)];
  for (const special of all) {
    const places = special === 'camp' && act.campFirst ? [0] : PLACES[special];
    const free = places.filter((at) => {
      const there = forks[at] ?? [];
      return there.length < MOST_PATHS - 1 && !there.includes(special);
    });
    for (const at of dice.some(free, 1)) forks[at]?.push(special);
  }
  return forks;
}

function buildRoom(content: Content, act: Act, special: Special, enemy: EnemyId, puzzle: string, names: Names, dice: Dice): Room {
  switch (special) {
    case 'camp':
      return { kind: 'camp', branch: names.take(act.camps) };
    case 'chest':
      return { kind: 'chest', branch: names.take(act.chests) };
    case 'elite':
      return { kind: 'elite', branch: names.take([enemyDef(content, enemy).lair]), enemy, extra: extraMove(content, act, enemy, dice) };
    case 'incident':
      return { kind: 'incident', branch: names.take([content.puzzles[puzzle]?.room ?? puzzle]), puzzle };
  }
}

/**
 * Lays out a whole act before the first step: five forks, a camp and the boss. Every fork has a plain
 * fight, one fork has a camp, and nothing depends on how the player does.
 */
export function planAct(content: Content, act: Act, stream: number, taken: readonly string[] = []): readonly [readonly (readonly Room[])[], number] {
  const dice = new Dice(stream);
  const names = new Names(taken);
  const incidents = [...dice.some(act.incidents, act.incidents.length)];
  const fight = (enemy: EnemyId): Room => ({ kind: 'fight', branch: names.take(enemyDef(content, enemy).rooms), enemy });

  const forks = placeSpecials(act, dice).map((specials, at) => {
    const enemies = [...dice.some(act.enemies, act.enemies.length)];
    if (at === 0) {
      const fights = [act.opener, ...enemies.filter((id) => id !== act.opener).slice(0, 1)].map(fight);
      return [...fights, ...specials.map((special) => buildRoom(content, act, special, act.opener, '', names, dice))];
    }
    const rooms = [fight(enemies.shift() ?? act.opener)];
    for (const special of specials) {
      const enemy = special === 'elite' ? enemies.shift() : act.opener;
      const puzzle = special === 'incident' ? incidents.shift() : '';
      rooms.push(buildRoom(content, act, special, enemy ?? act.opener, puzzle ?? '', names, dice));
    }
    if (rooms.length === 1) rooms.push(fight(enemies.shift() ?? act.opener));
    return dice.some(rooms, rooms.length);
  });
  const camp: Room = { kind: 'camp', branch: names.take([act.lastCamp]) };
  const boss: Room = { kind: 'boss', branch: names.take(enemyDef(content, act.boss).rooms), enemy: act.boss };
  return [[...forks, [camp], [boss]], dice.stream];
}
