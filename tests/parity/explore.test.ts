// A fuzzing aid: `PARITY_EXPLORE=100 PARITY_OUT=/some/file npx vitest run tests/parity/explore`
// writes several different mismatches at once to that file.
import { writeFileSync } from 'node:fs';
import * as fc from 'fast-check';
import { test } from 'vitest';
import { compare, shrink } from './harness';
import { script } from './scripts';

const RUNS = Number(process.env['PARITY_EXPLORE'] ?? 0);
const SEED = Number(process.env['PARITY_SEED'] ?? Date.now() % 1_000_000);

test.runIf(RUNS > 0)('list mismatches', { timeout: 600_000 }, async () => {
  const scripts = await fc.sample(script, { numRuns: RUNS, seed: SEED });
  const found = new Map<string, string>();
  let next = 0;
  let bad = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (next < scripts.length) {
      const current = scripts[next] ?? [];
      next += 1;
      if ((await compare(current)) === null) continue;
      bad += 1;
      if (found.size >= 12) continue;
      const smallest = await shrink(current);
      const why = (await compare(smallest)) ?? '';
      const lines = why.split('\n');
      const last = lines.findIndex((l) => l === '') - 1;
      const key = `${lines[0]?.split(' after')[0] ?? ''}|${(lines[last] ?? '').split(' ').slice(0, 3).join(' ')}`;
      if (!found.has(key)) found.set(key, why);
    }
  }));
  writeFileSync(process.env['PARITY_OUT'] ?? 'test-results/parity.txt', `seed ${SEED}: ${bad} of ${RUNS} scripts differ\n\n${[...found.values()].join('\n\n==========\n')}`);
});
