import { commitById, commitChanges, conflictsOf, currentBranch, headCommit, headId, headTree, reachable, statusOf } from '../engine/index';
import type { CommitId, FileVersion, InProgress, Path, Repo } from '../engine/index';
import { bugsIn } from './combat';
import { enemyDef, enemyHp, nextMove, waitingDamage } from './fight';
import { effect, folderOf } from './lines';
import { deckOf, relicAt, starsOf } from './map';
import { MODES, strikeStrength } from './modes';
import { goalsOf, hintOf, puzzleDef } from './puzzle';
import type { GoalFact } from './puzzle';
import { dispatch } from './run';
import type { Content, DeckFile, EnemyState, FightState, GameEvent, Move, Phase, PuzzleHint, PuzzleState, RelicId, Room, RunState } from './types';

export interface FileFact {
  readonly path: Path;
  readonly folder: string;
  readonly line: string; // "???" while disguised
  readonly before: string | null; // the committed line
  readonly state: 'staged' | 'unstaged' | 'untracked' | 'conflict';
  readonly deleted: boolean;
  readonly hidden: boolean;
  readonly burn: number;
  readonly block: number;
  readonly chill: number;
  readonly hurt: number;
  readonly sides: { readonly ours: string | null; readonly theirs: string | null; readonly here: string; readonly there: string } | null; // in a conflict, with a name for each side
}

export type Intent =
  | { readonly kind: 'strike'; readonly strength: number; readonly loss: number } // loss: HP after chill and block
  | { readonly kind: 'git'; readonly command: string }
  | { readonly kind: 'drop'; readonly name: string; readonly hurt: number }
  | { readonly kind: 'disguise'; readonly hurt: number }
  | { readonly kind: 'sabotage'; readonly name: string; readonly hurt: number }
  | { readonly kind: 'crack'; readonly hurt: number };

export interface EnemyFact {
  readonly id: string;
  readonly name: string; // of one body, when there are several
  readonly branch: string;
  readonly hp: number;
  readonly maxHp: number;
  readonly armour: number;
  readonly beaten: boolean;
  readonly elite: boolean;
  readonly next: Intent;
  readonly then: Intent | null; // with the Blame relic
  readonly always: Intent | null; // what it also does every turn
  readonly locked: boolean; // its branch is protected
  readonly regrows: boolean;
  readonly waiting: { readonly from: string; readonly damage: number } | null; // what merging the best other branch would do
}

export interface BugFact {
  readonly path: Path;
  readonly hurt: number;
  readonly commit: CommitId; // the commit that brought it in
  readonly isHead: boolean;
}

export interface CommitForecast {
  readonly damage: number;
  readonly waits: number; // damage it will do once it's merged into an enemy's branch
  readonly block: number;
  readonly chill: number;
  readonly bugs: number;
  readonly hidden: number;
}

export interface Offer extends DeckFile {
  readonly relic: RelicId | null;
}

export interface PuzzleFact {
  readonly id: string;
  readonly kind: 'lesson' | 'incident';
  readonly name: string;
  readonly story: string;
  readonly goals: readonly GoalFact[];
  readonly hint: PuzzleHint | null;
}

export interface Situation {
  readonly phase: Phase['kind'];
  readonly act: number;
  readonly hp: number;
  readonly maxHp: number;
  readonly beaten: number; // enemies beaten this run
  readonly turn: number;
  readonly focus: number;
  readonly block: number;
  readonly files: readonly FileFact[];
  readonly bugs: readonly BugFact[]; // bugs in the current commit
  readonly enemies: readonly EnemyFact[];
  readonly branch: string | null; // null when HEAD is detached
  readonly home: string; // where the player started
  readonly incoming: number; // HP that every announced strike together will cost
  readonly paused: InProgress['kind'] | null;
  readonly stashes: number;
  readonly options: readonly Room[];
  readonly offers: readonly Offer[]; // lying on the floor after a fight
  readonly camp: { readonly pushed: boolean; readonly stars: number; readonly deck: readonly DeckFile[] } | null; // stars not banked yet
  readonly puzzle: PuzzleFact | null;
  readonly forecast: CommitForecast | null; // what a commit would do right now
}

type Desk = Pick<PuzzleState, 'repo' | 'hidden'>; // a repository with some unread cards

export function factOf(fight: Desk, path: Path, file: FileVersion | null, before: string | null, state: FileFact['state']): FileFact {
  const hidden = file !== null && fight.hidden.includes(file.id);
  const line = hidden ? '???' : (file?.line ?? '');
  const read = (name: 'burn' | 'block' | 'chill' | 'hurt'): number => effect(line, name);
  return {
    path, folder: folderOf(path), line, before, state, deleted: file === null, hidden,
    burn: read('burn'), block: read('block'), chill: read('chill'), hurt: read('hurt'), sides: null,
  };
}

