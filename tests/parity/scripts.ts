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
  { weight: 7, arbitrary: git('cherry-pick', revision) },
  { weight: 3, arbitrary: git('cherry-pick', flag('--abort', '--continue', '--skip')) },
  { weight: 5, arbitrary: git('rebase', revision) },
  { weight: 4, arbitrary: git('rebase', flag('--abort', '--continue', '--continue', '--skip')) },
  { weight: 3, arbitrary: git('tag', flag('v1', 'v2'), revision) },
  { weight: 1, arbitrary: git('tag', flag('-d', '-f'), flag('v1', 'v2')) },
  { weight: 1, arbitrary: git(flag('switch', 'checkout', 'merge', 'cherry-pick', 'rebase'), flag('v1', 'v2')) },
  { weight: 2, arbitrary: git('reset', flag('--soft', '--mixed', '--hard')) },
  { weight: 3, arbitrary: git('reset', flag('--soft', '--mixed', '--hard'), revision) },
  { weight: 1, arbitrary: git('reset', spec) },
  { weight: 1, arbitrary: git('reset', 'HEAD', '--', spec) },
  { weight: 5, arbitrary: fc.constantFrom<Step>({ kind: 'git', words: ['stash'] }, { kind: 'git', words: ['stash', 'push'] }, { kind: 'git', words: ['stash', 'push', '-m', 'later'] }) },
  { weight: 5, arbitrary: git('stash', 'pop') },
  { weight: 1, arbitrary: git('stash', 'drop') },
  { weight: 1, arbitrary: git('stash', flag('pop', 'drop'), flag('stash@{0}', 'stash@{1}', '1', 'nope')) },
  { weight: 1, arbitrary: git('stash', 'list') },
  { weight: 1, arbitrary: git(flag('status', 'log', 'diff', 'show', 'reflog', 'branch')) },
);

const wandering = fc.array(step, { minLength: 6, maxLength: 26, size: 'max' });

/** Several steps that belong together, so branches really diverge and conflicts really happen. */
const together = (...steps: fc.Arbitrary<Step>[]): fc.Arbitrary<Script> => fc.tuple(...steps);
const edit = path.map((p): Step => ({ kind: 'edit', path: p }));
const remove = path.map((p): Step => ({ kind: 'delete', path: p }));
const saveAll = git('commit', '-am', message);
const saved: Step = { kind: 'git', words: ['commit', '-am', 'again'] };
const chunk: fc.Arbitrary<Script> = fc.oneof(
  { weight: 5, arbitrary: together(edit, git('add', '.'), git('commit', '-m', message)) },
  { weight: 5, arbitrary: together(git('switch', branch), edit, edit, saveAll) },
  { weight: 1, arbitrary: together(git('switch', branch), remove, saveAll) },
  { weight: 6, arbitrary: together(git('merge', branch)) },
  { weight: 2, arbitrary: together(git('merge', branch), git('checkout', flag('--ours', '--theirs'), '.'), git('add', '.'), git('commit', '--no-edit')) },
  { weight: 2, arbitrary: together(git('merge', branch), edit, git('merge', '--abort')) },
  { weight: 2, arbitrary: together(git('revert', '--no-edit', revision)) },
  // The commit before the last one changed the same file, so undoing it has to stop.
  { weight: 2, arbitrary: path.map((p): Script => [{ kind: 'edit', path: p }, saved, { kind: 'edit', path: p }, saved, { kind: 'git', words: ['revert', '--no-edit', 'HEAD~1'] }]) },
  { weight: 1, arbitrary: together(git('revert', '--no-edit', revision), edit, git('revert', flag('--abort', '--continue'))) },
  { weight: 3, arbitrary: together(git('cherry-pick', branch)) },
  // Both branches change one file, so copying a commit over has to stop.
  { weight: 3, arbitrary: fc.tuple(path, git(flag('cherry-pick', 'rebase'), 'one'), fc.boolean()).map(([p, copy, abort]): Script => {
    const run = (...words: string[]): Step => ({ kind: 'git', words });
    const on = (name: string): Script => [run('switch', name), { kind: 'edit', path: p }, saved];
    return [...on('one'), ...on('two'), copy, ...(abort && copy.kind === 'git' ? [run(copy.words[0] ?? '', '--abort')] : [])];
  }) },
  { weight: 1, arbitrary: together(git('cherry-pick', revision), edit, git('cherry-pick', flag('--abort', '--continue', '--skip'))) },
  { weight: 4, arbitrary: together(git('rebase', branch)) },
  { weight: 2, arbitrary: together(git('rebase', branch), git('checkout', flag('--ours', '--theirs'), '.'), git('add', '.'), git('rebase', '--continue')) },
  { weight: 2, arbitrary: together(edit, git('stash'), git('switch', branch), edit, saveAll, git('stash', 'pop')) },
  { weight: 2, arbitrary: together(edit, git('add', path), edit, git('stash'), step, git('stash', 'pop')) },
  { weight: 2, arbitrary: together(edit, edit, git('merge', branch)) },
  { weight: 7, arbitrary: together(step) },
);
/** Changes one file on two branches, merges, and then settles the conflict in one of several ways. */
const clashing = (ending: fc.Arbitrary<number>): fc.Arbitrary<Script> => fc
  .tuple(path, fc.boolean(), message, fc.array(step, { maxLength: 2 }), ending)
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
      // The same conflict twice, which is what rerere is for.
      [run('checkout', '--theirs', file), run('add', '-A'), run('commit', '-m', text), run('reset', '--hard', 'HEAD~1'), run('merge', 'two'), run('commit', '--no-edit')],
      // A new branch in the middle of it all. Git lets go of the merge and keeps the conflict.
      [run('checkout', '-b', 'three'), run('checkout', '--theirs', file), run('switch', '-c', 'four'), run('add', file), run('commit', '-m', text)],
    ];
    return [
      run('switch', 'two'), { kind: 'edit', path: file }, ...save,
      run('switch', 'one'), change, ...save,
      run('merge', 'two'), ...between, ...(endings[ending] ?? []),
    ];
  });

