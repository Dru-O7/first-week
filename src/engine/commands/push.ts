import { isAncestor } from '../graph';
import { parseOptions } from '../options';
import { currentBranch } from '../repo';
import { done, fail } from '../result';
import type { ExecResult, Repo } from '../types';
import { badOption } from './shared';
import type { Command } from './shared';

function rejected(repo: Repo, name: string, reason: string): ExecResult {
  return fail(
    repo,
    { kind: 'push-rejected' },
    'To origin',
    ` ! [rejected]        ${name} -> ${name} (${reason})`,
    "error: failed to push some refs to 'origin'",
  );
}

function pushBranch(repo: Repo, origin: NonNullable<Repo['origin']>, name: string): ExecResult {
  const mine = repo.branches.get(name);
  if (mine === undefined && repo.tags.has(name)) return fail(repo, { kind: 'usage', command: 'push' }, 'This dungeon pushes branches. Tags stay here.');
  if (mine === undefined) {
    return fail(repo, { kind: 'bad-revision', name }, `error: src refspec ${name} does not match any`, "error: failed to push some refs to 'origin'");
  }
  const theirs = origin.get(name);
  if (theirs === mine) return done(repo, ['Everything up-to-date']);
  if (theirs !== undefined && !isAncestor(repo, theirs, mine)) {
    return rejected(repo, name, repo.tracking.get(name) === theirs ? 'non-fast-forward' : 'fetch first');
  }
  const next = { ...repo, origin: new Map(origin).set(name, mine), tracking: new Map(repo.tracking).set(name, mine) };
  const range = theirs === undefined ? ` * [new branch]      ${name} -> ${name}` : `   ${theirs}..${mine}  ${name} -> ${name}`;
  return done(next, ['To origin', range]);
}

export const push: Command = (repo, words) => {
  const options = parseOptions(words, { names: { '-u': 'upstream', '--set-upstream': 'upstream' } });
  if (!options.ok) return badOption(repo, 'push', options.option, options.missingValue);
  const { flags, args } = options.parsed;
  const [remote = 'origin', named] = args;
  if (!repo.origin) return fail(repo, { kind: 'no-remote' }, 'fatal: No configured push destination.');
  if (remote !== 'origin') {
    return fail(repo, { kind: 'no-remote' }, `fatal: '${remote}' does not appear to be a git repository`);
  }
  const name = named ?? currentBranch(repo);
  if (name === null) return fail(repo, { kind: 'detached-push' }, 'fatal: You are not currently on a branch.');
  if (named === undefined && !flags.has('upstream') && !repo.tracking.has(name)) {
    return fail(repo, { kind: 'no-upstream', branch: name }, `fatal: The current branch ${name} has no upstream branch.`, `    git push --set-upstream origin ${name}`);
  }
  return pushBranch(repo, repo.origin, name);
};
