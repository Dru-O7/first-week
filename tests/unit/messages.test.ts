import { describe, expect, test } from 'vitest';
import { commitElsewhere, createRepo, editFiles, execute } from '../../src/engine/index';
import type { ExecResult, Repo } from '../../src/engine/index';

const files = new Map([['fire/ember', { id: 'a', line: 'burn 4' }], ['guard/oak', { id: 'b', line: 'block 4' }]]);
const start = createRepo(files, 'start', { origin: true });
const edited = editFiles(start, [['fire/ember', { id: 'c', line: 'burn 5' }]]);
const run = (repo: Repo, line: string): ExecResult => execute(repo, line);
const text = (repo: Repo, line: string): string => run(repo, line).output.join('\n');

describe("Git's own messages, as listed in the PRD", () => {
  test('a typo', () => {
    expect(text(start, 'git comit')).toContain("git: 'comit' is not a git command. See 'git --help'.");
    expect(text(start, 'git comit')).toContain('    commit');
  });
  test('a path that does not exist', () => {
    expect(text(start, 'git add fier/')).toBe("fatal: pathspec 'fier/' did not match any files");
  });
  test('nothing staged', () => {
    expect(text(edited, 'git commit -m x')).toContain('no changes added to commit');
  });
  test('a switch that would overwrite a change', () => {
    const there = run(edited, 'git switch -c other && git commit -am x && git switch main').repo;
    const dirty = editFiles(there, [['fire/ember', { id: 'd', line: 'burn 3' }]]);
    const result = run(dirty, 'git switch other');
    expect(result.output[0]).toBe('error: Your local changes to the following files would be overwritten by checkout:');
    expect(result.output[1]).toContain('fire/ember');
    expect(result.repo).toBe(dirty);
  });
  test('a conflict', () => {
    const other = run(edited, 'git switch -c other && git commit -am x && git switch main').repo;
    const both = run(editFiles(other, [['fire/ember', { id: 'd', line: 'burn 3' }]]), 'git commit -am y').repo;
    const paused = run(both, 'git merge other');
    expect(paused.output[0]).toBe('CONFLICT (content): Merge conflict in fire/ember');
    expect(paused.ok).toBe(false);
    const kept = run(paused.repo, 'git checkout --theirs fire/ember && git add . && git commit').repo;
    expect(kept.workingTree.get('fire/ember')?.line).toBe('burn 5');
  });
  test('a push after someone else pushed', () => {
    const behind = commitElsewhere(start, 'main', new Map([['x', { id: 'z', line: 'burn 1' }]]), 'theirs', 'teammate');
    const mine = run(editFiles(behind, [['fire/ember', { id: 'c', line: 'burn 5' }]]), 'git commit -am mine').repo;
    expect(text(mine, 'git push')).toContain('! [rejected]        main -> main (fetch first)');
    expect(text(run(edited, 'git commit -am mine').repo, 'git push')).toContain('main -> main');
  });
  test('a real command the dungeon leaves out', () => {
    expect(run(start, 'git bisect').problem).toEqual({ kind: 'unused-command', name: 'bisect' });
  });
});
