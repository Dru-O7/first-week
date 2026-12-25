import type { EnemyFact, FileFact, Intent, Offer, Room, Situation } from '../game/index';

/** Lines are 15 words at most. Text in backticks is shown as code. */
export interface DuckRule {
  readonly id: string;
  readonly when: (s: Situation) => boolean;
  readonly say: string | ((s: Situation) => string);
  readonly command: (s: Situation) => string;
  readonly urgent?: boolean; // in Guided, said out loud even when the command is familiar
  readonly mayPause?: boolean; // a merge that stops at a conflict is what the rule expects
}

const numbers = (line: string): number => (line.match(/\d+/g) ?? []).reduce((sum, number) => sum + Number(number), 0);
const isBug = (file: FileFact): boolean => file.hurt > 0;
const isLoose = (file: FileFact): boolean => file.state === 'unstaged' || file.state === 'untracked';
const staged = (s: Situation): readonly FileFact[] => s.files.filter((file) => file.state === 'staged');
const usable = (s: Situation): readonly FileFact[] => s.files.filter((file) => isLoose(file) && !isBug(file) && !file.hidden && !file.deleted);
const first = (files: readonly FileFact[], test: (file: FileFact) => boolean): string => files.find(test)?.path ?? '.';
const folders = (files: readonly FileFact[]): readonly string[] => [...new Set(files.map((file) => file.folder))];
const alive = (s: Situation): readonly EnemyFact[] => s.enemies.filter((enemy) => !enemy.beaten);
const foe = (s: Situation): EnemyFact | undefined => s.enemies.find((enemy) => !enemy.beaten);
const runsNext = (s: Situation, command: string): boolean => alive(s).some(({ next }) => next.kind === 'git' && next.command === command);

/** Where new commits belong: on a branch an enemy stands on, or at the start when those can't take or keep them. */
function workplace(s: Situation): string {
  const open = alive(s).filter((enemy) => !enemy.locked && !enemy.regrows);
  return (open.find(({ branch }) => branch === s.branch) ?? open[0])?.branch ?? s.home;
}
/** `git reset --hard` empties the desk. With a commit behind it, it also takes the branch back. */
const wipes = (s: Situation): boolean => alive(s).some(({ next }) => next.kind === 'git' && next.works && next.command.startsWith('git reset --hard'));
const rewinds = (s: Situation): boolean => alive(s).some(({ next }) => next.kind === 'git' && next.works && next.command.startsWith('git reset --hard '));

const target = (s: Situation): string => foe(s)?.branch ?? 'main';

/** What merging would do once the way is clear. Where merge commits add armour, that means after a rebase. */
const reach = ({ waiting }: EnemyFact): number => (waiting === null || waiting.from === 'HEAD' ? 0 : waiting.rebased);
/** One focus for the merge, and one more where the branch has to be rebased first. */
const priceOf = ({ knots, waiting }: EnemyFact): number => (knots > 0 && waiting?.straight === false ? 2 : 1);

/** An enemy that falls once finished commits are merged into its branch. Heads that regrow have to fall together. */
function delivery(s: Situation): EnemyFact | undefined {
  if (s.phase !== 'fight' || s.paused !== null || s.focus === 0) return undefined;
  const ripe = alive(s).filter((enemy) => reach(enemy) >= enemy.hp && s.focus >= priceOf(enemy));
  if (ripe.some(({ regrows }) => regrows) && (ripe.length < alive(s).length || s.focus < ripe.length)) return undefined;
  return ripe.find(({ branch }) => branch === s.branch) ?? ripe[0];
}

const rebaseFirst = (s: Situation): boolean => {
  const enemy = delivery(s);
  return enemy !== undefined && priceOf(enemy) > 1;
};

/** The lone enemy on the branch where the player works. Whatever is merged there hits it at once. */
function host(s: Situation): EnemyFact | undefined {
  const [enemy, ...others] = alive(s);
  return s.phase === 'fight' && s.paused === null && enemy && others.length === 0 && !enemy.locked && enemy.branch === s.home ? enemy : undefined;
}
const isRemote = (enemy: EnemyFact | undefined): boolean => enemy?.waiting?.from.startsWith('origin/') ?? false;

