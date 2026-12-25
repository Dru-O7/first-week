import { CONTENT, describeMove, explainDeath } from '../content/index';
import type { MoveText } from '../content/index';
import { FOCUS, MAX_CHANGED, MODES, canUndo, currentBranch, fightSituation, headId, reachable, situationOf } from '../game/index';
import type { CommitForecast, CommitId, FightState, FileFact, LoggedCommit, Mode, Repo, RunState, Situation } from '../game/index';

export interface GraphNode {
  readonly id: CommitId;
  readonly short: string; // the shortest id Git would accept
  readonly column: number;
  readonly lane: number;
  readonly message: string;
  readonly isHead: boolean;
  readonly byEnemy: boolean;
  readonly refs: readonly string[]; // branches that point here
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
  readonly move: MoveText;
}

export interface Door {
  readonly branch: string;
  readonly enemy: string;
  readonly name: string;
}

export type Scene =
  | { readonly kind: 'fight'; readonly graph: Graph; readonly enemies: readonly EnemyView[]; readonly block: number }
  | { readonly kind: 'path'; readonly graph: Graph; readonly doors: readonly Door[] };

export interface Ending {
  readonly won: boolean;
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
  readonly room: number;
  readonly rooms: number;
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

export function graphOf(repo: Repo): Graph {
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
    refs: [...repo.branches].filter(([, id]) => id === commit.id).map(([name]) => name),
  }));
  const links = visible.flatMap((commit) => commit.parents.map((from) => ({ from, to: commit.id })));
  return { nodes, links, branch: currentBranch(repo) };
}

export function fightScene(run: RunState, fight: FightState): Scene {
  const s = fightSituation(CONTENT, run, fight, 'dead');
  const enemies = s.enemies.map(({ next, ...enemy }) => ({ ...enemy, move: describeMove(next, s) }));
  return { kind: 'fight', graph: graphOf(fight.repo), enemies, block: fight.block };
}

function sceneOf(run: RunState): Scene {
  const { phase } = run;
  if (phase.kind === 'fight' || phase.kind === 'dead') return fightScene(run, phase.fight);
  const doors = phase.kind === 'fork' ? phase.options.map((o) => ({ ...o, name: CONTENT.enemies[o.enemy]?.name ?? o.enemy })) : [];
  return { kind: 'path', graph: graphOf(run.map), doors };
}

function endingOf(run: RunState): Ending | null {
  const { phase, commits } = run;
  const beaten = run.beaten.length;
  if (phase.kind === 'cleared') return { won: true, why: ['Every room on this path is quiet now.'], enemy: null, commits, beaten };
  if (phase.kind !== 'dead') return null;
  const def = CONTENT.enemies[phase.cause.enemy];
  const enemy = phase.fight.enemies[0];
  const last = def && enemy ? def.moves[(enemy.step - 1 + def.moves.length) % def.moves.length] : undefined;
  const strength = last?.kind === 'strike' ? Math.round((last.amount * MODES[run.mode].strikes) / 100) : 0;
  return { won: false, why: explainDeath(phase.cause, def?.name ?? 'enemy', strength), enemy: phase.cause.enemy, commits, beaten };
}

export function runView(run: RunState): RunView {
  const s = situationOf(CONTENT, run);
  const { undos } = MODES[run.mode];
  return {
    phase: s.phase,
    mode: run.mode,
    seed: run.seed,
    hp: run.hp,
    maxHp: MODES[run.mode].hp,
    focus: s.focus,
    maxFocus: FOCUS,
    turn: s.turn,
    room: Math.min(run.beaten.length + 1, CONTENT.path.length + 1),
    rooms: CONTENT.path.length + 1,
    scene: sceneOf(run),
    loose: s.files.filter((file) => file.state !== 'staged'),
    staged: s.files.filter((file) => file.state === 'staged'),
    maxFiles: MAX_CHANGED,
    forecast: s.forecast,
    bugPain: s.bugs.reduce((sum, bug) => sum + bug.hurt, 0),
    canUndo: canUndo(run),
    undoLeft: undos === Infinity ? 'any' : undos === 0 ? 'none' : 'once',
    ending: endingOf(run),
  };
}
