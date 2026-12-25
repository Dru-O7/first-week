import { TRIALS, play } from './bots';
import type { Played, Trial } from './bots';

// `npm run sim [runs]` plays seeded runs with every bot and prints how they did.
// It fails when a bot lands outside the targets in the design document.

const runs = Number(process.argv.find((arg) => /^\d+$/.test(arg)) ?? 1000);

const average = (values: readonly number[]): string => (values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length)).toFixed(1);

function countBy(values: readonly string[]): string {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]).map(([name, count]) => `${name} ${count}`).join(', ');
}

function report(trial: Trial, played: readonly Played[]): boolean {
  const cleared = played.filter((run) => run.cleared);
  const rate = (100 * cleared.length) / played.length;
  const [low, high] = trial.target;
  const good = rate >= low && rate <= high;
  const deaths = played.flatMap((run) => run.diedTo ?? []);
  console.log(`\n${good ? 'ok  ' : 'MISS'} ${trial.name}, ${trial.mode}: clears Act 1 in ${rate.toFixed(1)}% of runs (target ${low} to ${high})`);
  console.log(`     ${average(played.map((run) => run.commands))} commands per run, ${average(cleared.map((run) => run.state.hp))} HP left after a win`);
  if (deaths.length > 0) console.log(`     died to: ${countBy(deaths)}`);
  const fights = played.flatMap((run) => run.fights);
  for (const enemy of [...new Set(fights.map((fight) => fight.enemy))].sort()) {
    const own = fights.filter((fight) => fight.enemy === enemy);
    const turns = average(own.map((fight) => fight.turns));
    console.log(`     ${enemy.padEnd(17)} ${turns.padStart(5)} turns ${average(own.map((fight) => fight.commands)).padStart(6)} commands  (${own.length} won)`);
  }
  return good;
}

const results = TRIALS.map((trial) => report(trial, Array.from({ length: runs }, (_, i) => play(trial, `SIM-${i}`))));
process.exitCode = results.every(Boolean) ? 0 : 1;
