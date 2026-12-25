import * as fc from 'fast-check';
import { beforeEach, describe, expect, test } from 'vitest';
import { decodeProfile, decodeRun, encodeRun } from '../../src/app/codec';
import { App } from '../../src/app/index';
import type { AppView, Ports, Scene } from '../../src/app/index';
import { cascadeStep, cuesFor } from '../../src/app/cues';
import { startFor } from '../../src/app/daily';
import { hintFor } from '../../src/app/duck';
import { completions } from '../../src/app/lookups';
import { runView } from '../../src/app/view';
import { CONTENT, explainDeath } from '../../src/content/index';
import { NEW_PLAYER, dispatch, startRun } from '../../src/game/index';
import type { RunStart, RunState } from '../../src/game/index';
import { piecesOf } from '../../src/ui/words';
import { Player, act2, act3, king, pausedRebase, tagged } from '../fights/helpers';

const RUN = 'detached-head/run';
let store: Map<string, string>;
let copied: string[];
let full: boolean;
let played: string[][];
let offerUpdate: () => void;
let updated: number;

const ports = (free = true, seed: string | null = 'ABC'): Ports => ({
  storage: {
    read: (key) => store.get(key) ?? null,
    write: (key, value) => {
      if (full) return false;
      if (value === null) store.delete(key);
      else store.set(key, value);
      return true;
    },
  },
  clipboard: { copy: (text) => Promise.resolve(copied.push(text) > 0) },
  lock: { acquire: () => Promise.resolve(free) },
  seeds: { random: () => 'RANDOM', requested: () => seed },
  sound: { play: (cues) => void played.push(cues.map(({ name }) => name)) },
  clock: { now: () => new Date('2026-12-25T23:30:00-05:00') }, // already the 26th in UTC
  updates: { watch: (ready) => void (offerUpdate = ready), apply: () => void (updated += 1) },
});

async function open(free = true, seed: string | null = 'ABC'): Promise<App> {
  const app = new App(ports(free, seed));
  await app.start();
  return app;
}
const last = (view: AppView): AppView['log'][number] | undefined => view.log.filter((e) => e.prompt === '$').at(-1);

beforeEach(() => {
  store = new Map();
  copied = [];
  full = false;
  played = [];
  updated = 0;
});

describe('the first minute', () => {
  test('Enter alone runs the ghost text all the way to the first win', async () => {
    const app = await open();
    expect(app.view.ghost).toBe('git init');
    app.submit('');
    expect(app.view.duck.text).toBe('Changed files are your attacks. Load them with `git add .`');
    expect(app.view.ghost).toBe('git add .');
    app.submit('');
    expect(app.view.duck.text).toBe('Now strike with `git commit`.');
    expect(app.view.ghost).toBe('git commit -m "take that"');
    app.submit('');
    expect(app.view.duck.text).toBe('That was a commit: a saved snapshot of what you staged.');
    expect(app.view.finale?.kind).toBe('fight');
    expect(app.view.ghost).toBe('git switch gremlin-nest');
    app.submit('');
    expect(app.view.run?.puzzle?.name).toBe('One folder at a time');
    for (let i = 0; i < 2; i += 1) app.submit('');
    expect(app.view.run?.phase).toBe('fight');
  });
  test('the ghost text goes away once a command is familiar, and comes back when the player waits', async () => {
    const app = await open();
    app.newRun();
    for (const line of ['git add .', 'git restore --staged .', 'git add .', 'git restore --staged .']) app.submit(line);
    expect(app.view.ghost).toBeNull();
    app.idle();
    expect(app.view.ghost).toBe('git add .');
  });
  test('a plain git commit asks for a message, and a tapped answer runs it', async () => {
    const app = await open();
    app.newRun();
    app.submit('git commit');
    expect(app.view.askMessage).toBeNull(); // nothing is staged, so Git's own answer is shown
    expect(last(app.view)?.output.join()).toContain('no changes added to commit');
    app.submit('git add .');
    app.submit('commit');
    expect(app.view.askMessage?.suggestion).toBe('take that');
    app.answerMessage('so there');
    expect(app.view.run?.phase).toBe('fork');
  });
});

