import { describe, expect, test } from 'vitest';
import type { GameEvent, Room } from '../../src/game/index';
import { Player, act2, commitByFolder, fightWith, playUntilOver } from './helpers';
import type { Setup } from './helpers';

const hydra: Room = { kind: 'boss', branch: 'hydra-lake', enemy: 'hydra' };
const SEEDS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
const kinds = (events: readonly GameEvent[]): readonly string[] => events.map((event) => event.type);
const whys = (events: readonly GameEvent[]): readonly string[] => events.flatMap((event) => (event.type === 'refused' ? [event.why] : []));
const fighting = (p: Player): boolean => p.state.phase.kind === 'fight';
const branches = (p: Player): readonly string[] => p.s.enemies.filter(({ beaten }) => !beaten).map(({ branch }) => branch);

/** Plays one way of winning on several seeds. Hydra ends the act, the others leave a reward. */
function wins(enemy: string, turn: (p: Player) => void, setup: Setup = {}): readonly Player[] {
  return SEEDS.map((seed) => {
    const room = enemy === 'hydra' ? hydra : fightWith(enemy);
    const player = playUntilOver(Player.in(room, { mode: 'guided', act: 1, seed, ...setup }), turn);
    expect(['reward', 'cleared', 'fork'], `${enemy} on seed ${seed}`).toContain(player.state.phase.kind);
    return player;
  });
}

/** Loose files would be in the way of a switch or a merge, so they wait in the stash. */
function withoutLooseWork(p: Player, act: () => void): void {
  const loose = p.s.files.length > 0;
  if (loose) p.type('git add . && git stash');
  act();
  if (loose && fighting(p) && p.s.stashes > 0) p.type('git stash pop');
}

describe('Echo Bats', () => {
  test('a commit only reaches the bat on its own branch', () => {
    const player = act2('bats').type('git add fire/ && git commit -m one');
    const [one, two, three] = player.s.enemies;
    expect(one?.hp).toBeLessThan(22);
    expect(two).toMatchObject({ hp: 22, waiting: { from: 'bat-1', damage: 22 - (one?.hp ?? 0) } });
    expect(three?.hp).toBe(22);
  });
  test('beating one bat, then merging its branch into the others wins', () => {
    const [player] = wins('bats', (p) => {
      commitByFolder(p, ['fire', 'guard'], branches(p).includes('bat-1') ? 0 : 3);
      if (branches(p).includes('bat-1')) return;
      withoutLooseWork(p, () => {
        for (const branch of branches(p)) if (fighting(p) && p.fight.focus > 0) p.type(`git switch ${branch} && git merge bat-1`);
      });
    });
    expect(player?.all.filter((event) => event.type === 'beaten')).toHaveLength(3);
  });
  test('beating each bat with commits of its own wins too', () => {
    wins('bats', (p) => {
      commitByFolder(p, ['fire', 'guard']);
      if (fighting(p) && p.s.files.length > 0) p.type('git add . && git stash && git stash drop');
      const next = branches(p)[0];
      if (next !== undefined && !branches(p).includes(p.s.branch ?? '')) p.type(`git switch ${next}`);
    }, { files: [{ path: 'guard/bastion', line: 'block 8' }, { path: 'fire/meteor', line: 'burn 8' }] });
  });
});

describe('Reset Reaper', () => {
  const resetNext = (p: Player): boolean => p.s.enemies[0]?.next.kind === 'git';
  test('the stash survives its reset, and nothing else does', () => {
    const player = act2('reaper').type('end').type('git add fire/ && git stash').type('git add .');
    expect(player.s.stashes).toBe(1);
    const staged = player.s.files.length;
    player.type('end');
    expect(player.events).toContainEqual(expect.objectContaining({ type: 'enemy-command', line: 'git reset --hard', ok: true }));
    expect(staged).toBe(0); // git stash took the unstaged files along
    player.type('git stash pop');
    expect(player.s.stashes).toBe(0);
    expect(player.s.files.length).toBeGreaterThan(4);
  });
  test('stashing before the reset and popping after it wins', () => {
    const [player] = wins('reaper', (p) => {
      if (p.s.stashes > 0) p.type('git stash pop');
      if (resetNext(p)) p.type('git add . && git stash');
      else commitByFolder(p, ['fire', 'guard']);
    });
    expect(player?.all.some((event) => event.type === 'enemy-command' && event.lost.length > 0)).toBe(false);
  });
  test('leaving nothing uncommitted wins too', () => {
    const [player] = wins('reaper', (p) => commitByFolder(p, ['guard', 'fire', 'ice']));
    expect(player?.all.some((event) => event.type === 'enemy-command' && event.lost.length > 0)).toBe(false);
  });
  test('files in the stash are not drawn again', () => {
    const player = act2('reaper');
    const mine = player.s.files.map(({ path }) => path);
    player.type('git stash').type('end').type('end');
    expect(player.s.files.filter(({ path }) => mine.includes(path))).toEqual([]);
  });
});

