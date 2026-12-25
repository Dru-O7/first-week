import { afterEach, describe, expect, test } from 'vitest';
import { emptyFolder, run, savedFiles, tipOf, write } from '../../src/git/index';
import type { Files, Repo } from '../../src/git/index';
import { RealGit } from './real-git';

let real: RealGit | undefined;
afterEach(() => {
  real?.remove();
  real = undefined;
});

const seen = (repo: Repo): unknown => ({ folder: repo.folder, staged: repo.staged, saved: savedFiles(repo), messages: repo.commits.map(({ message }) => message), branch: repo.head, branches: Object.keys(repo.branches).map((name) => `${name}: ${tipOf(repo, name)?.message ?? ''}`) });

/** Plays the same steps in the game and in real Git, and compares after each one. */
function both(steps: readonly (Files | string)[]): Repo {
  const git = new RealGit();
  real = git;
  let repo = emptyFolder;
  for (const step of steps) {
    if (typeof step === 'string') {
      const result = run(repo, step);
      const truth = git.type(step);
      expect(result.kind !== 'refused', `${step}: ${truth.output}`).toBe(truth.ok);
      if (step.startsWith('git status')) expect(result.output.join('\n')).toBe(truth.output.trimEnd());
      if (step === 'git diff') expect(result.output).toEqual(truth.output.split('\n').filter((line) => line !== '' && !line.startsWith('index ')));
      if (step.startsWith('git commit') && truth.ok) expect(result.output.slice(1)).toEqual(truth.output.trimEnd().split('\n').slice(1));
      if (step.startsWith('git commit') && truth.ok) expect(result.output[0]?.replace(/[0-9a-f]{7}/, 'ID')).toBe(truth.output.split('\n')[0]?.replace(/[0-9a-f]{7}/, 'ID'));
      if (step === 'git log') expect(result.output.map((line) => line.replace(/^commit \w+( \(.*\))?|^Date:.*/, 'x'))).toEqual(truth.output.trimEnd().split('\n').map((line) => line.replace(/^commit \w+|^Date:.*/, 'x')));
      if (!truth.ok && result.output.length > 0) expect(truth.output.replaceAll("'", '')).toContain(result.output.at(-1)?.replaceAll("'", ''));
      repo = result.repo;
    } else {
      git.write(step);
      repo = write(repo, step);
    }
    if (repo.started) expect(seen(repo), String(step)).toEqual(git.read());
  }
  return repo;
}

describe('the pretend Git does what real Git does', () => {
  test('in a day of saving files', () => {
    both([
      { 'a.html': 'one\ntwo\n', 'b.txt': 'x\n' },
      'git status', 'git init', 'git init', 'git status', 'git log', 'git diff', 'git commit -m "early"', 'git add nothing.html', 'git add a.html', 'git status', 'git add a.html',
      'git restore --staged a.html', 'git commit -m "Add a"', 'git status', 'git commit -m "again"', { 'a.html': 'one\n2\nthree\n' }, 'git status', 'git diff', 'git commit -m "nothing"', 'git add .', 'git status', 'git diff',
      { 'a.html': 'one\n2\nfour\n' }, 'git status', 'git diff', 'git restore a.html', 'git restore --staged b.txt', 'git status', 'git restore b.txt', 'git restore zzz', 'git commit -m "Change a"', 'git log', 'git restore .', 'git restore --staged .', 'git status',
      'git add b.txt', 'git commit -m "Add b"', 'git status', 'git commit -m "none"', 'git log --oneline',
    ]);
  });
  test('when messages are quoted in other ways', () => {
    both([{ 'a.html': 'one\n' }, 'git init', 'git add a.html', 'git commit -m Add login page', "git commit -m 'Add login page'"]);
  });
});

