import { describe, expect, test } from 'vitest';
import type { GameEvent } from '../../src/game/index';
import { Player } from './helpers';

const kinds = (events: readonly GameEvent[]): readonly string[] => events.map((event) => event.type);
const has = (player: Player, folder: string): boolean => player.s.files.some((f) => f.folder === folder && !f.hidden && f.state !== 'staged');

/** Commits one folder at a time, until focus or files run out or the enemy falls. */
function commitByFolder(player: Player, order: readonly string[]): void {
  for (const folder of order) {
    if (player.state.phase.kind === 'fight' && player.fight.focus > 0 && has(player, folder)) {
      player.type(`git add ${folder}/ && git commit -m "${folder}"`);
    }
  }
}

function playUntilOver(player: Player, turn: (player: Player) => void): Player {
  for (let i = 0; i < 40 && player.state.phase.kind === 'fight'; i += 1) {
    turn(player);
    if (player.state.phase.kind === 'fight') player.type('end');
  }
  return player;
}

describe('Sleepy Slime', () => {
  test('two commands do 15 damage and win', () => {
    const player = new Player();
    expect(player.s.files.map((f) => f.line)).toEqual(['burn 4', 'burn 3', 'burn 3']);
    player.type('git add .');
    expect(player.s.forecast?.damage).toBe(15);
    player.type('git commit -m "take that"');
    expect(player.events).toContainEqual(expect.objectContaining({ type: 'hit', damage: 15 }));
    expect(player.state.phase.kind).toBe('fork');
    expect(player.s.options[0]?.branch).toBe('gremlin-nest');
  });
  test('one commit per file also wins', () => {
    const player = new Player().type('commit fire/ember -m a').type('commit -am b');
    expect(player.state.phase.kind).toBe('fork');
  });
});

describe('Typo Gremlin', () => {
  test('staging by folder and cleaning the bug wins', () => {
    const player = playUntilOver(Player.facing('gremlin'), (p) => {
      if (p.s.files.some((f) => f.hurt > 0)) p.type('git clean -f');
      commitByFolder(p, ['guard', 'fire']);
    });
    expect(player.state.phase.kind).toBe('reward');
    expect(kinds(player.all)).not.toContain('bug-pain');
  });
  test('committing the bug and reverting it wins too', () => {
    const player = Player.facing('gremlin').type('end');
    expect(player.s.files.find((f) => f.path === 'typo.bug')).toMatchObject({ state: 'untracked', hurt: 3 });
    player.type('git add typo.bug && git commit -m "oops"');
    expect(player.s.bugs).toHaveLength(1);
    player.type('git revert HEAD');
    expect(player.s.bugs).toHaveLength(0);
    const hp = player.state.hp;
    player.type('end');
    expect(player.events.some((e) => e.type === 'bug-pain')).toBe(false);
    expect(player.state.hp).toBeLessThan(hp); // the gremlin's own strike
  });
  test('commit -am skips the untracked bug', () => {
    const player = Player.facing('gremlin').type('end').type('git commit -am "no bugs here"');
    expect(player.s.bugs).toHaveLength(0);
    expect(player.s.files.map((f) => f.path)).toEqual(['typo.bug']);
  });
  test('a committed bug hurts every turn until it is gone', () => {
    const player = Player.facing('gremlin').type('end').type('git add . && git commit -m "everything"').type('end');
    expect(player.events).toContainEqual(expect.objectContaining({ type: 'bug-pain', amount: 3 }));
  });
});

describe('Gust Imp', () => {
  test('its restore undoes loose changes and leaves staged ones', () => {
    const player = Player.facing('imp').type('end');
    const [keep, ...rest] = player.s.files;
    player.type(`git add ${keep?.path ?? ''}`).type('end');
    const move = player.events.find((e) => e.type === 'enemy-command');
    expect(move).toMatchObject({ line: 'git restore .', ok: true, lost: rest.map((f) => f.path).sort() });
    expect(player.s.files.filter((f) => f.state === 'staged').map((f) => f.path)).toEqual([keep?.path]);
  });
  test('staging everything before the wind wins', () => {
    const player = playUntilOver(Player.facing('imp'), (p) => {
      commitByFolder(p, ['guard', 'fire']);
      if (p.s.enemies[0]?.next.kind === 'git') p.type('git add .');
    });
    expect(player.state.phase.kind).toBe('reward');
  });
  test('committing everything every turn wins too', () => {
    const player = playUntilOver(Player.facing('imp', 'QUICK', 'guided'), (p) => commitByFolder(p, ['fire', 'guard']));
    expect(player.state.phase.kind).toBe('reward');
  });
});

