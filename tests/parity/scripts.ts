import * as fc from 'fast-check';
import type { Script, Step } from './harness';

const path = fc.constantFrom('fire/a', 'fire/b', 'guard/c', 'ice/d', 'typo.bug');
const spec = fc.oneof(
  { weight: 5, arbitrary: path },
  { weight: 5, arbitrary: fc.constantFrom('.', 'fire/', 'fire', 'guard/', './fire/a') },
  { weight: 1, arbitrary: fc.constantFrom('*.bug', 'fire/*', 'nope', 'fier/', 'fire/a/', '../out') },
);
const branch = fc.constantFrom('main', 'one', 'two');
const revision = fc.oneof(
  { weight: 4, arbitrary: branch },
  { weight: 3, arbitrary: fc.constantFrom('HEAD', 'HEAD~1', 'HEAD~2', 'HEAD^', 'HEAD@{1}', 'HEAD@{2}', '@', 'HEAD^2') },
  { weight: 3, arbitrary: fc.nat(12).map((n) => `#${n}`) },
  { weight: 1, arbitrary: fc.constantFrom('nope', 'HEAD~40', 'HEAD@{90}') },
);

const git = (...parts: (string | fc.Arbitrary<string>)[]): fc.Arbitrary<Step> =>
  fc.tuple(...parts.map((part) => (typeof part === 'string' ? fc.constant(part) : part))).map((words) => ({ kind: 'git', words }));

const message = fc.constantFrom('one', 'two words', 'this time for real');
const flag = (...options: string[]): fc.Arbitrary<string> => fc.constantFrom(...options);

const step: fc.Arbitrary<Step> = fc.oneof(
  { weight: 26, arbitrary: path.map((p): Step => ({ kind: 'edit', path: p })) },
  { weight: 3, arbitrary: path.map((p): Step => ({ kind: 'delete', path: p })) },
  { weight: 12, arbitrary: git('add', spec) },
  { weight: 1, arbitrary: git('add', flag('-A', '-u', '.')) },
  { weight: 12, arbitrary: git('commit', '-m', message) },
  { weight: 6, arbitrary: git('commit', '-am', message) },
  { weight: 2, arbitrary: git('commit', '--amend', flag('--no-edit', '-mredo')) },
  { weight: 1, arbitrary: git('commit', flag('-a', '--allow-empty', '--no-edit'), '-m', message) },
  { weight: 1, arbitrary: git('commit', '-m', message, spec) },
  { weight: 4, arbitrary: git('restore', spec) },
  { weight: 4, arbitrary: git('restore', '--staged', spec) },
  { weight: 1, arbitrary: git('restore', '--staged', '--worktree', spec) },
  { weight: 1, arbitrary: git('restore', flag('--source=HEAD~1', '--source=main', '-sone'), spec) },
  { weight: 2, arbitrary: git('rm', flag('-f', '--cached', '-r', '-rf'), path) },
  { weight: 1, arbitrary: git('rm', spec) },
  { weight: 3, arbitrary: git('clean', flag('-f', '-fd', '-n', '-d', '-fx')) },
  { weight: 1, arbitrary: git('clean', '-f', spec) },
  { weight: 5, arbitrary: git('branch', branch) },
  { weight: 2, arbitrary: git('branch', branch, revision) },
  { weight: 2, arbitrary: git('branch', flag('-d', '-D'), branch) },
  { weight: 12, arbitrary: git('switch', branch) },
  { weight: 4, arbitrary: git('switch', '-c', branch) },
  { weight: 1, arbitrary: git('switch', '-c', branch, revision) },
  { weight: 2, arbitrary: git('switch', '-') },
  { weight: 2, arbitrary: git('switch', '--detach', revision) },
  { weight: 1, arbitrary: git('switch', revision) },
  { weight: 4, arbitrary: git('checkout', revision) },
  { weight: 1, arbitrary: git('checkout', flag('-', '--detach')) },
  { weight: 1, arbitrary: git('checkout', '-b', branch) },
  { weight: 2, arbitrary: git('checkout', '--', spec) },
  { weight: 1, arbitrary: git('checkout', revision, '--', spec) },
  { weight: 5, arbitrary: git('checkout', flag('--ours', '--theirs'), path) },
  { weight: 14, arbitrary: git('merge', revision) },
  { weight: 2, arbitrary: git('merge', flag('--no-ff', '--ff-only'), branch) },
  { weight: 3, arbitrary: git('merge', flag('--abort', '--continue')) },
  { weight: 7, arbitrary: git('revert', '--no-edit', revision) },
  { weight: 2, arbitrary: git('revert', flag('--abort', '--continue')) },
  { weight: 2, arbitrary: git('reset', flag('--soft', '--mixed', '--hard')) },
  { weight: 3, arbitrary: git('reset', flag('--soft', '--mixed', '--hard'), revision) },
  { weight: 1, arbitrary: git('reset', spec) },
  { weight: 1, arbitrary: git('reset', 'HEAD', '--', spec) },
  { weight: 1, arbitrary: git(flag('status', 'log', 'diff', 'show', 'reflog', 'branch')) },
);

