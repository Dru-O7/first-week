import type { DeathCause, Intent, Mode, Refusal, Room, Secret, Situation } from '../game/index';

export const GLOSSARY: readonly { readonly word: string; readonly meaning: string }[] = [
  { word: 'working tree', meaning: "Your files as they are right now, including changes you haven't committed." },
  { word: 'staging area', meaning: "The changes you've picked for your next commit." },
  { word: 'commit', meaning: 'A saved snapshot of your files, with a message and a link to the commit before it.' },
  { word: 'branch', meaning: 'A name that points at a commit and moves forward when you commit.' },
  { word: 'HEAD', meaning: 'Where you are now. Usually it points at a branch.' },
  { word: 'merge', meaning: "Bringing another branch's commits into the one you're on." },
  { word: 'conflict', meaning: 'Both sides changed the same lines, so Git asks you which to keep.' },
  { word: 'stash', meaning: 'A shelf for changes you haven\'t committed. `git stash pop` takes them back down.' },
  { word: 'rebase', meaning: 'Copying your commits on top of another branch, so the history stays one straight line.' },
  { word: 'reflog', meaning: 'Git\'s diary of every place HEAD has been. Lost commits are still listed there.' },
  { word: 'tag', meaning: 'A name for one commit that never moves, such as a release.' },
  { word: 'remote', meaning: 'A copy of the repository somewhere else. `origin` is its usual name.' },
];

export const REAL_GIT: readonly { readonly title: string; readonly text: string }[] = [
  { title: 'Focus', text: 'Git never limits how much you can do. Focus is a game rule. It costs 1 to make a commit or move a branch.' },
  { title: 'Damage', text: 'Files are ordinary text to Git. Burn, block, bugs and the same-folder bonus only mean something here.' },
  { title: 'Small, focused commits', text: 'The folder bonus is made up, but the habit is real. A commit about one thing is easier to read and to undo.' },
  { title: 'Commit ids', text: 'Real ids are 40 characters long and depend on who made the commit and when. Here they are 7 characters and depend on the seed.' },
  { title: 'Files', text: 'Every file here has one line. In real Git, two people can change different lines of a file without a conflict.' },
  { title: 'Protected branches', text: 'Git has no protected branches. Hosting services such as GitHub and GitLab add that rule, so changes to important branches arrive by merge.' },
  { title: 'Conflicts', text: 'In real Git the line you keep is just the line you keep. Here it also becomes that file\'s base line for the rest of the run.' },
  { title: 'Teammates', text: 'Someone who works from a clone of their own can push at any time. Here they push exactly once a turn, and never touch your files.' },
  { title: 'The reflog', text: 'It only exists in your own copy of a repository. Git clears old entries after a few weeks or months, so lost commits don\'t wait forever.' },
  { title: 'Rebasing', text: 'A rebase makes new commits and leaves the old ones behind. Don\'t do it to commits that others already have.' },
  { title: 'Default messages', text: 'Real `git revert` and `git merge` open a text editor for the message. Here they use the default one.' },
  { title: 'Undo', text: 'The undo button belongs to the game. Git has no single undo, but it has a command for almost every kind.' },
  { title: 'Rewards and camps', text: 'Relics, stars and the words `rest`, `edit`, `skip` and `undo` belong to the game. The map is a real repository, and `git push` works as it does here.' },
  { title: 'Missing commands', text: "Git has many more commands and options than this dungeon. A real one that isn't used here says so." },
];

export const MODE_TEXT: Readonly<Record<Mode, { readonly name: string; readonly text: string }>> = {
  guided: { name: 'Guided', text: '50 HP, softer strikes, unlimited undo. The Duck speaks up on its own.' },
  standard: { name: 'Standard', text: '40 HP, full strikes, one undo per turn. The Duck waits to be asked.' },
  hard: { name: 'Hard', text: '32 HP, stronger strikes, no undo. The Duck waits to be asked.' },
};

