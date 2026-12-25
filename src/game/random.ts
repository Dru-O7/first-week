import { shortHash } from '../engine/index';
import type { Streams } from './types';

export function startStreams(seed: string): Streams {
  const from = (name: string): number => parseInt(shortHash(`${seed}/${name}`), 16);
  return { map: from('map'), draws: from('draws'), rewards: from('rewards'), enemies: from('enemies') };
}

/** Mulberry32. Returns a number from 0 up to 1, and the stream's next state. */
function roll(state: number): readonly [number, number] {
  const next = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(next ^ (next >>> 15), 1 | next);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, next];
}

/** Picks one, for lists that are never empty. */
export function pickOne<T>(state: number, items: readonly [T, ...T[]]): readonly [T, number] {
  const [[picked = items[0]], next] = pickSome(state, items, 1);
  return [picked, next];
}

/** Picks up to `count` different items. */
export function pickSome<T>(state: number, items: readonly T[], count: number): readonly [readonly T[], number] {
  const left = [...items];
  const picked: T[] = [];
  let stream = state;
  while (picked.length < count && left.length > 0) {
    const [value, next] = roll(stream);
    stream = next;
    picked.push(...left.splice(Math.floor(value * left.length), 1));
  }
  return [picked, stream];
}