describe('Saboteur', () => {
  const bugId = (p: Player): string => {
    p.type('git log');
    const [event] = p.events;
    const lines = event?.type === 'command' ? event.output.join('\n').split(/^commit /m) : [];
    return lines.find((entry) => entry.includes('tiny cleanup') && !entry.includes('Revert'))?.slice(0, 7) ?? '';
  };
  test('it commits a bug to your branch and leaves staged files staged', () => {
    const player = act2('saboteur').type('end').type('git add fire/');
    const staged = player.s.files.filter(({ state }) => state === 'staged').map(({ path }) => path);
    player.type('end');
    expect(player.events).toContainEqual(expect.objectContaining({ type: 'enemy-commit', branch: 'main', path: 'oops.bug', ok: true }));
    expect(player.s.bugs).toEqual([expect.objectContaining({ path: 'oops.bug', hurt: 4, isHead: true })]);
    expect(staged.length).toBeGreaterThan(0);
    expect(player.s.files.filter(({ state }) => state === 'staged').map(({ path }) => path)).toEqual(expect.arrayContaining(staged));
  });
  test('finding its commit in the log and reverting it wins', () => {
    const players = wins('saboteur', (p) => {
      if (p.s.bugs.length > 0) withoutLooseWork(p, () => p.type(`git revert ${bugId(p)}`));
      commitByFolder(p, ['fire', 'guard']);
    });
    expect(players.some((p) => p.all.some((event) => event.type === 'command' && event.line.startsWith('git revert') && event.ok))).toBe(true);
    expect(players.flatMap((p) => kinds(p.all))).not.toContain('bug-pain');
  });
  test('standing on another branch while it works wins too', () => {
    const players = wins('saboteur', (p) => {
      commitByFolder(p, ['fire', 'guard', 'ice']);
      if (!fighting(p) || p.s.enemies[0]?.next.kind !== 'sabotage') return;
      p.type('git add . && git stash').type('git branch -D decoy').type('git switch -c decoy').type('end').type('git switch main').type('git stash pop');
      commitByFolder(p, ['fire', 'guard']);
    });
    expect(players.flatMap((p) => kinds(p.all))).not.toContain('bug-pain');
  });
  test('it cannot commit in the middle of a merge', () => {
    const player = act2('saboteur', { seed: 'MERGING' });
    const path = player.s.files[0]?.path ?? '';
    player.type(`git add ${path} && git commit -m mine`).type('git stash').type('git switch -c other HEAD~1');
    player.type('git rm guard/oak && git commit -m theirs').type('end');
    player.type('git stash').type(`git rm ${path} && git commit -m gone`).type('git merge main');
    expect(player.s.paused).toBe('merge');
    player.type('end');
    expect(player.events).toContainEqual(expect.objectContaining({ type: 'enemy-commit', ok: false }));
    expect(player.s.bugs).toEqual([]);
  });
  test('.gitignore keeps its bug out', () => {
    const player = act2('saboteur', { relics: ['gitignore'] }).type('end').type('end');
    expect(player.events).toContainEqual(expect.objectContaining({ type: 'enemy-commit', ok: false }));
    expect(player.s.bugs).toEqual([]);
  });
});