describe('the Duck', () => {
  test('goes one step further with each press when asked', async () => {
    const app = await open();
    app.setMode('standard');
    app.newRun();
    expect(app.view.duck.text).toBe('Stuck? Ask me.');
    expect(app.view.ghost).toBeNull();
    app.askDuck();
    expect(app.view.duck.text).toContain('strikes next');
    app.askDuck();
    expect(app.view.duck).toMatchObject({ command: null, canAsk: true });
    app.askDuck();
    expect(app.view.duck).toMatchObject({ command: 'git add .', canAsk: false });
  });
});

describe('error help', () => {
  const cases: [string, string, string | null][] = [
    ['git comit -m "x"', 'Did you mean `git commit`?', 'git commit -m x'],
    ['git add fier/', "There's no `fier/`. Did you mean `fire/`?", 'git add fire/'],
    ['git commit -m "x"', 'Nothing is staged yet. Use `git add` first.', 'git add .'],
    ['git switch mian', "There's no `mian`. Did you mean `main`?", 'git switch main'],
    ['git commit -m take that', 'Put the whole message in quotes, like `git commit -m "take that"`.', null],
    ['ls', "This dungeon only speaks Git, and `ls` isn't Git. Commands start with `git`.", 'git status'],
    ['git bisect', "You won't need it to win here.", null],
    ['git clean', 'Deleted files are gone for good, so Git wants `-f` to be sure.', 'git clean -f'],
  ];
  test.each(cases)('%s', async (line, say, fix) => {
    const app = await open();
    app.newRun();
    const before = app.view.run;
    app.submit(line);
    expect(last(app.view)?.help).toEqual({ say, fix });
    expect(app.view.run).toEqual(before);
  });
});

describe('losing', () => {
  const lose = async (...lines: string[]): Promise<AppView> => {
    const app = await open();
    app.newRun();
    for (const line of ['git add . && git commit -m a', 'git switch gremlin-nest', 'git add fire/', 'git clean -f', ...lines]) app.submit(line);
    for (let i = 0; i < 40 && !app.view.run?.ending; i += 1) app.endTurn();
    return app.view;
  };
  test('says what happened, what would have helped, and starts again with one key', async () => {
    const view = await lose();
    expect(view.run?.ending?.why).toEqual([
      "The Typo Gremlin struck for 10, and you didn't have enough block left.",
      'Commit `guard/` files on the turns it strikes, and `fire/` files in between.',
    ]);
    expect(view.run?.ending?.commits.map((c) => c.message)).toEqual(['a']);
    expect(view.ghost).toBe('git init');
  });
  test('names the branch when the commits never reached the enemy', async () => {
    expect((await lose('git switch -c side', 'end', 'git add fire/ && git commit -m b')).run?.ending?.why[0]).toBe(
      'You were on `side`, but the Typo Gremlin stood on `main`, so your last commits never arrived there.',
    );
  });
  test('blames the bug when a bug did it', () => {
    const cause = { enemy: 'gremlin', by: 'bugs', strength: 0, lost: [], lostTo: null, away: null, stood: 'main' } as const;
    expect(explainDeath(cause, 'Typo Gremlin')[1]).toBe('`git revert` undoes a commit that brought a bug in.');
    const player = Player.facing('gremlin', 'BUGGED').type('end').type('git add typo.bug && git commit -m oops');
    const dying = { ...player.state, hp: 3 };
    const { state } = dispatch(CONTENT, dying, { type: 'end-turn' });
    expect(state.phase).toMatchObject({ kind: 'dead', cause: { by: 'bugs' } });
  });
});

