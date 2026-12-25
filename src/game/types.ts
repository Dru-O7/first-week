import type { CommitId, GitProblem, Path, Repo, VersionId } from '../engine/index';

export type Mode = 'guided' | 'standard' | 'hard';
export type EnemyId = string;

export type Move =
  | { readonly kind: 'strike'; readonly amount: number }
  | { readonly kind: 'git'; readonly command: string }
  | { readonly kind: 'drop'; readonly name: string; readonly line: string } // an untracked file: typo.bug
  | { readonly kind: 'disguise'; readonly line: string } // what one of the next cards really says
  | { readonly kind: 'sabotage'; readonly name: string; readonly line: string; readonly message: string } // a commit on the player's branch
  | { readonly kind: 'crack'; readonly line: string } // commits a spoiled copy of the player's latest work to its own branch
  | { readonly kind: 'tangle'; readonly path: Path; readonly line: string; readonly message: string }; // commits a file of its own to its own branch

/** The last phases of a boss. Each one starts at the end of the turn that brings it down to `below` HP. */
export interface BossPhase {
  readonly below: number;
  readonly moves: readonly Move[];
}

export interface CommitPlan {
  readonly path: Path;
  readonly line: string;
  readonly message: string;
}

export interface DeckFile {
  readonly path: Path;
  readonly line: string; // the base line
}

export interface EnemyDef {
  readonly id: EnemyId;
  readonly name: string;
  readonly hp: number; // of each body
  readonly armour: number;
  readonly moves: readonly Move[];
  readonly opens?: readonly Move[]; // made once, before the others
  readonly always?: Move; // what it also does every turn
  readonly later?: readonly BossPhase[]; // phases only move forward
  readonly knots?: number; // extra armour for every merge commit that joined its branch
  readonly branches?: readonly { readonly name: string; readonly commits: readonly CommitPlan[] }[]; // other branches that are there from the start
  readonly mate?: CommitPlan; // a teammate pushes this to `origin/main` after every turn, as a new file each time
  readonly stands: readonly string[]; // the branch each of its bodies stands on
  readonly body?: string; // what one of several bodies is called
  readonly start?: string; // where the player starts, when that isn't `main`
  readonly locked?: boolean; // its branches are protected: changes only arrive by merge
  readonly regrows?: boolean; // fallen bodies come back at the end of the turn, unless all are down
  readonly rule?: string; // what's special about this fight, in one sentence
  readonly prompt: string; // the name in front of the commands it types
  readonly rooms: readonly string[]; // branch names for its room on the map
  readonly lair: string; // the branch name when it's an elite
  readonly needs: readonly PuzzleId[]; // the lessons that teach what beats it
  /** A scripted first turn, with its own small deck. */
  readonly opening?: {
    readonly deck: readonly DeckFile[];
    readonly start: string; // what every file says before the fight
    readonly draw: readonly DeckFile[];
  };
}

/** Something to win. `stars` is how many banked stars it takes before it can turn up. */
export interface DraftFile extends DeckFile {
  readonly stars: number;
}

/** What relics change. A run adds up the powers of every relic it holds. */
export interface Powers {
  readonly ignore?: readonly string[]; // patterns Git leaves alone
  readonly files?: number; // more changed files per turn
  readonly space?: number; // more room in the working tree
  readonly ci?: number; // block for every commit without bugs
  readonly hook?: boolean; // stops the first commit with a bug
  readonly signed?: boolean; // a commit of one file ignores armour
  readonly foresight?: boolean; // shows two moves
  readonly charm?: boolean; // dying rewinds the fight, once
  readonly autostash?: boolean; // merging puts uncommitted changes aside
  readonly rerere?: boolean; // conflicts solved before solve themselves
}

export type RelicId = string;
export interface RelicDef {
  readonly id: RelicId;
  readonly name: string;
  readonly effect: string;
  readonly real: string; // what it is outside the game, in one sentence
  readonly stars: number;
  readonly powers: Powers;
}

// ---- Lessons and incidents: small repositories with a goal and no enemy ----

export type PuzzleId = string;