describe('Mirror Knight', () => {
  /** Keeps main's line everywhere, whichever side that is. */
  const settle = (p: Player, side: '--ours' | '--theirs'): void => {
    const paths = p.s.files.filter(({ sides }) => sides !== null).map(({ path }) => path);
    if (paths.length > 0) p.type(`git checkout ${side} ${paths.join(' ')} && git add ${paths.join(' ')} && git commit --no-edit`);
  };
  test('a commit made on `mirror` is refused, and merging main into it is not', () => {
    const player = act2('knight').type('git switch mirror').type('git add fire/ && git commit -m direct');
    expect(whys(player.events)).toEqual(['protected']);
    expect(player.fight.focus).toBe(3);
    player.type('git switch main && git commit -m proper').type('git stash').type('git switch mirror && git merge main');
    expect(player.hp).toBeLessThan(45);
  });
  test('it commits a cracked copy of your latest work, which conflicts with yours', () => {
    const player = act2('knight').type('git add fire/ && git commit -m work').type('end');
    const copy = player.events.find((event) => event.type === 'enemy-commit');
    expect(copy).toMatchObject({ branch: 'mirror', ok: true, says: 'hurt 4' });
    player.type('git add . && git stash').type('git switch mirror && git merge main');
    const [clash] = player.s.files;
    expect(clash).toMatchObject({ state: 'conflict', path: copy?.type === 'enemy-commit' ? copy.path : '', sides: { ours: 'hurt 4', here: 'mirror', there: 'main' } });
  });
  test('merging main into `mirror` and keeping your side wins', () => {
    const players = wins('knight', (p) => {
      commitByFolder(p, ['fire', 'guard']);
      const knight = p.s.enemies[0];
      if (!knight || (knight.waiting?.damage ?? 0) < knight.hp || p.fight.focus === 0) return;
      withoutLooseWork(p, () => {
        p.type('git switch mirror && git merge main');
        settle(p, '--theirs');
      });
    });
    expect(players.some((p) => kinds(p.all).includes('kept') || p.all.some((event) => event.type === 'command' && event.problem?.kind === 'conflict'))).toBe(true);
  });
  test('taking its commits into main first, then fast-forwarding `mirror`, wins too', () => {
    wins('knight', (p) => {
      const knight = p.s.enemies[0];
      if (!knight || (knight.waiting?.damage ?? 0) < knight.hp) return commitByFolder(p, ['fire', 'guard']);
      withoutLooseWork(p, () => {
        p.type('git merge mirror');
        settle(p, '--ours');
        p.type('git switch mirror && git merge main');
      });
    });
  });
  test('while you stand on `mirror` it cannot commit there', () => {
    const player = act2('knight').type('git add fire/ && git commit -m work').type('git add . && git stash && git switch mirror').type('end');
    expect(player.events).toContainEqual(expect.objectContaining({ type: 'enemy-commit', ok: false, output: [expect.stringContaining('already used by worktree') as string] }));
  });
  test('the line you keep becomes that file\'s base line, on the map as well', () => {
    const player = act2('knight', { mode: 'guided' }).type('git add fire/ && git commit -m work').type('end').type('git add . && git stash');
    player.type('git switch mirror && git merge main');
    const path = player.s.files.find(({ sides }) => sides !== null)?.path ?? '';
    player.type(`git checkout --theirs ${path} && git add ${path} && git commit --no-edit`);
    const line = player.fight.repo.commits.get(player.fight.repo.branches.get('mirror') ?? '')?.tree.get(path)?.line;
    expect(player.fight.deck.find((file) => file.path === path)?.line).toBe(line);
  });
  test('rerere settles a conflict it has seen before', () => {
    const player = act2('knight', { relics: ['rerere'], mode: 'guided' }).type('git add fire/ && git commit -m work').type('end').type('git add . && git stash');
    player.type('git switch mirror && git merge main');
    const path = player.s.files.find(({ sides }) => sides !== null)?.path ?? '';
    player.type(`git checkout --theirs ${path} && git add ${path} && git commit --no-edit`).type('git reset --hard HEAD~1').type('git merge main');
    expect(player.events[0]).toMatchObject({ type: 'command', problem: { kind: 'solved-before' } });
    expect(player.s.files.find((file) => file.path === path)?.line).not.toBe('hurt 4');
  });
});