describe('Mimic', () => {
  const masked = (): Player => Player.facing('mimic').type('end');
  test('the swapped card is tracked, shows ??? and really says hurt 5', () => {
    const player = masked();
    const card = player.s.files.find((f) => f.hidden);
    expect(card).toMatchObject({ line: '???', state: 'unstaged', hurt: 0 });
    player.type(`git diff ${card?.path ?? ''}`);
    expect(player.events[0]).toMatchObject({ type: 'command', cost: 0 });
    expect(player.s.files.find((f) => f.path === card?.path)).toMatchObject({ hidden: false, hurt: 5 });
    player.type(`git restore ${card?.path ?? ''}`);
    expect(player.s.files.some((f) => f.path === card?.path)).toBe(false);
  });
  test('reading the card and restoring it wins', () => {
    const player = playUntilOver(Player.facing('mimic'), (p) => {
      const card = p.s.files.find((f) => f.hidden);
      if (card) p.type(`git restore ${card.path}`);
      commitByFolder(p, ['guard', 'fire']);
    });
    expect(player.state.phase.kind).not.toBe('dead');
    expect(kinds(player.all)).not.toContain('bug-pain');
  });
  test('leaving the masked card alone also works', () => {
    const player = playUntilOver(Player.facing('mimic', 'ALONE', 'guided'), (p) => {
      for (const folder of ['guard', 'fire']) {
        const good = p.state.phase.kind === 'fight' ? p.s.files.filter((f) => f.folder === folder && !f.hidden && f.state === 'unstaged') : [];
        if (good.length > 0 && p.fight.focus > 0) p.type(`git add ${good.map((f) => f.path).join(' ')} && git commit -m "${folder}"`);
      }
    });
    expect(kinds(player.all)).not.toContain('bug-pain');
  });
});

describe('history is damage', () => {
  const struck = (): Player => Player.facing('gremlin', 'HISTORY').type('git add fire/ && git commit -m "one"');
  test('taking a commit off the branch closes the wound', () => {
    const player = struck();
    const hurt = player.hp;
    expect(hurt).toBeLessThan(24);
    player.type('git reset --hard HEAD~1');
    expect(player.hp).toBe(24);
    expect(kinds(player.events)).toContain('healed');
  });
  test('amending does not count the same files twice', () => {
    const player = struck();
    const hurt = player.hp;
    player.type('git commit --amend -m "again"');
    expect(player.hp).toBe(hurt);
  });
  test('reverting a revert does not count them twice', () => {
    const player = struck();
    const hurt = player.hp;
    player.type('git revert HEAD').type('end').type('git revert HEAD');
    expect(player.hp).toBe(hurt);
  });
  test('a commit on another branch hits only when it is merged', () => {
    const player = Player.facing('gremlin', 'HISTORY').type('git switch -c side && git add fire/ && git commit -m "aside"');
    expect(player.hp).toBe(24);
    player.type('git switch main && git merge side');
    expect(player.hp).toBeLessThan(24);
  });
});

describe('focus', () => {
  test('looking, staging and switching are free, and commits cost 1', () => {
    const player = Player.facing('gremlin').type('git status').type('git add fire/').type('git switch -c x').type('git switch main');
    expect(player.fight.focus).toBe(2);
    player.type('git commit -m "x"');
    expect(player.fight.focus).toBe(1);
  });
  test('without focus a commit is refused and nothing changes', () => {
    const player = Player.facing('gremlin').type('git commit --allow-empty -m a').type('git commit --allow-empty -m b');
    expect(player.fight.focus).toBe(0);
    const before = player.fight;
    player.type('git commit --allow-empty -m c');
    expect(player.events).toEqual([expect.objectContaining({ type: 'refused', why: 'no-focus' })]);
    expect(player.fight).toEqual(before);
  });
  test('typos cost nothing and stop a chain', () => {
    const player = Player.facing('gremlin').type('git ad . && git commit -m x');
    expect(player.events).toHaveLength(1);
    expect(player.fight.focus).toBe(2);
  });
});

describe('undo', () => {
  test('takes back one command at a time in Guided', () => {
    const player = Player.facing('gremlin', 'UNDO', 'guided');
    const start = player.s;
    player.type('git add fire/').type('git commit -m "x"').undo();
    expect(player.fight.focus).toBe(2);
    expect(player.s.files.some((f) => f.state === 'staged')).toBe(true);
    player.undo();
    expect(player.s).toEqual(start);
    player.undo();
    expect(player.events).toEqual([expect.objectContaining({ why: 'no-undo' })]);
  });
  test('works once per turn in Standard and never in Hard', () => {
    const standard = Player.facing('gremlin', 'UNDO').type('git add fire/').undo().type('git add fire/').undo();
    expect(standard.events).toEqual([expect.objectContaining({ why: 'no-undo' })]);
    const hard = Player.facing('gremlin', 'UNDO', 'hard').type('git add fire/').undo();
    expect(hard.events).toEqual([expect.objectContaining({ why: 'no-undo' })]);
  });
});

describe('the map', () => {
  test('clearing a room brings main up to it, and other paths stay as stubs', () => {
    const player = new Player().type('git add . && git commit -m a');
    const options = player.s.options.map((o) => o.branch);
    expect(options).toHaveLength(2);
    player.type('git branch -D gremlin-nest');
    expect(player.events).toEqual([expect.objectContaining({ why: 'path-fixed' })]);
    player.type('git checkout gremlin-nest');
    expect(player.s.puzzle?.id).toBe('folder'); // a new player learns what beats the Gremlin first
    player.type('git add fire/').type('git clean -f');
    expect(player.state.phase.kind).toBe('fight');
  });
  test('the same seed and commands always give the same run', () => {
    const play = (): unknown => {
      const player = Player.facing('imp', 'SAME').type('git add . && git commit -m a').type('end').type('git commit -am b').type('end');
      return player.state;
    };
    expect(play()).toEqual(play());
  });
});