/** Commits worth merging right now: from a local branch, and without bugs. */
function bounty(s: Situation): string | null {
  const enemy = host(s);
  if (!enemy || s.focus === 0) return null;
  const { waiting, lost } = enemy;
  if (waiting && waiting.hurt === 0 && waiting.damage > 0 && waiting.from !== 'HEAD' && !isRemote(enemy)) return waiting.from;
  return lost && lost.damage > 0 ? lost.commit : null;
}

/** A pull costs 1 focus however much it brings, so it's worth waiting for two waves, a last hit or an idle moment. */
function worthPulling(s: Situation): boolean {
  const enemy = host(s);
  if (!enemy || !isRemote(enemy) || s.focus === 0) return false;
  const damage = enemy.waiting?.damage ?? 0;
  return damage >= enemy.hp || damage >= 30 || best(s, [...staged(s), ...usable(s)]).worth < damage;
}

const conflicts = (s: Situation): readonly FileFact[] => s.files.filter((file) => file.sides !== null);
const untracked = (s: Situation): readonly FileFact[] => s.files.filter((file) => file.state === 'untracked' && !isBug(file));
const unfinished = (s: Situation): boolean => s.files.some((file) => file.state === 'staged' || file.state === 'unstaged');

const valueOf = (line: string | null): number => (line === null ? -1 : numbers(line) * (line.includes('hurt') ? -1 : 1));

interface Side {
  readonly flag: '--ours' | '--theirs';
  readonly name: string;
  readonly line: string | null;
}

/** The side of a conflict worth keeping. */
function betterSide({ sides }: FileFact): Side {
  const ours: Side = { flag: '--ours', name: sides?.here ?? 'HEAD', line: sides?.ours ?? null };
  const theirs: Side = { flag: '--theirs', name: sides?.there ?? 'the other side', line: sides?.theirs ?? null };
  return valueOf(theirs.line) > valueOf(ours.line) ? theirs : ours;
}