describe('prices', () => {
  test('are shown before Enter', async () => {
    const app = await open();
    app.newRun();
    expect(app.price('git add .')?.label).toBe('free');
    app.submit('git add .');
    expect(app.price('git commit')?.label).toBe('1 focus');
    expect(app.price('git add . && git commit -m "x"')?.label).toBe('1 focus');
  });
});

/** Fells one head alone and ends the turn, so it grows back. */
function regrown(): Player {
  const hydra = act2('hydra', { mode: 'guided', files: [{ path: 'fire/meteor', line: 'burn 8' }] });
  for (let i = 0; i < 60 && !hydra.all.some(({ type }) => type === 'regrown'); i += 1) {
    const ready = (hydra.s.enemies[0]?.waiting?.damage ?? 0) >= 40;
    hydra.type(ready ? 'git stash' : 'git add . && git commit -m more');
    if (ready) hydra.type('git switch head-1').type('git merge main');
    if (ready || hydra.fight.focus === 0 || hydra.s.files.length === 0) hydra.type('end');
  }
  return hydra;
}

describe('saves', () => {
  test('closing the tab in the middle of a fight loses nothing', async () => {
    const app = await open();
    app.newRun();
    app.submit('git add fire/ember');
    const before = app.view.run;
    const again = await open();
    expect(again.view).toMatchObject({ screen: 'title', ghost: 'git switch -', saved: { room: 1, hp: 50 } });
    again.submit('');
    expect(again.view.run).toEqual(before);
  });
  test('any state survives a round trip, paused merges and all', () => {
    const player = Player.facing('gremlin', 'SAVE', 'guided')
      .type('git switch -c side && git add fire/ && git commit -m a && git switch main')
      .type('end')
      .type('git add . && git commit -m b')
      .type('git merge side');
    const saved = { state: player.state, commands: ['x'] };
    expect(decodeRun(encodeRun(saved))).toEqual(saved);
  });
  test('so do conflicts, stashes, protected branches, regrown heads and remembered conflicts', () => {
    const conflict = act2('knight', { mode: 'guided', relics: ['rerere', 'autostash'] }).type('git add fire/ && git commit -m work').type('end').type('git stash').type('git switch mirror && git merge main');
    expect(conflict.s.paused).toBe('merge');
    const path = conflict.s.files.find(({ sides }) => sides !== null)?.path ?? '';
    const kept = act2('knight', { mode: 'guided', relics: ['rerere'] }).type('git add fire/ && git commit -m work').type('end').type('git stash').type('git switch mirror && git merge main');
    kept.type(`git checkout --theirs ${path} && git add ${path} && git commit --no-edit`);
    expect(kept.fight.repo.rerere?.known.size).toBe(1);
    const hydra = regrown();
    expect(hydra.fight.enemies[0]?.regrown).toBeGreaterThan(0);
    for (const { state } of [conflict, kept, hydra]) expect(decodeRun(encodeRun({ state, commands: [] }))?.state).toEqual(state);
  });
  test('and paused rebases, origin with news, boss phases and the wait for a tag', () => {
    const rebase = pausedRebase();
    expect(rebase.fight.repo.rebase).not.toBeNull();
    const tide = act3('tide').type('end');
    expect(tide.s.news).toBe(1);
    const boss = Player.in(king, { act: 2 });
    for (const { state } of [rebase, tide, boss, tagged(''), tagged('git tag v1.0')]) expect(decodeRun(encodeRun({ state, commands: [] }))?.state).toEqual(state);
  });
  test('a broken save is set aside with a message', async () => {
    for (const bad of ['{', '{}', '{"version":99}', 'null']) {
      store = new Map([[RUN, bad]]);
      const app = await open();
      expect(app.view.notice).toContain('set aside');
      expect(store.get('detached-head/run-backup')).toBe(bad);
      expect(app.view.ghost).toBe('git init');
    }
  });
  test('an edited save never crashes the game', async () => {
    const good = encodeRun({ state: startRun(CONTENT, 'X', 'guided', NEW_PLAYER).state, commands: [] });
    expect(decodeRun(good)).not.toBeNull();
    expect(decodeRun(good.replace('"slime"', '"dragon"'))).toBeNull();
    await fc.assert(
      fc.property(fc.nat(good.length - 1), fc.string({ maxLength: 4 }), (at, junk) => {
        decodeRun(good.slice(0, at) + junk + good.slice(at + 1));
        decodeProfile(junk);
      }),
      { numRuns: 500 },
    );
  });
  test('the game runs without storage and says so', async () => {
    full = true;
    const app = await open();
    app.newRun();
    app.submit('git add .');
    expect(app.view.run?.staged).toHaveLength(3);
    expect(app.view.notice).toContain("progress won't be kept");
  });
  test('a second tab stays out of the way', async () => {
    const app = await open(false);
    app.submit('git init');
    expect(app.view.screen).toBe('elsewhere');
    expect(store.size).toBe(0);
  });
  test('a bug report replays to the same state', async () => {
    const app = await open();
    app.newRun();
    for (const line of ['git add .', 'undo-me', 'git commit -m "one"', 'git switch gremlin-nest', 'git add fire/']) app.submit(line);
    app.undo();
    app.endTurn();
    await app.copyReport();
    const report = JSON.parse(copied[0] ?? '{}') as { seed: string; mode: 'guided'; start: RunStart; commands: string[] };
    let { state } = startRun(CONTENT, report.seed, report.mode, report.start);
    for (const text of report.commands) state = dispatch(CONTENT, state, text === 'undo' ? { type: 'undo' } : { type: 'line', text }).state;
    expect(state).toEqual(decodeRun(store.get(RUN) ?? '')?.state);
  });
});