describe('typing', () => {
  const start = write(emptyFolder, { 'login.html': 'x\n' });
  const ready = run(start, 'git init').repo;
  test.each([
    ['git status', start, "Git isn't watching this folder yet.", 'git init'],
    ['git comit -m "a b"', ready, 'That looks like a typo.', 'git commit -m "a b"'],
    ['gti status', ready, 'Every command here starts with `git`.', 'git status'],
    ['status', ready, 'Every command here starts with `git`.', 'git status'],
    ['git add logn.html', ready, "There's no file called `logn.html` here.", 'git add login.html'],
    ['git commit -m "Add', ready, 'The message needs a quote at the end too.', 'git commit -m "Add"'],
    ['git commit -m "a"', ready, 'Nothing is staged yet. Use `git add` first.', undefined],
    ['git worktree', ready, "That's a real Git command, but you don't need it here.", undefined],
    ['git __proto__', ready, "Git doesn't know that word.", undefined],
    ['GIT INIT', start, 'Every command here starts with `git`.', 'git init'],
    ['gti comit -m "one"', ready, 'Every command here starts with `git`.', 'git commit -m "one"'],
    ["git commit -m 'Add", ready, 'The message needs a quote at the end too.', "git commit -m 'Add'"],
    ['git checkout -b new', ready, 'Real Git knows that one too. This game only takes the newer `git switch -c`.', undefined],
    ['git add -A', ready, 'Real Git knows that one too. This game only takes `git add .`.', undefined],
    ['git commit -am "x"', ready, 'Real Git knows that one too. This game only takes `git add` first, and then `git commit -m`.', undefined],
    ['git add *.html', ready, 'Real Git understands the star, but here you type the whole file name.', undefined],
    ['git add __proto__', ready, "There's no file called `__proto__` here.", undefined],
  ])('%s gets one sentence and a fix', (line, repo, say, fix) => {
    const result = run(repo, line);
    expect(result.kind).toBe('refused');
    expect(result.repo).toBe(repo);
    expect(result.help).toEqual(fix === undefined ? { say } : { say, fix });
  });
  test('a phone may turn the quotes into curly ones', () => {
    const { repo } = run(run(ready, 'git add login.html').repo, 'git commit -m \u201cAdd login page\u201d');
    expect(repo.commits.map(({ message }) => message)).toEqual(['Add login page']);
  });
});

test('what real Git would do is never answered with an error that Git does not give', () => {
  const setup = [{ 'a.html': 'one\n' }, 'git init -b main', 'git add ./a.html', 'git commit -m "Add a"', { 'a.html': 'two\n' }, 'git add -- a.html', 'git commit -m "Change a"', 'git tag v1', 'git switch -c side', { 'a.html': 'three\n' }] as const;
  const repo = setup.reduce((now, step) => (typeof step === 'string' ? run(now, step).repo : write(now, step)), emptyFolder);
  expect(repo.commits).toHaveLength(2);
  for (const line of ['git add *', 'git diff HEAD', 'git diff main..side', 'git diff *.html', 'git restore *.html', 'git commit -m "a" -m "b"', 'git switch v1', 'git switch HEAD~1', 'git merge HEAD~1', 'git merge v1', 'git show HEAD:a.html', 'git show a.html', 'git push origin HEAD', 'git tag a+b', 'git branch _x', 'git blame *.html']) {
    const { kind, output, help } = run(repo, line);
    expect({ line, kind, output }).toEqual({ line, kind: 'refused', output: [] });
    expect(help?.say, line).not.toBe('');
  }
});
test('git init -b main, and names after dashes and dots, work as in real Git', () => {
  both([{ 'a.html': 'one\n', 'b.txt': 'x\n' }, 'git init -b main', 'git init -b main', 'git add ./a.html', 'git commit -m "Add a"', 'git tag', 'git branch .x', 'git tag .x', { 'a.html': 'two\n' }, 'git diff -- a.html', 'git diff ./a.html', 'git commit -m Add foo bar', 'git restore -- ./a.html', 'git status']);
});
