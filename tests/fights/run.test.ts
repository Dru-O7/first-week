import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { hintFor } from '../../src/app/duck';
import { CONTENT, DUCK_RULES } from '../../src/content/index';
import { dispatch, goalRepo, planAct, planOf, relicsOf, starsOf, startPuzzle } from '../../src/game/index';
import type { Act, Content, GameEvent, Room } from '../../src/game/index';
import { hintOf, isSolved } from '../../src/game/puzzle';
import { TRIALS, play } from '../../tools/bots';
import { Player, VETERAN, boss, fightWith } from './helpers';

type Plan = readonly (readonly Room[])[];

const whys = (events: readonly GameEvent[]): readonly string[] => events.flatMap((event) => (event.type === 'refused' ? [event.why] : []));
const camp: Room = { kind: 'camp', branch: 'quiet-camp' };
const chest: Room = { kind: 'chest', branch: 'treasure-room' };

describe('the act plan', () => {
  const [first, second, third] = CONTENT.acts;
  if (!first || !second || !third) throw new Error('Three acts expected');
  const plansOf = (act: Act, taken: readonly string[] = []): readonly Plan[] => Array.from({ length: 500 }, (_, i) => planAct(CONTENT, act, i * 7919, taken)[0]);
  const plans = plansOf(first);
  const later = plansOf(second);
  const last = plansOf(third);
  test('has five forks, then a camp, then the boss', () => {
    for (const plan of [...plans, ...later, ...last]) {
      expect(plan).toHaveLength(7);
      expect(plan.slice(0, 5).every((fork) => fork.length === 2 || fork.length === 3)).toBe(true);
      expect(plan[5]?.map(({ kind }) => kind)).toEqual(['camp']);
    }
    expect(plans.every((plan) => plan[6]?.[0]?.branch === boss.branch)).toBe(true);
    expect(later.every((plan) => plan[6]?.[0]?.branch === 'hydra-lake')).toBe(true);
    expect(last.every((plan) => plan[6]?.[0]?.branch === 'throne-of-main')).toBe(true);
  });
  test('starts with the easiest enemy, always offers a plain fight, and has a camp on the way', () => {
    for (const plan of [...plans, ...later, ...last]) {
      const forks = plan.slice(0, 5);
      expect(forks.every((fork) => fork.some((room) => room.kind === 'fight'))).toBe(true);
      expect(forks.some((fork) => fork.some((room) => room.kind === 'camp'))).toBe(true);
      expect(forks.slice(0, 2).flat().some((room) => room.kind === 'elite')).toBe(false);
    }
    for (const plan of plans) expect(plan[0]?.[0]).toEqual({ kind: 'fight', branch: 'gremlin-nest', enemy: 'gremlin' });
  });
  test('opens the second act with the bats, another fight and a camp', () => {
    for (const plan of later) {
      expect(plan[0]?.map(({ kind }) => kind)).toEqual(['fight', 'fight', 'camp']);
      expect(plan[0]?.[0]).toEqual({ kind: 'fight', branch: 'bat-cave', enemy: 'bats' });
    }
  });
  test('opens the third act with the Magpie, another fight and a camp', () => {
    for (const plan of last) {
      expect(plan[0]?.map(({ kind }) => kind)).toEqual(['fight', 'fight', 'camp']);
      expect(plan[0]?.[0]).toEqual({ kind: 'fight', branch: 'magpie-tree', enemy: 'magpie' });
    }
  });
  test('never uses a branch name twice, even across acts, or one enemy twice at a fork', () => {
    plans.forEach((plan, i) => {
      const forks = [...plan, ...(later[i] ?? []), ...(last[i] ?? [])];
      const names = forks.flat().map((room) => room.branch);
      expect(new Set(names).size).toBe(names.length);
      for (const fork of forks) {
        const enemies = fork.flatMap((room) => ('enemy' in room ? [room.enemy] : []));
        expect(new Set(enemies).size).toBe(enemies.length);
      }
    });
    const again = plansOf(second, ['bat-cave', 'mossy-camp']).flatMap((plan) => plan.flat().map(({ branch }) => branch));
    expect(again).not.toContain('bat-cave');
    expect(again).not.toContain('mossy-camp');
  });
  test('stays the same whatever happens in the rooms before it', () => {
    const ahead = (learned: readonly string[]): unknown => {
      const player = Player.in(boss, { mode: 'guided', start: { ...VETERAN, learned } });
      for (let i = 0; i < 300 && player.state.act === 0; i += 1) player.type(hintFor(player.state)?.command ?? 'end');
      return player.state.act === 1 ? player.state.plan : null;
    };
    expect(ahead([])).toEqual(ahead(VETERAN.learned));
    expect(ahead([])).not.toBeNull();
  });
  test('depends on the seed alone', () => {
    const one = new Player('SEED', 'guided');
    const two = new Player('SEED', 'hard', VETERAN);
    expect(one.state.plan).toEqual(two.state.plan);
    expect(new Player('OTHER').state.plan).not.toEqual(one.state.plan);
  });
});

