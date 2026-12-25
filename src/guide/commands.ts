import { graph } from './graph';
import type { Graph } from './graph';

// Every command on the page with the pictures. {Curly brackets} mark the parts to change.
// The tests run each command in real Git and compare what happens with these pictures.

export type Place = 'folder' | 'staged' | 'commits' | 'stash';
export interface File {
  readonly name: string;
  readonly at: Place;
  /** What's special about it: new, changed, saved ... */
  readonly is: string;
}
export interface Scene {
  readonly files?: { readonly places: readonly Place[]; readonly cards: readonly File[]; /** False before `git init`. */ readonly watched: boolean };
  readonly graph?: Graph | null;
  readonly hub?: { readonly graph: Graph | null; readonly linked: boolean };
}
export interface Command {
  readonly id: string;
  readonly line: string;
  readonly does: string;
  /** Something to look out for. */
  readonly careful?: string;
  /** Other words someone might search for. */
  readonly find?: string;
  readonly before?: Scene;
  readonly after?: Scene;
  /** What Git prints, for commands that only show something. */
  readonly says?: readonly string[];
}
export interface Group {
  readonly name: string;
  readonly commands: readonly Command[];
}
export interface Level {
  readonly id: string;
  readonly name: string;
  readonly about: string;
  readonly groups: readonly Group[];
}

const files = (cards: readonly File[], places: readonly Place[] = ['folder', 'staged', 'commits'], watched = true): Scene => ({ files: { places, cards, watched } });
const file = (name: string, at: Place, is: string): File => ({ name, at, is });
const PAGE = 'page.html';
const STASH: readonly Place[] = ['folder', 'staged', 'stash'];

const FORK = 'A B C D:B/1 E/1';
const TIPS = { main: 'C', search: 'E' };

