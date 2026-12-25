import { commitElsewhere, conflictsOf, createRepo, currentBranch, editFiles, execute, headCommit, headId, isAncestor, reachable } from '../engine/index';
import type { FileVersion, Repo } from '../engine/index';
import { pickOne } from './random';
import type { Check, Content, Pick1, PuzzleDef, PuzzleHint, PuzzleId, PuzzlePlan, PuzzleState } from './types';

export function puzzleDef(content: Content, id: PuzzleId): PuzzleDef {
  const def = content.puzzles[id];
  if (!def) throw new Error(`No puzzle ${id}`);
  return def;
}

function rolls(stream: number): Pick1 {
  let state = stream;
  return (items) => {
    const [picked, next] = pickOne(state, items);
    state = next;
    return picked;
  };
}

export const planOf = (content: Content, { id, roll }: Pick<PuzzleState, 'id' | 'roll'>): PuzzlePlan => puzzleDef(content, id).build(rolls(roll));

export function startPuzzle(content: Content, id: PuzzleId, roll: number): PuzzleState {
  const plan = planOf(content, { id, roll });
  let next = 0;
  const version = (line: string): FileVersion => {
    next += 1;
    return { id: `p${next}`, line };
  };
  let repo = createRepo(new Map(plan.files.map(({ path, line }) => [path, version(line)])), 'first version', { origin: plan.remote ?? false });
  const hidden: string[] = [];
  for (const step of plan.steps) {
    if (step.kind === 'run') {
      repo = execute(repo, step.line).repo;
    } else if (step.kind === 'mate') {
      repo = commitElsewhere(repo, 'main', new Map([[step.path, version(step.line)]]), step.message, 'teammate');
    } else {
      const file = version(step.line);
      if (step.hidden) hidden.push(file.id);
      repo = editFiles(repo, [[step.path, file]]);
    }
  }
  return { id, roll, repo, hidden, start: [...repo.commits.keys()] };
}

const isPaused = (repo: Repo): boolean => repo.inProgress !== null || repo.rebase !== null;

type Across = Extract<Check, { kind: 'on' | 'tip' | 'joined' | 'conflict' | 'paused' | 'stashed' | 'commits' | 'straight' | 'fetched' }>;

/** Checks that look further than the current commit and the working tree. */
function holdsAcross(repo: Repo, check: Across): boolean {
  switch (check.kind) {
    case 'on':
      return currentBranch(repo) === check.branch;
    case 'tip':
      return repo.commits.get(repo.branches.get(check.branch) ?? '')?.tree.get(check.path)?.line === check.line;
    case 'joined': {
      const tip = repo.branches.get(check.branch);
      return (tip !== undefined && isAncestor(repo, tip, headId(repo))) === check.is;
    }
    case 'conflict':
      return conflictsOf(repo).has(check.path) === check.is;
    case 'paused':
      return isPaused(repo) === check.is;
    case 'stashed':
      return repo.stash.length === check.count;
    case 'commits':
      return reachable(repo, headId(repo)).length === check.count;
    case 'straight':
      return reachable(repo, headId(repo)).every(({ parents }) => parents.length < 2);
    case 'fetched':
      return (repo.tracking.get('main') === repo.origin?.get('main')) === check.is;
  }
}

function holds(puzzle: PuzzleState, check: Check): boolean {
  const { repo } = puzzle;
  const head = headCommit(repo).tree;
  switch (check.kind) {
    case 'committed':
      return (head.get(check.path)?.line ?? null) === check.line;
    case 'working':
      return (repo.workingTree.get(check.path)?.line ?? null) === check.line;
    case 'staged':
      return (repo.index.get(check.path)?.id !== head.get(check.path)?.id) === check.is;
    case 'read':
      return puzzle.hidden.length === 0;
    case 'kept': {
      const behind = new Set(reachable(repo, headId(repo)).map(({ id }) => id));
      return puzzle.start.every((id) => behind.has(id));
    }
    case 'never':
      return reachable(repo, headId(repo)).every(({ tree }) => !tree.has(check.path));
    default:
      return holdsAcross(repo, check);
  }
}

const allHold = (puzzle: PuzzleState, checks: readonly Check[]): boolean => checks.every((check) => holds(puzzle, check));

export interface GoalFact {
  readonly say: string;
  readonly done: boolean;
}

export const goalsOf = (content: Content, puzzle: PuzzleState): readonly GoalFact[] =>
  planOf(content, puzzle).goals.map(({ say, all }) => ({ say, done: allHold(puzzle, all) }));

export const isSolved = (content: Content, puzzle: PuzzleState): boolean =>
  !isPaused(puzzle.repo) && goalsOf(content, puzzle).every(({ done }) => done);

/** The next step from here, or null when the way back is easier. */
export const hintOf = (content: Content, puzzle: PuzzleState): PuzzleHint | null =>
  planOf(content, puzzle).hints.find(({ when }) => allHold(puzzle, when)) ?? null;

/** What the repository looks like once the hints have been followed: the picture of the goal. */
export function goalRepo(content: Content, id: PuzzleId, roll: number): Repo {
  let puzzle = startPuzzle(content, id, roll);
  for (let i = 0; i < 10 && !isSolved(content, puzzle); i += 1) {
    const hint = hintOf(content, puzzle);
    if (!hint) break;
    puzzle = { ...puzzle, repo: execute(puzzle.repo, hint.command).repo };
  }
  return puzzle.repo;
}
