import { currentBranch, executeWords, headId, headTree } from '../engine/index';
import type { ExecResult, Path, Repo } from '../engine/index';
import { raiseLine } from './lines';
import { chosenRoom, deckOf, isBehind, keepsPaths, lay, onlyPulls, save, stagedOn, starsOf } from './map';
import { MODES, REST, SHARPEN } from './modes';
import { isSolved } from './puzzle';
import { enterRoom, finishPuzzle, openFork, step, takeReward } from './rooms';
import type { Step } from './rooms';
import type { Content, GameEvent, Refusal, RunCore } from './types';

// Commands between fights: on the map, at a camp, over a reward and in lessons and incidents.

export const refused = (core: RunCore, line: string, why: Refusal): Step => step(core, [{ type: 'refused', line, why }], false);

export function commandEvent(line: string, result: ExecResult, changed: boolean, cost: number): GameEvent {
  return { type: 'command', line, ok: result.ok, changed, cost, output: result.output, problem: result.problem };
}

/** Git sometimes writes to its reflog while refusing a command. That's nothing a player could want to undo. */
export const didChange = (before: Repo, after: Repo): boolean => before !== after && (Object.keys(after) as (keyof Repo)[]).some((key) => key !== 'reflog' && before[key] !== after[key]);

/** What the dungeon won't let a map command do, whatever the room. */
function mapRefusal(core: RunCore, after: Repo): Refusal | null {
  const { kind } = core.phase;
  if (!keepsPaths(core.map, after) && !(kind === 'camp' && onlyPulls(core.map, after))) return kind === 'camp' && isBehind(core.map) ? 'pull-only' : 'path-fixed';
  if (kind !== 'camp' && after.origin !== core.map.origin) return 'no-connection';
  if (kind !== 'camp' && stagedOn(after).removed.length > 0) return 'only-at-camp';
  if (kind === 'release' && (currentBranch(after) !== currentBranch(core.map) || after.index !== core.map.index)) return 'tag-first';
  if (kind !== 'fork' && currentBranch(after) !== currentBranch(core.map)) return 'stay-here';
  return null;
}

function atFork(content: Content, core: RunCore, event: GameEvent, ok: boolean): Step {
  const room = core.phase.kind === 'fork' ? chosenRoom(core.map, core.phase.options) : null;
  if (!room) return step(core, [event], ok);
  const entered = enterRoom(content, core, room);
  return { ...entered, events: [event, ...entered.events] };
}

function atReward(content: Content, before: RunCore, core: RunCore, line: string, event: GameEvent, ok: boolean): Step {
  const paths = core.phase.kind === 'reward' ? core.phase.paths : [];
  const { added } = stagedOn(core.map);
  if (added.length > 1) return refused(before, line, 'one-only');
  const [taken = null] = added;
  if (taken === null && paths.some((path) => core.map.workingTree.has(path))) return step(core, [event], ok);
  const left = takeReward(content, core, taken);
  return { ...left, events: [event, ...left.events] };
}

function leaveCamp(core: RunCore, events: readonly GameEvent[]): Step {
  const next = openFork({ ...core, cleared: core.cleared + 1 });
  return { ...next, events: [...events, ...next.events] };
}

/** The other adventurer's file joins the deck, and counts as new, like anything else that was found. */
function welcomeGift(before: RunCore, core: RunCore, event: GameEvent): Step {
  const old = deckOf(before.map).map(({ path }) => path);
  const found = deckOf(core.map).filter(({ path }) => !old.includes(path));
  const events = found.map(({ path, line }): GameEvent => ({ type: 'took', path, line }));
  return step({ ...core, fresh: [...core.fresh, ...found.map(({ path }) => path)] }, [event, ...events]);
}