/** What one commit of these files is worth right now: damage dealt, plus HP saved from the coming strikes. */
function worth(s: Situation, files: readonly FileFact[]): number {
  const enemy = foe(s);
  if (!enemy || files.length === 0) return 0;
  const left = Math.max(0, ...alive(s).map((e) => (e.branch === s.branch ? e.hp : e.hp - (e.waiting?.damage ?? 0))));
  const bonus = files.length > 1 && folders(files).length === 1 ? 1.5 : 1;
  const sum = (name: 'burn' | 'block' | 'chill'): number => Math.ceil(files.reduce((all, file) => all + file[name], 0) * bonus);
  const damage = Math.min(left, Math.max(0, sum('burn') - enemy.armour));
  const finishes = left > 0 && damage === left ? 100 : 0;
  return finishes + damage + Math.min(s.incoming, sum('block') + sum('chill')) * 1.2;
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
/** From Act 2 on, the answer to a hard reset is the stash. Before that it's a commit. */
const stashes = (s: Situation): boolean => s.act > 0 && wipes(s);
/** Nothing useful is left to commit this turn. */
const spent = (s: Situation): boolean => s.focus === 0 || best(s, [...staged(s), ...usable(s)]).worth === 0;
/** Off the branch on purpose, so that a hard reset rewinds another one. */
const dodging = (s: Situation): boolean => rewinds(s) && spent(s);
const freeName = (s: Situation, name: string): string => (s.branches.includes(name) ? freeName(s, `${name}-too`) : name);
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

const strongest = <T extends { readonly line: string }>(files: readonly T[]): T | undefined =>
  files.reduce<T | undefined>((top, file) => (top === undefined || numbers(file.line) > numbers(top.line) ? file : top), undefined);
const bestOffer = (s: Situation): Offer | undefined => s.offers.find(({ relic }) => relic !== null) ?? strongest(s.offers);
const rests = (s: Situation): boolean => s.hp < s.maxHp * 0.8;

/** The first rule that fits, and whose command would work right now, is the one the Duck uses. */
export const DUCK_RULES: readonly DuckRule[] = [
  {
    id: 'puzzle',
    urgent: true,
    mayPause: true,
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
    id: 'tag',
    urgent: true,
    when: (s) => s.phase === 'release',
    say: 'Every release gets a name, and `git tag` gives this one its own.',
    command: () => 'git tag v1.0',
  },
  {
    id: 'camp-pull',
    urgent: true,
    when: (s) => s.camp !== null && s.camp.behind,
    say: 'Another adventurer pushed first, so your push would be rejected. Pull their commit in.',
    command: () => 'git pull',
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
    id: 'conflict-gone',
    urgent: true,
    when: (s) => conflicts(s).some((file) => betterSide(file).line === null),
    say: 'One side deleted this file, and that\'s better than the bug. Delete it here too.',
    command: (s) => `git rm ${first(conflicts(s), (file) => betterSide(file).line === null)}`,
  },
  {
    id: 'conflict-stage',
    urgent: true,
    when: (s) => conflicts(s).some((file) => file.line === betterSide(file).line),
    say: 'That\'s the line to keep. Stage it to tell Git you\'ve decided.',
    command: (s) => `git add ${first(conflicts(s), (file) => file.line === betterSide(file).line)}`,
  },
  {
    id: 'conflict-pick',
    urgent: true,
    when: (s) => conflicts(s).length > 0,
    say: (s) => {
      const [file] = conflicts(s);
      return file ? `Both sides changed \`${file.path}\`. Keep the better line: \`${betterSide(file).line ?? ''}\`.` : '';
    },
    command: (s) => {
      const [file] = conflicts(s);
      return file ? `git checkout ${betterSide(file).flag} ${file.path}` : 'git status';
    },
  },
  {
    id: 'rebase-goes-on',
    urgent: true,
    mayPause: true,
    when: (s) => s.paused === 'rebase',
    say: 'The rebase is waiting for you. `--continue` copies the commits that are left.',
    command: () => 'git rebase --continue',
  },
  {
    id: 'conflict-done',
    urgent: true,
    when: (s) => s.paused !== null && s.paused !== 'stash' && s.paused !== 'rebase' && s.focus > 0,
    say: 'Nothing is left to settle. A commit finishes it.',
    command: () => 'git commit --no-edit',
  },
  {
    id: 'paused',
    urgent: true,
    when: (s) => s.paused !== null && s.paused !== 'stash' && s.focus > 0,
    say: (s) => `This ${s.paused ?? 'merge'} is paused halfway. \`--abort\` goes back to before it.`,
    command: (s) => `git ${s.paused ?? 'merge'} --abort`,
  },
  {
    id: 'rescue',
    urgent: true,
    when: (s) => s.phase === 'fight' && s.branch === null && s.enemies.some(({ waiting }) => waiting?.from === 'HEAD'),
    say: 'HEAD is detached, so no branch holds your commits. `git switch -c` makes one here.',
    command: (s) => `git switch -c ${freeName(s, 'rescue')}`,
  },
  {
    id: 'fetch',
    when: (s) => host(s) !== undefined && s.news > 0,
    say: 'A teammate pushed. `git fetch` shows what\'s on `origin` without touching your work.',
    command: () => 'git fetch',
  },
  {
    id: 'pull',
    urgent: true,
    when: (s) => worthPulling(s) && s.branch === target(s),
    say: (s) => `\`origin/main\` holds ${host(s)?.waiting?.damage ?? 0} damage. \`git pull\` lands it all for 1 focus.`,
    command: () => 'git pull',
  },
  {
    id: 'pick',
    urgent: true,
    when: (s) => s.focus > 0 && s.branch === target(s) && (host(s)?.pick?.damage ?? 0) > 0,
    say: (s) => `Bugs surround one good commit on \`${host(s)?.waiting?.from ?? 'that branch'}\`. \`git cherry-pick\` copies only that one.`,
    command: (s) => `git cherry-pick ${host(s)?.pick?.commit ?? 'HEAD'}`,
  },
  {
    id: 'bring-in',
    urgent: true,
    mayPause: true,
    when: (s) => bounty(s) !== null && s.branch === target(s),
    say: (s) =>
      bounty(s) === host(s)?.lost?.commit
        ? '`git reflog` still lists commits that no branch holds. Merge them by their id.'
        : `\`${bounty(s) ?? ''}\` holds strong commits. Merge it into the enemy's branch.`,
    command: (s) => `git merge ${bounty(s) ?? 'HEAD'}`,
  },
  {
    id: 'bring-in-stage',
    when: (s) => bounty(s) !== null && s.branch === target(s) && untracked(s).length > 0,
    say: 'Git isn\'t tracking this file, so the stash would leave it behind. Stage it first.',
    command: (s) => `git add ${untracked(s)[0]?.path ?? '.'}`,
  },
  {
    id: 'bring-in-stash',
    when: (s) => bounty(s) !== null && s.branch === target(s) && unfinished(s),
    say: 'Unfinished work is in the way of that merge. `git stash` puts it aside.',
    command: () => 'git stash',
  },
  {
    id: 'rebase',
    urgent: true,
    mayPause: true,
    when: (s) => rebaseFirst(s) && s.branch === s.home,
    say: 'Your commits can win this. `git rebase main` first, so the merge ties no knot.',
    command: (s) => `git rebase ${target(s)}`,
  },
  {
    id: 'rebase-walk',
    urgent: true,
    when: (s) => rebaseFirst(s) && s.branch !== s.home,
    say: (s) => `The branch \`${s.home}\` needs a rebase before you merge it. Go there first.`,
    command: (s) => `git switch ${s.home}`,
  },
  {
    id: 'deliver',
    urgent: true,
    mayPause: true,
    when: (s) => delivery(s)?.branch === s.branch && !rebaseFirst(s) && !isRemote(delivery(s)),
    say: (s) => `\`${delivery(s)?.waiting?.from ?? 'main'}\` holds enough damage to win here. Bring its commits over.`,
    command: (s) => `git merge ${delivery(s)?.waiting?.from ?? 'main'}`,
  },
  {
    id: 'deliver-walk',
    urgent: true,
    when: (s) => delivery(s) !== undefined && delivery(s)?.branch !== s.branch && !rebaseFirst(s),
    say: (s) => `Your commits can beat the enemy on \`${delivery(s)?.branch ?? ''}\`. Go there, then merge them in.`,
    command: (s) => `git switch ${delivery(s)?.branch ?? 'main'}`,
  },
  {
    id: 'deliver-stage',
    when: (s) => !dodging(s) && (delivery(s) !== undefined || s.branch !== workplace(s)) && s.paused === null && untracked(s).length > 0,
    say: 'Git isn\'t tracking this file, so the stash would leave it behind. Stage it first.',
    command: (s) => `git add ${untracked(s)[0]?.path ?? '.'}`,
  },
  {
    id: 'deliver-stash',
    when: (s) => delivery(s) !== undefined && !isRemote(delivery(s)) && unfinished(s),
    say: 'Unfinished work is in the way. `git stash` puts it aside for now.',
    command: () => 'git stash',
  },
  {
    id: 'off-branch',
    urgent: true,
    when: (s) => !dodging(s) && s.phase === 'fight' && s.paused === null && s.branch !== workplace(s),
    say: (s) =>
      workplace(s) === target(s)
        ? `The enemy stands on \`${target(s)}\`. Only commits on that branch hit it.`
        : `Prepare your commits on \`${workplace(s)}\`. They reach the enemy when you merge.`,
    command: (s) => `git switch ${workplace(s)}`,
  },
  {
    id: 'off-branch-stash',
    when: (s) => !dodging(s) && s.phase === 'fight' && s.paused === null && s.branch !== workplace(s) && unfinished(s),
    say: 'Git won\'t switch while these changes are in the way. Put them aside.',
    command: () => 'git stash',
  },
  {
    id: 'stash-pop',
    when: (s) => s.phase === 'fight' && s.paused === null && s.stashes > 0 && !wipes(s),
    say: 'The coast is clear. Take your files back out of the stash.',
    command: () => 'git stash pop',
  },
  {
    id: 'stash-drop',
    when: (s) => s.phase === 'fight' && s.paused === null && s.stashes > 0 && s.files.length === 0 && !wipes(s),
    say: 'Newer lines have replaced those stashed changes, so they\'re no use now. Let them go.',
    command: () => 'git stash drop',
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
    say: 'A bug is in your current commit. `git revert` makes a commit that undoes it.',
    command: (s) => `git revert ${s.bugs[0]?.isHead ? 'HEAD' : (s.bugs[0]?.commit ?? 'HEAD')}`,
  },
  {
    id: 'stash-away',
    urgent: true,
    when: (s) => stashes(s) && unfinished(s) && (s.focus === 0 || best(s, [...staged(s), ...usable(s)]).worth === 0),
    say: '`git reset --hard` can\'t reach the stash. Hide your files there for a turn.',
    command: () => 'git stash',
  },
  {
    id: 'step-aside',
    urgent: true,
    when: (s) => dodging(s) && s.paused === null && alive(s).some(({ branch }) => branch === s.branch),
    say: (s) => `That reset rewinds the branch you stand on. Step off \`${s.branch ?? 'main'}\`, and it stays whole.`,
    command: (s) => `git switch -c ${freeName(s, 'shelter')}`,
  },
  {
    id: 'last-call',
    urgent: true,
    when: (s) => !stashes(s) && s.focus === 1 && runsNext(s, 'git reset --hard') && usable(s).length > 0,
    say: '`git reset --hard` will wipe staged files too. Only commits survive, so commit everything.',
    command: () => 'git add .',
  },
  {
    id: 'last-commit',
    urgent: true,
    when: (s) => !stashes(s) && s.focus > 0 && runsNext(s, 'git reset --hard') && staged(s).length > 0 && (s.focus === 1 || folders(staged(s)).length === 1),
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
      if (!next.works) return `The ${name} will try \`${next.command}\`, and Git will refuse.`;
      if (next.command === 'git checkout --detach') return `The ${name} will detach your HEAD, so new commits belong to no branch.`;
      if (next.command.startsWith('git reset --hard ')) return `The ${name} will take the branch you stand on back two commits.`;
      if (next.command.startsWith('git branch -D ')) return `The ${name} will delete the branch \`${next.command.slice(14)}\`.`;
      if (next.command === 'git restore .') return `The ${name} will undo every change you haven't staged.`;
      if (next.command === 'git reset --hard') return `The ${name} will wipe everything you haven't committed.`;
      return `The ${name} will run \`${next.command}\` next.`;
    case 'drop':
      return `The ${name} will drop a bug into your working tree.`;
    case 'disguise':
      return `The ${name} will swap one of your next cards for a bug.`;
    case 'sabotage':
      return `The ${name} will commit a bug to the branch you're on.`;
    case 'crack':
      return `The ${name} will commit a cracked copy of your latest work.`;
    case 'tangle':
      return `The ${name} will commit to its own branch.`;
  }
}

function foreseeAll(s: Situation): string {
  const [enemy, ...others] = alive(s);
  if (!enemy) return 'Nothing is coming.';
  if (others.length > 0 && alive(s).every(({ next }) => next.kind === 'strike')) {
    return s.incoming === 0 ? `All ${others.length + 1} strike next, but your block will take it.` : `All ${others.length + 1} strike next. You will lose ${s.incoming} HP.`;
  }
  if (enemy.always?.kind === 'crack') return `The ${enemy.name} will take ${s.incoming} HP and commit a cracked copy on \`${enemy.branch}\`.`;
  if (enemy.always?.kind === 'tangle') return `The ${enemy.name} will take ${s.incoming} HP and commit to \`${enemy.branch}\`.`;
  return foresee(enemy.name, enemy.next);
}

/** The Duck's first step: what's about to happen. */
export function whatComes(s: Situation): string {
  switch (s.phase) {
    case 'fork':
      return s.options.length > 1 ? 'Each branch leads to a different room. You can only take one.' : 'There is only one path from here.';
    case 'reward':
      return 'Something is lying on the floor. Git isn\'t tracking it yet.';
    case 'camp':
      if (s.camp?.behind) return 'Someone else has pushed to `origin` since you last did.';
      return s.camp?.pushed ? 'You can do one thing here, then the path goes on.' : 'You carry stars that only exist here. Dying would lose them.';
    case 'release':
      return 'The King is down, and `main` is yours.';
    case 'puzzle':
      return 'Nothing can hurt you here. The list shows what has to be true.';
    default:
      return foreseeAll(s);
  }
}