function filesOf(fight: Desk): readonly FileFact[] {
  const { repo } = fight;
  const committed = headTree(repo);
  const { staged, unstaged, untracked } = statusOf(repo, committed);
  const before = (path: Path): string | null => committed.get(path)?.line ?? null;
  return [
    ...unstaged.map(({ path, to }) => factOf(fight, path, to, before(path), 'unstaged')),
    ...untracked.map((path) => factOf(fight, path, repo.workingTree.get(path) ?? null, null, 'untracked')),
    ...[...conflictsOf(repo)].map(([path, { ours, theirs }]) => ({
      ...factOf(fight, path, repo.workingTree.get(path) ?? null, before(path), 'conflict'),
      sides: { ours: ours?.line ?? null, theirs: theirs?.line ?? null, here: currentBranch(repo) ?? 'HEAD', there: repo.inProgress?.label ?? '' },
    })),
    ...staged.map(({ path, to }) => factOf(fight, path, to, before(path), 'staged')),
  ];
}

function readIntent(run: RunState, move: Move, softened: number): Intent {
  switch (move.kind) {
    case 'strike': {
      const strength = strikeStrength(run.mode, move.amount);
      return { kind: 'strike', strength, loss: Math.max(0, strength - softened) };
    }
    case 'git':
      return move;
    case 'drop':
      return { kind: 'drop', name: move.name, hurt: effect(move.line, 'hurt') };
    case 'disguise':
      return { kind: 'disguise', hurt: effect(move.line, 'hurt') };
    case 'sabotage':
      return { kind: 'sabotage', name: move.name, hurt: effect(move.line, 'hurt') };
    case 'crack':
      return { kind: 'crack', hurt: effect(move.line, 'hurt') };
  }
}

function waitingFor(fight: FightState, enemy: EnemyState): EnemyFact['waiting'] {
  const others = [...fight.repo.branches.keys()].filter((name) => name !== enemy.branch);
  const waiting = others.map((from) => ({ from, damage: waitingDamage(fight, enemy, from) }));
  const best = waiting.reduce((top, next) => (next.damage > top.damage || (next.damage === top.damage && next.from === fight.home) ? next : top), { from: '', damage: 0 });
  return best.damage > 0 ? best : null;
}

/** Enemies strike one after another, so the first ones use up the block. */
function enemiesOf(content: Content, run: RunState, fight: FightState): readonly EnemyFact[] {
  let { block } = fight;
  return fight.enemies.map((enemy) => {
    const def = enemyDef(content, enemy.def);
    const next = nextMove(enemy);
    const intent = readIntent(run, next, enemy.chill + block);
    if (!enemy.beaten && intent.kind === 'strike') block = Math.max(0, block - Math.max(0, intent.strength - enemy.chill));
    return {
      id: def.id, name: def.body ?? def.name, branch: enemy.branch, armour: enemy.armour, maxHp: enemy.maxHp, beaten: enemy.beaten, elite: enemy.elite,
      hp: enemyHp(fight, fight.repo, enemy),
      next: intent,
      always: enemy.always && readIntent(run, enemy.always, 0),
      locked: fight.locked.includes(enemy.branch), regrows: enemy.regrows, waiting: waitingFor(fight, enemy),
      then: fight.rules.foresight ? readIntent(run, nextMove(enemy, 1), next.kind === 'strike' ? 0 : enemy.chill) : null,
    };
  });
}

/** Finds the commit behind HEAD that brought a file version in. */
function sourceOf(repo: Repo, path: Path, file: FileVersion): CommitId {
  const found = reachable(repo, headId(repo)).find((commit) => commitChanges(repo, commit).some((c) => c.path === path && c.to?.id === file.id));
  return found?.id ?? headId(repo);
}

function headBugs(repo: Repo): readonly BugFact[] {
  return bugsIn(headCommit(repo)).map(([path, file]) => {
    const commit = sourceOf(repo, path, file);
    return { path, hurt: effect(file.line, 'hurt'), commit, isHead: commit === commitById(repo, headId(repo)).id };
  });
}

export interface Preview {
  readonly cost: number;
  readonly ok: boolean;
  readonly pauses: boolean; // it stops at a conflict, and nothing else goes wrong
  readonly blockedBy: 'no-focus' | null;
  readonly events: readonly GameEvent[];
}

