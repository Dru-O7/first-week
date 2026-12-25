import type { Cue } from './cues';

/** What the app needs from the outside world. `adapters/` implements these. */
export interface Ports {
  readonly storage: {
    read(key: string): string | null;
    /** `null` removes the key. Returns false when storage is blocked or full. */
    write(key: string, value: string | null): boolean;
  };
  readonly clipboard: { copy(text: string): Promise<boolean> };
  /** Resolves to false when another tab already holds the game. */
  readonly lock: { acquire(): Promise<boolean> };
  /** Plays these and drops whatever was still waiting. Silent until the first key press or tap. */
  readonly sound: { play(cues: readonly Cue[]): void };
  readonly clock: { now(): Date };
  /** A newer version of the game, already downloaded. Nothing changes until `apply`, which reloads the page. */
  readonly updates: { watch(ready: () => void): void; apply(): void };
  readonly seeds: { random(): string; requested(): string | null };
}