describe('the daily run', () => {
  const map = (start: Partial<RunStart>): unknown => {
    const seed = 'DAILY-2026-12-26';
    const player = new Player(seed, 'guided', startFor(seed, { ...NEW_PLAYER, ...start }));
    const plans: unknown[] = [];
    for (let i = 0; i < 1500 && !['dead', 'cleared'].includes(player.state.phase.kind); i += 1) {
      plans[player.state.act] = player.state.plan;
      player.type(hintFor(player.state)?.command ?? 'end');
    }
    return plans;
  };
  test('takes its seed from the date in UTC, and the title says which day it is', async () => {
    const app = await open(true, null);
    expect(app.view.today).toBe('2026-12-26');
    app.dailyRun();
    expect(app.view.run?.seed).toBe('DAILY-2026-12-26');
  });
  test('has the same three acts for a beginner and for someone who knows it all', () => {
    const beginner = map({});
    expect(beginner).toHaveLength(3);
    expect(map({ firstRun: false, learned: Object.keys(CONTENT.puzzles), stars: 40 })).toEqual(beginner);
  });
  test('turns up the same files and relics, whatever the player has banked', () => {
    expect(startFor('DAILY-2026-12-26', { ...NEW_PLAYER, stars: 7 })).toEqual(NEW_PLAYER);
    expect(startFor('ABC', { ...NEW_PLAYER, stars: 7 }).stars).toBe(7);
  });
  test('ends with a result to share, and other runs do not', async () => {
    const app = await open(true, null);
    app.dailyRun();
    for (let i = 0; i < 300 && !app.view.run?.ending; i += 1) app.submit(i === 0 ? 'git add . && git commit -m "first blood"' : app.view.run?.phase === 'fork' ? 'git switch gremlin-nest' : (app.view.run?.puzzle ? (app.view.ghost ?? 'undo') : 'end'));
    expect(app.view.run?.ending?.result).toBe('Detached HEAD, daily 2026-12-26\nFell in act 1, room 1, to the Typo Gremlin (Guided)\n1 commit, the last one "first blood"');
    const won = tagged('git tag v1.0').state;
    expect(runView(won).ending?.result).toBeNull();
    expect(runView({ ...won, seed: 'DAILY-2026-12-26' }).ending?.result).toContain('Won all 3 acts and tagged it v1.0 (Guided)');
  });
});

