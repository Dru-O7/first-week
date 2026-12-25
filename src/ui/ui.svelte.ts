import type { SpriteName } from './sprites';
import type { FileFact } from '../app/index';

/** Things that belong to the screen, not to the game. */
export const ui = $state<{ word: string | null; touch: boolean }>({ word: null, touch: false });

export const reducedMotion = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** For delays: with reduced motion nothing waits for its turn. */
export const wait = (ms: number): number => (reducedMotion() ? 0 : ms);
export const time = (ms: number): number => (reducedMotion() ? Math.min(ms, 80) : ms);

/** Ends whatever is still moving. The next command shouldn't have to wait for the last one. */
export function finishAnimations(): void {
  for (const animation of document.getAnimations()) if (animation.effect?.getTiming().iterations !== Infinity) animation.finish();
}

export interface CardLook {
  readonly sprite: SpriteName;
  readonly tone: 'fire' | 'guard' | 'ice' | 'bug' | 'mask' | 'plain';
}

export function lookOf(file: FileFact): CardLook {
  if (file.hidden) return { sprite: 'mask', tone: 'mask' };
  if (file.hurt > 0) return { sprite: 'bug', tone: 'bug' };
  if (file.burn > 0) return { sprite: 'fire', tone: 'fire' };
  if (file.block > 0) return { sprite: 'guard', tone: 'guard' };
  return file.chill > 0 ? { sprite: 'snow', tone: 'ice' } : { sprite: 'mask', tone: 'plain' };
}

/** The same for a file that isn't in a fight, such as one on the floor. Its first effect decides. */
export function lookOfLine(line: string): CardLook {
  if (line.startsWith('burn')) return { sprite: 'fire', tone: 'fire' };
  return line.startsWith('block') ? { sprite: 'guard', tone: 'guard' } : { sprite: 'snow', tone: 'ice' };
}