export const LEVELS: readonly Level[] = [
  {
    id: 'basic',
    name: 'Basic',
    about: 'Save your work, use branches and share it on GitHub.',
    groups: [
      {
        name: 'Start a project',
        commands: [
          { id: 'init', line: 'git init', does: 'Makes Git watch this folder.', find: 'new create begin repository', before: files([file(PAGE, 'folder', 'not watched')], undefined, false), after: files([file(PAGE, 'folder', 'new')]) },
          { id: 'clone', line: 'git clone {address}', does: 'Copies a project from GitHub into a new folder.', find: 'download get copy', before: { graph: null, hub: { graph: graph('A B', { main: 'B' }, null), linked: false } }, after: { graph: graph('A B', { main: 'B', 'origin/main': 'B' }), hub: { graph: graph('A B', { main: 'B' }, null), linked: true } } },
        ],
      },
      {
        name: 'Save your work',
        commands: [
          { id: 'status', line: 'git status', does: 'Shows what is new, changed or staged. It never changes anything.', find: 'look see check', says: ['On branch main', 'Changes not staged for commit:', '\tmodified:   page.html', 'Untracked files:', '\tnew.html'] },
          { id: 'add', line: 'git add {page.html}', does: 'Picks a file for the next save.', find: 'stage', before: files([file(PAGE, 'folder', 'changed'), file('new.html', 'folder', 'new')]), after: files([file(PAGE, 'staged', 'changed'), file('new.html', 'folder', 'new')]) },
          { id: 'add-all', line: 'git add .', does: 'Picks everything in this folder.', careful: 'Look at `git status` first, so no passwords slip in.', find: 'stage all', before: files([file(PAGE, 'folder', 'changed'), file('new.html', 'folder', 'new')]), after: files([file(PAGE, 'staged', 'changed'), file('new.html', 'staged', 'new')]) },
          { id: 'commit', line: 'git commit -m "{What you did}"', does: 'Saves everything you picked.', find: 'save message', before: files([file(PAGE, 'staged', 'changed')]), after: files([file(PAGE, 'commits', 'saved')]) },
          { id: 'diff', line: 'git diff', does: "Shows changes you haven't picked yet.", find: 'compare what changed', says: [' <h1>Plants</h1>', '-<p>Water me</p>', '+<p>Water me now</p>'] },
          { id: 'log', line: 'git log', does: 'Lists the past saves, newest first. If it fills the screen, press `q` to leave.', find: 'history past commits', says: ['commit 7c09af155af8d0053cb118e8ab0818a6bdcf0696', 'Author: Sam <x@example.com>', 'Date:   Sun Jan 4 09:00:00 2026 +0000', '    Add help'] },
        ],
      },
      {
        name: 'Undo before you save',
        commands: [
          { id: 'restore', line: 'git restore {page.html}', does: "Throws away changes you haven't picked yet.", careful: 'Those changes are gone for good.', find: 'undo discard reset checkout', before: files([file(PAGE, 'folder', 'changed')]), after: files([]) },
          { id: 'unstage', line: 'git restore --staged {page.html}', does: 'Takes a file out of the next save. Its changes stay.', find: 'undo add unstage', before: files([file(PAGE, 'staged', 'changed')]), after: files([file(PAGE, 'folder', 'changed')]) },
        ],
      },
      {
        name: 'Use branches',
        commands: [
          { id: 'branch', line: 'git switch -c {search}', does: 'Makes a new branch and moves you there.', find: 'create branch checkout -b', before: { graph: graph('A B', { main: 'B' }) }, after: { graph: graph('A B', { main: 'B', search: 'B' }, 'search') } },
          { id: 'switch', line: 'git switch {main}', does: 'Moves you to another branch. The files in your folder change with it.', find: 'change branch checkout', before: { graph: graph(FORK, TIPS, 'search') }, after: { graph: graph(FORK, TIPS) } },
          { id: 'merge', line: 'git merge {search}', does: "Brings another branch into the one you're on, with a commit that joins both. If a text editor opens, save and close it.", careful: 'If both changed the same line, Git asks you to choose. `git merge --abort` goes back.', find: 'join combine conflict', before: { graph: graph(FORK, TIPS) }, after: { graph: graph(`${FORK} M:C+E`, { main: 'M', search: 'E' }) } },
          { id: 'merge-fast', line: 'git merge {search}', does: "When your branch has nothing new of its own, it just moves forward. Git calls this a fast-forward.", find: 'join combine fast-forward', before: { graph: graph('A B D/1 E/1', { main: 'B', search: 'E' }) }, after: { graph: graph('A B D/1 E/1', { main: 'E', search: 'E' }) } },
        ],
      },
      {
        name: 'Share on GitHub',
        commands: [
          { id: 'remote', line: 'git remote add origin {address}', does: 'Connects this folder to an empty repository on GitHub, once.', find: 'connect link', before: { graph: graph('A B', { main: 'B' }), hub: { graph: null, linked: false } }, after: { graph: graph('A B', { main: 'B' }), hub: { graph: null, linked: true } } },
          { id: 'push-first', line: 'git push -u origin {main}', does: 'Sends a branch to GitHub for the first time.', find: 'upload send upstream', before: { graph: graph('A B', { main: 'B' }), hub: { graph: null, linked: true } }, after: { graph: graph('A B', { main: 'B', 'origin/main': 'B' }), hub: { graph: graph('A B', { main: 'B' }, null), linked: true } } },
          { id: 'push', line: 'git push', does: 'Sends your new commits to GitHub.', find: 'upload send', before: { graph: graph('A B C', { main: 'C', 'origin/main': 'B' }), hub: { graph: graph('A B', { main: 'B' }, null), linked: true } }, after: { graph: graph('A B C', { main: 'C', 'origin/main': 'C' }), hub: { graph: graph('A B C', { main: 'C' }, null), linked: true } } },
          { id: 'pull', line: 'git pull', does: 'Gets new commits from GitHub and adds them to your branch.', find: 'download get update', before: { graph: graph('A B', { main: 'B', 'origin/main': 'B' }), hub: { graph: graph('A B C', { main: 'C' }, null), linked: true } }, after: { graph: graph('A B C', { main: 'C', 'origin/main': 'C' }), hub: { graph: graph('A B C', { main: 'C' }, null), linked: true } } },
        ],
      },
    ],
  },
  {
    id: 'intermediate',
    name: 'Intermediate',
    about: 'Fix mistakes after saving, and keep things tidy.',
    groups: [
      {
        name: 'Fix your mistakes',
        commands: [
          { id: 'amend', line: 'git commit --amend -m "{Better note}"', does: 'Replaces your last commit. Anything you picked goes in too.', careful: "Only do this before you push. It makes a new commit, so others would still have the old one.", find: 'change message typo last commit forgot file', before: { graph: graph('A B C', { main: 'C' }) }, after: { graph: graph("A B C/1! C':B", { main: "C'" }) } },
          { id: 'revert', line: 'git revert --no-edit {HEAD}', does: 'Undoes a commit with a new one. This is the safe way for commits you already pushed.', find: 'undo commit back pushed', before: { graph: graph('A B C', { main: 'C' }) }, after: { graph: graph('A B C R', { main: 'R' }) } },
          { id: 'reset-soft', line: 'git reset --soft HEAD~1', does: 'Takes back your last commit. Its changes stay staged, ready to save again.', careful: 'Only do this before you push.', find: 'undo commit keep changes uncommit', before: { graph: graph('A B C', { main: 'C' }), ...files([], ['folder', 'staged']) }, after: { graph: graph('A B C!', { main: 'B' }), ...files([file('C.txt', 'staged', 'new')], ['folder', 'staged']) } },
          { id: 'stash', line: 'git stash', does: 'Puts your unsaved changes aside, so your folder is clean.', careful: 'New files stay behind. `git stash -u` takes them too.', find: 'shelve save for later clean', before: files([file(PAGE, 'folder', 'changed')], STASH), after: files([file(PAGE, 'stash', 'put aside')], STASH) },
          { id: 'stash-pop', line: 'git stash pop', does: 'Brings back what you put aside last.', find: 'unstash get back', before: files([file(PAGE, 'stash', 'put aside')], STASH), after: files([file(PAGE, 'folder', 'changed')], STASH) },
        ],
      },
      {
        name: 'Look closer',
        commands: [
          { id: 'graph', line: 'git log --oneline --graph --all', does: 'Draws every branch, with one line for each commit.', find: 'history tree picture visual', says: ['* 7c09af1 Add help', '| * 76d9763 Add search', '|/  ', '* b69dc61 Add text', '* 0f5718a Add page'] },
          { id: 'show', line: 'git show {b69dc61}', does: 'Shows one commit and what it changed. The id comes from `git log`.', find: 'inspect commit details', says: ['commit b69dc617d4f434451881b39e24936a358eb54675', 'Author: Sam <x@example.com>', '    Add text', ' <h1>Plants</h1>', '+<p>Water me</p>'] },
          { id: 'diff-staged', line: 'git diff --staged', does: 'Shows what the next commit will save.', find: 'compare cached picked', says: [' <h1>Plants</h1>', '-<p>Water me</p>', '+<p>Water me now</p>'] },
          { id: 'branches', line: 'git branch', does: "Lists your branches. The star marks the one you're on.", find: 'list see', says: ['* main', '  search'] },
        ],
      },
      {
        name: 'Keep it tidy',
        commands: [
          { id: 'fetch', line: 'git fetch', does: "Gets the news from GitHub, but doesn't change your own branches. `git pull` does this and then merges.", find: 'download check remote', before: { graph: graph('A B', { main: 'B', 'origin/main': 'B' }), hub: { graph: graph('A B C', { main: 'C' }, null), linked: true } }, after: { graph: graph('A B C', { main: 'B', 'origin/main': 'C' }), hub: { graph: graph('A B C', { main: 'C' }, null), linked: true } } },
          { id: 'branch-delete', line: 'git branch -d {search}', does: 'Deletes a branch you have merged. Its commits stay.', find: 'remove clean up', before: { graph: graph(`${FORK} M:C+E`, { main: 'M', search: 'E' }) }, after: { graph: graph(`${FORK} M:C+E`, { main: 'M' }) } },
          { id: 'tag', line: 'git tag {v1.0}', does: 'Gives this commit a name that never moves, such as a version.', careful: '`git push` leaves tags out. Send one with `git push origin v1.0`.', find: 'version release', before: { graph: graph('A B C', { main: 'C' }) }, after: { graph: graph('A B C', { main: 'C', 'v1.0': 'C' }) } },
        ],
      },
    ],
  },
  {
    id: 'expert',
    name: 'Expert',
    about: 'Rewrite history, and rescue work that looks lost.',
    groups: [
      {
        name: 'Rewrite history',
        commands: [
          { id: 'rebase', line: 'git rebase {main}', does: 'Copies the commits of your branch onto the end of another one, for a straight history.', careful: "Never rebase commits that others already use. If it goes wrong, `git rebase --abort` goes back.", find: 'straight linear move', before: { graph: graph(FORK, TIPS, 'search') }, after: { graph: graph("A B C D:B/2! E/2! D':C/1 E'/1", { main: 'C', search: "E'" }, 'search') } },
          { id: 'squash', line: 'git rebase -i HEAD~2', does: 'Opens a list of your last two commits. Change `pick` to `squash` on the second line, save and close it, and they become one.', careful: 'Only do this before you push. If you land in Vim, press `i` to type, then Escape and `:wq` to save and close.', find: 'squash join combine interactive reorder', before: { graph: graph('A B C', { main: 'C' }) }, after: { graph: graph('A B/1! C/1! BC:A', { main: 'BC' }) } },
          { id: 'cherry-pick', line: 'git cherry-pick {a1b2c3d}', does: 'Copies one commit to the branch you are on. Here it is D.', find: 'copy single commit', before: { graph: graph(FORK, TIPS) }, after: { graph: graph("A B C D:B/1 E/1 D':C", { main: "D'", search: 'E' }) } },
          { id: 'force', line: 'git push --force-with-lease', does: 'Replaces the branch on GitHub after you rewrote yours. It stops if someone else pushed something you have not seen.', careful: 'Never do this on a branch that others use. Avoid plain `--force`, because it never checks.', find: 'overwrite push rejected', before: { graph: graph("A B C/1 C':B", { main: "C'", 'origin/main': 'C' }), hub: { graph: graph('A B C', { main: 'C' }, null), linked: true } }, after: { graph: graph("A B C/1! C':B", { main: "C'", 'origin/main': "C'" }), hub: { graph: graph("A B C/1! C':B", { main: "C'" }, null), linked: true } } },
        ],
      },
      {
        name: 'Save the day',
        commands: [
          { id: 'reset-hard', line: 'git reset --hard HEAD~1', does: 'Throws away your last commit and every unsaved change.', careful: 'Unsaved changes are gone for good. A lost commit can come back with `git reflog`.', find: 'undo delete commit discard', before: { graph: graph('A B C', { main: 'C' }), ...files([file('A.txt', 'folder', 'changed')], ['folder', 'staged']) }, after: { graph: graph('A B C!', { main: 'B' }), ...files([], ['folder', 'staged']) } },
          { id: 'reflog', line: 'git reflog', does: 'Lists everywhere you have been, also commits that no branch leads to. Git keeps those for some weeks.', find: 'lost recover deleted history', says: ['7c09af1 HEAD@{0}: commit: Add help', 'b69dc61 HEAD@{1}: checkout: moving from search to main', '76d9763 HEAD@{2}: commit: Add search'] },
          { id: 'rescue', line: 'git switch -c {rescue} {a1b2c3d}', does: 'Makes a branch at any commit. With an id from `git reflog`, it brings back a lost one.', find: 'recover lost deleted restore', before: { graph: graph('A B C!', { main: 'B' }) }, after: { graph: graph('A B C', { main: 'B', rescue: 'C' }, 'rescue') } },
          { id: 'old-file', line: 'git restore --source {HEAD~1} {page.html}', does: 'Brings back an older version of one file. Save it if you want to keep it.', find: 'previous old version checkout', before: files([]), after: files([file(PAGE, 'folder', 'changed')]) },
        ],
      },
      {
        name: 'Be a detective',
        commands: [
          { id: 'blame', line: 'git blame {page.html}', does: 'Shows who last changed each line, and in which commit.', find: 'who wrote author line', says: ['^0f5718a (Leo 2026-01-01 09:00:00 +0000 1) <h1>Plants</h1>', 'b69dc617 (Sam 2026-01-02 09:00:00 +0000 2) <p>Water me</p>'] },
          { id: 'detach', line: 'git switch --detach {a1b2c3d}', does: 'Visits an old commit to look around. `git switch main` brings you home.', careful: 'You are on no branch here, so make one before you save anything.', find: 'old version time travel checkout detached head', before: { graph: graph('A B C', { main: 'C' }) }, after: { graph: graph('A B C', { main: 'C' }, 'B') } },
          { id: 'bisect', line: 'git bisect start {HEAD} {v1.0}', does: 'Finds the commit that broke something, between a bad one and a good one. Git takes you to the middle.', careful: 'Test it, say `git bisect good` or `git bisect bad`, and repeat. `git bisect reset` ends it.', find: 'search bug broke find', before: { graph: graph('A B C D E', { main: 'E', 'v1.0': 'A' }) }, after: { graph: graph('A B C D E', { main: 'E', 'v1.0': 'A' }, 'C') } },
        ],
      },
    ],
  },
];

export const COMMANDS: readonly Command[] = LEVELS.flatMap(({ groups }) => groups.flatMap(({ commands }) => commands));

/** Whether a command has every word someone looks for. */
export function matches({ line, does, careful = '', find = '' }: Command, search: string): boolean {
  const text = `${line} ${does} ${careful} ${find}`.replace(/[{}`]/g, '').toLowerCase();
  return search.toLowerCase().split(/\s+/).filter(Boolean).every((word) => text.includes(word));
}