describe('sound', () => {
  test('follows what happened', async () => {
    const app = await open();
    app.newRun();
    const after = (line: string): readonly string[] => {
      app.submit(line);
      return played.at(-1) ?? [];
    };
    expect(after('git add .')).toEqual(['stage']);
    expect(after('git add .')).toEqual([]);
    expect(after('git status')).toEqual([]);
    expect(after('git commit -m strike')).toEqual(['commit', 'hit', 'win']);
  });
  test('a merge climbs one step for each commit, lands its hit last, and is over in time', () => {
    const player = act3('pruner').type('git merge storm');
    const cues = cuesFor(player.events, false);
    expect(cues.map(({ name, step }) => `${name} ${step}`)).toEqual(['merge 0', 'merge 1', 'merge 2', 'hit 0']);
    expect(cues.map(({ at }) => at)).toEqual([0, 90, 180, 480]);
    for (const count of [2, 10, 11, 40]) expect((count - 1) * cascadeStep(count)).toBeLessThanOrEqual(900);
  });
  test('strikes hurt, unless block takes them all', () => {
    expect(cuesFor(act3('magpie').type('end').events, false).map(({ name }) => name)).toEqual(['hurt']);
    const walled = act3('magpie', { files: [{ path: 'guard/keep', line: 'block 90' }, { path: 'guard/gate', line: 'block 90' }] });
    for (let i = 0; i < 9 && walled.s.incoming > 0; i += 1) walled.type('git add guard/ && git commit -m wall').type(walled.s.incoming > 0 ? 'end' : 'git status');
    expect(cuesFor(walled.type('end').events, false).map(({ name }) => name)).toEqual(['block']);
    expect(cuesFor(pausedRebase().events, false).map(({ name }) => name)).toEqual(['conflict']);
  });
  test('can be muted, and stays that way', async () => {
    const app = await open();
    app.setSound(false);
    app.newRun();
    app.submit('git add .');
    expect(played.flat()).toEqual([]);
    expect((await open()).view.sound).toBe(false);
  });
});

describe('moving to another device', () => {
  test('a copied profile brings the stars, lessons and settings along', async () => {
    const old = await open();
    old.setMode('hard');
    old.setSound(false);
    const text = old.profileText();
    store = new Map();
    const app = await open();
    expect(app.importProfile(`  ${text}\n`)).toBe(true);
    expect(app.view).toMatchObject({ mode: 'hard', sound: false });
    expect((await open()).view.mode).toBe('hard');
  });
  test('anything else is refused and changes nothing', async () => {
    const app = await open();
    app.setMode('hard');
    const before = app.profileText();
    const huge = JSON.stringify({ ...(JSON.parse(before) as object), learned: Array.from({ length: 9000 }, () => 'folder') });
    expect(huge.length).toBeGreaterThan(64 * 1024);
    for (const bad of ['', 'hello', '{}', '[]', before.replace('"hard"', '"easy"'), huge]) expect(app.importProfile(bad)).toBe(false);
    expect(app.profileText()).toBe(before);
  });
});

describe('a new version', () => {
  test('is only offered, and waits to be asked', async () => {
    const app = await open();
    expect(app.view.update).toBe(false);
    offerUpdate();
    expect(app.view.update).toBe(true);
    expect(updated).toBe(0);
    app.applyUpdate();
    expect(updated).toBe(1);
  });
});

