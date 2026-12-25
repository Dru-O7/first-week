import * as v from 'valibot';
import { CONTENT } from '../content/index';
import { relicDef, relicsOf, situationOf } from '../game/index';
import type { Commit, FileVersion, Repo, RunCore, RunState, StashEntry, Tree } from '../game/index';

// Repositories are maps that share files, so they're stored as lists, with each file version written once.

const text = v.string();
const count = v.pipe(v.number(), v.integer(), v.minValue(0));
const int = v.pipe(v.number(), v.integer());
const pairs = v.array(v.tuple([text, text]));
const list = <S extends v.GenericSchema>(item: S): v.ArraySchema<S, undefined> => v.array(item);

const StashJson = v.object({ label: text, base: text, index: pairs, workingTree: pairs });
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
  stash: list(StashJson),
  reflog: list(v.object({ commit: text, action: text })),
  ignore: list(text),
  autostash: v.boolean(),
  rerere: v.nullable(v.object({ open: pairs, known: pairs })),
  inProgress: v.nullable(
    v.object({
      kind: v.picklist(['merge', 'cherry-pick', 'revert', 'rebase', 'stash']),
      conflicts: list(v.object({ path: text, ours: v.nullable(text), theirs: v.nullable(text) })),
      other: text,
      label: text,
      message: text,
      autostash: v.nullable(StashJson),
    }),
  ),
  rebase: v.nullable(
    v.object({ branch: v.nullable(text), start: text, onto: text, current: v.nullable(text), todo: list(text), autostash: v.nullable(StashJson) }),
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
  const entry = (s: StashEntry): v.InferOutput<typeof StashJson> => ({ label: s.label, base: s.base, index: tree(s.index), workingTree: tree(s.workingTree) });
  const { inProgress, rebase, rerere } = repo;
  const json = {
    commits: [...repo.commits.values()].map((c) => ({ ...c, parents: [...c.parents], tree: tree(c.tree) })),
    branches: [...repo.branches].map(([a, b]): [string, string] => [a, b]),
    tags: [...repo.tags].map(([a, b]): [string, string] => [a, b]),
    tracking: [...repo.tracking].map(([a, b]): [string, string] => [a, b]),
    origin: repo.origin ? [...repo.origin].map(([a, b]): [string, string] => [a, b]) : null,
    head: repo.head,
    index: tree(repo.index),
    workingTree: tree(repo.workingTree),
    stash: repo.stash.map(entry),
    reflog: repo.reflog.map((entry) => ({ ...entry })),
    ignore: [...repo.ignore],
    autostash: repo.autostash,
    rerere: rerere && { open: [...rerere.open].map(([a, b]): [string, string] => [a, b]), known: tree(rerere.known) },
    inProgress: inProgress && {
      ...inProgress,
      conflicts: [...inProgress.conflicts].map(([path, { ours, theirs }]) => ({
        path, ours: ours && keep(ours), theirs: theirs && keep(theirs),
      })),
      autostash: inProgress.autostash && entry(inProgress.autostash),
    },
    rebase: rebase && { ...rebase, todo: [...rebase.todo], autostash: rebase.autostash && entry(rebase.autostash) },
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
  const stored = (id: string): string => {
    if (!commits.has(id)) throw new Error('A saved commit is missing');
    return id;
  };
  for (const c of json.commits) commits.set(c.id, { ...c, parents: c.parents.map(stored), tree: tree(c.tree) });
  const refs = (entries: readonly (readonly [string, string])[]): Map<string, string> => new Map(entries.map(([name, id]) => [name, stored(id)]));
  const entry = (s: v.InferOutput<typeof StashJson>): StashEntry => ({ label: s.label, base: stored(s.base), index: tree(s.index), workingTree: tree(s.workingTree) });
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
    stash: json.stash.map(entry),
    reflog: json.reflog.map((entry) => ({ commit: stored(entry.commit), action: entry.action })),
    ignore: json.ignore,
    autostash: json.autostash,
    rerere: json.rerere && { open: new Map(json.rerere.open), known: tree(json.rerere.known) },
    inProgress: json.inProgress && {
      ...json.inProgress,
      other: stored(json.inProgress.other),
      autostash: json.inProgress.autostash && entry(json.inProgress.autostash),
      conflicts: new Map(json.inProgress.conflicts.map(({ path, ours, theirs }) => [
        path, { ours: ours === null ? null : file(ours), theirs: theirs === null ? null : file(theirs) },
      ])),
    },
    rebase: json.rebase && {
      ...json.rebase,
      start: stored(json.rebase.start),
      onto: stored(json.rebase.onto),
      current: json.rebase.current === null ? null : stored(json.rebase.current),
      todo: json.rebase.todo.map(stored),
      autostash: json.rebase.autostash && entry(json.rebase.autostash),
    },
  };
}

