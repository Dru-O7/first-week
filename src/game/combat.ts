import { commitById, commitChanges, reachable } from '../engine/index';
import type { Commit, CommitId, Repo, VersionId } from '../engine/index';
import { effect, total } from './lines';
import type { FileEntry } from './lines';

export interface Hit {
  readonly commit: CommitId;
  readonly damage: number;
}

export function changedFiles(repo: Repo, commit: Commit): readonly FileEntry[] {
  return commitChanges(repo, commit).flatMap(({ path, to }) => (to ? [[path, to] as const] : []));
}

function versionsIn(repo: Repo, commits: ReadonlySet<CommitId>): Set<VersionId> {
  const trees = [...commits].flatMap((id) => [...(repo.commits.get(id)?.tree.values() ?? [])]);
  return new Set(trees.map((file) => file.id));
}

/**
 * Damage is worked out from history, never stored. `start` holds the commits that were on this enemy's
 * branch when the fight began. `signed` lets commits of one file ignore armour. Rewinding a commit takes its
 * damage away, and no file version counts twice. `also` adds commits that aren't on the branch yet.
 */
export function damageHistory(repo: Repo, branch: string, start: ReadonlySet<CommitId>, armour = 0, signed = false, also: readonly CommitId[] = []): readonly Hit[] {
  const tip = repo.branches.get(branch);
  if (tip === undefined) return [];
  const seen = versionsIn(repo, start);
  const hits: Hit[] = [];
  for (const commit of reachable(repo, tip, ...also)) {
    if (start.has(commit.id) || commit.parents.length > 1) continue;
    const changes = changedFiles(repo, commit);
    const fresh = changes.filter(([, file]) => !seen.has(file.id));
    for (const [, file] of fresh) seen.add(file.id);
    const pierces = signed && changes.length === 1;
    const burn = total(fresh, 'burn');
    if (burn > 0) hits.push({ commit: commit.id, damage: Math.max(0, burn - (pierces ? 0 : armour)) });
  }
  return hits;
}

/** Merge commits that joined a branch since the fight began. */
export function mergesJoined(repo: Repo, branch: string, start: ReadonlySet<CommitId>, also: readonly CommitId[] = []): number {
  const tip = repo.branches.get(branch);
  return tip === undefined ? 0 : reachable(repo, tip, ...also).filter(({ id, parents }) => !start.has(id) && parents.length > 1).length;
}

export interface OneTime {
  readonly amount: number;
  readonly seen: readonly VersionId[];
}

/** Block and chill trigger once per file version, when a commit first brings it in. */
export function oneTimeEffect(repo: Repo, commits: readonly CommitId[], name: 'block' | 'chill', seen: readonly VersionId[]): OneTime {
  const known = new Set(seen);
  let amount = 0;
  for (const id of commits) {
    const commit = commitById(repo, id);
    if (commit.parents.length > 1) continue;
    const fresh = changedFiles(repo, commit).filter(([, file]) => !known.has(file.id));
    for (const [, file] of fresh) known.add(file.id);
    amount += total(fresh, name);
  }
  return { amount, seen: [...known] };
}

/** The bugs a commit brings in. */
export function newBugs(repo: Repo, commit: Commit): readonly FileEntry[] {
  return changedFiles(repo, commit).filter(([, file]) => effect(file.line, 'hurt') > 0);
}

/** Every `hurt` line in the current commit. */
export function bugsIn(commit: Commit): readonly FileEntry[] {
  return [...commit.tree].filter(([, file]) => effect(file.line, 'hurt') > 0);
}