describe('several enemies', () => {
  const sceneOf = (player: Player): Extract<Scene, { kind: 'fight' }> => {
    const { scene } = runView(player.state);
    if (scene.kind !== 'fight') throw new Error('Not a fight');
    return scene;
  };
  test('are told together while they do the same', () => {
    const { foe, enemies } = sceneOf(act2('bats'));
    expect(foe).toMatchObject({ name: 'Echo Bats', moves: [{ when: 'Next', who: null, label: 'strike 5 each', effect: 'You lose 15 HP.' }] });
    expect(enemies.map(({ branch }) => branch)).toEqual(['bat-1', 'bat-2', 'bat-3']);
  });
  test('are told apart when one does something else', () => {
    const player = Player.in({ kind: 'elite', branch: 'bat-cathedral', enemy: 'bats', extra: { kind: 'git', command: 'git reset --hard' } }, { act: 1 }).type('end');
    expect(sceneOf(player).foe.moves.map(({ who, label }) => [who, label])).toEqual([['bat-1', 'git reset --hard'], ['bat-2, bat-3', 'strike 5 each']]);
  });
  test('a move made every turn is listed too', () => {
    const { foe, enemies } = sceneOf(act2('knight'));
    expect(foe.moves.map(({ when, label }) => `${when}: ${label}`)).toEqual(['Next: strike 12', 'Also: commit a cracked copy']);
    expect(enemies[0]).toMatchObject({ branch: 'mirror', locked: true, waiting: null });
  });
  test('the log names the one it means, and shows what an enemy committed', async () => {
    const lines = async (player: Player, ...typed: string[]): Promise<readonly string[]> => {
      store.set(RUN, encodeRun({ state: player.state, commands: [] }));
      const app = await open();
      app.resume();
      for (const line of typed) app.submit(line);
      return app.view.log.flatMap(({ prompt, line, output }) => [`${prompt} ${line}`.trim(), ...output]);
    };
    expect(await lines(act2('bats'), 'end')).toContain('The Echo Bat on bat-2 strikes. You lose 5 HP.');
    const sabotage = await lines(act2('saboteur'), 'end', 'end');
    expect(sabotage).toEqual(expect.arrayContaining(['saboteur $ git commit -m "tiny cleanup" oops.bug', 'oops.bug on main now says hurt 4']));
    const door = Player.before({ kind: 'fight', branch: 'here', enemy: 'knight' }, { act: 1 });
    expect(await lines(door, 'git switch here')).toEqual(expect.arrayContaining(['You face the Mirror Knight on mirror. You start on main.', 'mirror is protected, so changes only arrive there by merge.']));
  });
  test('a hydra head is not mistaken for HEAD', () => {
    expect(piecesOf('A fallen head grows back')).toEqual([{ kind: 'text', text: 'A fallen head grows back' }]);
    expect(piecesOf('one before HEAD')).toContainEqual({ kind: 'word', text: 'HEAD', word: 'HEAD' });
  });
});