/** A fact about a puzzle's repository, as data. */
export type Check =
  | { readonly kind: 'committed'; readonly path: Path; readonly line: string | null } // in the current commit; null: not there
  | { readonly kind: 'working'; readonly path: Path; readonly line: string | null } // in the working tree
  | { readonly kind: 'staged'; readonly path: Path; readonly is: boolean }
  | { readonly kind: 'read' } // nothing is shown as ??? any more
  | { readonly kind: 'kept' } // no commit from the start has left the history
  | { readonly kind: 'never'; readonly path: Path } // in no commit behind HEAD
  | { readonly kind: 'on'; readonly branch: string } // HEAD is on this branch
  | { readonly kind: 'tip'; readonly branch: string; readonly path: Path; readonly line: string } // in a branch's last commit
  | { readonly kind: 'joined'; readonly branch: string; readonly is: boolean } // the branch is part of HEAD's history
  | { readonly kind: 'conflict'; readonly path: Path; readonly is: boolean }
  | { readonly kind: 'paused'; readonly is: boolean }
  | { readonly kind: 'stashed'; readonly count: number }
  | { readonly kind: 'straight' } // no merge commit behind HEAD
  | { readonly kind: 'fetched'; readonly is: boolean } // nothing new is left on `origin`
  | { readonly kind: 'commits'; readonly count: number }; // behind HEAD, itself included

export interface Goal {
  readonly say: string;
  readonly all: readonly Check[];
}

export interface PuzzleHint {
  readonly when: readonly Check[];
  readonly say: string;
  readonly command: string;
}

export type PuzzleStep =
  | { readonly kind: 'edit'; readonly path: Path; readonly line: string; readonly hidden?: boolean }
  | { readonly kind: 'run'; readonly line: string }
  | ({ readonly kind: 'mate' } & CommitPlan); // a teammate pushes to `origin/main`

export interface PuzzlePlan {
  readonly files: readonly DeckFile[]; // the first commit
  readonly steps: readonly PuzzleStep[]; // what happened before the player walked in
  readonly remote?: boolean; // there's an `origin`
  readonly goals: readonly Goal[];
  readonly hints: readonly PuzzleHint[]; // the first one that fits is the next step
}

export type Pick1 = <T>(items: readonly [T, ...T[]]) => T;

export interface PuzzleDef {
  readonly id: PuzzleId;
  readonly kind: 'lesson' | 'incident';
  readonly name: string;
  readonly story: string;
  readonly room: string; // its branch on the map; lessons have none of their own
  readonly build: (pick: Pick1) => PuzzlePlan;
}

export interface PuzzleState {
  readonly id: PuzzleId;
  readonly roll: number; // rebuilds the same plan
  readonly repo: Repo;
  readonly hidden: readonly VersionId[];
  readonly start: readonly CommitId[];
}

export interface Act {
  readonly name: string;
  readonly enemies: readonly EnemyId[];
  readonly opener: EnemyId; // always offered at the first fork
  readonly boss: EnemyId;
  readonly focus: number; // extra focus a turn once the boss is beaten
  readonly rival: boolean; // another adventurer pushes first, so the first push at a camp is rejected
  readonly incidents: readonly PuzzleId[];
  readonly camps: readonly string[]; // branch names
  readonly campFirst: boolean; // the first fork offers one, for players who come out of a boss fight
  readonly lastCamp: string;
  readonly chests: readonly string[];
}

export interface Content {
  readonly enemies: Readonly<Record<EnemyId, EnemyDef>>;
  readonly firstEnemy: EnemyId; // only met on a first run
  readonly acts: readonly Act[];
  readonly deck: readonly DeckFile[];
  readonly drafts: readonly DraftFile[];
  readonly relics: Readonly<Record<RelicId, RelicDef>>;
  readonly puzzles: Readonly<Record<PuzzleId, PuzzleDef>>;
}

export interface Streams {
  readonly map: number;
  readonly draws: number;
  readonly rewards: number;
  readonly enemies: number;
}

export interface EnemyState {
  readonly def: EnemyId;
  readonly branch: string;
  readonly start: readonly CommitId[]; // commits on its branch when the fight began
  readonly elite: boolean;
  readonly maxHp: number;
  readonly armour: number;
  readonly opens: readonly Move[]; // still to come, before the moves that repeat
  readonly moves: readonly Move[];
  readonly always: Move | null;
  readonly phase: number; // 1 for the first
  readonly later: readonly BossPhase[]; // phases still ahead
  readonly knots: number;
  readonly regrows: boolean;
  readonly regrown: number; // HP that came back
  readonly beaten: boolean;
  readonly step: number; // how many of its repeating moves it has made
  readonly chill: number;
  readonly chillSeen: readonly VersionId[];
}

/** The numbers a fight is played with, once relics are counted. */
export interface FightRules {
  readonly focus: number;
  readonly files: number; // that change each turn
  readonly space: number; // most changed files at once
  readonly ci: number;
  readonly hook: boolean; // still waiting to stop a commit
  readonly signed: boolean;
  readonly foresight: boolean;
}

