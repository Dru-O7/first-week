import type { SpriteName } from './sprites';
import type { FileFact } from '../app/index';

/** Things that belong to the screen, not to the game. */
export const ui = $state<{ word: string | null; touch: boolean }>({ word: null, touch: false });

export const reducedMotion = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const time = (ms: number): number => (reducedMotion() ? Math.min(ms, 80) : ms);

export interface CardLook {
  readonly sprite: SpriteName;
  readonly tone: 'fire' | 'guard' | 'bug' | 'mask' | 'plain';
}

export function lookOf(file: FileFact): CardLook {
  if (file.hidden) return { sprite: 'mask', tone: 'mask' };
  if (file.hurt > 0) return { sprite: 'bug', tone: 'bug' };
  if (file.burn > 0) return { sprite: 'fire', tone: 'fire' };
  return file.block > 0 ? { sprite: 'guard', tone: 'guard' } : { sprite: 'mask', tone: 'plain' };
}