describe('what outlives a run', () => {
  const PROFILE = 'detached-head/profile';
  const profile = (extra: object): string => JSON.stringify({ version: 1, mode: 'guided', textView: false, usage: [], ...extra });
  const phases = (): readonly RunState[] => {
    const seen = new Map<string, RunState>();
    for (let i = 0; i < 12; i += 1) {
      const player = new Player(`PHASE-${i}`, 'guided');
      for (let n = 0; n < 400 && hintFor(player.state); n += 1) {
        seen.set(player.state.phase.kind, player.state);
        player.type(hintFor(player.state)?.command ?? 'end');
      }
      seen.set(player.state.phase.kind, player.state);
    }
    return [...seen.values()];
  };
  test('every kind of room survives a save', () => {
    const states = phases();
    expect(states.map((state) => state.phase.kind).sort()).toEqual(['camp', 'cleared', 'fight', 'fork', 'puzzle', 'release', 'reward']);
    for (const state of states) expect(decodeRun(encodeRun({ state, commands: [] }))?.state).toEqual(state);
  });
  test('a profile from before stars still loads, and a broken one is set aside', async () => {
    store.set(PROFILE, profile({ mode: 'hard' }));
    expect((await open()).view).toMatchObject({ mode: 'hard', stars: 0 });
    store.set(PROFILE, '{"version":1');
    const app = await open();
    expect(app.view.notice).toContain('set aside');
    expect(store.get('detached-head/profile-backup')).toBe('{"version":1');
  });
  test('the Slime is met once, and lessons are learned once', async () => {
    const app = await open();
    app.newRun();
    for (const line of ['git add .', 'git commit -m a', 'git switch gremlin-nest', 'git add fire/']) app.submit(line);
    app.newRun();
    expect(app.view.run).toMatchObject({ phase: 'fork', room: 1 });
    app.submit('git switch gremlin-nest');
    expect(app.view.run?.puzzle?.name).toBe('Sweep up');
  });
  test('pushed stars are banked, and new finds are named', async () => {
    store.set(PROFILE, profile({ stars: 3, metSlime: true }));
    store.set(RUN, encodeRun({ state: Player.before({ kind: 'camp', branch: 'quiet-camp' }, { files: [{ path: 'rooms/a', line: 'star 2' }] }).state, commands: [] }));
    const app = await open();
    app.resume();
    app.submit('git switch quiet-camp');
    expect(app.view.run?.stars).toEqual({ total: 2, unpushed: 2 });
    app.submit('git push');
    expect(app.view.stars).toBe(5);
    expect(app.view.log.at(-1)?.output).toEqual(['New finds for later runs: fire/forge, Signed commits.']);
    app.submit('git push');
    expect(app.view.stars).toBe(5);
  });
  test('two losses to one enemy bring its lessons back, without a fight', async () => {
    store.set(PROFILE, profile({ metSlime: true, learned: ['folder', 'clean'], losses: [['gremlin', 1]] }));
    const app = await open();
    expect(app.view.practice).toBeNull();
    app.newRun();
    app.submit('git switch gremlin-nest');
    for (let i = 0; i < 40 && !app.view.run?.ending; i += 1) app.endTurn();
    app.leave();
    expect(app.view.practice).toEqual({ enemy: 'gremlin', name: 'Typo Gremlin' });
    app.practise();
    app.submit('git add fire/');
    app.submit('git clean -f');
    expect(app.view.run?.ending?.kind).toBe('practised');
    app.leave();
    expect(app.view.practice).toBeNull();
  });
  test('falling says how many stars were lost, and what a hard reset does', () => {
    const cause = { enemy: 'monolith', by: 'strike', strength: 18, lost: ['fire/ember'], lostTo: 'git reset --hard', away: null, stood: 'main' } as const;
    expect(explainDeath(cause, 'Monolith')).toEqual([
      "The Monolith ran `git reset --hard` and wiped 1 file you hadn't committed. Then it struck for 18.",
      'Commits survive a hard reset, and so does the stash. Use one of them before it comes.',
    ]);
    const player = Player.in({ kind: 'boss', branch: 'monolith-hall', enemy: 'monolith' }, { files: [{ path: 'rooms/a', line: 'star 2' }] });
    while (player.state.phase.kind === 'fight') player.type('end');
    expect(runView(player.state).ending).toMatchObject({ kind: 'lost', lostStars: 2 });
  });
});

describe('untrusted input', () => {
  test('only well-formed seeds are taken from the address', async () => {
    const seeded = async (seed: string): Promise<string | undefined> => {
      const app = await open(true, seed);
      app.newRun();
      return app.view.run?.seed;
    };
    expect(await seeded('DAILY-2026')).toBe('DAILY-2026');
    expect(await seeded('<img src=x>')).toBe('RANDOM');
    expect(await seeded('A'.repeat(17))).toBe('RANDOM');
  });
  test('nothing typed can crash a run', async () => {
    const app = await open();
    app.newRun();
    await fc.assert(
      fc.property(fc.oneof(fc.string(), fc.constantFrom('end', 'git add .', 'git commit -m "', 'git switch -', '&&', 'git log && end')), (line) => {
        app.price(line);
        app.complete(line);
        app.submit(line);
        app.answerMessage(line);
      }),
      { numRuns: 800 },
    );
  });
});