/** Runs a line on the current state and throws the result away. */
export function preview(content: Content, run: RunState, line: string): Preview {
  const { events } = dispatch(content, run, { type: 'line', text: line });
  const cost = events.reduce((sum, event) => sum + (event.type === 'command' ? event.cost : 0), 0);
  const noFocus = events.some((event) => event.type === 'refused' && event.why === 'no-focus');
  const ok = events.length > 0 && events.every((event) => (event.type === 'command' ? event.ok : event.type !== 'refused' && event.type !== 'hooked'));
  const pauses = events.length > 0 && events.every((event) => event.type === 'command' && (event.ok || event.problem?.kind === 'conflict' || event.problem?.kind === 'solved-before'));
  return { cost: noFocus ? cost + 1 : cost, ok, pauses, blockedBy: noFocus ? 'no-focus' : null, events };
}

/** The most that new commits could do to an enemy on another branch. */
function damageElsewhere(before: FightState, events: readonly GameEvent[], after: FightState | null): number {
  if (!after || events.some((event) => event.type === 'hit')) return 0;
  const gain = after.enemies.map((enemy) => (waitingFor(after, enemy)?.damage ?? 0) - (waitingFor(before, enemy)?.damage ?? 0));
  return Math.max(0, ...gain);
}

/** Works out the staged commit's effect without looking at focus, so it still shows when none is left. */
function forecast(content: Content, run: RunState, fight: FightState): CommitForecast | null {
  const staged = filesOf(fight).filter((file) => file.state === 'staged');
  if (staged.length === 0) return null;
  const ready: RunState = { ...run, phase: { kind: 'fight', fight: { ...fight, focus: 1 } } };
  const { events, state } = dispatch(content, ready, { type: 'line', text: 'git commit -m "now"' });
  const after = state.phase.kind === 'fight' ? state.phase.fight : null;
  const total = (type: 'block' | 'chill'): number => events.reduce((sum, e) => sum + (e.type === type ? e.amount : 0), 0);
  return {
    damage: events.reduce((sum, e) => sum + (e.type === 'hit' ? e.damage : 0), 0),
    waits: damageElsewhere(fight, events, after),
    block: total('block'),
    chill: total('chill'),
    bugs: staged.reduce((sum, file) => sum + file.hurt, 0),
    hidden: staged.filter((file) => file.hidden).length,
  };
}

function puzzleFact(content: Content, puzzle: PuzzleState): PuzzleFact {
  const { id, kind, name, story } = puzzleDef(content, puzzle.id);
  return { id, kind, name, story, goals: goalsOf(content, puzzle), hint: hintOf(content, puzzle) };
}

/** Everything the Duck, the help text and the screen need to know, already worked out. */
export function situationOf(content: Content, run: RunState): Situation {
  const { phase, map } = run;
  if (phase.kind === 'fight' || phase.kind === 'dead') return fightSituation(content, run, phase.fight, phase.kind);
  const between: Situation = {
    phase: phase.kind, act: run.act, home: 'main', incoming: 0, stashes: 0, hp: run.hp, maxHp: MODES[run.mode].hp, beaten: run.beaten.length, turn: 0, focus: 0, block: 0,
    files: [], bugs: [], enemies: [], paused: null, forecast: null, branch: currentBranch(map), options: [], offers: [], camp: null, puzzle: null,
  };
  switch (phase.kind) {
    case 'fork':
      return { ...between, options: phase.options };
    case 'reward': {
      const offers = phase.paths.flatMap((path) => {
        const line = map.workingTree.get(path)?.line;
        return line === undefined ? [] : [{ path, line, relic: relicAt(path) }];
      });
      return { ...between, offers };
    }
    case 'camp': {
      const { total, pushed } = starsOf(map);
      return { ...between, camp: { pushed: phase.pushed, stars: total - pushed, deck: deckOf(map) } };
    }
    case 'puzzle': {
      const { puzzle } = phase;
      const { repo } = puzzle;
      return { ...between, files: filesOf(puzzle), branch: currentBranch(repo), paused: repo.inProgress?.kind ?? null, stashes: repo.stash.length, puzzle: puzzleFact(content, puzzle) };
    }
    default:
      return between;
  }
}

export function fightSituation(content: Content, run: RunState, fight: FightState, phase: 'fight' | 'dead'): Situation {
  const enemies = enemiesOf(content, run, fight);
  return {
    phase,
    act: run.act,
    home: fight.home,
    incoming: enemies.reduce((sum, { beaten, next }) => sum + (!beaten && next.kind === 'strike' ? next.loss : 0), 0),
    stashes: fight.repo.stash.length,
    hp: run.hp,
    maxHp: MODES[run.mode].hp,
    beaten: run.beaten.length,
    turn: fight.turn,
    focus: fight.focus,
    block: fight.block,
    files: filesOf(fight),
    bugs: headBugs(fight.repo),
    enemies,
    branch: currentBranch(fight.repo),
    paused: fight.repo.inProgress?.kind ?? null,
    options: [],
    offers: [],
    camp: null,
    puzzle: null,
    forecast: phase === 'fight' ? forecast(content, run, fight) : null,
  };
}