describe('Merge Hydra', () => {
  const heads = ['head-1', 'head-2', 'head-3'];
  const ready = (p: Player): boolean => p.s.enemies.every((head) => (head.waiting?.damage ?? 0) >= head.hp);
  const mergeAll = (p: Player): void =>
    withoutLooseWork(p, () => {
      for (const head of heads) if (fighting(p)) p.type(`git switch ${head} && git merge main`);
    });
  test('preparing on main, then merging into all three heads in one turn, wins', () => {
    const [player] = wins('hydra', (p) => {
      if (ready(p)) mergeAll(p);
      else commitByFolder(p, ['guard', 'fire', 'ice']);
    });
    expect(player?.state).toMatchObject({ act: 2, focus: 3, cleared: 0, phase: { kind: 'fork' } });
    expect(player?.all.some((event) => event.type === 'regrown')).toBe(false);
  });
  test('wearing the heads down first and finishing them together later wins too', () => {
    wins('hydra', (p) => {
      const first = p.s.enemies.every((head) => head.hp === 40 && (head.waiting?.damage ?? 0) >= 15 && (head.waiting?.damage ?? 0) < 40);
      if ((first || ready(p)) && p.fight.focus === 3) mergeAll(p);
      else commitByFolder(p, ['guard', 'fire', 'ice']);
      if (fighting(p) && p.s.branch !== 'main') p.type('git add . && git stash').type('git switch main').type('git stash pop');
    });
  });
  test('a head that falls alone grows back with full HP, and stays hurt until then', () => {
    const player = act2('hydra', { mode: 'guided', files: [{ path: 'fire/meteor', line: 'burn 8' }] });
    playUntilOver(player, (p) => {
      if ((p.s.enemies[0]?.waiting?.damage ?? 0) < 40) commitByFolder(p, ['guard', 'fire']);
      else if (!p.all.some((event) => event.type === 'beaten')) {
        withoutLooseWork(p, () => p.type('git switch head-1 && git merge main'));
        expect(p.s.enemies[0]).toMatchObject({ beaten: true, hp: 0 });
        p.type('end');
        expect(p.events).toContainEqual({ type: 'regrown', enemy: 0 });
        expect(p.s.enemies[0]).toMatchObject({ beaten: false, hp: 40 });
      }
    });
    expect(player.all.some((event) => event.type === 'regrown')).toBe(true);
  });
});

describe('groups', () => {
  test('block is shared, so the strikes use it up one after another', () => {
    const player = act2('bats', { mode: 'standard' });
    expect(player.s.incoming).toBe(15);
    player.type('git add guard/ && git commit -m wall');
    const { block } = player.fight;
    expect(player.s.incoming).toBe(Math.max(0, 15 - block));
    const { hp } = player.state;
    player.type('end');
    expect(player.state.hp).toBe(hp - Math.max(0, 15 - block));
  });
  test('an elite group has more HP on every body, but one extra move', () => {
    const player = Player.in({ kind: 'elite', branch: 'bat-cathedral', enemy: 'bats', extra: { kind: 'strike', amount: 14 } }, { act: 1 });
    expect(player.s.enemies.map(({ maxHp }) => maxHp)).toEqual([33, 33, 33]);
    expect(player.fight.enemies.map(({ moves }) => moves.length)).toEqual([2, 1, 1]);
  });
});

describe('merging', () => {
  test('autostash puts loose files aside for a merge and brings them back', () => {
    const player = act2('bats', { relics: ['autostash'], mode: 'guided' }).type('git add fire/ && git commit -m one');
    if (player.s.files.length === 0) player.type('end');
    const loose = player.s.files.length;
    player.type('git switch bat-2').type('git merge bat-1');
    expect(loose).toBeGreaterThan(0);
    expect(player.s.files).toHaveLength(loose);
    expect(player.s.stashes).toBe(0);
  });
  test('the same commits never hit twice, whichever way they arrive', () => {
    const player = act2('bats', { mode: 'guided' }).type('git add fire/ && git commit -m one');
    const hurt = player.s.enemies[0]?.hp;
    player.type('git add . && git stash').type('git switch bat-2 && git merge --no-ff bat-1').type('git switch bat-1 && git merge bat-2');
    expect(player.s.enemies[0]?.hp).toBe(hurt);
    expect(player.s.enemies[1]?.hp).toBe(hurt);
  });
  test('taking a merge back heals', () => {
    const player = act2('bats', { mode: 'guided' }).type('git add fire/ && git commit -m one').type('git add . && git stash').type('git switch bat-2 && git merge bat-1');
    expect(player.s.enemies[1]?.hp).toBeLessThan(22);
    player.type('git reset --hard HEAD~1');
    expect(player.s.enemies[1]?.hp).toBe(22);
  });
});
