import { CONTENT } from '../src/content/index';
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
  const reached = (acts: number): readonly Played[] => played.filter((run) => run.acts >= acts);
  const percent = (acts: number): number => (100 * reached(acts).length) / played.length;
  const within = (rate: number, [low, high]: readonly [number, number]): boolean => rate >= low && rate <= high;
  const last = CONTENT.acts.length;
  const goals = [{ what: 'Act 1', rate: percent(1), target: trial.target }, ...(trial.whole ? [{ what: 'a whole run', rate: percent(last), target: trial.whole }] : [])];
  console.log(`\n${trial.name}, ${trial.mode}`);
  for (const { what, rate, target } of goals) console.log(`${within(rate, target) ? 'ok  ' : 'MISS'} clears ${what} in ${rate.toFixed(1)}% of runs (target ${target.join(' to ')})`);
  const winners = reached(last);
  console.log(`     acts cleared: ${CONTENT.acts.map((_, i) => `${i + 1} in ${percent(i + 1).toFixed(1)}%`).join(', ')}`);
  console.log(`     a won run takes ${average(winners.map((run) => run.commands))} commands and ends with ${average(winners.map((run) => run.state.hp))} HP`);
  for (const act of CONTENT.acts.keys()) {
    const deaths = played.filter((run) => run.acts === act).flatMap((run) => run.diedTo ?? []);
    if (deaths.length > 0) console.log(`     died in Act ${act + 1} to: ${countBy(deaths)}`);
  }
  const fights = played.flatMap((run) => run.fights);
  for (const enemy of [...new Set(fights.map((fight) => fight.enemy))].sort()) {
    const own = fights.filter((fight) => fight.enemy === enemy);
    const turns = average(own.map((fight) => fight.turns));
    console.log(`     ${enemy.padEnd(17)} ${turns.padStart(5)} turns ${average(own.map((fight) => fight.commands)).padStart(6)} commands  (${own.length} won)`);
  }
  return goals.every(({ rate, target }) => within(rate, target));
}

const results = trials.map((trial) => report(trial, Array.from({ length: runs }, (_, i) => play(trial, `SIM-${i}`))));
process.exitCode = results.length > 0 && results.every(Boolean) ? 0 : 1;
