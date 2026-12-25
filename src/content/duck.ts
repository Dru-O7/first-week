import type { EnemyFact, FileFact, Intent, Offer, Room, Situation } from '../game/index';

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
const foe = (s: Situation): EnemyFact | undefined => s.enemies.find((enemy) => !enemy.beaten);
const target = (s: Situation): string => foe(s)?.branch ?? 'main';
const runsNext = (s: Situation, command: string): boolean => {
  const next = foe(s)?.next;
  return next?.kind === 'git' && next.command === command;
};

/** What one commit of these files is worth right now: damage dealt, plus HP saved from a coming strike. */
function worth(s: Situation, files: readonly FileFact[]): number {
  const enemy = foe(s);
  if (!enemy || files.length === 0) return 0;
  const bonus = files.length > 1 && folders(files).length === 1 ? 1.5 : 1;
  const sum = (name: 'burn' | 'block' | 'chill'): number => Math.ceil(files.reduce((all, file) => all + file[name], 0) * bonus);
  const damage = Math.min(enemy.hp, Math.max(0, sum('burn') - enemy.armour));
  const loss = enemy.next.kind === 'strike' ? enemy.next.loss : 0;
  const finishes = damage === enemy.hp ? 100 : 0;
  return finishes + damage + Math.min(loss, sum('block') + sum('chill')) * 1.2;
}

interface Choice {
  readonly folder: string;
  readonly worth: number;
}

/** The folder whose files make the best commit. */
function best(s: Situation, files: readonly FileFact[]): Choice {
  const choices = folders(files).map((folder) => ({ folder, worth: worth(s, files.filter((file) => file.folder === folder)) }));
  return choices.reduce((top, choice) => (choice.worth > top.worth ? choice : top), choices[0] ?? { folder: '.', worth: 0 });
}

const guards = (s: Situation, folder: string): boolean => s.files.some((file) => file.folder === folder && file.burn === 0);
const crowded = (s: Situation): boolean => s.files.length > 5;
const folderPath = (folder: string): string => (folder === '.' ? '.' : `${folder}/`);

const MESSAGES = ['take that', 'fix', 'fix fix', 'this time for real', 'works on my machine', 'small change, big stick', 'no idea why this works', 'final version', 'final version 2', 'please work'];

export function suggestMessage(commits: number): string {
  return MESSAGES[commits % MESSAGES.length] ?? 'fix';
}

const commitLine = (s: Situation): string => `git commit -m "${suggestMessage(s.beaten * 3 + s.turn - 1)}"`;

// ---- Between fights ----

/** Which path to take: something free first, a camp when hurt, and elites only when nothing else is left. */
function bestPath(s: Situation): Room | undefined {
  const hurt = s.hp < s.maxHp * 0.6;
  const rank: Readonly<Record<Room['kind'], number>> = { camp: hurt ? 0 : 3, chest: 1, incident: 2, fight: s.hp < s.maxHp * 0.4 ? 5 : 4, elite: 6, boss: 7 };
  return s.options.reduce<Room | undefined>((top, room) => (top === undefined || rank[room.kind] < rank[top.kind] ? room : top), undefined);
}

const PATHS: Readonly<Record<Room['kind'], string>> = {
  fight: 'Each path is a branch. `git switch` walks to the one you name.',
  elite: 'An elite is tougher, but it carries a relic.',
  incident: 'A broken repository is ahead. Nothing can hurt you there, and it hides a relic.',
  camp: 'A camp is ahead. You can bank your stars and rest there.',
  chest: 'A chest is ahead, with a free relic inside.',
  boss: 'The boss is ahead. There is no other path left.',
};

const numbers = (line: string): number => (line.match(/\d+/g) ?? []).reduce((sum, number) => sum + Number(number), 0);
const strongest = <T extends { readonly line: string }>(files: readonly T[]): T | undefined =>
  files.reduce<T | undefined>((top, file) => (top === undefined || numbers(file.line) > numbers(top.line) ? file : top), undefined);
const bestOffer = (s: Situation): Offer | undefined => s.offers.find(({ relic }) => relic !== null) ?? strongest(s.offers);
const rests = (s: Situation): boolean => s.hp < s.maxHp * 0.8;