describe('rewards', () => {
  const won = (): Player => {
    const player = Player.in(fightWith('gremlin'), { mode: 'guided' });
    while (player.state.phase.kind === 'fight') player.type(hintFor(player.state)?.command ?? 'end');
    return player;
  };
  test('three untracked files lie on the map, and git add takes one', () => {
    const player = won();
    expect(player.s.offers).toHaveLength(3);
    const [first, second] = player.s.offers;
    player.type('git add .');
    expect(whys(player.events)).toEqual(['one-only']);
    player.type(`git add ${second?.path ?? ''}`);
    expect(player.events).toContainEqual({ type: 'took', path: second?.path, line: second?.line });
    const deck = [...(player.state.map.commits.get(player.state.map.branches.get('main') ?? '')?.tree.keys() ?? [])];
    expect(deck).toContain(second?.path);
    expect(deck).not.toContain(first?.path);
    expect(starsOf(player.state.map)).toEqual({ total: 1, pushed: 0 });
    expect(player.state.phase.kind).toBe('fork');
  });
  test('can be skipped, and the room still counts', () => {
    const player = won().type('skip');
    expect(player.state.cleared).toBe(1);
    expect(player.state.map.workingTree.size).toBe(CONTENT.deck.length + 1);
  });
  test('cannot be left behind by walking off', () => {
    expect(whys(won().type('git switch main').events)).toEqual(['stay-here']);
  });
  test('a drafted file is untracked the first time it turns up, so commit -am misses it', () => {
    const path = 'fire/coal';
    const taken = won();
    expect(taken.type(`git add ${taken.s.offers[0]?.path ?? ''}`).state.fresh).toHaveLength(1);
    const player = Player.before(fightWith('imp'), { mode: 'guided', files: [{ path, line: 'burn 5' }] });
    player.state = { ...player.state, fresh: [path] };
    player.type('git switch here');
    while (!player.s.files.some((file) => file.path === path)) player.type('git add . && git commit -m x').type('end');
    expect(player.s.files.find((file) => file.path === path)?.state).toBe('untracked');
    expect(player.state.fresh).toEqual([]);
    player.type('git commit -am "missed one"');
    expect(player.s.files.map((file) => file.path)).toEqual([path]);
  });
});

describe('camps', () => {
  test('git push banks the stars, and comes before anything else', () => {
    const player = Player.in(camp, { mode: 'guided' });
    expect(whys(player.type('rest').events)).toEqual(['push-first']);
    player.type('git push');
    expect(player.events).toContainEqual({ type: 'banked', stars: 0 });
    expect(whys(player.type('git push').events)).toEqual([]);
  });
  test('resting heals 30% and never past full', () => {
    const player = Player.in(camp, { mode: 'standard' }).type('git push');
    player.state = { ...player.state, hp: 10 };
    expect(player.type('rest').state.hp).toBe(22);
    const healthy = Player.in(camp).type('git push').type('rest');
    expect(healthy.state.hp).toBe(40);
    expect(healthy.state.cleared).toBe(1);
  });
  test('edit adds 2 to a file, and git rm takes one out of the deck', () => {
    const edited = Player.in(camp).type('git push').type('edit fire/ember');
    expect(edited.events).toContainEqual({ type: 'sharpened', path: 'fire/ember', line: 'burn 6' });
    const removed = Player.in(camp).type('git push').type('git rm guard/oak');
    expect(removed.events).toContainEqual({ type: 'dropped-file', path: 'guard/oak' });
    expect([...removed.state.map.workingTree.keys()]).not.toContain('guard/oak');
    expect(whys(Player.in(camp).type('git push').type('git rm guard/oak guard/wall').events)).toEqual(['one-only']);
    expect(whys(Player.in(camp).type('git push').type('edit nothing').events)).toEqual(['not-in-deck']);
  });
  test('there is no connection anywhere else', () => {
    const player = Player.before(camp, { files: [{ path: 'fire/coal', line: 'burn 5' }] });
    expect(whys(player.type('git push').events)).toEqual(['no-connection']);
    expect(whys(player.type('rest').events)).toEqual(['only-at-camp']);
  });
});

