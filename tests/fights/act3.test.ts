import { describe, expect, test } from 'vitest';
import { hintFor } from '../../src/app/duck';
import type { GameEvent, Room } from '../../src/game/index';
import { Player, act3, commitByFolder, fightWith, king, pausedRebase, playUntilOver, tagged } from './helpers';
import type { Setup } from './helpers';

const camp: Room = { kind: 'camp', branch: 'harbour-camp' };
const SEEDS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
const ALL = ['guard', 'fire', 'ice'];
const whys = (events: readonly GameEvent[]): readonly string[] => events.flatMap((event) => (event.type === 'refused' ? [event.why] : []));
const fighting = (p: Player): boolean => p.state.phase.kind === 'fight';
const waits = (p: Player): number => p.s.enemies[0]?.waiting?.damage ?? 0;

/** Plays one way of winning on several seeds. */
function wins(enemy: string, turn: (p: Player) => void, setup: Setup = {}): readonly Player[] {
  return SEEDS.map((seed) => {
    const player = playUntilOver(Player.in(enemy === 'king' ? king : fightWith(enemy), { mode: 'guided', act: 2, seed, ...setup }), turn);
    expect(['reward', 'release'], `${enemy} on seed ${seed}`).toContain(player.state.phase.kind);
    return player;
  });
}

/** Loose files would be in the way of a switch, a merge or a rebase, so they wait in the stash. */
function withoutLooseWork(p: Player, act: () => void): void {
  const loose = p.s.files.length > 0;
  if (loose) p.type('git add . && git stash');
  act();
  if (loose && fighting(p) && p.s.stashes > 0) p.type('git stash pop');
}

describe('the Magpie', () => {
  test('cherry-picking the good commit out of the nest wins, and brings no bugs', () => {
    const [player] = wins('magpie', (p) => {
      if (p.fight.turn === 1) withoutLooseWork(p, () => p.type('git cherry-pick nest~1'));
      commitByFolder(p, ALL);
    });
    expect(player?.all).toContainEqual(expect.objectContaining({ type: 'hit', damage: 20 }));
  });
  test('merging the whole nest and removing the bugs wins too', () => {
    wins('magpie', (p) => {
      if (p.fight.turn === 1) withoutLooseWork(p, () => p.type('git merge nest && git rm shiny.bug button.bug && git commit -m clean'));
      expect(p.s.bugs).toEqual([]);
      commitByFolder(p, ALL);
    });
  });
  test('the bugs of a merged nest hurt every turn', () => {
    const player = act3('magpie', { mode: 'guided' }).type('git add . && git stash').type('git merge nest');
    expect(player.s.bugs.map(({ hurt }) => hurt)).toEqual([4, 4]);
    expect(player.s.enemies[0]?.hp).toBe(65);
  });
  test('stolen fire burns once, however it gets there', () => {
    const player = act3('magpie').type('git add . && git stash').type('git cherry-pick nest~1');
    expect(player.hp).toBe(65);
    player.type('git merge nest');
    expect(player.hp).toBe(65);
    player.type('git reset --hard HEAD~1').type('git commit --amend -m mine');
    expect(player.hp).toBe(65);
  });
});

describe('the Tide Caller', () => {
  test('pulling what the teammate pushed wins', () => {
    const [player] = wins('tide', (p) => {
      if (p.s.news > 0 || waits(p) > 0) withoutLooseWork(p, () => p.type('git pull'));
      commitByFolder(p, ALL);
    });
    expect(player?.all.some((event) => event.type === 'pushed')).toBe(true);
  });
  test('fetching every turn and merging it all once wins too', () => {
    wins('tide', (p) => {
      p.type('git fetch');
      if (p.fight.turn % 4 === 0) withoutLooseWork(p, () => p.type('git merge origin/main'));
      commitByFolder(p, ALL);
    });
  });
  test('so does putting your own commits on top of theirs', () => {
    wins('tide', (p) => {
      if (p.fight.turn > 1) withoutLooseWork(p, () => p.type('git pull --rebase'));
      commitByFolder(p, ALL);
    });
  });
  test('a rebase never lets a commit count twice', () => {
    const player = act3('tide').type('git add fire/ && git commit -m one').type('end');
    const before = player.hp;
    player.type('git add . && git stash').type('git pull --rebase');
    expect(player.hp).toBe(before - 15);
  });
  test('news is only a number until it is fetched', () => {
    const player = act3('tide').type('end');
    expect(player.s).toMatchObject({ news: 1 });
    expect(waits(player)).toBe(0);
    player.type('git fetch');
    expect(player.s.news).toBe(0);
    expect(player.fight.focus).toBe(3);
    expect(waits(player)).toBe(15);
  });
});

