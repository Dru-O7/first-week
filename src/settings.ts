import { CHECKLIST } from './sheet';
import { DAYS, LAUNCH } from './tasks';

// What the browser remembers beside the game itself, so starting a day again doesn't change it.

export interface Settings {
  readonly sound: boolean;
  /** The most days the player ever finished. Starting over doesn't change it. */
  readonly days: number;
  /** The finished steps of the checklist. */
  readonly ticks: readonly number[];
}
export const FRESH: Settings = { sound: true, days: 0, ticks: [] };

/** Reads saved settings. Whatever doesn't look right goes back to how it was at the start. */
export function loadSettings(text: string | null): Settings {
  try {
    const value: unknown = JSON.parse(text ?? 'null');
    if (typeof value !== 'object' || value === null) return FRESH;
    const { sound, launched, days, ticks } = value as Record<string, unknown>;
    return {
      sound: typeof sound === 'boolean' ? sound : FRESH.sound,
      // The first versions ended with Day 3, and only remembered if it was finished.
      days: Number.isInteger(days) && (days as number) >= 0 && (days as number) <= DAYS.length ? (days as number) : launched === true ? LAUNCH + 1 : FRESH.days,
      ticks: Array.isArray(ticks) ? CHECKLIST.map((_, i) => i).filter((i) => ticks.includes(i)) : FRESH.ticks,
    };
  } catch {
    return FRESH;
  }
}
