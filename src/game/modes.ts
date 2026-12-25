import type { Mode } from './types';

export interface ModeRules {
  readonly hp: number;
  readonly strikes: number; // percent of the listed strength
  readonly undos: number; // per turn
}

export const MODES: Readonly<Record<Mode, ModeRules>> = {
  guided: { hp: 50, strikes: 80, undos: Infinity },
  standard: { hp: 40, strikes: 100, undos: 1 },
  hard: { hp: 32, strikes: 120, undos: 0 },
};

export const FOCUS = 2;
export const FILES_PER_TURN = 4;
export const MAX_CHANGED = 8;
export const REWARD_FILES = 3;
export const REST = 30; // percent of full HP
export const SHARPEN = 2;
export const ELITE_HP = 150; // percent
export const MAX_LINE = 200;
export const MAX_MESSAGE = 72;

export const strikeStrength = (mode: Mode, amount: number): number => Math.round((amount * MODES[mode].strikes) / 100);
