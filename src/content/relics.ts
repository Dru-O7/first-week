import type { RelicDef, RelicId } from '../game/index';

const list: readonly RelicDef[] = [
  {
    id: 'gitignore',
    name: '.gitignore',
    effect: '`git add .` skips `*.bug` files.',
    real: 'A `.gitignore` file lists the files Git should leave alone.',
    stars: 0,
    powers: { ignore: ['*.bug'] },
  },
  {
    id: 'hook',
    name: 'Pre-commit hook',
    effect: 'Stops the first commit in each fight that contains a bug.',
    real: 'A pre-commit hook is a script Git runs first. If it fails, there is no commit.',
    stars: 0,
    powers: { hook: true },
  },
  {
    id: 'worktree',
    name: 'Worktree',
    effect: 'One more file changes each turn.',
    real: '`git worktree` checks out a second branch in its own folder, so you can work on both.',
    stars: 0,
    powers: { files: 1 },
  },
  {
    id: 'ci',
    name: 'CI runner',
    effect: 'Every commit without bugs also gives `block 2`.',
    real: 'A CI server runs your tests on every commit you push.',
    stars: 0,
    powers: { ci: 2 },
  },
  {
    id: 'blame',
    name: 'Blame',
    effect: 'Shows the next two moves of every enemy.',
    real: '`git blame` shows which commit last changed each line of a file.',
    stars: 0,
    powers: { foresight: true },
  },
  {
    id: 'signed',
    name: 'Signed commits',
    effect: 'A commit with exactly one file ignores armour.',
    real: 'Signing a commit proves who made it.',
    stars: 5,
    powers: { signed: true },
  },
  {
    id: 'lfs',
    name: 'Git LFS',
    effect: 'The working tree holds 12 changed files instead of 8.',
    real: 'Git LFS keeps big files outside the repository and stores a small pointer instead.',
    stars: 10,
    powers: { space: 4 },
  },
  {
    id: 'charm',
    name: 'Reflog charm',
    effect: 'Once per run, dying rewinds the fight to its start.',
    real: '`git reflog` lists everywhere HEAD has been, so you can go back.',
    stars: 15,
    powers: { charm: true },
  },
];

export const RELICS: Readonly<Record<RelicId, RelicDef>> = Object.fromEntries(list.map((relic) => [relic.id, relic]));