describe('relics', () => {
  test('a chest holds one, and git add picks it up', () => {
    const player = Player.in(chest);
    expect(player.s.offers).toHaveLength(1);
    player.type('git add .');
    expect(relicsOf(player.state.map)).toHaveLength(1);
    expect(starsOf(player.state.map).total).toBe(1);
  });
  test('banked stars put a later one beside a starting one, and only one can be taken', () => {
    const player = Player.in(chest, { start: { ...VETERAN, stars: 40 } });
    const stars = player.s.offers.map(({ path }) => CONTENT.relics[path.slice('relics/'.length)]?.stars ?? -1);
    expect(stars).toEqual([0, expect.toSatisfy((needed: number) => needed > 0)]);
    expect(whys(player.type('git add .').events)).toEqual(['one-only']);
    player.type(`git add ${player.s.offers[1]?.path ?? ''}`);
    expect(relicsOf(player.state.map)).toHaveLength(1);
  });
  test('.gitignore keeps bugs out of git add', () => {
    const player = Player.in(fightWith('gremlin'), { relics: ['gitignore'] }).type('end');
    expect(player.all).toContainEqual(expect.objectContaining({ type: 'dropped', path: 'typo.bug', ignored: true }));
    player.type('git add . && git commit -m all');
    expect(player.s.bugs).toHaveLength(0);
  });
  test('the pre-commit hook stops the first bug only, and undo replays it', () => {
    const player = Player.in(fightWith('gremlin'), { relics: ['hook'], mode: 'guided' }).type('end').type('git add .');
    player.type('git commit -m oops');
    expect(player.events).toEqual([expect.objectContaining({ type: 'hooked', paths: ['typo.bug'] })]);
    expect(player.fight.focus).toBe(2);
    player.type('git commit -m oops');
    expect(player.s.bugs).toHaveLength(1);
    player.undo();
    expect(player.s.bugs).toHaveLength(0);
    expect(player.fight.rules.hook).toBe(false);
  });
  test('Worktree draws one more, and LFS holds twelve', () => {
    expect(Player.in(fightWith('gremlin'), { relics: ['worktree'] }).s.files).toHaveLength(5);
    const player = Player.in(fightWith('gremlin'), { relics: ['lfs'] }).type('end').type('end');
    expect(player.s.files.length).toBeGreaterThan(8);
  });
  test('signed commits of one file ignore armour', () => {
    const damage = (relics: readonly string[]): number => {
      const player = Player.in(boss, { relics, seed: 'ARMOUR' });
      const fire = player.s.files.find((file) => file.burn > 4);
      player.type(`git add ${fire?.path ?? ''} && git commit -m one`);
      return player.events.reduce((sum, event) => sum + (event.type === 'hit' ? event.damage : 0), 0);
    };
    expect(damage(['signed']) - damage([])).toBe(4);
  });
  test('the CI runner adds block to commits without bugs', () => {
    const player = Player.in(fightWith('gremlin'), { relics: ['ci'] });
    const fire = player.s.files.find((file) => file.burn > 0);
    player.type(`git add ${fire?.path ?? ''} && git commit -m one`);
    expect(player.fight.block).toBe(2);
  });
  test('Blame shows two moves', () => {
    expect(Player.in(boss, { relics: ['blame'] }).s.enemies[0]).toMatchObject({ next: { kind: 'strike' }, then: { command: 'git restore .' } });
    expect(Player.in(boss).s.enemies[0]?.then).toBeNull();
  });
  test('the reflog charm rewinds a death once', () => {
    const player = Player.in(boss, { relics: ['charm'] });
    const start = player.fight;
    while (!player.all.some((event) => event.type === 'rewound')) player.type('end');
    expect(player.fight).toEqual(start);
    expect(player.state.hp).toBe(40);
    while (player.state.phase.kind === 'fight') player.type('end');
    expect(player.state.phase.kind).toBe('dead');
  });
});

describe('elites', () => {
  const elite: Room = { kind: 'elite', branch: 'storm-tower', enemy: 'imp', extra: { kind: 'drop', name: 'typo.bug', line: 'hurt 3' } };
  test('have half again as much HP, one more move, and drop a relic', () => {
    const player = Player.in(elite, { mode: 'guided' });
    expect(player.s.enemies[0]).toMatchObject({ maxHp: 42, elite: true });
    expect(player.fight.enemies[0]?.moves).toHaveLength(4);
    while (player.state.phase.kind === 'fight') player.type(hintFor(player.state)?.command ?? 'end');
    expect(player.s.offers).toEqual([expect.objectContaining({ relic: expect.any(String) as string })]);
  });
});

