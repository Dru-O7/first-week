import type { CommitId, GitProblem, Path, Repo, VersionId } from '../engine/index';

export type Mode = 'guided' | 'standard' | 'hard';
export type EnemyId = string;

export type Move =
  | { readonly kind: 'strike'; readonly amount: number }
  | { readonly kind: 'git'; readonly command: string }
  | { readonly kind: 'drop'; readonly name: string; readonly line: string } // an untracked file: typo.bug
  | { readonly kind: 'disguise'; readonly line: string }; // what one of the next cards really says

export interface DeckFile {
  readonly path: Path;
  readonly line: string; // the base line
}

export interface EnemyDef {
  readonly id: EnemyId;
  readonly name: string;
  readonly hp: number;
  readonly armour: number;
  readonly moves: readonly Move[];
  readonly prompt: string; // the name in front of the commands it types
  readonly rooms: readonly string[]; // branch names for its room on the map
  /** A scripted first turn, with its own small deck. */
  readonly opening?: {
    readonly deck: readonly DeckFile[];
    readonly start: string; // what every file says before the fight
    readonly draw: readonly DeckFile[];
  };
}

export interface Content {
  readonly enemies: Readonly<Record<EnemyId, EnemyDef>>;
  readonly firstEnemy: EnemyId;
  readonly path: readonly EnemyId[]; // the enemies after the first one
  readonly firstRoom: string; // always offered at the first fork
  readonly deck: readonly DeckFile[];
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
  readonly beaten: boolean;
  readonly step: number; // how many moves it has made
  readonly chill: number;
  readonly chillSeen: readonly VersionId[];
}

export interface FightState {
  readonly repo: Repo;
  readonly enemies: readonly EnemyState[];
  readonly deck: readonly DeckFile[];
  readonly turn: number;
  readonly focus: number;
  readonly block: number;
  readonly blockSeen: readonly VersionId[];
  readonly hidden: readonly VersionId[]; // files shown as ???
  readonly disguise: string | null; // waiting for the next draw
  readonly nextVersion: number;
}

export interface RoomOption {
  readonly branch: string;
  readonly enemy: EnemyId;
}

export interface LoggedCommit {
  readonly id: CommitId;
  readonly message: string;
  readonly enemy: EnemyId;
}

export interface DeathCause {
  readonly enemy: EnemyId;
  readonly by: 'strike' | 'bugs';
  readonly lost: readonly Path[]; // uncommitted files an enemy command destroyed in this fight
  readonly lostTo: string | null; // that command
  readonly away: string | null; // where HEAD was, when that wasn't the enemy's branch
}

export type Phase =
  | { readonly kind: 'fight'; readonly fight: FightState }
  | { readonly kind: 'fork'; readonly options: readonly RoomOption[] }
  | { readonly kind: 'dead'; readonly cause: DeathCause; readonly fight: FightState }
  | { readonly kind: 'cleared' };

export interface RunCore {
  readonly seed: string;
  readonly mode: Mode;
  readonly hp: number;
  readonly streams: Streams;
  readonly deck: readonly DeckFile[];
  readonly map: Repo;
  readonly room: string; // the map branch of the current or last room
  readonly remaining: readonly EnemyId[];
  readonly beaten: readonly EnemyId[];
  readonly phase: Phase;
  readonly commits: readonly LoggedCommit[];
  readonly lost: Pick<DeathCause, 'lost' | 'lostTo'>;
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

export type Refusal = 'no-focus' | 'too-long' | 'message-too-long' | 'path-fixed' | 'run-over' | 'no-undo' | 'no-turn';
export type Secret = 'gud' | 'gud-again' | 'sudo' | 'rm-rf';

/** What happened, in order. The UI plays these back and never works out a rule. */
export type GameEvent =
  | { readonly type: 'command'; readonly line: string; readonly ok: boolean; readonly changed: boolean; readonly cost: number; readonly output: readonly string[]; readonly problem: GitProblem | null }
  | { readonly type: 'refused'; readonly line: string; readonly why: Refusal }
  | { readonly type: 'secret'; readonly line: string; readonly secret: Secret }
  | { readonly type: 'landed'; readonly commits: readonly { readonly id: CommitId; readonly message: string; readonly bugs: number }[] }
  | { readonly type: 'hit'; readonly enemy: number; readonly commit: CommitId; readonly damage: number }
  | { readonly type: 'healed'; readonly enemy: number; readonly amount: number }
  | { readonly type: 'block'; readonly amount: number }
  | { readonly type: 'chill'; readonly enemy: number; readonly amount: number }
  | { readonly type: 'unmasked'; readonly paths: readonly Path[] }
  | { readonly type: 'beaten'; readonly enemy: number }
  | { readonly type: 'turn-ended' }
  | { readonly type: 'bug-pain'; readonly amount: number; readonly paths: readonly Path[] }
  | { readonly type: 'strike'; readonly enemy: number; readonly amount: number; readonly absorbed: number; readonly chilled: number }
  | { readonly type: 'enemy-command'; readonly enemy: number; readonly line: string; readonly ok: boolean; readonly output: readonly string[]; readonly lost: readonly Path[] }
  | { readonly type: 'dropped'; readonly enemy: number; readonly path: Path | null }
  | { readonly type: 'disguised'; readonly enemy: number }
  | { readonly type: 'drawn'; readonly paths: readonly Path[] }
  | { readonly type: 'won'; readonly enemy: EnemyId; readonly fight: FightState }
  | { readonly type: 'fork'; readonly options: readonly RoomOption[] }
  | { readonly type: 'entered'; readonly enemy: EnemyId }
  | { readonly type: 'died'; readonly cause: DeathCause }
  | { readonly type: 'cleared' }
  | { readonly type: 'undone'; readonly line: string };

export interface Outcome {
  readonly state: RunState;
  readonly events: readonly GameEvent[];
}