/** The first rule that fits, and whose command would work right now, is the one the Duck uses. */
export const DUCK_RULES: readonly DuckRule[] = [
  {
    id: 'puzzle',
    urgent: true,
    when: (s) => (s.puzzle?.hint ?? null) !== null,
    say: (s) => s.puzzle?.hint?.say ?? '',
    command: (s) => s.puzzle?.hint?.command ?? 'undo',
  },
  {
    id: 'puzzle-undo',
    urgent: true,
    when: (s) => s.puzzle !== null,
    say: 'That took a wrong turn. In here you can `undo` as often as you like.',
    command: () => 'undo',
  },
  {
    id: 'relic',
    when: (s) => s.phase === 'reward' && s.offers.some(({ relic }) => relic !== null),
    say: 'A relic! It\'s an untracked file, so `git add` picks it up.',
    command: (s) => `git add ${bestOffer(s)?.path ?? '.'}`,
  },
  {
    id: 'reward',
    when: (s) => s.phase === 'reward',
    say: 'Pick one new file for your deck. `git add` takes it and leaves the rest.',
    command: (s) => `git add ${bestOffer(s)?.path ?? '.'}`,
  },
  {
    id: 'push',
    urgent: true,
    when: (s) => s.camp !== null && !s.camp.pushed,
    say: '`git push` sends your commits to `origin`. Stars that are pushed can\'t be lost.',
    command: () => 'git push',
  },
  {
    id: 'rest',
    when: (s) => s.camp !== null && rests(s),
    say: 'You\'re hurt. Rest here to get some HP back.',
    command: () => 'rest',
  },
  {
    id: 'sharpen',
    when: (s) => s.camp !== null,
    say: 'You\'re in good shape, so make a file stronger. This adds 2 to its number.',
    command: (s) => `edit ${strongest(s.camp?.deck.filter(({ path }) => path.startsWith('fire/')) ?? [])?.path ?? 'fire/ember'}`,
  },
  {
    id: 'first-fork',
    when: (s) => s.phase === 'fork' && s.beaten === 1 && s.options.every(({ kind }) => kind === 'fight'),
    say: 'That was a commit: a saved snapshot of what you staged.',
    command: (s) => `git switch ${s.options[0]?.branch ?? 'main'}`,
  },
  {
    id: 'fork',
    when: (s) => s.phase === 'fork',
    say: (s) => PATHS[bestPath(s)?.kind ?? 'fight'],
    command: (s) => `git switch ${bestPath(s)?.branch ?? 'main'}`,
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
    command: (s) =>
      s.files.some((file) => file.state === 'untracked' && !isBug(file))
        ? `git clean -f ${first(s.files, (file) => file.state === 'untracked' && isBug(file))}`
        : 'git clean -f',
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
    id: 'last-call',
    urgent: true,
    when: (s) => s.focus === 1 && runsNext(s, 'git reset --hard') && usable(s).length > 0,
    say: '`git reset --hard` will wipe staged files too. Only commits survive, so commit everything.',
    command: () => 'git add .',
  },
  {
    id: 'last-commit',
    urgent: true,
    when: (s) => s.focus > 0 && runsNext(s, 'git reset --hard') && staged(s).length > 0 && (s.focus === 1 || folders(staged(s)).length === 1),
    say: 'Commit before that `git reset --hard`. Staged files won\'t survive it.',
    command: commitLine,
  },
  {
    id: 'shelter',
    when: (s) => (s.focus === 0 || best(s, usable(s)).worth === 0) && staged(s).length === 0 && runsNext(s, 'git restore .') && usable(s).length > 0,
    say: 'Staged files survive `git restore .` so stage what you want to keep.',
    command: () => 'git add .',
  },
  {
    id: 'shelter-rest',
    when: (s) => s.focus === 0 && runsNext(s, 'git restore .') && usable(s).length > 0,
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
    when: (s) => folders(staged(s)).length > 1,
    say: 'Two folders are staged. One folder per commit hits 50% harder.',
    command: (s) => {
      const keep = best(s, staged(s)).folder;
      return `git restore --staged ${folderPath(folders(staged(s)).find((name) => name !== keep) ?? '.')}`;
    },
  },
  {
    id: 'more-of-folder',
    when: (s) => folders(staged(s)).length === 1 && usable(s).some((file) => file.folder === staged(s)[0]?.folder),
    say: (s) => `More \`${staged(s)[0]?.folder ?? 'fire'}/\` files are waiting. Add them to the same commit.`,
    command: (s) => `git add ${staged(s)[0]?.folder ?? 'fire'}/`,
  },
  {
    id: 'keep-staged',
    when: (s) => staged(s).length > 0 && worth(s, staged(s)) === 0 && usable(s).length === 0 && !crowded(s),
    say: 'These files won\'t help this turn. Keep them staged and end the turn.',
    command: () => 'end',
  },
  {
    id: 'commit',
    when: (s) => staged(s).length > 0,
    say: 'Now strike with `git commit`.',
    command: commitLine,
  },
  {
    id: 'guard',
    when: (s) => usable(s).length > 0 && best(s, usable(s)).worth > 0 && guards(s, best(s, usable(s)).folder),
    say: (s) => `A strike is coming. Stage \`${folderPath(best(s, usable(s)).folder)}\` files to soften it.`,
    command: (s) => `git add ${folderPath(best(s, usable(s)).folder)}`,
  },
  {
    id: 'by-folder',
    when: (s) => folders(usable(s)).length > 1 && best(s, usable(s)).worth > 0,
    say: 'Stage one folder at a time. A commit from one folder is 50% stronger.',
    command: (s) => `git add ${folderPath(best(s, usable(s)).folder)}`,
  },
  {
    id: 'hold',
    when: (s) => usable(s).length > 0 && best(s, usable(s)).worth === 0 && !crowded(s) && !runsNext(s, 'git reset --hard'),
    say: 'Nothing here helps this turn. Keep these files and end the turn.',
    command: () => 'end',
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
      if (next.command === 'git restore .') return `The ${name} will undo every change you haven't staged.`;
      if (next.command === 'git reset --hard') return `The ${name} will wipe everything you haven't committed.`;
      return `The ${name} will run \`${next.command}\` next.`;
    case 'drop':
      return `The ${name} will drop a bug into your working tree.`;
    case 'disguise':
      return `The ${name} will swap one of your next cards for a bug.`;
  }
}

/** The Duck's first step: what's about to happen. */
export function whatComes(s: Situation): string {
  switch (s.phase) {
    case 'fork':
      return s.options.length > 1 ? 'Each branch leads to a different room. You can only take one.' : 'There is only one path from here.';
    case 'reward':
      return 'Something is lying on the floor. Git isn\'t tracking it yet.';
    case 'camp':
      return s.camp?.pushed ? 'You can do one thing here, then the path goes on.' : 'You carry stars that only exist here. Dying would lose them.';
    case 'puzzle':
      return 'Nothing can hurt you here. The list shows what has to be true.';
    default: {
      const enemy = foe(s);
      return enemy ? foresee(enemy.name, enemy.next) : 'Nothing is coming.';
    }
  }
}
