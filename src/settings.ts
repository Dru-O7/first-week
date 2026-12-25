import { CHECKLIST } from './sheet';

// What the browser remembers beside the game itself, so starting a day again doesn't change it.

export interface Settings {
  readonly sound: boolean;
  /** Whether the player ever finished the last day. */
  readonly launched: boolean;
  /** The finished steps of the checklist. */
  readonly ticks: readonly number[];
}
export const FRESH: Settings = { sound: true, launched: false, ticks: [] };

/** Reads saved settings. Whatever doesn't look right goes back to how it was at the start. */
export function loadSettings(text: string | null): Settings {
  try {
    const value: unknown = JSON.parse(text ?? 'null');
    if (typeof value !== 'object' || value === null) return FRESH;
    const { sound, launched, ticks } = value as Record<string, unknown>;
    return {
      sound: typeof sound === 'boolean' ? sound : FRESH.sound,
      launched: launched === true,
      ticks: Array.isArray(ticks) ? CHECKLIST.map((_, i) => i).filter((i) => ticks.includes(i)) : FRESH.ticks,
    };
  } catch {
    return FRESH;
  }
}