describe('the Spaghetti Beast', () => {
  const ready = (p: Player): boolean => (p.s.enemies[0]?.waiting?.rebased ?? 0) >= p.hp;
  test('rebasing first, then merging in a straight line, wins without a knot', () => {
    const [player] = wins('spaghetti', (p) => {
      if (ready(p) && p.fight.focus >= 2) withoutLooseWork(p, () => p.type('git rebase main').type('git switch main && git merge feature').type('git switch feature'));
      else commitByFolder(p, ALL);
    });
    expect(player?.all.some((event) => event.type === 'armour')).toBe(false);
  });
  test('one merge commit wins too, when enough waits behind it', () => {
    wins('spaghetti', (p) => {
      if (waits(p) >= p.hp) withoutLooseWork(p, () => p.type('git switch main && git merge feature'));
      else commitByFolder(p, ['fire', 'guard', 'ice']);
    });
  });
  test('main takes nothing directly', () => {
    const player = act3('spaghetti').type('git switch main').type('git add fire/ && git commit -m direct');
    expect(whys(player.events)).toEqual(['protected']);
  });
  test('each merge commit ties a knot of 8 armour, and rewinding it unties the knot', () => {
    const player = act3('spaghetti', { mode: 'guided' }).type('git add . && git commit -m work').type('end').type('git add . && git stash');
    player.type('git switch main').type('git merge feature');
    expect(player.s.enemies[0]?.armour).toBe(8);
    player.type('git reset --hard HEAD~1');
    expect(player.s.enemies[0]).toMatchObject({ armour: 0, hp: 70 });
  });
});

describe('the Branch Reaper', () => {
  test('the reflog brings the deleted storm back', () => {
    const [player] = wins('pruner', (p) => {
      const lost = p.s.enemies[0]?.lost;
      if (lost) withoutLooseWork(p, () => p.type('git reflog').type(`git merge ${lost.commit.slice(0, 7)}`));
      commitByFolder(p, ALL);
    });
    expect(player?.all).toContainEqual(expect.objectContaining({ type: 'enemy-command', line: 'git branch -D storm', ok: true }));
  });
  test('merging the storm before he reaches it wins too', () => {
    wins('pruner', (p) => {
      if (p.fight.turn === 1) withoutLooseWork(p, () => p.type('git merge storm'));
      commitByFolder(p, ALL);
    });
  });
  test('a second branch keeps the commits when he deletes the first', () => {
    const player = act3('pruner').type('git branch keep storm').type('end');
    expect(player.s.branches).toEqual(expect.arrayContaining(['keep', 'main']));
    expect(player.s.branches).not.toContain('storm');
    expect(player.s.enemies[0]).toMatchObject({ lost: null, waiting: { from: 'keep', damage: 42 } });
  });
  test('git refuses to delete the branch someone stands on', () => {
    const player = act3('pruner').type('git add . && git stash').type('git switch storm');
    expect(player.s.enemies[0]?.next).toMatchObject({ kind: 'git', works: false });
    player.type('end');
    expect(player.s.branches).toContain('storm');
  });
});