const clash = clashing(fc.nat(7));
const clashTwice = clashing(fc.constant(6));

const branching = fc
  .array(fc.oneof({ weight: 4, arbitrary: chunk }, { weight: 1, arbitrary: clash }), { minLength: 3, maxLength: 9, size: 'max' })
  .map((chunks): Script => [
    { kind: 'git', words: ['branch', 'one'] },
    { kind: 'git', words: ['branch', 'two'] },
    ...chunks.flat(),
  ]);

/** Two branches that moved apart, and unfinished work in the way of merging them. */
const inTheWay: fc.Arbitrary<Script> = fc
  .tuple(fc.array(path, { minLength: 4, maxLength: 4 }), fc.boolean(), fc.boolean(), fc.array(step, { maxLength: 4 }), fc.nat(3))
  .map(([[a = '', b = '', c = '', d = ''], forward, staged, after, ending]) => {
    const run = (...words: string[]): Step => ({ kind: 'git', words });
    const change = (file: string): Step => ({ kind: 'edit', path: file });
    const save = [run('add', '-A'), run('commit', '-m', 'one')];
    const endings: Script[] = [
      [run('merge', '--abort')],
      [run('checkout', '--ours', '.'), run('add', '.'), run('commit', '--no-edit')],
      [run('checkout', '--theirs', '.'), run('add', '.'), run('merge', '--continue')],
      [run('reset', '--hard'), run('stash', 'pop')],
    ];
    return [
      run('switch', '-c', 'two'), change(a), ...save, run('switch', 'main'),
      ...(forward ? [] : [change(b), ...save]),
      change(c), ...(staged ? [run('add', c)] : []), change(d), ...(ending === 0 ? [run('add', d)] : []),
      run('merge', 'two'), ...(endings[ending] ?? []), ...after,
    ];
  });