function atCamp(before: RunCore, core: RunCore, line: string, event: GameEvent, ok: boolean): Step {
  if (core.phase.kind !== 'camp') return step(core, [event], ok);
  const { removed } = stagedOn(core.map);
  if (removed.length > 0) {
    const [path = ''] = removed;
    if (!core.phase.pushed) return refused(before, line, 'push-first');
    if (removed.length > 1) return refused(before, line, 'one-only');
    if (!deckOf(before.map).some((file) => file.path === path)) return refused(before, line, 'not-in-deck');
    return leaveCamp({ ...core, map: save(core.map, `Drop ${path}`) }, [event, { type: 'dropped-file', path }]);
  }
  if (isBehind(before.map) && !isBehind(core.map)) return welcomeGift(before, core, event);
  const pushed = core.map.origin?.get('main') === core.map.branches.get('main');
  if (!pushed || core.phase.pushed) return step(core, [event], ok);
  const stars = starsOf(core.map).pushed - starsOf(before.map).pushed;
  return step({ ...core, phase: { kind: 'camp', pushed } }, [event, { type: 'banked', stars }], ok);
}

/** The last command of a winning run gives it a tag. */
function atRelease(core: RunCore, event: GameEvent, ok: boolean): Step {
  const tagged = [...core.map.tags.values()].includes(headId(core.map));
  return tagged ? step({ ...core, phase: { kind: 'cleared' } }, [event, { type: 'cleared' }], false, true) : step(core, [event], ok);
}

export function walkMap(content: Content, core: RunCore, words: readonly string[], line: string): Step {
  const result = executeWords(core.map, words);
  const why = mapRefusal(core, result.repo);
  if (why) return refused(core, line, why);
  const event = commandEvent(line, result, didChange(core.map, result.repo), 0);
  const next = { ...core, map: result.repo };
  if (core.phase.kind === 'fork') return atFork(content, next, event, result.ok);
  if (core.phase.kind === 'reward') return atReward(content, core, next, line, event, result.ok);
  if (core.phase.kind === 'release') return atRelease(next, event, result.ok);
  return atCamp(core, next, line, event, result.ok);
}

// ---- The words that aren't Git ----

function rest(core: RunCore): Step {
  const { hp } = MODES[core.mode];
  const healed = Math.min(hp, core.hp + Math.ceil((hp * REST) / 100));
  return leaveCamp({ ...core, hp: healed }, [{ type: 'rested', amount: healed - core.hp }]);
}

function sharpen(core: RunCore, path: Path, line: string): Step {
  const file = deckOf(core.map).find((item) => item.path === path);
  if (!file || !headTree(core.map).has(path)) return refused(core, line, 'not-in-deck');
  const better = { path, line: raiseLine(file.line, SHARPEN) };
  const staged = executeWords(lay(core.map, [better]), ['git', 'add', path]).repo;
  return leaveCamp({ ...core, map: save(staged, `Sharpen ${path}`) }, [{ type: 'sharpened', ...better }]);
}

export const isRoomWord = (word: string): boolean => word === 'rest' || word === 'edit' || word === 'skip';

/** `rest` and `edit <file>` at a camp, and `skip` over a reward. */
export function roomWord(content: Content, core: RunCore, words: readonly string[], line: string): Step {
  const [word = '', path = ''] = words;
  if (word === 'skip') return core.phase.kind === 'reward' ? takeReward(content, core, null) : refused(core, line, 'nothing-to-skip');
  if (core.phase.kind !== 'camp') return refused(core, line, 'only-at-camp');
  if (!core.phase.pushed) return refused(core, line, 'push-first');
  return word === 'rest' ? rest(core) : sharpen(core, path, line);
}

export function solve(content: Content, core: RunCore, words: readonly string[], line: string): Step {
  if (core.phase.kind !== 'puzzle') return step(core, []);
  const { puzzle } = core.phase;
  const result = executeWords(puzzle.repo, words);
  const next = { ...puzzle, repo: result.repo, hidden: puzzle.hidden.filter((id) => !result.shown.includes(id)) };
  const event = commandEvent(line, result, didChange(puzzle.repo, result.repo), 0);
  const after: RunCore = { ...core, phase: { kind: 'puzzle', puzzle: next } };
  if (!isSolved(content, next)) return step(after, [event], result.ok);
  const done = finishPuzzle(content, after, puzzle.id);
  return { ...done, events: [event, ...done.events] };
}
