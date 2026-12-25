import { CONTENT, ROOM_NAMES, ROOM_TEXT, describeMove, explainDeath, strikeEffect } from '../content/index';
import type { MoveText } from '../content/index';
import { resultOf } from './daily';
import { FOCUS, MAX_CHANGED, MODES, REST, canUndo, currentBranch, fightSituation, goalRepo, headId, reachable, relicDef, relicsOf, situationOf, starsOf } from '../game/index';
import type { CommitForecast, CommitId, FightState, FileFact, GoalFact, Intent, LoggedCommit, Mode, Repo, Room, RunState, Situation } from '../game/index';

export interface GraphNode {
  readonly id: CommitId;
  readonly short: string; // the shortest id Git would accept
  readonly column: number;
  readonly lane: number;
  readonly message: string;
  readonly isHead: boolean;
  readonly byEnemy: boolean;
  readonly refs: readonly string[]; // branches, origin's branches and tags that point here
  readonly stubs: number; // paths that left from here and weren't taken
}

export interface GraphLink {
  readonly from: CommitId; // the parent
  readonly to: CommitId;
}

export interface Graph {
  readonly nodes: readonly GraphNode[];
  readonly links: readonly GraphLink[];
  readonly branch: string | null; // null when HEAD is detached
}

export interface EnemyView {
  readonly id: string;
  readonly name: string;
  readonly branch: string;
  readonly hp: number;
  readonly maxHp: number;
  readonly armour: number;
  readonly beaten: boolean;
  readonly elite: boolean;
  readonly locked: boolean; // stands on a protected branch
  readonly phase: number;
  readonly phases: number;
  readonly waiting: { readonly from: string; readonly damage: number; readonly rebased: number; readonly hurt: number } | null; // what merging that branch in would do
}

/** One line of what's coming. */
export interface ForeseenMove extends MoveText {
  readonly when: 'Next' | 'Also' | 'Then';
  readonly who: string | null; // the branches it comes from, when not everyone makes this move
}

/** Everyone in the fight together. */
export interface FoeView {
  readonly name: string; // "Echo Bats"
  readonly rule: string | null; // what's special about this fight
  readonly elite: boolean;
  readonly moves: readonly ForeseenMove[];
}

export interface Door {
  readonly branch: string;
  readonly kind: Room['kind'];
  readonly name: string;
  readonly text: string; // what the room holds
  readonly art: string; // the enemy's id, or the kind of room
}

export interface RelicView {
  readonly id: string;
  readonly name: string;
  readonly effect: string;
  readonly real: string;
  readonly spent: boolean;
}

export interface OfferView {
  readonly path: string;
  readonly line: string;
  readonly relic: RelicView | null;
}

export interface CampView {
  readonly behind: boolean; // someone else pushed first
  readonly pushed: boolean;
  readonly stars: number; // not banked yet
  readonly heal: number;
  readonly deck: readonly { readonly path: string; readonly line: string }[];
}

export interface PuzzleView {
  readonly name: string;
  readonly kind: 'lesson' | 'incident';
  readonly story: string;
  readonly goals: readonly GoalFact[];
}

export type Scene =
  | { readonly kind: 'fight'; readonly graph: Graph; readonly foe: FoeView; readonly enemies: readonly EnemyView[]; readonly block: number }
  | { readonly kind: 'path'; readonly graph: Graph; readonly doors: readonly Door[] }
  | { readonly kind: 'puzzle'; readonly graph: Graph; readonly goal: Graph | null }; // the goal is drawn for incidents

export interface Ending {
  readonly kind: 'won' | 'lost' | 'practised';
  readonly act: number;
  readonly lostStars: number;
  readonly why: readonly string[];
  readonly enemy: string | null;
  readonly commits: readonly LoggedCommit[];
  readonly beaten: number;
  readonly result: string | null; // what a daily run is worth telling others
  readonly release: { readonly tag: string; readonly id: CommitId; readonly message: string } | null; // the commit that ends a finished run
}

