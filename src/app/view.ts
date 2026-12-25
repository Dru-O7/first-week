import { CONTENT, ROOM_NAMES, ROOM_TEXT, describeMove, explainDeath } from '../content/index';
import type { MoveText } from '../content/index';
import { FOCUS, MAX_CHANGED, MODES, REST, canUndo, currentBranch, fightSituation, goalRepo, headId, reachable, relicDef, relicsOf, situationOf, starsOf } from '../game/index';
import type { CommitForecast, CommitId, FightState, FileFact, GoalFact, LoggedCommit, Mode, Repo, Room, RunState, Situation } from '../game/index';

export interface GraphNode {
  readonly id: CommitId;
  readonly short: string; // the shortest id Git would accept
  readonly column: number;
  readonly lane: number;
  readonly message: string;
  readonly isHead: boolean;
  readonly byEnemy: boolean;
  readonly refs: readonly string[]; // branches that point here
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
  readonly move: MoveText;
  readonly then: MoveText | null; // the move after that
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
  | { readonly kind: 'fight'; readonly graph: Graph; readonly enemies: readonly EnemyView[]; readonly block: number }
  | { readonly kind: 'path'; readonly graph: Graph; readonly doors: readonly Door[] }
  | { readonly kind: 'puzzle'; readonly graph: Graph; readonly goal: Graph | null }; // the goal is drawn for incidents

export interface Ending {
  readonly kind: 'won' | 'lost' | 'practised';
  readonly lostStars: number;
  readonly why: readonly string[];
  readonly enemy: string | null;
  readonly commits: readonly LoggedCommit[];
  readonly beaten: number;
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
  readonly maxFiles: number;
  readonly forecast: CommitForecast | null;
  readonly bugPain: number;
  readonly canUndo: boolean;
  readonly undoLeft: 'any' | 'once' | 'none';
  readonly ending: Ending | null;
}

/** Gives each branch its own lane, `main` first, and each commit the lane of the first branch that holds it. */
function lanes(repo: Repo): ReadonlyMap<CommitId, number> {
  const lane = new Map<CommitId, number>();
  const names = [...repo.branches.keys()].sort((a, b) => Number(b === 'main') - Number(a === 'main'));
  const tips = [...names.map((name) => repo.branches.get(name) ?? ''), headId(repo)];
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

/** `stubs` names the branches that are only drawn as short dead ends, and `quiet` the ones that aren't named. */
export function graphOf(repo: Repo, stubs: readonly string[] = [], quiet: readonly string[] = []): Graph {
  const head = headId(repo);
  const visible = reachable(repo, head, ...repo.branches.values());
  const lane = lanes(repo);
  const nodes = visible.map((commit, column): GraphNode => ({
    id: commit.id,
    short: shortest(repo, commit.id),
    column,
    lane: lane.get(commit.id) ?? 0,
    message: commit.message.split('\n')[0] ?? '',
    isHead: commit.id === head,
    byEnemy: commit.author === 'enemy',
    refs: [...repo.branches].filter(([name, id]) => id === commit.id && !stubs.includes(name) && !quiet.includes(name)).map(([name]) => name),
    stubs: stubs.filter((name) => repo.branches.get(name) === commit.id).length,
  }));
  const links = visible.flatMap((commit) => commit.parents.map((from) => ({ from, to: commit.id })));
  return { nodes, links, branch: currentBranch(repo) };
}

export function fightScene(run: RunState, fight: FightState): Scene {
  const s = fightSituation(CONTENT, run, fight, 'dead');
  const enemies = s.enemies.map(({ next, then, ...enemy }) => ({ ...enemy, move: describeMove(next, s), then: then && describeMove(then, s) }));
  return { kind: 'fight', graph: graphOf(fight.repo), enemies, block: fight.block };
}

function doorOf(room: Room): Door {
  const { branch, kind } = room;
  if ('enemy' in room) {
    const name = CONTENT.enemies[room.enemy]?.name ?? room.enemy;
    return { branch, kind, name: kind === 'elite' ? `Elite ${name}` : name, text: ROOM_TEXT[kind], art: room.enemy };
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
  const past = run.plan.flat().map(({ branch }) => branch).filter((branch) => branch !== here && !open.includes(branch) && map.branches.has(branch));
  const cleared = map.commits.get(map.branches.get('main') ?? '')?.tree;
  const taken = past.filter((branch) => cleared?.has(`rooms/${branch}`));
  return { kind: 'path', graph: graphOf(map, past.filter((branch) => !taken.includes(branch)), taken), doors: options.map(doorOf) };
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
  const base = { commits, beaten: run.beaten.length, enemy: null, lostStars: 0 };
  if (phase.kind === 'practised') return { ...base, kind: 'practised', why: ['You have used every command that beats this enemy.'] };
  if (phase.kind === 'cleared') return { ...base, kind: 'won', why: [`The Monolith is rubble. All ${total} stars are pushed and safe.`] };
  if (phase.kind !== 'dead') return null;
  const def = CONTENT.enemies[phase.cause.enemy];
  const enemy = phase.fight.enemies[0];
  const last = enemy?.moves[(enemy.step - 1 + enemy.moves.length) % enemy.moves.length];
  const strength = last?.kind === 'strike' ? Math.round((last.amount * MODES[run.mode].strikes) / 100) : 0;
  const why = explainDeath(phase.cause, def?.name ?? 'enemy', strength);
  return { ...base, kind: 'lost', why, enemy: phase.cause.enemy, lostStars: total - pushed };
}

function relicView(run: RunState, id: string): RelicView {
  const { name, effect, real, powers } = relicDef(CONTENT, id);
  return { id, name, effect, real, spent: (powers.charm ?? false) && run.charmUsed };
}

export function runView(run: RunState): RunView {
  const s = situationOf(CONTENT, run);
  const { undos } = MODES[run.mode];
  const { total, pushed } = starsOf(run.map);
  const rules = run.phase.kind === 'fight' || run.phase.kind === 'dead' ? run.phase.fight.rules : null;
  const inPrelude = run.room.branch === 'main' && run.phase.kind !== 'fork';
  return {
    phase: s.phase,
    mode: run.mode,
    seed: run.seed,
    hp: run.hp,
    maxHp: s.maxHp,
    focus: s.focus,
    maxFocus: rules?.focus ?? FOCUS,
    turn: s.turn,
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
    maxFiles: rules?.space ?? MAX_CHANGED,
    forecast: s.forecast,
    bugPain: s.bugs.reduce((sum, bug) => sum + bug.hurt, 0),
    canUndo: canUndo(run),
    undoLeft: s.phase === 'puzzle' || undos === Infinity ? 'any' : undos === 0 ? 'none' : 'once',
    ending: endingOf(run),
  };
}
