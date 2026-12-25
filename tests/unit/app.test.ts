import * as fc from 'fast-check';
import { beforeEach, describe, expect, test } from 'vitest';
import { decodeProfile, decodeRun, encodeRun } from '../../src/app/codec';
import { App } from '../../src/app/index';
import type { AppView, Ports } from '../../src/app/index';
import { hintFor } from '../../src/app/duck';
import { completions } from '../../src/app/lookups';
import { runView } from '../../src/app/view';
import { CONTENT, explainDeath } from '../../src/content/index';
import { NEW_PLAYER, dispatch, startRun } from '../../src/game/index';
import type { RunStart, RunState } from '../../src/game/index';
import { Player } from '../fights/helpers';

const RUN = 'detached-head/run';
let store: Map<string, string>;
let copied: string[];
let full: boolean;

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
    expect((await lose('git switch -c side')).run?.ending?.why[0]).toBe(
      'You were on `side`, but the Typo Gremlin stood on `main`, so your last commits never reached it.',
    );
  });
  test('blames the bug when a bug did it', () => {
    const cause = { enemy: 'gremlin', by: 'bugs', lost: [], lostTo: null, away: null } as const;
    expect(explainDeath(cause, 'Typo Gremlin', 0)[1]).toBe('`git revert` undoes a commit that brought a bug in.');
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
    expect(states.map((state) => state.phase.kind).sort()).toEqual(['camp', 'cleared', 'fight', 'fork', 'puzzle', 'reward']);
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
    const cause = { enemy: 'monolith', by: 'strike', lost: ['fire/ember'], lostTo: 'git reset --hard', away: null } as const;
    expect(explainDeath(cause, 'Monolith', 18)).toEqual([
      "The Monolith ran `git reset --hard` and wiped 1 file you hadn't committed. Then it struck for 18.",
      'Only commits survive a hard reset, so commit before it comes.',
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
});
