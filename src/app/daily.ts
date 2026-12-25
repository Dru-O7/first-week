import { CONTENT } from '../content/index';
import type { Mode, RunStart, RunState } from '../game/index';

// The daily run: one dungeon a day, the same for everyone. Its seed is the date in UTC.

const DAILY = /^DAILY-(\d{4}-\d{2}-\d{2})$/;
export const dailySeed = (now: Date): string => `DAILY-${now.toISOString().slice(0, 10)}`;

/** The date of a daily run, or null for any other run. */
export const dateOf = (seed: string): string | null => DAILY.exec(seed)?.[1] ?? null;

/**
 * Banked stars don't count in a daily run, so what turns up is the same for everyone. Lessons and the Slime
 * still depend on the player. They never change the map or what's found on it.
 */
export const startFor = (seed: string, start: RunStart): RunStart => (dateOf(seed) === null ? start : { ...start, stars: 0 });

const MODE_NAMES: Readonly<Record<Mode, string>> = { guided: 'Guided', standard: 'Standard', hard: 'Hard' };

function reached({ phase, act, cleared, plan, map }: RunState): string {
  if (phase.kind === 'cleared') return `Won all ${act + 1} acts and tagged it ${[...map.tags.keys()].at(-1) ?? 'v1.0'}`;
  const where = `act ${act + 1}, room ${Math.min(cleared + 1, plan.length)}`;
  return phase.kind === 'dead' ? `Fell in ${where}, to the ${CONTENT.enemies[phase.cause.enemy]?.name ?? 'enemy'}` : `Reached ${where}`;
}

/** What the share button copies. Plain text, and nothing about the player but their last commit message. */
export function resultOf(run: RunState): string | null {
  const date = dateOf(run.seed);
  if (date === null) return null;
  const { length } = run.commits;
  const last = run.commits.at(-1)?.message;
  const commits = `${length} ${length === 1 ? 'commit' : 'commits'}${last === undefined ? '' : `, the last one "${last}"`}`;
  return [`Detached HEAD, daily ${date}`, `${reached(run)} (${MODE_NAMES[run.mode]})`, commits].join('\n');
}
