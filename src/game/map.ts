import { createRepo, currentBranch, editFiles, execute, executeWords } from '../engine/index';
import type { Repo } from '../engine/index';
import { enemyDef } from './fight';
import { pickSome } from './random';
import type { Content, EnemyId, RoomOption } from './types';

export function startMap(): Repo {
  return createRepo(new Map([['gate', { id: 'm0', line: 'open' }]]), 'enter the dungeon');
}

/** Commits the cleared room to its branch and brings `main` up to it. */
export function clearRoom(map: Repo, room: string, name: string): Repo {
  const edited = editFiles(map, [[`rooms/${room}`, { id: `m${map.commits.size}`, line: 'cleared' }]]);
  const saved = executeWords(executeWords(edited, ['git', 'add', '.']).repo, ['git', 'commit', '-m', `Beat the ${name}`]).repo;
  return room === 'main' ? saved : execute(saved, `git switch main && git merge ${room}`).repo;
}

export interface Fork {
  readonly map: Repo;
  readonly options: readonly RoomOption[];
  readonly stream: number;
}

/** Splits the path: two branches from `main`, or one when a single room is left. */
export function openFork(content: Content, map: Repo, remaining: readonly EnemyId[], stream: number): Fork {
  const first = map.commits.size === 2 && remaining.includes(content.firstRoom) ? [content.firstRoom] : [];
  const [others, next] = pickSome(stream, remaining.filter((id) => !first.includes(id)), 2 - first.length);
  const options: RoomOption[] = [];
  let repo = map;
  for (const enemy of [...first, ...others]) {
    const { rooms } = enemyDef(content, enemy);
    const branch = rooms.find((name) => !repo.branches.has(name)) ?? `${rooms[0] ?? enemy}-${repo.commits.size}`;
    repo = executeWords(repo, ['git', 'branch', branch]).repo;
    options.push({ branch, enemy });
  }
  return { map: repo, options, stream: next };
}

export function chosenRoom(map: Repo, options: readonly RoomOption[]): RoomOption | null {
  const here = currentBranch(map);
  return options.find(({ branch }) => branch === here) ?? null;
}

/** The player may look around and make branches, but the dungeon's own paths stay where they are. */
export function keepsPaths(before: Repo, after: Repo): boolean {
  return after.commits.size === before.commits.size && [...before.branches].every(([name, id]) => after.branches.get(name) === id);
}
