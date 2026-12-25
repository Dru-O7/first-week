import type { FileFact, Intent, Situation } from '../game/index';

/** Lines are 15 words at most. Text in backticks is shown as code. */
export interface DuckRule {
  readonly id: string;
  readonly when: (s: Situation) => boolean;
  readonly say: string | ((s: Situation) => string);
  readonly command: (s: Situation) => string;
  readonly urgent?: boolean; // in Guided, said out loud even when the command is familiar
}

const isBug = (file: FileFact): boolean => file.hurt > 0;
const isLoose = (file: FileFact): boolean => file.state === 'unstaged' || file.state === 'untracked';
const staged = (s: Situation): readonly FileFact[] => s.files.filter((file) => file.state === 'staged');
const usable = (s: Situation): readonly FileFact[] => s.files.filter((file) => isLoose(file) && !isBug(file) && !file.hidden && !file.deleted);
const first = (files: readonly FileFact[], test: (file: FileFact) => boolean): string => files.find(test)?.path ?? '.';
const folders = (files: readonly FileFact[]): readonly string[] => [...new Set(files.map((file) => file.folder))];
const target = (s: Situation): string => s.enemies.find((enemy) => !enemy.beaten)?.branch ?? 'main';
const strikesNext = (s: Situation): boolean => s.enemies.some(({ beaten, next }) => !beaten && next.kind === 'strike' && next.loss > 0);
const restoresNext = (s: Situation): boolean => s.enemies.some(({ beaten, next }) => !beaten && next.kind === 'git' && next.command === 'git restore .');

/** With one focus left there's one commit to make: guard before a strike, fire otherwise. */
function bestFolder(s: Situation): string {
  const names = folders(usable(s));
  const wanted = s.focus === 1 && strikesNext(s) ? 'guard' : 'fire';
  return names.includes(wanted) ? wanted : (names[0] ?? '.');
}

const MESSAGES = ['take that', 'fix', 'fix fix', 'this time for real', 'works on my machine', 'small change, big stick', 'no idea why this works', 'final version', 'final version 2', 'please work'];

export function suggestMessage(commits: number): string {
  return MESSAGES[commits % MESSAGES.length] ?? 'fix';
}

const commitLine = (s: Situation): string => `git commit -m "${suggestMessage(s.beaten * 3 + s.turn - 1)}"`;