/** Two branches that moved apart, one of them copied onto the other, and every way out of a conflict on the way. */
const replaying: fc.Arbitrary<Script> = fc
  .tuple(path, path, fc.nat(6), fc.array(step, { maxLength: 2 }), fc.nat(6), fc.nat(6), fc.boolean())
  .map(([a, b, first, between, ending, last, twin]) => {
    const run = (...words: string[]): Step => ({ kind: 'git', words });
    const save = (file: string): Script => [{ kind: 'edit', path: file }, run('add', '-A'), run('commit', '-m', `change ${file}`)];
    const endings: Script[] = [
      [run('rebase', '--abort')],
      [run('rebase', '--skip')],
      [run('checkout', '--theirs', '.'), run('add', '.'), run('rebase', '--continue')],
      [run('checkout', '--ours', '.'), run('add', '.'), run('rebase', '--continue')],
      [{ kind: 'edit', path: a }, run('add', '.'), run('commit', '-m', 'by hand'), run('rebase', '--continue')],
      [run('reset', '--hard'), run('rebase', '--continue')],
      [{ kind: 'edit', path: b }, run('add', '.'), run('commit', '--no-edit'), run('add', '.'), run('rebase', '--continue')],
    ];
    return [
      run('switch', '-c', 'one'), ...save(a), ...save(b), run('switch', 'main'),
      ...(twin ? [run('cherry-pick', 'one')] : []), ...save(first % 2 === 0 ? a : 'ice/d'), run('switch', 'one'),
      run('rebase', 'main'), ...between, ...(endings[ending] ?? []), ...(endings[last] ?? []),
    ];
  });

const mate = path.map((p): Step => ({ kind: 'mate', path: p }));
const remoteStep: fc.Arbitrary<Script> = fc.oneof(
  { weight: 4, arbitrary: together(mate) },
  { weight: 2, arbitrary: together(git('fetch')) },
  { weight: 5, arbitrary: together(git('pull')) },
  { weight: 2, arbitrary: together(git('pull', flag('--rebase', '--ff-only', '--no-ff'))) },
  { weight: 1, arbitrary: together(git('pull', 'origin', branch)) },
  { weight: 1, arbitrary: together(git('fetch', 'origin', branch)) },
  { weight: 5, arbitrary: together(git('push')) },
  { weight: 1, arbitrary: together(git('push', '-u', 'origin', branch)) },
  { weight: 2, arbitrary: together(git(flag('merge', 'rebase', 'cherry-pick'), 'origin/main')) },
  { weight: 1, arbitrary: together(git('rebase')) },
  { weight: 1, arbitrary: together(git('reset', '--hard', 'origin/main')) },
  { weight: 4, arbitrary: together(edit, git('add', '.'), git('commit', '-m', message)) },
  { weight: 1, arbitrary: together(mate, edit, saveAll, git('pull')) },
  { weight: 1, arbitrary: together(git('pull'), git('checkout', flag('--ours', '--theirs'), '.'), git('add', '.'), git('commit', '--no-edit'), git('push')) },
  { weight: 3, arbitrary: chunk },
);
const sharing = fc.array(remoteStep, { minLength: 5, maxLength: 12, size: 'max' }).map((parts): Script => parts.flat());

const settings = fc.subarray<Step>([{ kind: 'ignore' }, { kind: 'autostash' }, { kind: 'rerere' }]);
const plain = fc.tuple(settings, fc.oneof(wandering, branching)).map(([on, steps]): Script => [...on, ...steps]);
const autostashing = fc.tuple(settings, inTheWay).map(([on, steps]): Script => [{ kind: 'autostash' }, ...on, ...steps]);
const remembering = fc.tuple(settings, clashTwice, clash).map(([on, first, second]): Script => [
  { kind: 'rerere' }, ...on, { kind: 'git', words: ['branch', 'one'] }, { kind: 'git', words: ['branch', 'two'] }, ...first, ...second,
]);

const rebasing = fc.tuple(settings, replaying).map(([on, steps]): Script => [...on, ...steps]);
const withOrigin = fc.tuple(settings, sharing).map(([on, steps]): Script => [{ kind: 'remote' }, ...on, ...steps]);

export const script: fc.Arbitrary<Script> = fc.oneof(
  { weight: 6, arbitrary: plain }, { weight: 1, arbitrary: autostashing }, { weight: 1, arbitrary: inTheWay }, { weight: 1, arbitrary: remembering },
  { weight: 2, arbitrary: rebasing }, { weight: 2, arbitrary: withOrigin },
);