const wandering = fc.array(step, { minLength: 6, maxLength: 26, size: 'max' });

/** Several steps that belong together, so branches really diverge and conflicts really happen. */
const together = (...steps: fc.Arbitrary<Step>[]): fc.Arbitrary<Script> => fc.tuple(...steps);
const edit = path.map((p): Step => ({ kind: 'edit', path: p }));
const remove = path.map((p): Step => ({ kind: 'delete', path: p }));
const saveAll = git('commit', '-am', message);
const chunk: fc.Arbitrary<Script> = fc.oneof(
  { weight: 5, arbitrary: together(edit, git('add', '.'), git('commit', '-m', message)) },
  { weight: 5, arbitrary: together(git('switch', branch), edit, edit, saveAll) },
  { weight: 1, arbitrary: together(git('switch', branch), remove, saveAll) },
  { weight: 6, arbitrary: together(git('merge', branch)) },
  { weight: 2, arbitrary: together(git('merge', branch), git('checkout', flag('--ours', '--theirs'), '.'), git('add', '.'), git('commit', '--no-edit')) },
  { weight: 2, arbitrary: together(git('merge', branch), edit, git('merge', '--abort')) },
  { weight: 2, arbitrary: together(git('revert', '--no-edit', revision)) },
  { weight: 1, arbitrary: together(git('revert', '--no-edit', revision), edit, git('revert', flag('--abort', '--continue'))) },
  { weight: 7, arbitrary: together(step) },
);
/** Changes one file on two branches, merges, and then settles the conflict in one of several ways. */
const clash: fc.Arbitrary<Script> = fc
  .tuple(path, fc.boolean(), message, fc.array(step, { maxLength: 2 }), fc.nat(5))
  .map(([file, gone, text, between, ending]) => {
    const run = (...words: string[]): Step => ({ kind: 'git', words });
    const change: Step = { kind: gone ? 'delete' : 'edit', path: file };
    const save = [run('add', '-A'), run('commit', '-m', text)];
    const endings: Script[] = [
      [run('merge', '--abort')],
      [run('checkout', '--ours', file), run('add', file), run('commit', '--no-edit')],
      [run('checkout', '--theirs', file), run('add', file), run('merge', '--continue')],
      [{ kind: 'edit', path: file }, run('add', '.'), run('commit', '-m', text)],
      [run('commit', '-m', text), run('switch', 'main'), run('restore', file), run('restore', '--staged', file)],
      [run('rm', file), run('reset', '--hard')],
    ];
    return [
      run('switch', 'two'), { kind: 'edit', path: file }, ...save,
      run('switch', 'one'), change, ...save,
      run('merge', 'two'), ...between, ...(endings[ending] ?? []),
    ];
  });

const branching = fc
  .array(fc.oneof({ weight: 4, arbitrary: chunk }, { weight: 1, arbitrary: clash }), { minLength: 3, maxLength: 9, size: 'max' })
  .map((chunks): Script => [
    { kind: 'git', words: ['branch', 'one'] },
    { kind: 'git', words: ['branch', 'two'] },
    ...chunks.flat(),
  ]);

const ignoring = fc.tuple(fc.boolean(), fc.oneof(wandering, branching));

export const script: fc.Arbitrary<Script> = ignoring.map(([ignore, steps]) => (ignore ? [{ kind: 'ignore' }, ...steps] : steps));