/** The first rule that fits, and whose command would work right now, is the one the Duck uses. */
export const DUCK_RULES: readonly DuckRule[] = [
  {
    id: 'first-fork',
    when: (s) => s.phase === 'fork' && s.beaten === 1,
    say: 'That was a commit: a saved snapshot of what you staged.',
    command: (s) => `git switch ${s.options[0]?.branch ?? 'main'}`,
  },
  {
    id: 'fork',
    when: (s) => s.phase === 'fork',
    say: 'Each path is a branch. `git switch` walks to the one you name.',
    command: (s) => `git switch ${s.options[0]?.branch ?? 'main'}`,
  },
  {
    id: 'paused',
    urgent: true,
    when: (s) => s.paused !== null,
    say: (s) => `This ${s.paused ?? 'merge'} is paused halfway. \`--abort\` goes back to before it.`,
    command: (s) => `git ${s.paused ?? 'merge'} --abort`,
  },
  {
    id: 'off-branch',
    urgent: true,
    when: (s) => s.phase === 'fight' && s.branch !== target(s),
    say: (s) => `The enemy stands on \`${target(s)}\`. Only commits on that branch hit it.`,
    command: (s) => `git switch ${target(s)}`,
  },
  {
    id: 'staged-mask',
    urgent: true,
    when: (s) => staged(s).some((file) => file.hidden),
    say: 'You staged a card you can\'t read. Take it back out first.',
    command: (s) => `git restore --staged ${first(staged(s), (file) => file.hidden)}`,
  },
  {
    id: 'mask',
    when: (s) => s.files.some((file) => isLoose(file) && file.hidden),
    say: 'One card hides its line. `git diff` shows what really changed.',
    command: (s) => `git diff ${first(s.files, (file) => isLoose(file) && file.hidden)}`,
  },
  {
    id: 'staged-bug',
    urgent: true,
    when: (s) => staged(s).some(isBug),
    say: 'A bug is staged. `git restore --staged` takes it out of your next commit.',
    command: (s) => `git restore --staged ${first(staged(s), isBug)}`,
  },
  {
    id: 'untracked-bug',
    when: (s) => s.files.some((file) => file.state === 'untracked' && isBug(file)),
    say: 'Git isn\'t tracking that bug yet. `git clean -f` deletes untracked files.',
    command: () => 'git clean -f',
  },
  {
    id: 'loose-bug',
    when: (s) => s.files.some((file) => file.state === 'unstaged' && isBug(file)),
    say: 'That change is a bug. `git restore` throws away changes you haven\'t staged.',
    command: (s) => `git restore ${first(s.files, (file) => file.state === 'unstaged' && isBug(file))}`,
  },
  {
    id: 'committed-bug',
    urgent: true,
    when: (s) => s.focus > 0 && s.bugs.length > 0 && staged(s).length === 0,
    say: 'You committed a bug. `git revert` makes a new commit that undoes it.',
    command: (s) => `git revert ${s.bugs[0]?.isHead ? 'HEAD' : (s.bugs[0]?.commit ?? 'HEAD')}`,
  },
  {
    id: 'shelter',
    when: (s) => s.focus === 0 && restoresNext(s) && usable(s).length > 0,
    say: 'Staged files survive `git restore .` so stage what you want to keep.',
    command: () => 'git add .',
  },
  {
    id: 'no-focus',
    when: (s) => s.phase === 'fight' && s.focus === 0,
    say: 'Your focus is spent. End the turn to get it back.',
    command: () => 'end',
  },
  {
    id: 'mixed',
    when: (s) => s.focus >= 2 && folders(staged(s)).length > 1,
    say: 'Two folders are staged. One folder per commit hits 50% harder.',
    command: (s) => `git restore --staged ${folders(staged(s)).find((name) => name !== 'fire') ?? '.'}/`,
  },
  {
    id: 'more-of-folder',
    when: (s) => folders(staged(s)).length === 1 && usable(s).some((file) => file.folder === staged(s)[0]?.folder),
    say: (s) => `More \`${staged(s)[0]?.folder ?? 'fire'}/\` files are waiting. Add them to the same commit.`,
    command: (s) => `git add ${staged(s)[0]?.folder ?? 'fire'}/`,
  },
  {
    id: 'commit',
    when: (s) => staged(s).length > 0,
    say: 'Now strike with `git commit`.',
    command: commitLine,
  },
  {
    id: 'by-folder',
    when: (s) => folders(usable(s)).length > 1,
    say: 'Stage one folder at a time. A commit from one folder is 50% stronger.',
    command: (s) => `git add ${bestFolder(s)}/`,
  },
  {
    id: 'load',
    when: (s) => usable(s).length > 0,
    say: 'Changed files are your attacks. Load them with `git add .`',
    command: () => 'git add .',
  },
  {
    id: 'end',
    when: (s) => s.phase === 'fight',
    say: 'Nothing left to commit. End the turn and new files will change.',
    command: () => 'end',
  },
];

function foresee(name: string, next: Intent): string {
  switch (next.kind) {
    case 'strike':
      return next.loss === 0 ? `The ${name} strikes next, but your block will take it.` : `The ${name} strikes next. You will lose ${next.loss} HP.`;
    case 'git':
      return next.command === 'git restore .'
        ? `The ${name} will undo every change you haven't staged.`
        : `The ${name} will run \`${next.command}\` next.`;
    case 'drop':
      return `The ${name} will drop a bug into your working tree.`;
    case 'disguise':
      return `The ${name} will swap one of your next cards for a bug.`;
  }
}

/** The Duck's first step: what's about to happen. */
export function whatComes(s: Situation): string {
  if (s.phase === 'fork') return 'The path splits. Each branch leads to a room with an enemy.';
  const enemy = s.enemies.find(({ beaten }) => !beaten);
  return enemy ? foresee(enemy.name, enemy.next) : 'Nothing is coming.';
}
