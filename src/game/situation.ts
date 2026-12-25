import { commitById, commitChanges, conflictsOf, currentBranch, headCommit, headId, headTree, reachable, statusOf } from '../engine/index';
import type { CommitId, FileVersion, Path, Repo } from '../engine/index';
import { bugsIn } from './combat';
import { enemyDef, enemyHp, nextMove } from './fight';
import { effect, folderOf } from './lines';
import { deckOf, relicAt, starsOf } from './map';
import { MODES, strikeStrength } from './modes';
import { goalsOf, hintOf, puzzleDef } from './puzzle';
import type { GoalFact } from './puzzle';
import { dispatch } from './run';
import type { Content, DeckFile, FightState, GameEvent, Move, Phase, PuzzleHint, PuzzleState, RelicId, Room, RunState } from './types';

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
  readonly sides: { readonly ours: string | null; readonly theirs: string | null; readonly label: string } | null; // in a conflict
}

export type Intent =
  | { readonly kind: 'strike'; readonly strength: number; readonly loss: number } // loss: HP after chill and block
  | { readonly kind: 'git'; readonly command: string }
  | { readonly kind: 'drop'; readonly name: string; readonly hurt: number }
  | { readonly kind: 'disguise'; readonly hurt: number };

export interface EnemyFact {
  readonly id: string;
  readonly name: string;
  readonly branch: string;
  readonly hp: number;
  readonly maxHp: number;
  readonly armour: number;
  readonly beaten: boolean;
  readonly elite: boolean;
  readonly next: Intent;
  readonly then: Intent | null; // with the Blame relic
}

export interface BugFact {
  readonly path: Path;
  readonly hurt: number;
  readonly commit: CommitId; // the commit that brought it in
  readonly isHead: boolean;
}

export interface CommitForecast {
  readonly damage: number;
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
  readonly paused: 'merge' | 'cherry-pick' | 'revert' | 'rebase' | null;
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
      sides: { ours: ours?.line ?? null, theirs: theirs?.line ?? null, label: repo.inProgress?.label ?? '' },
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
  }
}

function enemiesOf(content: Content, run: RunState, fight: FightState): readonly EnemyFact[] {
  return fight.enemies.map((enemy) => {
    const def = enemyDef(content, enemy.def);
    const next = nextMove(enemy);
    return {
      id: def.id, name: def.name, branch: enemy.branch, armour: enemy.armour, maxHp: enemy.maxHp, beaten: enemy.beaten, elite: enemy.elite,
      hp: enemyHp(fight, fight.repo, enemy),
      next: readIntent(run, next, enemy.chill + fight.block),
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
  readonly blockedBy: 'no-focus' | null;
  readonly events: readonly GameEvent[];
}

/** Runs a line on the current state and throws the result away. */
export function preview(content: Content, run: RunState, line: string): Preview {
  const { events } = dispatch(content, run, { type: 'line', text: line });
  const cost = events.reduce((sum, event) => sum + (event.type === 'command' ? event.cost : 0), 0);
  const noFocus = events.some((event) => event.type === 'refused' && event.why === 'no-focus');
  const ok = events.length > 0 && events.every((event) => (event.type === 'command' ? event.ok : event.type !== 'refused' && event.type !== 'hooked'));
  return { cost: noFocus ? cost + 1 : cost, ok, blockedBy: noFocus ? 'no-focus' : null, events };
}

/** Works out the staged commit's effect without looking at focus, so it still shows when none is left. */
function forecast(content: Content, run: RunState, fight: FightState): CommitForecast | null {
  const staged = filesOf(fight).filter((file) => file.state === 'staged');
  if (staged.length === 0) return null;
  const ready: RunState = { ...run, phase: { kind: 'fight', fight: { ...fight, focus: 1 } } };
  const { events } = dispatch(content, ready, { type: 'line', text: 'git commit -m "now"' });
  const total = (type: 'block' | 'chill'): number => events.reduce((sum, e) => sum + (e.type === type ? e.amount : 0), 0);
  return {
    damage: events.reduce((sum, e) => sum + (e.type === 'hit' ? e.damage : 0), 0),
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
    phase: phase.kind, hp: run.hp, maxHp: MODES[run.mode].hp, beaten: run.beaten.length, turn: 0, focus: 0, block: 0,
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
      return { ...between, files: filesOf(puzzle), branch: currentBranch(repo), paused: repo.inProgress?.kind ?? null, puzzle: puzzleFact(content, puzzle) };
    }
    default:
      return between;
  }
}

export function fightSituation(content: Content, run: RunState, fight: FightState, phase: 'fight' | 'dead'): Situation {
  return {
    phase,
    hp: run.hp,
    maxHp: MODES[run.mode].hp,
    beaten: run.beaten.length,
    turn: fight.turn,
    focus: fight.focus,
    block: fight.block,
    files: filesOf(fight),
    bugs: headBugs(fight.repo),
    enemies: enemiesOf(content, run, fight),
    branch: currentBranch(fight.repo),
    paused: fight.repo.inProgress?.kind ?? null,
    options: [],
    offers: [],
    camp: null,
    puzzle: null,
    forecast: phase === 'fight' ? forecast(content, run, fight) : null,
  };
}
