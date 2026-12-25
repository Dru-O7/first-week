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
  readonly seeds: { random(): string; requested(): string | null };
}
