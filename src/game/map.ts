import { commitById, commitElsewhere, createRepo, currentBranch, editFiles, execute, executeWords, headId, headTree, isAncestor } from '../engine/index';
import type { Path, Repo, Tree } from '../engine/index';
import type { DeckFile, RelicId, Room } from './types';

// The map's `main` branch is the run so far. It tracks the deck, `relics/` and `rooms/`, where each cleared
// room left its stars. Pushing it to `origin` banks them.

const RELICS = 'relics/';
const ROOMS = 'rooms/';

export const relicPath = (id: RelicId): Path => `${RELICS}${id}`;
export const relicAt = (path: Path): RelicId | null => (path.startsWith(RELICS) ? path.slice(RELICS.length) : null);

const mainTree = (map: Repo): Tree => commitById(map, map.branches.get('main') ?? headId(map)).tree;

export function deckOf(map: Repo): readonly DeckFile[] {
  return [...mainTree(map)]
    .filter(([path]) => !path.startsWith(RELICS) && !path.startsWith(ROOMS))
    .map(([path, { line }]) => ({ path, line }))
    .sort((a, b) => (a.path < b.path ? -1 : 1));
}

export const relicsOf = (map: Repo): readonly RelicId[] => [...mainTree(map).keys()].flatMap((path) => relicAt(path) ?? []);

const starsIn = (tree: Tree): number =>
  [...tree].reduce((sum, [path, { line }]) => sum + (path.startsWith(ROOMS) ? Number(line.replace('star ', '')) : 0), 0);

export interface Stars {
  readonly total: number;
  readonly pushed: number;
}

export function starsOf(map: Repo): Stars {
  const pushed = map.origin?.get('main');
  return { total: starsIn(mainTree(map)), pushed: pushed === undefined ? 0 : starsIn(commitById(map, pushed).tree) };
}

export function startMap(deck: readonly DeckFile[]): Repo {
  return createRepo(new Map(deck.map(({ path, line }) => [path, { id: `m-${path}`, line }])), 'enter the dungeon', { origin: true });
}

/** Puts files on the map's floor. They're untracked until someone stages them. */
export function lay(map: Repo, files: readonly DeckFile[]): Repo {
  return editFiles(map, files.map(({ path, line }) => [path, { id: `m${map.commits.size}-${path}`, line }]));
}

const runWords = (map: Repo, ...words: readonly string[]): Repo => executeWords(map, ['git', ...words]).repo;

/** Commits what's staged on the branch HEAD is on. */
export const save = (map: Repo, message: string): Repo => runWords(map, 'commit', '-m', message);

/** Lines kept out of a merge conflict stay in the deck for the rest of the run. */
export function keepLines(map: Repo, deck: readonly DeckFile[]): Repo {
  const now = deckOf(map);
  const changed = deck.filter(({ path, line }) => now.some((file) => file.path === path && file.line !== line));
  return changed.length === 0 ? map : save(runWords(lay(map, changed), 'add', ...changed.map(({ path }) => path)), 'Keep the lines you chose');
}

/** Commits the cleared room to its branch, stars included, and brings `main` up to it. */
export function clearRoom(map: Repo, room: Room, message: string, stars: number): Repo {
  const path = `${ROOMS}${room.branch}`;
  const saved = save(runWords(lay(map, [{ path, line: `star ${stars}` }]), 'add', path), message);
  return room.branch === 'main' ? saved : execute(saved, `git switch main && git merge ${room.branch}`).repo;
}

/** Splits the path: one new branch from `main` for each room. */
export const openPaths = (map: Repo, options: readonly Room[]): Repo =>
  options.reduce((repo, { branch }) => runWords(repo, 'branch', branch), map);

export function chosenRoom(map: Repo, options: readonly Room[]): Room | null {
  const here = currentBranch(map);
  return options.find(({ branch }) => branch === here) ?? null;
}

/** The player may look around and make branches, but the dungeon's own paths stay where they are. */
export function keepsPaths(before: Repo, after: Repo): boolean {
  return after.commits.size === before.commits.size && [...before.branches].every(([name, id]) => after.branches.get(name) === id);
}

// ---- Sharing `origin` with someone else ----

/** Another adventurer pushed first. What they left is a file for the deck. */
export const rivalPushes = (map: Repo, { path, line }: DeckFile): Repo =>
  commitElsewhere(map, 'main', new Map([[path, { id: `gift-${path}`, line }]]), `Leave ${path} for whoever comes next`, 'teammate');

/** Commits on `origin` that this map doesn't have yet. */
export function isBehind(map: Repo): boolean {
  const [mine, theirs] = [map.branches.get('main'), map.origin?.get('main')];
  return mine !== undefined && theirs !== undefined && !isAncestor(map, theirs, mine);
}

/** The one time `main` may move at the player's word: when a merge brings in what's on `origin`. */
export function onlyPulls(before: Repo, after: Repo): boolean {
  const others = [...before.branches].every(([name, id]) => name === 'main' || after.branches.get(name) === id);
  const [old, now] = [before.branches.get('main'), after.branches.get('main')];
  const made = [...after.commits.values()].filter(({ id }) => !before.commits.has(id));
  return others && isBehind(before) && old !== undefined && now !== undefined && isAncestor(after, old, now) && !isBehind(after) && made.every(({ parents }) => parents.length > 1);
}

export interface Staged {
  readonly added: readonly Path[];
  readonly removed: readonly Path[];
}

export function stagedOn(map: Repo): Staged {
  const head = headTree(map);
  return {
    added: [...map.index.keys()].filter((path) => !head.has(path)),
    removed: [...head.keys()].filter((path) => !map.index.has(path)),
  };
}
