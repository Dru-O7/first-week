import { writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import * as fc from 'fast-check';
import { expect, test } from 'vitest';
import { compare, showScript, shrink } from './harness';
import type { Coverage, Script } from './harness';
import { script } from './scripts';

const RUNS = Number(process.env['PARITY_RUNS'] ?? 300);
const SEED = Number(process.env['PARITY_SEED'] ?? Date.now() % 1_000_000);

interface Failure {
  readonly script: Script;
  readonly why: string;
}

/** Plays the scripts a few at a time, and stops at the first one that differs. */
async function firstDifference(scripts: readonly Script[], coverage: Coverage): Promise<Failure | null> {
  let next = 0;
  let failure: Failure | null = null;
  const worker = async (): Promise<void> => {
    while (!failure && next < scripts.length) {
      const current = scripts[next] ?? [];
      next += 1;
      const why = await compare(current, coverage);
      if (why !== null) failure ??= { script: current, why };
    }
  };
  await Promise.all(Array.from({ length: Math.max(2, Math.floor(availableParallelism() / 2)) }, worker));
  return failure;
}

test(`${RUNS} random scripts do the same in the engine and in real Git (seed ${SEED})`, async () => {
  const coverage: Coverage = { ok: new Map(), refused: new Map() };
  const failure = await firstDifference(await fc.sample(script, { numRuns: RUNS, seed: SEED }), coverage);
  if (failure) {
    const smallest = await shrink(failure.script);
    const why = (await compare(smallest)) ?? failure.why;
    expect.fail(`seed ${SEED}\n${why}\n\nfull script:\n${showScript(smallest)}`);
  }
  const table = [...coverage.ok].map(([name, n]) => `${name}: ${n} ok, ${coverage.refused.get(name) ?? 0} refused`);
  if (process.env['PARITY_COVERAGE']) writeFileSync(process.env['PARITY_COVERAGE'], table.sort().join('\n'));
  // The scripts only prove something if commands succeed often, conflicts included.
  for (const name of ['add', 'commit', 'restore', 'clean', 'switch', 'merge', 'revert', 'reset', 'checkout', 'merge conflict', 'revert conflict', 'abort', 'stash', 'stash pop', 'autostash', 'solved by rerere', 'cherry-pick', 'cherry-pick conflict',
    'rebase', 'rebase conflict', 'rebase --continue', 'rebase --abort', 'fetch', 'pull', 'push', 'push rejected', 'tag']) {
    expect(coverage.ok.get(name) ?? 0, `successful ${name}`).toBeGreaterThan(2);
  }
});