export interface RunView {
  readonly phase: Situation['phase'];
  readonly mode: Mode;
  readonly seed: string;
  readonly hp: number;
  readonly maxHp: number;
  readonly focus: number;
  readonly maxFocus: number;
  readonly turn: number;
  readonly act: number; // 1 for the first
  readonly room: number; // 0 before the first fork
  readonly rooms: number;
  readonly stars: { readonly total: number; readonly unpushed: number };
  readonly relics: readonly RelicView[];
  readonly offers: readonly OfferView[];
  readonly camp: CampView | null;
  readonly puzzle: PuzzleView | null;
  readonly scene: Scene;
  readonly loose: readonly FileFact[];
  readonly staged: readonly FileFact[];
  readonly stashed: readonly string[]; // what `git stash list` would show, newest first
  readonly maxFiles: number;
  readonly paused: Situation['paused']; // a merge or revert that stopped at a conflict
  readonly forecast: CommitForecast | null;
  readonly bugPain: number;
  readonly canUndo: boolean;
  readonly undoLeft: 'any' | 'once' | 'none';
  readonly ending: Ending | null;
}

/** Gives each branch its own lane, the player's first one on top, and each commit the lane of the first branch that holds it. */
function lanes(repo: Repo, first: string): ReadonlyMap<CommitId, number> {
  const lane = new Map<CommitId, number>();
  const names = [...repo.branches.keys()].sort((a, b) => Number(b === first) - Number(a === first));
  const tips = [...names.map((name) => repo.branches.get(name) ?? ''), ...repo.tracking.values(), headId(repo)];
  let next = 0;
  for (const tip of tips) {
    let used = false;
    for (let id: CommitId | undefined = tip; id !== undefined && !lane.has(id); id = repo.commits.get(id)?.parents[0]) {
      lane.set(id, next);
      used = true;
    }
    if (used) next += 1;
  }
  for (const id of repo.commits.keys()) if (!lane.has(id)) lane.set(id, next);
  return lane;
}

function shortest(repo: Repo, id: CommitId): string {
  let length = 4;
  while (length < id.length && [...repo.commits.keys()].some((other) => other !== id && other.startsWith(id.slice(0, length)))) length += 1;
  return id.slice(0, length);
}

/** Every name for a commit, the way `git log --decorate` writes them. */
const namesOf = (repo: Repo): readonly (readonly [string, CommitId])[] => [
  ...repo.branches,
  ...[...repo.tracking].map(([name, id]) => [`origin/${name}`, id] as const),
  ...[...repo.tags].map(([name, id]) => [`tag: ${name}`, id] as const),
];

/** `stubs` names the branches that are only drawn as short dead ends, and `quiet` the ones that aren't named. */
export function graphOf(repo: Repo, stubs: readonly string[] = [], quiet: readonly string[] = [], first = 'main'): Graph {
  const head = headId(repo);
  const visible = reachable(repo, head, ...repo.branches.values(), ...repo.tracking.values());
  const names = namesOf(repo).filter(([name]) => !stubs.includes(name) && !quiet.includes(name));
  const lane = lanes(repo, first);
  const nodes = visible.map((commit, column): GraphNode => ({
    id: commit.id,
    short: shortest(repo, commit.id),
    column,
    lane: lane.get(commit.id) ?? 0,
    message: commit.message.split('\n')[0] ?? '',
    isHead: commit.id === head,
    byEnemy: commit.author === 'enemy',
    refs: names.filter(([, id]) => id === commit.id).map(([name]) => name),
    stubs: stubs.filter((name) => repo.branches.get(name) === commit.id).length,
  }));
  const links = visible.flatMap((commit) => commit.parents.map((from) => ({ from, to: commit.id })));
  return { nodes, links, branch: currentBranch(repo) };
}