export const REFUSALS: Readonly<Record<Refusal, string>> = {
  'no-focus': 'You have no focus left this turn. Type `end` to finish it. Staging and looking are still free.',
  'too-long': 'That line is over 200 characters. Try a shorter one.',
  'message-too-long': 'Commit messages here can be up to 72 characters. Short ones read better in real Git too.',
  'path-fixed': 'The dungeon keeps its own paths in place. Pick one with `git switch`.',
  'run-over': 'This run is over. Start another one.',
  'no-undo': "There's nothing to undo this turn.",
  'no-turn': "There's no fight here, so there's no turn to end.",
  protected: "That branch is protected, so it only takes merges. Commit on another branch, then merge it in here. Hosting services add this rule. Git doesn't.",
  'one-only': 'You can only take one. Name it, like `git add fire/coal`.',
  'stay-here': 'Finish here first, then walk on.',
  'no-connection': 'There is no connection down here. You can push at a camp.',
  'push-first': 'Run `git push` first, so your stars are safe.',
  'not-in-deck': "That file isn't in your deck. Name one that is, like `fire/ember`.",
  'only-at-camp': 'You can only do that at a camp.',
  'nothing-to-skip': "There's nothing to skip here.",
  'tag-first': 'The run is won. Give it a name with `git tag v1.0`.',
  'pull-only': 'Someone else has pushed too, and the dungeon keeps your commits as they are. `git pull` brings theirs in.',
};

export const SECRETS: Readonly<Record<Secret, string>> = {
  gud: 'You got gud. 1 extra focus this turn.',
  'gud-again': "You're as gud as you'll get this run.",
  sudo: 'You are not in the sudoers file. The slime has been told.',
  'rm-rf': 'The lights flicker. The dungeon is still here.',
};

export const ROOM_NAMES: Readonly<Record<'camp' | 'chest', string>> = { camp: 'Camp', chest: 'Chest' };

export const ROOM_TEXT: Readonly<Record<Room['kind'], string>> = {
  fight: 'Win a file',
  elite: 'Elite, a relic',
  boss: 'End of the act',
  incident: 'Hides a relic',
  camp: 'Push and rest',
  chest: 'A free relic',
};

export interface MoveText {
  readonly label: string;
  readonly effect: string;
}

const files = (count: number): string => (count === 1 ? '1 file' : `${count} files`);

/** What several strikes of the same strength come to. */
export const strikeEffect = (loss: number): string => (loss === 0 ? 'Your block absorbs all of it.' : `You lose ${loss} HP.`);

/** A hard reset to an earlier commit takes commits away, not only uncommitted work. */
function describeRewind(heals: number, s: Situation): string {
  const dirty = s.files.filter((file) => file.state !== 'untracked').length;
  const wiped = dirty === 0 ? '' : ` ${files(dirty)} you haven't committed will be lost.`;
  const where = s.branch === null ? 'HEAD goes back 2 commits.' : `\`${s.branch}\` goes back 2 commits.`;
  return `${where}${heals > 0 ? ` That heals ${heals} HP.` : ''}${wiped}`;
}

/** What a Git command typed by an enemy will do to the player's repository. */
function describeCommand({ command, works, heals }: Extract<Intent, { kind: 'git' }>, s: Situation): MoveText {
  const say = (effect: string): MoveText => ({ label: command, effect });
  if (!works) return say('Git will refuse this.');
  if (command.startsWith('git branch -D')) return say('The branch goes. Its commits stay in the reflog for a while.');
  if (command === 'git checkout --detach') return say(s.branch === null ? 'You are on no branch already.' : 'You will stand on no branch. Commits you make there belong to none.');
  if (command.startsWith('git reset --hard ')) return say(describeRewind(heals, s));
  if (command === 'git reset --hard') {
    const all = s.files.filter((file) => file.state !== 'untracked').length;
    return say(all === 0 ? 'Nothing uncommitted to lose.' : `${files(all)} you haven't committed will be lost, staged or not.`);
  }
  const loose = s.files.filter((file) => file.state === 'unstaged').length;
  return say(loose === 0 ? 'No unstaged changes to lose.' : `${files(loose)} with unstaged changes will be undone.`);
}