describe('the Headless King', () => {
  const steady = (p: Player): void => {
    if (p.s.branch === null) withoutLooseWork(p, () => p.type('git switch main'));
    const lost = p.s.enemies[0]?.lost;
    if (lost && lost.damage >= 15) withoutLooseWork(p, () => p.type(`git merge ${lost.commit.slice(0, 7)}`));
    commitByFolder(p, forNow(p));
  };
  /** Block only helps on a turn that ends with a strike. */
  const forNow = (p: Player): readonly string[] => (p.s.incoming > 0 ? ALL : ['fire']);
  const strong = [
    { path: 'fire/meteor', line: 'burn 8' }, { path: 'fire/comet', line: 'burn 7' }, { path: 'fire/lava', line: 'burn 7' }, { path: 'fire/beacon', line: 'burn 8' },
    { path: 'guard/bastion', line: 'block 8' }, { path: 'guard/tower', line: 'block 8' }, { path: 'guard/moat', line: 'block 7' },
  ];
  const act3Deck: Setup = { files: strong, relics: ['worktree'] };
  test('going back to main and merging what he rewound wins', () => {
    wins('king', steady, act3Deck);
  });
  test('following the Duck wins', () => {
    for (const seed of SEEDS) {
      const player = Player.in(king, { mode: 'guided', act: 2, seed, files: strong });
      for (let i = 0; i < 400 && fighting(player); i += 1) player.type(hintFor(player.state)?.command ?? 'end');
      expect(player.state.phase.kind, seed).toBe('release');
    }
  });
  test('standing on a decoy branch whenever he types keeps main out of his reach, and wins too', () => {
    const [player] = wins('king', (p) => {
      if (p.s.branch !== 'main') withoutLooseWork(p, () => p.type('git switch main'));
      commitByFolder(p, forNow(p));
      if (fighting(p) && p.s.enemies[0]?.next.kind === 'git') p.type(`git switch -c decoy-${p.fight.turn}`);
    }, act3Deck);
    expect(player?.all.some((event) => event.type === 'healed')).toBe(false);
  });
  test('commits made on no branch miss him until a branch gets them', () => {
    const player = Player.in(king, { mode: 'guided', act: 2 }).type('end');
    expect(player.s.branch).toBeNull();
    player.type('git add . && git commit -m adrift');
    expect(player.hp).toBe(200);
    expect(waits(player)).toBeGreaterThan(0);
    const id = player.s.enemies[0]?.waiting?.damage ?? 0;
    player.type('git branch raft').type('git switch main').type('git merge raft');
    expect(player.hp).toBe(200 - id);
  });
  test('his moves change below 100 and below 45, after the one he announced', () => {
    const seen = new Map<number, number>();
    for (const player of wins('king', (p) => {
      const [enemy] = p.s.enemies;
      if (enemy && !seen.has(enemy.phase)) seen.set(enemy.phase, enemy.hp);
      steady(p);
    }, act3Deck)) {
      expect(player.all.filter((event) => event.type === 'phase').length).toBeGreaterThan(0);
    }
    expect(seen.get(1)).toBe(200);
    expect(seen.get(2)).toBeLessThan(100);
    expect(seen.get(3)).toBeLessThan(45);
  });
  test('a rewind heals him by what the commits did, and git reflog still knows them', () => {
    const player = Player.in(king, { mode: 'guided', act: 2, files: strong });
    playUntilOver(player, (p) => {
      if (p.all.some((event) => event.type === 'healed')) return;
      steady(p);
    });
    expect(player.all.some((event) => event.type === 'healed')).toBe(true);
  });
});

describe('a rebase that stops at a conflict', () => {
  test('can be called off, which changes nothing', () => {
    const player = pausedRebase();
    const { hp } = player;
    player.type('git rebase --abort');
    expect(player.s).toMatchObject({ paused: null, branch: 'side' });
    expect(player.hp).toBe(hp);
  });
  test('goes on once the conflict is settled, and the Duck knows how', () => {
    const player = pausedRebase();
    for (let i = 0; i < 20 && player.s.paused === 'rebase'; i += 1) player.type(hintFor(player.state)?.command ?? 'end');
    expect(player.s.paused).toBeNull();
  });
});

describe('the camps by the sea', () => {
  const at = (setup: Setup = {}): Player => Player.in(camp, { act: 2, ...setup });
  test('someone else pushed first, so a push is refused until their work is pulled', () => {
    const player = at();
    const deck = player.s.camp?.deck.length ?? 0;
    expect(player.s.camp).toMatchObject({ behind: true, pushed: false });
    player.type('git push');
    expect(player.events).toContainEqual(expect.objectContaining({ ok: false, problem: expect.objectContaining({ kind: 'push-rejected' }) as unknown }));
    player.type('git pull');
    expect(player.events.some((event) => event.type === 'took')).toBe(true);
    expect(player.s.camp).toMatchObject({ behind: false, pushed: false });
    expect(player.s.camp?.deck).toHaveLength(deck + 1);
    player.type('git push');
    expect(player.s.camp?.pushed).toBe(true);
  });
  test('fetch and merge do the same as pull', () => {
    const player = at().type('git fetch').type('git merge origin/main').type('git push');
    expect(player.s.camp).toMatchObject({ behind: false, pushed: true });
  });
  test('main can only move by bringing that in', () => {
    const player = at().type('git reset --hard HEAD~1');
    expect(whys(player.events)).toEqual(['pull-only']);
  });
  test('it happens once', () => {
    const player = at().type('git pull && git push').type('rest').type('git switch harbour-camp');
    expect(player.s.camp?.behind ?? false).toBe(false);
  });
});

describe('the end of a run', () => {
  test('beating the King waits for a tag, and any tag on that commit ends the run', () => {
    const player = tagged('');
    expect(player.state.phase.kind).toBe('release');
    expect(player.all).toContainEqual({ type: 'release' });
    player.type('git tag early HEAD~1');
    expect(player.state.phase.kind).toBe('release');
    player.type('git tag v1.0');
    expect(player.events).toContainEqual({ type: 'cleared' });
    expect(player.state.phase.kind).toBe('cleared');
  });
  test('nothing else moves on, and the Duck knows the way', () => {
    const player = tagged('');
    for (const line of ['git switch -c on', 'git commit --allow-empty -m x', 'rest', 'git rm fire/sun']) {
      player.type(line);
      expect(player.state.phase.kind, line).toBe('release');
    }
    expect(hintFor(player.state)?.command).toBe('git tag v1.0');
  });
});
