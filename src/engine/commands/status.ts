import { currentBranch, headId, headTree } from '../repo';
import { done } from '../result';
import { isAncestor, reachable } from '../graph';
import { statusOf } from '../trees';
import type { Change } from '../trees';
import type { InProgress, Repo } from '../types';
import { plural } from './shared';
import type { Command } from './shared';

const LABEL = { new: 'new file:   ', modified: 'modified:   ', deleted: 'deleted:    ' } as const;

function section(title: string, lines: readonly string[]): readonly string[] {
  return lines.length === 0 ? [] : [title, ...lines.map((line) => `    ${line}`)];
}

const changeLines = (changes: readonly Change[]): readonly string[] =>
  changes.map(({ kind, path }) => `${LABEL[kind]}${path}`);

function remoteLines(repo: Repo): readonly string[] {
  const branch = currentBranch(repo);
  const remote = branch === null ? undefined : repo.tracking.get(branch);
  if (branch === null || remote === undefined) return [];
  const mine = headId(repo);
  if (mine === remote) return [`Your branch is up to date with 'origin/${branch}'.`];
  const ahead = reachable(repo, mine).length;
  const behind = reachable(repo, remote).length;
  if (isAncestor(repo, remote, mine)) {
    return [`Your branch is ahead of 'origin/${branch}' by ${plural(ahead - behind, 'commit')}.`];
  }
  return isAncestor(repo, mine, remote)
    ? [`Your branch is behind 'origin/${branch}' by ${plural(behind - ahead, 'commit')}, and can be fast-forwarded.`]
    : [`Your branch and 'origin/${branch}' have diverged.`];
}

function progressLines(state: InProgress | null): readonly string[] {
  if (!state) return [];
  if (state.kind === 'stash') return ['  (use "git add <file>..." to mark resolution)'];
  if (state.kind === 'merge') {
    return state.conflicts.size > 0
      ? ['You have unmerged paths.', '  (fix conflicts and run "git commit")', '  (use "git merge --abort" to abort the merge)']
      : ['All conflicts fixed but you are still merging.', '  (use "git commit" to conclude merge)'];
  }
  return [`You are currently ${state.kind === 'revert' ? 'reverting' : `in a ${state.kind} of`} commit ${state.other}.`];
}

export function statusLines(repo: Repo): readonly string[] {
  const { staged, unstaged, untracked, unmerged } = statusOf(repo, headTree(repo));
  const branch = currentBranch(repo);
  const lines = [
    branch === null ? `HEAD detached at ${headId(repo)}` : `On branch ${branch}`,
    ...remoteLines(repo),
    ...progressLines(repo.inProgress),
    ...section('Changes to be committed:', changeLines(staged)),
    ...section('Unmerged paths:', unmerged.map((path) => `both modified:   ${path}`)),
    ...section('Changes not staged for commit:', changeLines(unstaged)),
    ...section('Untracked files:', untracked),
  ];
  if (staged.length > 0 || repo.inProgress) return lines;
  if (unstaged.length > 0) return [...lines, 'no changes added to commit (use "git add" and/or "git commit -a")'];
  if (untracked.length > 0) {
    return [...lines, 'nothing added to commit but untracked files present (use "git add" to track)'];
  }
  return [...lines, 'nothing to commit, working tree clean'];
}

export const status: Command = (repo) => done(repo, statusLines(repo));