/** What's coming, with enemies that make the same move told together. */
function movesOf(s: Situation): readonly ForeseenMove[] {
  const alive = s.enemies.filter(({ beaten }) => !beaten);
  const texts = alive.map(({ branch, next }) => ({ branch, next, ...describeMove(next, s) }));
  const labels = [...new Set(texts.map(({ label }) => label))];
  const next = labels.map((label): ForeseenMove => {
    const same = texts.filter((text) => text.label === label);
    const [first] = same;
    const together = same.length > 1 && first?.next.kind === 'strike';
    const loss = same.reduce((sum, { next: move }) => sum + (move.kind === 'strike' ? move.loss : 0), 0);
    return {
      when: 'Next',
      who: labels.length > 1 ? same.map(({ branch }) => branch).join(', ') : null,
      label: together ? `${label} each` : label,
      effect: together ? strikeEffect(loss) : (first?.effect ?? ''),
    };
  });
  const [lead] = alive;
  const more = (when: 'Also' | 'Then', move: Intent | null | undefined): readonly ForeseenMove[] => (move ? [{ when, who: null, ...describeMove(move, s) }] : []);
  return [...next, ...more('Also', lead?.always), ...more('Then', lead?.then)];
}

export function fightScene(run: RunState, fight: FightState): Scene {
  const s = fightSituation(CONTENT, run, fight, 'dead');
  const enemies = s.enemies.map(({ id, name, branch, hp, maxHp, armour, beaten, elite, locked, phase, phases, waiting }): EnemyView => ({
    id, name, branch, hp, maxHp, armour, beaten, elite, locked, phase, phases,
    waiting: waiting && { from: waiting.from, damage: Math.min(hp, waiting.damage), rebased: Math.min(hp, waiting.rebased), hurt: waiting.hurt },
  }));
  const def = CONTENT.enemies[fight.enemies[0]?.def ?? ''];
  const foe: FoeView = { name: def?.name ?? 'enemy', rule: def?.rule ?? null, elite: s.enemies.some(({ elite }) => elite), moves: movesOf(s) };
  return { kind: 'fight', graph: graphOf(fight.repo, [], [], fight.home), foe, enemies, block: fight.block };
}

function doorOf(room: Room): Door {
  const { branch, kind } = room;
  if ('enemy' in room) {
    return { branch, kind, name: CONTENT.enemies[room.enemy]?.name ?? room.enemy, text: ROOM_TEXT[kind], art: room.enemy };
  }
  const name = kind === 'incident' ? (CONTENT.puzzles[room.puzzle]?.name ?? 'Incident') : ROOM_NAMES[room.kind];
  return { branch, kind, name, text: ROOM_TEXT[kind], art: kind };
}

/** The map: rooms already cleared speak through their commits, and paths not taken end in stubs. */
function mapScene(run: RunState): Scene {
  const { map, phase } = run;
  const options = phase.kind === 'fork' ? phase.options : [];
  const open = options.map(({ branch }) => branch);
  const here = currentBranch(map);
  const past = [...run.past, ...run.plan.flat().map(({ branch }) => branch)].filter((branch) => branch !== here && !open.includes(branch) && map.branches.has(branch));
  const cleared = map.commits.get(map.branches.get('main') ?? '')?.tree;
  const taken = past.filter((branch) => cleared?.has(`rooms/${branch}`));
  // Where `origin` is only matters down here while it holds something that this map doesn't.
  const [theirs, mine] = [map.tracking.get('main'), map.branches.get('main') ?? ''];
  const old = theirs !== undefined && reachable(map, mine).some(({ id }) => id === theirs);
  return { kind: 'path', graph: graphOf(map, past.filter((branch) => !taken.includes(branch)), [...taken, ...(old ? ['origin/main'] : [])]), doors: options.map(doorOf) };
}

