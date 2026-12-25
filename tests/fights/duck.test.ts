import { describe, expect, test } from 'vitest';
import { hintFor } from '../../src/app/duck';
import { CONTENT, DUCK_RULES, whatComes } from '../../src/content/index';
import type { GameEvent, Mode, RunState } from '../../src/game/index';
import { Player } from './helpers';

const words = (text: string): number => text.split(/\s+/).filter(Boolean).length;

interface Result {
  readonly end: RunState['phase']['kind'];
  readonly hp: number;
  readonly rules: ReadonlySet<string>;
  readonly longest: number;
  readonly commands: number;
}

/** Types only what the Duck suggests. */
function follow(seed: string, mode: Mode): Result {
  const player = new Player(seed, mode);
  const rules = new Set<string>();
  let longest = 0;
  let commands = 0;
  while (player.state.phase.kind !== 'dead' && player.state.phase.kind !== 'cleared') {
    const hint = hintFor(player.state);
    if (!hint) throw new Error(`The Duck has nothing to say in ${seed}`);
    longest = Math.max(longest, words(hint.say), words(hint.coming));
    rules.add(hint.id);
    player.type(hint.command);
    commands += 1;
    const refused = player.events.find((e: GameEvent) => e.type === 'refused' || (e.type === 'command' && !e.ok && e.problem?.kind !== 'conflict'));
    if (refused) throw new Error(`The Duck's \`${hint.command}\` failed in ${seed}: ${JSON.stringify(refused)}`);
    if (commands > 1500) throw new Error(`The Duck goes round in circles in ${seed}: ${hint.command}`);
  }
  return { end: player.state.phase.kind, hp: player.state.hp, rules, longest, commands };
}

const follows = (mode: Mode, runs: number): readonly Result[] => Array.from({ length: runs }, (_, i) => follow(`DUCK-${i}`, mode));

describe('the Duck', () => {
  test('gets a player who only follows it through all three acts in Guided', () => {
    const results = follows('guided', 300);
    const cleared = results.filter((r) => r.end === 'cleared');
    const mean = (pick: (r: Result) => number): string => (cleared.reduce((sum, r) => sum + pick(r), 0) / cleared.length).toFixed(1);
    if (process.env['DUCK_REPORT']) throw new Error(`cleared ${cleared.length}/300, hp ${mean((r) => r.hp)}, commands ${mean((r) => r.commands)}, rules ${[...new Set(results.flatMap((r) => [...r.rules]))].join(' ')}`);
    expect(cleared.length / results.length).toBeGreaterThanOrEqual(0.9);
  });
  test('never says more than 15 words', () => {
    expect(Math.max(...follows('standard', 60).map((r) => r.longest))).toBeLessThanOrEqual(15);
    for (const rule of DUCK_RULES) if (typeof rule.say === 'string') expect(words(rule.say), rule.id).toBeLessThanOrEqual(15);
  });
  test('helps out of the messes a player can make', () => {
    const say = (player: Player): string | undefined => hintFor(player.state)?.command;
    expect(say(Player.facing('gremlin').type('git switch -c lost'))).toBe('git switch main');
    expect(say(Player.facing('gremlin').type('git checkout --detach'))).toBe('git switch main');
    expect(say(Player.facing('gremlin').type('end').type('git add typo.bug'))).toBe('git restore --staged typo.bug');
    expect(say(Player.facing('gremlin').type('end').type('git add typo.bug && git commit -m x'))).toBe('git revert HEAD');
    const mimic = Player.facing('mimic').type('end').type('git add .');
    expect(say(mimic)).toMatch(/^git restore --staged /);
  });
  test('knows every enemy', () => {
    for (const { rooms } of Object.values(CONTENT.enemies)) expect(rooms.length).toBeGreaterThan(0);
    expect(whatComes(new Player().s)).toContain('Sleepy Slime');
  });
});
