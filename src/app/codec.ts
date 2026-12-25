import * as v from 'valibot';
import { CONTENT } from '../content/index';
import type { Commit, FileVersion, Repo, RunCore, RunState, Tree } from '../game/index';

// Repositories are maps that share files, so they're stored as lists, with each file version written once.

const text = v.string();
const count = v.pipe(v.number(), v.integer(), v.minValue(0));
const int = v.pipe(v.number(), v.integer());
const pairs = v.array(v.tuple([text, text]));
const list = <S extends v.GenericSchema>(item: S): v.ArraySchema<S, undefined> => v.array(item);

const RepoJson = v.object({
  versions: pairs,
  commits: list(v.object({ id: text, parents: list(text), tree: pairs, message: text, author: v.picklist(['player', 'enemy', 'teammate']) })),
  branches: pairs,
  tags: pairs,
  tracking: pairs,
  origin: v.nullable(pairs),
  head: v.variant('kind', [
    v.object({ kind: v.literal('branch'), name: text }),
    v.object({ kind: v.literal('detached'), commit: text }),
  ]),
  index: pairs,
  workingTree: pairs,
  stash: list(v.object({ base: text, index: pairs, workingTree: pairs })),
  reflog: list(v.object({ commit: text, action: text })),
  inProgress: v.nullable(
    v.object({
      kind: v.picklist(['merge', 'cherry-pick', 'revert', 'rebase']),
      conflicts: list(v.object({ path: text, ours: v.nullable(text), theirs: v.nullable(text) })),
      other: text,
      label: text,
      message: text,
    }),
  ),
});
type RepoJson = v.InferOutput<typeof RepoJson>;

function encodeRepo(repo: Repo): RepoJson {
  const versions = new Map<string, string>();
  const keep = (file: FileVersion): string => {
    versions.set(file.id, file.line);
    return file.id;
  };
  const tree = (files: Tree): [string, string][] => [...files].map(([path, file]) => [path, keep(file)]);
  const { inProgress } = repo;
  const json = {
    commits: [...repo.commits.values()].map((c) => ({ ...c, parents: [...c.parents], tree: tree(c.tree) })),
    branches: [...repo.branches].map(([a, b]): [string, string] => [a, b]),
    tags: [...repo.tags].map(([a, b]): [string, string] => [a, b]),
    tracking: [...repo.tracking].map(([a, b]): [string, string] => [a, b]),
    origin: repo.origin ? [...repo.origin].map(([a, b]): [string, string] => [a, b]) : null,
    head: repo.head,
    index: tree(repo.index),
    workingTree: tree(repo.workingTree),
    stash: repo.stash.map((s) => ({ base: s.base, index: tree(s.index), workingTree: tree(s.workingTree) })),
    reflog: repo.reflog.map((entry) => ({ ...entry })),
    inProgress: inProgress && {
      ...inProgress,
      conflicts: [...inProgress.conflicts].map(([path, { ours, theirs }]) => ({
        path, ours: ours && keep(ours), theirs: theirs && keep(theirs),
      })),
    },
  };
  return { versions: [...versions], ...json };
}

function decodeRepo(json: RepoJson): Repo {
  const versions = new Map(json.versions.map(([id, line]) => [id, { id, line }]));
  const file = (id: string): FileVersion => {
    const found = versions.get(id);
    if (!found) throw new Error('A saved file is missing');
    return found;
  };
  const tree = (files: readonly (readonly [string, string])[]): Tree => new Map(files.map(([path, id]) => [path, file(id)]));
  const commits = new Map<string, Commit>();
  const known = (id: string): string => {
    if (!commits.has(id)) throw new Error('A saved commit is missing');
    return id;
  };
  for (const c of json.commits) commits.set(c.id, { ...c, parents: c.parents.map(known), tree: tree(c.tree) });
  const refs = (entries: readonly (readonly [string, string])[]): Map<string, string> => new Map(entries.map(([name, id]) => [name, known(id)]));
  const branches = refs(json.branches);
  if (json.head.kind === 'branch' ? !branches.has(json.head.name) : !commits.has(json.head.commit)) throw new Error('HEAD points nowhere');
  return {
    commits,
    branches,
    tags: refs(json.tags),
    tracking: refs(json.tracking),
    origin: json.origin && refs(json.origin),
    head: json.head,
    index: tree(json.index),
    workingTree: tree(json.workingTree),
    stash: json.stash.map((s) => ({ base: known(s.base), index: tree(s.index), workingTree: tree(s.workingTree) })),
    reflog: json.reflog.map((entry) => ({ commit: known(entry.commit), action: entry.action })),
    inProgress: json.inProgress && {
      ...json.inProgress,
      other: known(json.inProgress.other),
      conflicts: new Map(json.inProgress.conflicts.map(({ path, ours, theirs }) => [
        path, { ours: ours === null ? null : file(ours), theirs: theirs === null ? null : file(theirs) },
      ])),
    },
  };
}