function sceneOf(run: RunState): Scene {
  const { phase } = run;
  if (phase.kind === 'fight' || phase.kind === 'dead') return fightScene(run, phase.fight);
  if (phase.kind !== 'puzzle') return mapScene(run);
  const { id, roll, repo } = phase.puzzle;
  const goal = CONTENT.puzzles[id]?.kind === 'incident' ? graphOf(goalRepo(CONTENT, id, roll)) : null;
  return { kind: 'puzzle', graph: graphOf(repo), goal };
}

function endingOf(run: RunState): Ending | null {
  const { phase, commits } = run;
  const { total, pushed } = starsOf(run.map);
  const base = { commits, act: run.act + 1, beaten: run.beaten.length, enemy: null, lostStars: 0, release: null, result: resultOf(run) };
  if (phase.kind === 'practised') return { ...base, kind: 'practised', why: ['You have used every command that beats this enemy.'] };
  if (phase.kind === 'cleared') {
    const id = headId(run.map);
    const [tag] = [...run.map.tags].find(([, at]) => at === id) ?? [];
    const release = tag === undefined ? null : { tag, id, message: run.map.commits.get(id)?.message ?? '' };
    const landed = `${run.beaten.length} enemies fell to ${commits.length} commits.`;
    return { ...base, kind: 'won', release, why: ['The Headless King is gone, and HEAD is back where it belongs: on `main`.', `${landed} All ${total} stars are pushed and safe.`] };
  }
  if (phase.kind !== 'dead') return null;
  const def = CONTENT.enemies[phase.cause.enemy];
  const why = explainDeath(phase.cause, def?.name ?? 'enemy');
  return { ...base, kind: 'lost', why, enemy: phase.cause.enemy, lostStars: total - pushed };
}

function relicView(run: RunState, id: string): RelicView {
  const { name, effect, real, powers } = relicDef(CONTENT, id);
  return { id, name, effect, real, spent: (powers.charm ?? false) && run.charmUsed };
}

function stashOf({ phase }: RunState): readonly string[] {
  const desk = 'fight' in phase ? phase.fight : phase.kind === 'puzzle' ? phase.puzzle : null;
  return desk?.repo.stash.map(({ label }) => label) ?? [];
}

export function runView(run: RunState): RunView {
  const s = situationOf(CONTENT, run);
  const { undos } = MODES[run.mode];
  const { total, pushed } = starsOf(run.map);
  const rules = 'fight' in run.phase ? run.phase.fight.rules : null;
  const inPrelude = run.act === 0 && run.room.branch === 'main' && run.phase.kind !== 'fork';
  return {
    phase: s.phase,
    mode: run.mode,
    seed: run.seed,
    hp: run.hp,
    maxHp: s.maxHp,
    focus: s.focus,
    maxFocus: rules?.focus ?? FOCUS,
    turn: s.turn,
    act: run.act + 1,
    room: inPrelude ? 0 : Math.min(run.cleared + 1, run.plan.length),
    rooms: run.plan.length,
    stars: { total, unpushed: total - pushed },
    relics: relicsOf(run.map).map((id) => relicView(run, id)),
    offers: s.offers.map(({ path, line, relic }) => ({ path, line, relic: relic === null ? null : relicView(run, relic) })),
    camp: s.camp && { ...s.camp, heal: Math.min(s.maxHp - run.hp, Math.ceil((s.maxHp * REST) / 100)) },
    puzzle: s.puzzle,
    scene: sceneOf(run),
    loose: s.files.filter((file) => file.state !== 'staged'),
    staged: s.files.filter((file) => file.state === 'staged'),
    stashed: stashOf(run),
    maxFiles: rules?.space ?? MAX_CHANGED,
    paused: s.paused,
    forecast: s.forecast,
    bugPain: s.bugs.reduce((sum, bug) => sum + bug.hurt, 0),
    canUndo: canUndo(run),
    undoLeft: s.phase === 'puzzle' || undos === Infinity ? 'any' : undos === 0 ? 'none' : 'once',
    ending: endingOf(run),
  };
}