describe('what the screen shows of origin', () => {
  const scene = (player: Player): readonly string[] => runView(player.state).scene.graph.nodes.flatMap(({ refs }) => refs);
  const size = (player: Player): number => runView(player.state).scene.graph.nodes.length;
  test('nothing a teammate pushed appears before a fetch', () => {
    const player = act3('tide').type('end');
    expect(size(player)).toBe(1);
    player.type('git fetch');
    expect(size(player)).toBe(2);
    expect(scene(player)).toEqual(['main', 'origin/main']);
  });
  test('the map only names origin/main while it holds something new', () => {
    const player = Player.in({ kind: 'camp', branch: 'harbour-camp' }, { act: 2 });
    expect(scene(player)).not.toContain('origin/main');
    expect(scene(player.type('git fetch'))).toContain('origin/main');
    expect(scene(player.type('git merge origin/main && git push'))).not.toContain('origin/main');
  });
  test('merging says what it would do, what bugs would cost, and what a rebase would save', () => {
    const waiting = (player: Player): unknown => {
      const { scene: shown } = runView(player.state);
      return shown.kind === 'fight' ? shown.enemies[0]?.waiting : null;
    };
    expect(waiting(act3('magpie'))).toEqual({ from: 'nest', damage: 20, rebased: 20, hurt: 8 });
    const beast = act3('spaghetti').type('git add . && git commit -m work').type('end');
    expect(waiting(beast)).toMatchObject({ from: 'feature', hurt: 0 });
    const { damage, rebased } = waiting(beast) as { damage: number; rebased: number };
    expect(rebased).toBe(damage + 8);
  });
});

describe('a finished run', () => {
  test('waits for a tag, then shows it on the commit that got it', () => {
    expect(runView(tagged('').state)).toMatchObject({ phase: 'release', ending: null });
    const { ending } = runView(tagged('git tag done').state);
    expect(ending).toMatchObject({ kind: 'won', release: { tag: 'done', message: 'Beat the Headless King' } });
    expect(ending?.why.join(' ')).toContain('stars are pushed and safe');
  });
});

describe('completion', () => {
  const labels = (player: Player, input: string): readonly string[] => completions(player.state, input).map((c) => c.label);
  test('knows commands, paths, folders, branches and commits', () => {
    const player = Player.facing('gremlin', 'TAB');
    expect(labels(player, 'git sw')).toEqual(['switch']);
    expect(labels(player, 'git add ')).toEqual(expect.arrayContaining(['.', 'fire/']));
    expect(labels(player, 'git add f')).toContain('fire/');
    expect(labels(player, 'git revert ')).toHaveLength(2);
    expect(completions(player.state, 'git add . && git com')[0]?.text).toBe('git add . && git commit ');
    expect(labels(new Player().type('git add . && git commit -m a'), 'git switch g')).toEqual(['gremlin-nest']);
  });
  test('knows the commits, branches and steps that Act 3 is about', () => {
    expect(labels(act3('magpie'), 'git cherry-pick ')).toHaveLength(3);
    const tide = act3('tide');
    expect(labels(tide, 'git merge o')).toEqual(['origin/main']);
    expect(labels(tide, 'git pull ')).toEqual(['--rebase']);
    expect(labels(act3('spaghetti'), 'git rebase ')).toContain('main');
    expect(labels(pausedRebase(), 'git rebase ')).toEqual(['--continue', '--abort', '--skip']);
    expect(labels(act3('pruner').type('end'), 'git reset --hard H')).toContain('HEAD@{1}');
    expect(labels(tagged(''), 'git tag ')).toContain('v1.0');
  });
});