export interface FightState {
  readonly rules: FightRules;
  readonly repo: Repo;
  readonly enemies: readonly EnemyState[];
  readonly home: string; // the branch the player started on
  readonly locked: readonly string[]; // protected branches
  readonly deck: readonly DeckFile[]; // lines kept from a conflict become the new base lines
  readonly turn: number;
  readonly focus: number;
  readonly block: number;
  readonly blockSeen: readonly VersionId[];
  readonly hidden: readonly VersionId[]; // files shown as ???
  readonly disguise: string | null; // waiting for the next draw
  readonly mate: CommitPlan | null; // what a teammate pushes after every turn
  readonly nextVersion: number;
}

/** A room on the map. `branch` is the name of the path that leads to it. */
export type Room =
  | { readonly kind: 'fight' | 'boss'; readonly branch: string; readonly enemy: EnemyId }
  | { readonly kind: 'elite'; readonly branch: string; readonly enemy: EnemyId; readonly extra: Move }
  | { readonly kind: 'incident'; readonly branch: string; readonly puzzle: PuzzleId }
  | { readonly kind: 'camp' | 'chest'; readonly branch: string };

export interface LoggedCommit {
  readonly id: CommitId;
  readonly message: string;
  readonly enemy: EnemyId;
}

export interface LostWork {
  readonly lost: readonly Path[]; // uncommitted files an enemy command destroyed
  readonly lostTo: string | null; // that command
  readonly turn: number;
}

export interface DeathCause {
  readonly enemy: EnemyId;
  readonly by: 'strike' | 'bugs';
  readonly strength: number; // of the last strikes together
  readonly lost: readonly Path[]; // when it happened in the last two turns
  readonly lostTo: string | null;
  readonly away: string | null; // where HEAD was, when work there never reached the enemy
  readonly stood: string; // the enemy's branch
}

export type Phase =
  | { readonly kind: 'fight'; readonly fight: FightState }
  | { readonly kind: 'fork'; readonly options: readonly Room[] }
  | { readonly kind: 'reward'; readonly paths: readonly Path[] } // untracked files on the map: stage one to take it
  | { readonly kind: 'camp'; readonly pushed: boolean }
  | { readonly kind: 'puzzle'; readonly puzzle: PuzzleState }
  | { readonly kind: 'dead'; readonly cause: DeathCause; readonly fight: FightState }
  | { readonly kind: 'release' } // the last boss is beaten, and the run still needs its tag
  | { readonly kind: 'cleared' }
  | { readonly kind: 'practised' }; // the end of a visit to the lesson rooms

/** What the player brings along from earlier runs. */
export interface RunStart {
  readonly firstRun: boolean; // opens with the Slime
  readonly learned: readonly PuzzleId[];
  readonly stars: number; // banked so far
  readonly practice: EnemyId | null; // only this enemy's lessons, then home
}

export interface RunCore {
  readonly seed: string;
  readonly mode: Mode;
  readonly start: RunStart;
  readonly hp: number;
  readonly focus: number; // per turn
  readonly streams: Streams;
  /** The map is a repository. Its `main` holds the deck, the relics and the stars. */
  readonly map: Repo;
  readonly act: number; // 0 for the first
  readonly plan: readonly (readonly Room[])[]; // the act's seven steps
  readonly past: readonly string[]; // paths of earlier acts
  readonly cleared: number; // steps done
  readonly room: Room; // the current or last one
  readonly fresh: readonly Path[]; // drafted files that haven't turned up in a fight yet
  readonly learned: readonly PuzzleId[];
  readonly beaten: readonly EnemyId[];
  readonly phase: Phase;
  readonly entry: Pick<RunCore, 'hp' | 'streams' | 'fresh'> | null; // how this fight began
  readonly charmUsed: boolean;
  readonly commits: readonly LoggedCommit[];
  readonly lost: LostWork;
  readonly solved: readonly (readonly [string, string])[]; // rerere's memory: a conflict's lines, and the one that was kept
  readonly gudUsed: boolean;
}

export interface UndoState {
  readonly base: RunCore; // the start of this turn
  readonly lines: readonly string[]; // commands since then that changed something
  readonly used: number; // undos this turn
}

export interface RunState extends RunCore {
  readonly undo: UndoState;
}

export type Action =
  | { readonly type: 'line'; readonly text: string }
  | { readonly type: 'end-turn' }
  | { readonly type: 'undo' };

