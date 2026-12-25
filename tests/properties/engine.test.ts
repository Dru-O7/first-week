import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { NO_MEMORY, commitChanges, createRepo, editFiles, execute, executeWords, headId, quoteWords, tokenize } from '../../src/engine/index';
import type { FileVersion, Repo } from '../../src/engine/index';
import { START } from '../parity/harness';
import type { Script } from '../parity/harness';
import { script } from '../parity/scripts';

const file = (id: string): FileVersion => ({ id, line: 'burn 1' });
const fresh = (): Repo => createRepo(new Map(START.map((path, i) => [path, file(`v${i}`)])), 'start');

function deepFreeze(value: unknown): void {
  if (typeof value !== 'object' || value === null || Object.isFrozen(value)) return;
  if (value instanceof Map) {
    for (const [key, inside] of value) {
      deepFreeze(key);
      deepFreeze(inside);
    }
    value.set = value.delete = () => {
      throw new Error('A map was changed in place');
    };
    Object.freeze(value);
  } else {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
}

/** Plays a script and calls `check` around every command. */
function play(steps: Script, check: (before: Repo, after: Repo, words: readonly string[]) => void): void {
  let repo = fresh();
  steps.forEach((step, i) => {
    if (step.kind === 'ignore') repo = { ...repo, ignore: ['*.bug'] };
    if (step.kind === 'autostash') repo = { ...repo, autostash: true };
    if (step.kind === 'rerere') repo = { ...repo, rerere: NO_MEMORY };
    if (step.kind === 'edit' || step.kind === 'delete') repo = editFiles(repo, [[step.path, step.kind === 'edit' ? file(`e${i}`) : null]]);
    if (step.kind !== 'git') return;
    const ids = [...repo.commits.keys()];
    const words = step.words.map((word) => word.replace(/#(\d+)/, (_, n: string) => ids[Number(n) % ids.length] ?? ''));
    deepFreezeRepo(repo);
    const { repo: after } = executeWords(repo, ['git', ...words]);
    check(repo, after, words);
    repo = after;
  });
}

const frozenMaps = new WeakSet<object>();
function deepFreezeRepo(repo: Repo): void {
  if (frozenMaps.has(repo)) return;
  frozenMaps.add(repo);
  deepFreeze(repo);
}

describe('the engine', () => {
  test('never throws, whatever is typed', async () => {
    const word = fc.oneof(
      fc.string(),
      fc.constantFrom('git', '&&', '--', '-', '-m', '-am', '--abort', 'HEAD~', 'HEAD@{0}', '@{-1}', '^', '.', '..', '__proto__', 'constructor', 'fire/a', 'main'),
      fc.constantFrom('add', 'commit', 'switch', 'checkout', 'merge', 'revert', 'reset', 'log', 'diff', 'show', 'branch', 'restore', 'rm', 'clean', 'push', 'stash', 'pop', 'stash@{0}'),
      fc.constantFrom('cherry-pick', 'rebase', '--onto', '--continue', '--skip', 'fetch', 'pull', '--rebase', 'origin', 'origin/main', 'tag', '-a', 'reflog', '--soft', '--amend', '--detach', 'HEAD~2'),
    );
    await fc.assert(
      fc.property(fc.array(word, { maxLength: 7 }), (words) => {
        const repo = editFiles(fresh(), [['typo.bug', file('bug')]]);
        execute(repo, words.join(' '));
        executeWords(repo, ['git', ...words]);
      }),
      { numRuns: 4000 },
    );
  });

  test('never changes its input, and every name points at a real commit', async () => {
    await fc.assert(
      fc.property(script, (steps) => {
        play(steps, (_, after) => {
          const { commits } = after;
          const named = [...after.branches.values(), ...after.tags.values(), ...after.tracking.values(), headId(after)];
          expect(named.every((id) => commits.has(id))).toBe(true);
          expect([...commits.values()].every((c) => c.parents.every((p) => commits.has(p)))).toBe(true);
          for (const commit of commits.values()) commitChanges(after, commit);
        });
      }),
      { numRuns: 300 },
    );
  });

  test('gives back the same repository when a command only looks', async () => {
    const look = fc.constantFrom('status', 'log --oneline', 'log --all --graph', 'diff', 'diff --staged', 'show', 'show HEAD~1', 'branch', 'reflog', 'stash list', 'clean -n', 'init', 'log nope', 'diff main');
    await fc.assert(
      fc.property(script, look, (steps, line) => {
        let last = fresh();
        play(steps, (_, after) => {
          last = after;
        });
        expect(execute(last, `git ${line}`).repo).toBe(last);
      }),
      { numRuns: 300 },
    );
  });

  test('the same commands always give the same commit ids', () => {
    const run = (): string => headId(execute(editFiles(fresh(), [['fire/a', file('x')]]), 'git commit -am "one" && git revert HEAD').repo);
    expect(run()).toBe(run());
    expect(run()).toMatch(/^[0-9a-f]{7}$/);
  });
});

describe('the tokenizer', () => {
  const words = (line: string): unknown => {
    const result = tokenize(line);
    return result.ok ? result.commands : null;
  };
  test('undoes what phone keyboards do to quotes and dashes', () => {
    expect(words('git restore \u2014staged \u201cfire/ember\u201d')).toEqual([['git', 'restore', '--staged', 'fire/ember']]);
    expect(words('git commit -m "slow \u2014 but sure"')).toEqual([['git', 'commit', '-m', 'slow \u2014 but sure']]);
    expect(words('git commit -m \u201cdon\u2019t\u201d')).toEqual([['git', 'commit', '-m', "don't"]]);
  });
  test('splits at && but not inside quotes', () => {
    expect(words('git add .&&git commit -m "a && b"')).toEqual([['git', 'add', '.'], ['git', 'commit', '-m', 'a && b']]);
  });
  test('refuses a missing quote', () => {
    expect(words('git commit -m "oops')).toBeNull();
  });
  test('quoteWords writes words that read back the same', async () => {
    await fc.assert(
      fc.property(fc.array(fc.string({ minLength: 1 }), { minLength: 1 }), (list) => {
        const plain = list.map((w) => w.replace(/[\u2018-\u201f\u2013\u2014]/g, 'x'));
        expect(words(quoteWords(plain))).toEqual([plain]);
      }),
    );
  });
});
