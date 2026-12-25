import type { Skill } from './tasks';

// What the player takes home: the cheat sheet, and the steps for a first project of their own.
// {Curly brackets} mark the parts to change. The screen shows them in yellow.

/** The line without its marks, ready to copy. */
export const plainLine = (line: string): string => line.replace(/[{}]/g, '');

export interface Entry {
  /** A command, or the name of something without one. */
  readonly name: string;
  readonly does: string;
  readonly typed: boolean;
}
const command = (name: string, does: string): Entry => ({ name, does, typed: true });
const thing = (name: string, does: string): Entry => ({ name, does, typed: false });

export const SHEET: Readonly<Record<Skill, readonly Entry[]>> = {
  init: [command('git init -b main', 'Makes Git watch this folder, with a branch called `main`.')],
  status: [command('git status', 'Shows what is new, changed or staged.')],
  add: [command('git add {file.txt}', 'Picks a file for the next save.')],
  commit: [command('git commit -m "{What you did}"', 'Saves everything you picked.')],
  diff: [command('git diff', "Shows changes you haven't picked yet.")],
  log: [command('git log', 'Lists the past saves. If it fills the screen, press `q` to leave.')],
  restore: [command('git restore {file.txt}', "Undoes changes you haven't picked yet. They're gone for good.")],
  unstage: [command('git restore --staged {file.txt}', 'Takes a file out of the next save. Its changes stay.')],
  branch: [command('git switch -c {my-branch}', 'Makes a new branch and moves you there.')],
  switch: [command('git switch {main}', 'Moves you to another branch.')],
  merge: [command('git merge {my-branch}', "Brings that branch into the one you're on.")],
  conflict: [thing('Merge conflict', 'In the file, keep the lines you want and delete the `<<<<`, `====` and `>>>>` lines. Then use `git add` and `git commit`.')],
  'new-repo': [thing('Repository', 'A project on GitHub. Tap **New repository** and give it a name.')],
  remote: [command('git remote add origin {address}', 'Connects this folder to GitHub, once.')],
  push: [command('git push -u origin {my-branch}', 'Sends a branch to GitHub for the first time.'), command('git push', 'Sends your new commits after that.')],
  pull: [command('git pull', 'Gets new commits from GitHub.'), command('git pull --no-rebase', 'Merges them, when `git pull` stops because you both have new commits.')],
  clone: [command('git clone {address}', 'Copies a project into a new folder. Go in with `cd` and its name.')],
  'open-pull': [thing('Pull request', 'Asks to add your branch to `main`. Push it, then tap **Compare & pull request**.')],
  'merge-pull': [thing('Merging it', 'Tap **Merge pull request**. Then use `git switch main` and `git pull`.')],
  issue: [thing('Issue', 'Reports a bug or an idea. A pull request that says `Fixes #1` closes issue 1 when you merge it.')],
  amend: [command('git commit --amend -m "{New message}"', 'Replaces your last commit. Only do this before you push.')],
  stash: [command('git stash', 'Puts unsaved changes aside.')],
  'stash-pop': [command('git stash pop', 'Brings them back.')],
  revert: [command('git revert --no-edit {HEAD}', 'Undoes a commit with a new one. Safe after a push.')],
  'reset-soft': [command('git reset --soft HEAD~{1}', 'Takes back your last commits and keeps their changes staged. Only do this before you push.')],
  'diff-staged': [command('git diff --staged', 'Shows what the next commit will save.')],
  graph: [command('git log --oneline --graph', 'Draws your commits. Add `--all` to see every branch.')],
  show: [command('git show {a1b2c3d}', 'Shows what a commit changed. Without an id, it takes the last one.')],
  fetch: [command('git fetch', 'Gets the news from GitHub, but leaves your files alone.')],
  'branch-delete': [command('git branch -d {my-branch}', 'Deletes a branch that is merged.')],
  tag: [command('git tag {v1.0}', 'Gives this commit a name that stays.')],
  rebase: [command('git rebase {main}', 'Puts your branch on top of another one. Only for your own branches.')],
  force: [command('git push --force-with-lease', 'Replaces commits on GitHub after you changed them here. Never do this on a branch that others use.')],
  'cherry-pick': [command('git cherry-pick {a1b2c3d}', "Copies one commit to the branch you're on.")],
  squash: [command('git rebase -i HEAD~{2}', 'Opens a list of your last commits. Change `pick` to `squash` to join one with the one above. Only do this before you push.')],
  blame: [command('git blame {file.txt}', 'Shows who last changed each line.')],
  'reset-hard': [command('git reset --hard {HEAD~1}', 'Goes to another commit and throws away the ones after it, with your unsaved changes. Look twice!')],
  reflog: [command('git reflog', 'Lists every commit you were on, even the lost ones.')],
  bisect: [command('git bisect start {HEAD} {v1.0}', 'Searches for the commit that broke something: first a broken one, then one that worked.'), command('git bisect good', 'Says that it works here. The other word is `bad`.'), command('git bisect reset', 'Ends the search and brings you back.')],
};

export interface Todo {
  readonly title: string;
  readonly text: string;
  readonly links?: readonly { readonly name: string; readonly url: string }[];
  readonly warning?: string;
  readonly lines: readonly string[];
}
/** For the player's own project, with the real Git and the real GitHub. */
export const CHECKLIST: readonly Todo[] = [
  {
    title: 'Get Git and GitHub',
    text: 'Install Git and create a GitHub account. Then open Terminal on a Mac, or Git Bash on Windows.',
    links: [
      { name: 'Install Git', url: 'https://git-scm.com/downloads' },
      { name: 'Join GitHub', url: 'https://github.com/signup' },
    ],
    lines: [],
  },
  {
    title: 'Tell Git who you are',
    text: 'Use the email of your GitHub account. Anyone who can see your project can see it too.',
    lines: ['git config --global user.name "{Your Name}"', 'git config --global user.email "{you@example.com}"'],
  },
  {
    title: 'Save your project',
    text: 'Go to your project folder first. The dot in `git add .` picks every file in it.',
    warning: 'Never commit passwords or secret keys. Move them out of the folder before you start.',
    lines: ['cd {your-project-folder}', 'git init -b main', 'git add .', 'git commit -m "First commit"'],
  },
  {
    title: 'Put it on GitHub',
    text: 'Create a new repository on GitHub, and leave it empty: no README. Then use the address it shows you.',
    links: [
      { name: 'New repository', url: 'https://github.com/new' },
      { name: 'Get GitHub CLI', url: 'https://cli.github.com' },
    ],
    warning: "GitHub asks you to sign in the first time you push. If the terminal wants a password, your GitHub password won't work: install GitHub CLI and run `gh auth login`.",
    lines: ['git remote add origin {https://github.com/you/your-project.git}', 'git push -u origin main'],
  },
];