describe('the Monolith', () => {
  test('its armour takes 4 off every commit', () => {
    const player = Player.in(boss, { seed: 'ARMOUR' });
    const fire = player.s.files.find((file) => file.burn > 4);
    player.type(`git add ${fire?.path ?? ''} && git commit -m one`);
    expect(fire).toBeDefined();
    expect(player.hp).toBe(78 - ((fire?.burn ?? 0) - 4));
  });
  test('git reset --hard takes staged files too, and commits survive it', () => {
    const player = Player.in(boss, { mode: 'guided' }).type('git add fire/ && git commit -m keep').type('end').type('end').type('end').type('git add .');
    const { hp } = player;
    expect(player.s.enemies[0]?.next).toEqual({ kind: 'git', command: 'git reset --hard', works: true, heals: 0 });
    player.type('end');
    const lost = player.events.find((event) => event.type === 'enemy-command');
    expect(lost?.type === 'enemy-command' && lost.lost.length).toBeGreaterThan(4);
    expect(player.hp).toBe(hp);
  });
  const beat = (player: Player, line: (player: Player) => string): Player => {
    for (let i = 0; i < 300 && player.state.phase.kind === 'fight'; i += 1) player.type(line(player));
    return player;
  };
  test('committing by folder before the reset beats it, banks the stars, gives 1 focus and opens Act 2', () => {
    const player = beat(Player.in(boss, { mode: 'guided' }), (p) => hintFor(p.state)?.command ?? 'end');
    expect(player.events).toContainEqual({ type: 'act', act: 1, focus: 3 });
    expect(player.state).toMatchObject({ act: 1, focus: 3, cleared: 0, phase: { kind: 'fork' } });
    expect(player.s.options.map(({ kind }) => kind)).toEqual(['fight', 'fight', 'camp']);
    expect(starsOf(player.state.map)).toEqual({ total: 3, pushed: 3 });
  });
  test('merging everything in from a side branch beats it too', () => {
    const files = [{ path: 'fire/meteor', line: 'burn 8' }, { path: 'fire/comet', line: 'burn 7' }, { path: 'guard/bastion', line: 'block 8' }];
    const player = Player.in(boss, { mode: 'guided', files }).type('git switch -c forge');
    const has = (p: Player, folder: string): boolean => p.s.files.some((file) => file.folder === folder && file.state !== 'staged');
    beat(player, (p) => {
      const striking = p.s.enemies[0]?.next.kind === 'strike';
      if (p.fight.focus === 2 && striking && has(p, 'guard')) return 'git add guard/ && git commit -m wall';
      if (p.fight.focus === 2 && has(p, 'fire')) return 'git add fire/ && git commit -m forge';
      if (p.fight.focus > 0 && !p.s.files.some((file) => file.state === 'staged')) return 'git switch main && git merge forge && git switch forge && end';
      return 'end';
    });
    expect(player.state.act).toBe(1);
  });
});

describe('lessons', () => {
  test('sit in front of the enemy that needs them, once', () => {
    const start = { ...VETERAN, learned: ['folder'] };
    const player = Player.in(fightWith('gremlin'), { start });
    expect(player.s.puzzle?.id).toBe('clean');
    player.type('git clean -f');
    expect(player.state.learned).toEqual(['folder', 'clean']);
    expect(player.state.phase.kind).toBe('fight');
  });
  test('practice plays only the lessons for one enemy', () => {
    const player = new Player('P', 'guided', { ...VETERAN, practice: 'monolith' });
    const seen: string[] = [];
    for (let i = 0; i < 10 && player.s.puzzle; i += 1) {
      seen.push(player.s.puzzle.id);
      player.type(player.s.puzzle.hint?.command ?? 'undo');
    }
    expect(seen).toEqual(['folder', 'unstage']);
    expect(player.state.phase.kind).toBe('practised');
  });
  test('any mess can be undone, as often as it takes, in every mode', () => {
    const player = Player.in(fightWith('gremlin'), { mode: 'hard', start: { ...VETERAN, learned: [] } });
    const before = player.s;
    player.type('git add .').type('git commit -m oops').type('git switch -c away').type('undo').type('undo').type('undo');
    expect(player.s).toEqual(before);
  });
});

