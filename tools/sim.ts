import { TRIALS, play } from './bots';
import type { Played, Trial } from './bots';

// `npm run sim [runs] [bot]` plays seeded runs with every bot, or only the one with that number, and prints how they did.
// It fails when a bot lands outside the targets in the design document.

const [runs = 1000, only = 0] = process.argv.filter((arg) => /^\d+$/.test(arg)).map(Number);
const trials = only === 0 ? TRIALS : TRIALS.slice(only - 1, only);

const average = (values: readonly number[]): string => (values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length)).toFixed(1);

function countBy(values: readonly string[]): string {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]).map(([name, count]) => `${name} ${count}`).join(', ');
}

function report(trial: Trial, played: readonly Played[]): boolean {
  const cleared = played.filter((run) => run.acts > 0);
  const rate = (100 * cleared.length) / played.length;
  const [low, high] = trial.target;
  const good = rate >= low && rate <= high;
  console.log(`\n${good ? 'ok  ' : 'MISS'} ${trial.name}, ${trial.mode}: clears Act 1 in ${rate.toFixed(1)}% of runs (target ${low} to ${high})`);
  const both = played.filter((run) => run.acts > 1);
  console.log(`     then clears Act 2 in ${((100 * both.length) / Math.max(1, cleared.length)).toFixed(1)}% of those, so ${((100 * both.length) / played.length).toFixed(1)}% of all runs`);
  console.log(`     ${average(both.map((run) => run.commands))} commands for both acts, ${average(both.map((run) => run.state.hp))} HP left at the end`);
  for (const act of [0, 1]) {
    const deaths = played.filter((run) => run.acts === act).flatMap((run) => run.diedTo ?? []);
    if (deaths.length > 0) console.log(`     died in Act ${act + 1} to: ${countBy(deaths)}`);
  }
  const fights = played.flatMap((run) => run.fights);
  for (const enemy of [...new Set(fights.map((fight) => fight.enemy))].sort()) {
    const own = fights.filter((fight) => fight.enemy === enemy);
    const turns = average(own.map((fight) => fight.turns));
    console.log(`     ${enemy.padEnd(17)} ${turns.padStart(5)} turns ${average(own.map((fight) => fight.commands)).padStart(6)} commands  (${own.length} won)`);
  }
  return good;
}

const results = trials.map((trial) => report(trial, Array.from({ length: runs }, (_, i) => play(trial, `SIM-${i}`))));
process.exitCode = results.length > 0 && results.every(Boolean) ? 0 : 1;
