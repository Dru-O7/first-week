import type { GameEvent } from '../game/index';

export type SoundName = 'stage' | 'commit' | 'hit' | 'merge' | 'conflict' | 'block' | 'hurt' | 'win' | 'lose';

/** One sound, at the moment its animation lands. */
export interface Cue {
  readonly name: SoundName;
  readonly at: number; // milliseconds after the command
  readonly step: number; // semitones up, so a long merge climbs
}

/** A commit takes 240 ms to drop, and then everything holds still for 60 ms. */
export const LANDING = 300;

/** How far apart the commits of a merge land: 90 ms, or less when there are many, so it never takes over 900 ms. */
export const cascadeStep = (commits: number): number => Math.min(90, Math.floor(900 / Math.max(1, commits)));

const cue = (name: SoundName, at = 0, step = 0): Cue => ({ name, at, step });

/** The commits a merge, pull or fast-forward just brought to an enemy, oldest first. */
export function arrivals(events: readonly GameEvent[]): readonly string[] {
  return [...new Set(events.flatMap((event) => (event.type === 'arrived' ? event.commits : [])))];
}

function landing(events: readonly GameEvent[]): readonly Cue[] {
  const has = (type: GameEvent['type']): boolean => events.some((event) => event.type === type);
  const joined = arrivals(events);
  const step = cascadeStep(joined.length);
  const end = joined.length > 1 ? (joined.length - 1) * step + LANDING : LANDING;
  const mine = events.some((event) => event.type === 'landed' && event.commits.some(({ byEnemy }) => !byEnemy));
  const first = joined.length > 1 ? joined.map((_, i) => cue('merge', i * step, i)) : mine ? [cue('commit')] : [];
  return [...first, ...(has('hit') ? [cue('hit', end)] : []), ...(has('block') ? [cue('block', end)] : [])];
}

/** What the enemies' turn sounds like. One sound for a strike, whoever made it. */
function struck(events: readonly GameEvent[]): readonly Cue[] {
  const pain = events.some((event) => (event.type === 'strike' || event.type === 'bug-pain') && event.amount > 0);
  if (pain) return [cue('hurt')];
  return events.some((event) => event.type === 'strike') ? [cue('block')] : [];
}

/** Turns what happened into sounds. `loaded` is true when the staging area got fuller. */
export function cuesFor(events: readonly GameEvent[], loaded: boolean): readonly Cue[] {
  if (events.some((event) => event.type === 'died')) return [cue('hurt'), cue('lose', LANDING)];
  const conflict = events.some((event) => event.type === 'command' && event.problem?.kind === 'conflict');
  if (conflict) return [cue('conflict')];
  const won = events.some((event) => event.type === 'won' || event.type === 'solved' || event.type === 'cleared');
  const played = events.some((event) => event.type === 'turn-ended') ? struck(events) : landing(events);
  const last = Math.max(0, ...played.map(({ at }) => at));
  if (won) return [...played, cue('win', played.length > 0 ? last + LANDING : 0)];
  return played.length === 0 && loaded ? [cue('stage')] : played;
}