const enemyId = v.pipe(text, v.check((id) => Object.hasOwn(CONTENT.enemies, id), 'Unknown enemy'));
const repo = v.pipe(RepoJson, v.transform(decodeRepo));
const deck = list(v.object({ path: text, line: text }));
const cause = v.object({ enemy: enemyId, by: v.picklist(['strike', 'bugs']), lost: list(text), lostTo: v.nullable(text), away: v.nullable(text) });
const fight = v.object({
  repo,
  enemies: list(v.object({ def: enemyId, branch: text, start: list(text), beaten: v.boolean(), step: count, chill: count, chillSeen: list(text) })),
  deck,
  turn: count,
  focus: count,
  block: count,
  blockSeen: list(text),
  hidden: list(text),
  disguise: v.nullable(text),
  nextVersion: count,
});
const core = v.object({
  seed: text,
  mode: v.picklist(['guided', 'standard', 'hard']),
  hp: count,
  streams: v.object({ map: int, draws: int, rewards: int, enemies: int }),
  deck,
  map: repo,
  room: text,
  remaining: list(enemyId),
  beaten: list(enemyId),
  phase: v.variant('kind', [
    v.object({ kind: v.literal('fight'), fight }),
    v.object({ kind: v.literal('fork'), options: list(v.object({ branch: text, enemy: enemyId })) }),
    v.object({ kind: v.literal('dead'), cause, fight }),
    v.object({ kind: v.literal('cleared') }),
  ]),
  commits: list(v.object({ id: text, message: text, enemy: enemyId })),
  lost: v.object({ lost: list(text), lostTo: v.nullable(text) }),
  gudUsed: v.boolean(),
});
const Run = v.object({ ...core.entries, undo: v.object({ base: core, lines: list(text), used: count }) });

export const SAVE_VERSION = 1;
const Save = v.object({ version: v.literal(SAVE_VERSION), seed: text, mode: text, state: Run, commands: list(text) });

export interface SavedRun {
  readonly state: RunState;
  readonly commands: readonly string[];
}

function encodeCore(run: RunCore): unknown {
  const { phase } = run;
  const packed = phase.kind === 'fight' || phase.kind === 'dead' ? { ...phase, fight: { ...phase.fight, repo: encodeRepo(phase.fight.repo) } } : phase;
  return { ...run, map: encodeRepo(run.map), phase: packed };
}

export function encodeRun({ state, commands }: SavedRun): string {
  const { undo, ...run } = state;
  const packed = { ...(encodeCore(run) as object), undo: { ...undo, base: encodeCore(undo.base) } };
  return JSON.stringify({ version: SAVE_VERSION, seed: state.seed, mode: state.mode, state: packed, commands });
}

/** Returns null for anything that isn't a complete, valid save of this version. */
export function decodeRun(saved: string): SavedRun | null {
  try {
    const parsed = v.safeParse(Save, JSON.parse(saved));
    return parsed.success ? { state: parsed.output.state, commands: parsed.output.commands } : null;
  } catch {
    return null;
  }
}

const Profile = v.object({
  version: v.literal(SAVE_VERSION),
  mode: v.picklist(['guided', 'standard', 'hard']),
  textView: v.boolean(),
  usage: v.array(v.tuple([v.pipe(text, v.maxLength(40)), count])),
});
export type Profile = v.InferOutput<typeof Profile>;

export const NEW_PROFILE: Profile = { version: SAVE_VERSION, mode: 'guided', textView: false, usage: [] };

export function decodeProfile(saved: string): Profile | null {
  try {
    const parsed = v.safeParse(Profile, JSON.parse(saved));
    return parsed.success ? parsed.output : null;
  } catch {
    return null;
  }
}