/** What an enemy's next move will do, given the state right now. */
export function describeMove(next: Intent, s: Situation): MoveText {
  switch (next.kind) {
    case 'strike': {
      const softened = next.strength - next.loss;
      if (next.loss === 0) return { label: `strike ${next.strength}`, effect: 'Your block absorbs all of it.' };
      return {
        label: `strike ${next.strength}`,
        effect: softened > 0 ? `Block takes ${softened}, you lose ${next.loss} HP.` : `You lose ${next.loss} HP.`,
      };
    }
    case 'git':
      return describeCommand(next, s);
    case 'drop':
      return { label: `drop ${next.name}`, effect: `A bug lands in your working tree. Committed, it costs ${next.hurt} HP a turn.` };
    case 'disguise':
      return { label: 'swap a card', effect: 'One of your next cards will be a bug marked ???' };
    case 'sabotage':
      return { label: `commit ${next.name}`, effect: `A bug lands on \`${s.branch ?? 'HEAD'}\` and costs ${next.hurt} HP a turn. Staged files stay staged.` };
    case 'crack':
      return { label: 'commit a cracked copy', effect: `One file from your latest commit says \`hurt ${next.hurt}\` on its branch.` };
    case 'tangle':
      return { label: `commit ${next.path}`, effect: next.works ? 'Its branch moves on, so your next merge needs a rebase first.' : 'It can\'t while you stand on its branch.' };
  }
}

const HELP: Readonly<Record<string, string>> = {
  slime: 'Stage your files with `git add .` and commit them before you end the turn.',
  gremlin: 'Commit `guard/` files on the turns it strikes, and `fire/` files in between.',
  imp: 'It strikes on two turns out of three. Keep `guard/` files staged for those turns.',
  monolith: 'Its armour takes 4 off every commit. Save up `fire/` files and land them together.',
  bats: 'Commit on one branch, then `git switch` to the next bat and `git merge` that branch in.',
  reaper: 'Run `git stash` before its reset and `git stash pop` after, so your files add up.',
  saboteur: '`git revert` its bug at once, and keep `guard/` files for the two strikes in a row.',
  knight: 'Prepare on `main`, then switch to `mirror` and merge. Keep the line from `main` in a conflict.',
  hydra: 'Save up commits on `main`, then merge `main` into all three heads in one turn.',
  magpie: 'Look at `git log nest` and `git cherry-pick` the one good commit on your first turn.',
  tide: 'Your teammate pushes damage to `origin` every turn. `git pull` lands all of it for 1 focus.',
  spaghetti: 'Save up commits on `feature`, then `git rebase main`, switch and merge. A straight history leaves it no armour.',
  pruner: 'Three strong commits sit on `storm`. `git reflog` finds them after the branch is gone, and `git merge` lands them.',
  king: 'Before he resets, step off `main` with `git switch -c shelter`. Then he only rewinds a branch you don\'t need.',
  mimic: 'After it swaps a card you get two strikes in a row. Commit `guard/` files for both.',
};

/** One or two sentences: what killed the player, and what would have helped. */
export function explainDeath(cause: DeathCause, name: string): readonly [string, string] {
  const { strength } = cause;
  if (cause.by === 'bugs') {
    return ['A bug in your current commit drained your last HP.', '`git revert` undoes a commit that brought a bug in.'];
  }
  if (cause.away !== null) {
    const where = cause.away === 'a detached HEAD' ? 'You were on a detached HEAD' : `You were on \`${cause.away}\``;
    return [
      `${where}, but the ${name} stood on \`${cause.stood}\`, so your last commits never arrived there.`,
      `Go there with \`git switch ${cause.stood}\`, then bring your commits over with \`git merge\`.`,
    ];
  }
  if (cause.lostTo !== null && cause.lost.length > 0) {
    if (cause.lostTo === 'git reset --hard') {
      return [
        `The ${name} ran \`git reset --hard\` and wiped ${files(cause.lost.length)} you hadn't committed. Then it struck for ${strength}.`,
        'Commits survive a hard reset, and so does the stash. Use one of them before it comes.',
      ];
    }
    return [
      `The ${name} ran \`${cause.lostTo}\` and undid ${files(cause.lost.length)} you hadn't staged. Then it struck for ${strength}.`,
      'Staged files survive `git restore .` so run `git add` first.',
    ];
  }
  return [`The ${name} struck for ${strength}, and you didn't have enough block left.`, HELP[cause.enemy] ?? 'Commit `guard/` files before a strike.'];
}