const known = (table: object, what: string) => v.pipe(text, v.check((id) => Object.hasOwn(table, id), `Unknown ${what}`));
const enemyId = known(CONTENT.enemies, 'enemy');
const puzzleId = known(CONTENT.puzzles, 'puzzle');
const repo = v.pipe(RepoJson, v.transform(decodeRepo));
const deck = list(v.object({ path: text, line: text }));
const cause = v.object({ enemy: enemyId, by: v.picklist(['strike', 'bugs']), strength: count, stood: text, lost: list(text), lostTo: v.nullable(text), away: v.nullable(text) });
const move = v.variant('kind', [
  v.object({ kind: v.literal('strike'), amount: count }),
  v.object({ kind: v.literal('git'), command: text }),
  v.object({ kind: v.literal('drop'), name: text, line: text }),
  v.object({ kind: v.literal('disguise'), line: text }),
  v.object({ kind: v.literal('sabotage'), name: text, line: text, message: text }),
  v.object({ kind: v.literal('crack'), line: text }),
  v.object({ kind: v.literal('tangle'), path: text, line: text, message: text }),
]);
const moves = v.pipe(list(move), v.minLength(1));
const enemy = v.object({
  def: enemyId, branch: text, start: list(text), elite: v.boolean(), maxHp: count, armour: count, moves, opens: list(move),
  phase: count, later: list(v.object({ below: count, moves })), knots: count,
  always: v.nullable(move), regrows: v.boolean(), regrown: count, beaten: v.boolean(), step: count, chill: count, chillSeen: list(text),
});
const rules = v.object({ focus: count, files: count, space: count, ci: count, hook: v.boolean(), signed: v.boolean(), foresight: v.boolean() });
const fight = v.object({
  rules,
  repo,
  enemies: v.pipe(list(enemy), v.minLength(1)),
  home: text,
  locked: list(text),
  deck,
  turn: count,
  focus: count,
  block: count,
  blockSeen: list(text),
  hidden: list(text),
  disguise: v.nullable(text),
  mate: v.nullable(v.object({ path: text, line: text, message: text })),
  nextVersion: count,
});
const room = v.variant('kind', [
  v.object({ kind: v.picklist(['fight', 'boss']), branch: text, enemy: enemyId }),
  v.object({ kind: v.literal('elite'), branch: text, enemy: enemyId, extra: move }),
  v.object({ kind: v.literal('incident'), branch: text, puzzle: puzzleId }),
  v.object({ kind: v.picklist(['camp', 'chest']), branch: text }),
]);
const mode = v.picklist(['guided', 'standard', 'hard']);
const streams = v.object({ map: int, draws: int, rewards: int, enemies: int });
const start = v.object({ firstRun: v.boolean(), learned: list(puzzleId), stars: count, practice: v.nullable(enemyId) });
const core = v.object({
  seed: text,
  mode,
  start,
  hp: count,
  focus: count,
  streams,
  map: repo,
  act: v.pipe(count, v.maxValue(CONTENT.acts.length - 1)),
  plan: list(list(room)),
  past: list(text),
  cleared: count,
  room,
  fresh: list(text),
  learned: list(puzzleId),
  beaten: list(enemyId),
  phase: v.variant('kind', [
    v.object({ kind: v.literal('fight'), fight }),
    v.object({ kind: v.literal('fork'), options: list(room) }),
    v.object({ kind: v.literal('reward'), paths: list(text) }),
    v.object({ kind: v.literal('camp'), pushed: v.boolean() }),
    v.object({ kind: v.literal('puzzle'), puzzle: v.object({ id: puzzleId, roll: int, repo, hidden: list(text), start: list(text) }) }),
    v.object({ kind: v.literal('dead'), cause, fight }),
    v.object({ kind: v.literal('release') }),
    v.object({ kind: v.literal('cleared') }),
    v.object({ kind: v.literal('practised') }),
  ]),
  entry: v.nullable(v.object({ hp: count, streams, fresh: list(text) })),
  charmUsed: v.boolean(),
  commits: list(v.object({ id: text, message: text, enemy: enemyId })),
  lost: v.object({ lost: list(text), lostTo: v.nullable(text), turn: count }),
  solved: pairs,
  gudUsed: v.boolean(),
});
const Run = v.object({ ...core.entries, undo: v.object({ base: core, lines: list(text), used: count }) });

export const SAVE_VERSION = 4; // of a run. Profiles only ever gain optional fields, so theirs stays at 1
const Save = v.object({ version: v.literal(SAVE_VERSION), seed: text, mode: text, state: Run, commands: list(text) });

export interface SavedRun {
  readonly state: RunState;
  readonly commands: readonly string[];
}

function encodeCore(run: RunCore): unknown {
  const { phase } = run;
  const map = encodeRepo(run.map);
  if (phase.kind === 'puzzle') return { ...run, map, phase: { ...phase, puzzle: { ...phase.puzzle, repo: encodeRepo(phase.puzzle.repo) } } };
  if (phase.kind !== 'fight' && phase.kind !== 'dead') return { ...run, map };
  return { ...run, map, phase: { ...phase, fight: { ...phase.fight, repo: encodeRepo(phase.fight.repo) } } };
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
    if (!parsed.success) return null;
    const { state, commands } = parsed.output;
    situationOf(CONTENT, state); // throws when the parts don't fit together, such as a relic that doesn't exist
    for (const id of relicsOf(state.map)) relicDef(CONTENT, id);
    return { state, commands };
  } catch {
    return null;
  }
}

const PROFILE_VERSION = 1;
const Profile = v.object({
  version: v.literal(PROFILE_VERSION),
  mode,
  textView: v.boolean(),
  usage: v.array(v.tuple([v.pipe(text, v.maxLength(40)), count])),
  // Added with Act 1. Older profiles don't have them.
  stars: v.optional(count, 0), // banked
  learned: v.optional(list(puzzleId), []),
  losses: v.optional(list(v.tuple([enemyId, count])), []), // in a row, per enemy
  metSlime: v.optional(v.boolean(), false),
  sound: v.optional(v.boolean(), true),
});
export type Profile = v.InferOutput<typeof Profile>;

export const NEW_PROFILE: Profile = {
  version: PROFILE_VERSION, mode: 'guided', textView: false, usage: [], stars: 0, learned: [], losses: [], metSlime: false, sound: true,
};

export const MAX_PROFILE = 64 * 1024; // bytes

export function decodeProfile(saved: string): Profile | null {
  try {
    if (new TextEncoder().encode(saved).length > MAX_PROFILE) return null;
    const parsed = v.safeParse(Profile, JSON.parse(saved));
    return parsed.success ? parsed.output : null;
  } catch {
    return null;
  }
}