export type Refusal = 'no-focus' | 'too-long' | 'message-too-long' | 'path-fixed' | 'run-over' | 'no-undo' | 'no-turn'
  | 'protected' | 'one-only' | 'stay-here' | 'no-connection' | 'push-first' | 'not-in-deck' | 'only-at-camp' | 'nothing-to-skip' | 'tag-first' | 'pull-only';
export type Secret = 'gud' | 'gud-again' | 'sudo' | 'rm-rf';

/** What happened, in order. The UI plays these back and never works out a rule. */
export type GameEvent =
  | { readonly type: 'command'; readonly line: string; readonly ok: boolean; readonly changed: boolean; readonly cost: number; readonly output: readonly string[]; readonly problem: GitProblem | null }
  | { readonly type: 'refused'; readonly line: string; readonly why: Refusal }
  | { readonly type: 'secret'; readonly line: string; readonly secret: Secret }
  | { readonly type: 'landed'; readonly commits: readonly { readonly id: CommitId; readonly message: string; readonly bugs: number; readonly byEnemy: boolean }[] }
  | { readonly type: 'hit'; readonly enemy: number; readonly commit: CommitId; readonly damage: number }
  | { readonly type: 'arrived'; readonly enemy: number; readonly commits: readonly CommitId[] } // new on the enemy's branch, oldest first
  | { readonly type: 'healed'; readonly enemy: number; readonly amount: number }
  | { readonly type: 'block'; readonly amount: number }
  | { readonly type: 'chill'; readonly enemy: number; readonly amount: number }
  | { readonly type: 'unmasked'; readonly paths: readonly Path[] }
  | { readonly type: 'beaten'; readonly enemy: number }
  | { readonly type: 'turn-ended' }
  | { readonly type: 'bug-pain'; readonly amount: number; readonly paths: readonly Path[] }
  | { readonly type: 'strike'; readonly enemy: number; readonly amount: number; readonly absorbed: number; readonly chilled: number }
  | { readonly type: 'enemy-command'; readonly enemy: number; readonly line: string; readonly ok: boolean; readonly output: readonly string[]; readonly lost: readonly Path[] }
  | { readonly type: 'dropped'; readonly enemy: number; readonly path: Path | null; readonly ignored: boolean }
  | { readonly type: 'disguised'; readonly enemy: number }
  | { readonly type: 'enemy-commit'; readonly enemy: number; readonly line: string; readonly branch: string; readonly path: Path | null; readonly says: string; readonly ok: boolean; readonly output: readonly string[] } // path: null when it found nothing to copy
  | { readonly type: 'regrown'; readonly enemy: number }
  | { readonly type: 'armour'; readonly enemy: number; readonly armour: number } // it changed with the history
  | { readonly type: 'phase'; readonly enemy: number; readonly phase: number }
  | { readonly type: 'pushed'; readonly branch: string } // by a teammate
  | { readonly type: 'kept'; readonly path: Path; readonly line: string } // out of a merge conflict
  | { readonly type: 'drawn'; readonly paths: readonly Path[] }
  | { readonly type: 'won'; readonly enemy: EnemyId; readonly fight: FightState }
  | { readonly type: 'hooked'; readonly line: string; readonly paths: readonly Path[] }
  | { readonly type: 'rewound' }
  | { readonly type: 'fork'; readonly options: readonly Room[] }
  | { readonly type: 'entered'; readonly enemy: EnemyId; readonly elite: boolean }
  | { readonly type: 'puzzle'; readonly id: PuzzleId }
  | { readonly type: 'solved'; readonly id: PuzzleId; readonly learned: boolean }
  | { readonly type: 'reward'; readonly paths: readonly Path[] }
  | { readonly type: 'took'; readonly path: Path; readonly line: string }
  | { readonly type: 'skipped' }
  | { readonly type: 'camp' }
  | { readonly type: 'banked'; readonly stars: number }
  | { readonly type: 'rested'; readonly amount: number }
  | { readonly type: 'sharpened'; readonly path: Path; readonly line: string }
  | { readonly type: 'dropped-file'; readonly path: Path }
  | { readonly type: 'practised' }
  | { readonly type: 'died'; readonly cause: DeathCause }
  | { readonly type: 'act'; readonly act: number; readonly focus: number }
  | { readonly type: 'release' }
  | { readonly type: 'cleared' }
  | { readonly type: 'undone'; readonly line: string };

export interface Outcome {
  readonly state: RunState;
  readonly events: readonly GameEvent[];
}