describe('content', () => {
  test('following the hints solves every puzzle on 500 seeds, and no puzzle starts solved', () => {
    for (const { id } of Object.values(CONTENT.puzzles)) {
      for (let roll = 0; roll < 500; roll += 1) {
        const puzzle = startPuzzle(CONTENT, id, roll * 104729);
        expect(isSolved(CONTENT, puzzle), id).toBe(false);
        expect(isSolved(CONTENT, { ...puzzle, repo: goalRepo(CONTENT, id, puzzle.roll), hidden: [] }), `${id} ${roll}`).toBe(true);
      }
    }
  });
  test('puzzles accept other routes to the same goal', () => {
    const incident = (puzzle: string): Player => Player.in({ kind: 'incident', branch: 'x', puzzle });
    const secret = incident('secret');
    const fire = secret.s.files.find((file) => file.burn > 0)?.path ?? '';
    expect(secret.type(`git reset && git add ${fire} && git commit -m safe`).state.phase.kind).toBe('reward');
    const release = incident('release');
    const { repo } = startPuzzle(CONTENT, 'release', release.state.phase.kind === 'puzzle' ? release.state.phase.puzzle.roll : 0);
    const bad = [...repo.commits.values()][1];
    const path = [...(bad?.tree ?? [])].find(([, file]) => file.line.startsWith('hurt'))?.[0] ?? '';
    expect(release.type(`git checkout HEAD~${repo.commits.size - 1} -- ${path} && git commit -m back`).state.phase.kind).toBe('reward');
  });
  test('erasing history does not count as fixing the release', () => {
    const player = Player.in({ kind: 'incident', branch: 'x', puzzle: 'release' }).type('git reset --hard HEAD~2');
    expect(player.state.phase.kind).toBe('puzzle');
    expect(hintFor(player.state)?.command).toBe('undo');
  });
  test('every hint and goal is short enough for the Duck and the panel', () => {
    const words = (text: string): number => text.split(/\s+/).length;
    for (const { id } of Object.values(CONTENT.puzzles)) {
      for (const hint of planOf(CONTENT, { id, roll: 1 }).hints) expect(words(hint.say), hint.say).toBeLessThanOrEqual(15);
      expect(hintOf(CONTENT, startPuzzle(CONTENT, id, 1))).not.toBeNull();
    }
    expect(DUCK_RULES.length).toBe(new Set(DUCK_RULES.map(({ id }) => id)).size);
  });
  test('ships 20 files to draft, with numbers from 3 to 8, and most of them from the start', () => {
    expect(CONTENT.drafts).toHaveLength(20);
    for (const { line } of CONTENT.drafts) for (const number of line.match(/\d+/g) ?? []) expect(Number(number)).toBeGreaterThanOrEqual(3);
    for (const { line } of CONTENT.drafts) for (const number of line.match(/\d+/g) ?? []) expect(Number(number)).toBeLessThanOrEqual(8);
    expect(CONTENT.drafts.filter(({ stars }) => stars === 0).length).toBeGreaterThanOrEqual(10);
  });
});

describe('deck styles', () => {
  const planner = TRIALS.find(({ mode, name }) => mode === 'standard' && name.startsWith('Reads'));
  const only = (keep: (path: string) => boolean): Content['drafts'] => CONTENT.drafts.filter(({ path }) => keep(path));
  test.each([['fire', 'a few huge commits'], ['guard', 'outlasting the boss'], ['ice', 'softening every strike']])('a deck that drafts only %s can beat Act 1: %s', (folder) => {
    if (!planner) throw new Error('No planner bot');
    const all = CONTENT.drafts;
    const content = CONTENT as { drafts: Content['drafts'] };
    content.drafts = only((path) => path.startsWith(`${folder}/`));
    try {
      const wins = Array.from({ length: 60 }, (_, i) => play(planner, `STYLE-${i}`)).filter((run) => run.acts > 0).length;
      expect(wins / 60).toBeGreaterThan(0.75);
    } finally {
      content.drafts = all;
    }
  });
});

test('nothing typed at any point of a run can break it', async () => {
  const lines = ['git add .', 'git push', 'rest', 'skip', 'edit fire/ember', 'git rm guard/oak', 'end', 'undo', 'git commit -m x', 'git switch main', 'git reset --hard', 'git clean -f', 'git switch -'];
  await fc.assert(
    fc.property(fc.string({ minLength: 1, maxLength: 5 }), fc.array(fc.oneof({ weight: 3, arbitrary: fc.constant('duck') }, { weight: 2, arbitrary: fc.constantFrom(...lines) }), { maxLength: 60 }), (seed, script) => {
      const player = new Player(seed, 'guided', VETERAN);
      for (const line of script) player.type(line === 'duck' ? (hintFor(player.state)?.command ?? 'end') : line);
      const over = player.state.phase.kind === 'dead' || player.state.phase.kind === 'cleared';
      if (!over) expect(hintFor(player.state)).not.toBeNull();
      expect(dispatch(CONTENT, player.state, { type: 'line', text: 'git status' }).state.hp).toBe(player.state.hp);
    }),
    { numRuns: 150 },
  );
});
