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
/** Instructions, one step at a time. */
export interface HowTo {
  readonly title: string;
  readonly steps: readonly string[];
  /** What the file in the steps looks like. */
  readonly file?: readonly string[];
}
export interface Command {
  readonly id: string;
  /** What it's for, when the line alone doesn't say. */
  readonly title?: string;
  readonly line: string;
  /** Other lines that belong to it. */
  readonly also?: readonly { readonly line: string; readonly does: string }[];
  readonly how?: HowTo;
  /** A file to make, in place of a line to type. */
  readonly makes?: readonly string[];
  /** Its name in the list on the side, when the line alone isn't clear. */
  readonly short?: string;
  readonly does: string;
  /** Something to look out for. */
  readonly careful?: string;
  /** True when it can destroy work. */
  readonly danger?: true;
  /** Other words someone might search for. */
  readonly find?: string;
  readonly before?: Scene;
  readonly after?: Scene;
  /** What Git prints, for commands that only show something. */
  readonly says?: readonly string[];
}
export interface Topic {
  readonly id: string;
  readonly name: string;
  readonly colour: string;
  readonly commands: readonly Command[];
  readonly note?: string;
}

const files = (cards: readonly File[], places: readonly Place[] = ['folder', 'staged', 'commits'], watched = true): Scene => ({ files: { places, cards, watched } });
const file = (name: string, at: Place, is: string): File => ({ name, at, is });
const PAGE = 'page.html';
const STASH: readonly Place[] = ['folder', 'staged', 'stash'];

const FORK = 'A B C D:B/1 E/1';
const TIPS = { main: 'C', search: 'E' };

/** Grouped by what someone wants to do. */
export const TOPICS: readonly Topic[] = [
  {
    id: 'start',
    name: 'Start a project',
    colour: 'var(--commits)',
    commands: [
      { id: 'config', title: 'Tell Git who you are', line: 'git config --global user.name "{Your Name}"', short: 'config', does: 'Do this once on a new computer, before anything else. Without a name and an email, your first commit usually fails.', also: [{ line: 'git config --global user.email "{you@example.com}"', does: 'Use the email of your GitHub account. People who can see your project can see it too.' }, { line: 'git config --global --list', does: 'Shows what you set.' }], find: 'setup set up name email identity author first', says: ['user.name=Your Name', 'user.email=you@example.com'] },
      { id: 'init', line: 'git init -b main', short: 'init', does: 'Makes Git watch this folder, and calls the first branch `main`. Without `-b main`, some computers call it `master`.', find: 'new create begin repository', before: files([file(PAGE, 'folder', 'not watched')], undefined, false), after: files([file(PAGE, 'folder', 'new')]) },
      { id: 'clone', line: 'git clone {address}', does: 'Copies a project from GitHub into a new folder.', find: 'download get copy', before: { graph: null, hub: { graph: graph('A B', { main: 'B' }, null), linked: false } }, after: { graph: graph('A B', { main: 'B', 'origin/main': 'B' }), hub: { graph: graph('A B', { main: 'B' }, null), linked: true } } },
      {
        id: 'gitignore',
        title: 'Keep files out of Git',
        line: '.gitignore',
        does: 'This is a file, not a command. Git acts as if the files listed in it are not there, so passwords and junk stay out of your commits.',
        careful: 'It only works for files Git is not tracking yet. For the others, use `git rm --cached`.',
        find: 'ignore exclude hide secret password env node_modules',
        how: {
          title: 'How to make one',
          steps: [
            'In the main folder of your project, make a new text file called `.gitignore`. Check that your editor did not turn it into `.gitignore.txt`.',
            'Write one name on each line, like in the example. A `/` at the end means a whole folder, and `*.log` means every file that ends in `.log`.',
            'Run `git status`. The files you listed are gone from it.',
            'Save it like any other file: `git add .gitignore`, then `git commit -m "Add gitignore"`.',
          ],
        },
        makes: ['# Passwords and secret keys', '.env', '', '# Code that npm can download again', 'node_modules/', '', '# Junk', '.DS_Store', '*.log'],
        before: files([file('.env', 'folder', 'new'), file(PAGE, 'folder', 'new')]),
        after: files([file('.env', 'folder', 'ignored'), file(PAGE, 'folder', 'new'), file('.gitignore', 'folder', 'new')]),
      },
    ],
  },
  {
    id: 'save',
    name: 'Save your work',
    colour: 'var(--folder)',
    commands: [
      { id: 'status', line: 'git status', does: 'Shows what is new, changed or staged. It never changes anything.', find: 'look see check', says: ['On branch main', 'Changes not staged for commit:', '\tmodified:   page.html', 'Untracked files:', '\tnew.html'] },
      { id: 'add', line: 'git add {page.html}', does: 'Picks a file for the next save.', find: 'stage', before: files([file(PAGE, 'folder', 'changed'), file('new.html', 'folder', 'new')]), after: files([file(PAGE, 'staged', 'changed'), file('new.html', 'folder', 'new')]) },
      { id: 'add-all', line: 'git add .', does: 'Picks everything in this folder.', careful: 'Look at `git status` first, so no passwords slip in.', find: 'stage all', before: files([file(PAGE, 'folder', 'changed'), file('new.html', 'folder', 'new')]), after: files([file(PAGE, 'staged', 'changed'), file('new.html', 'staged', 'new')]) },
      { id: 'diff', line: 'git diff', does: "Shows changes you haven't picked yet.", find: 'compare what changed', says: [' <h1>Plants</h1>', '-<p>Water me</p>', '+<p>Water me now</p>'] },
      { id: 'diff-staged', line: 'git diff --staged', does: 'Shows what the next commit will save.', find: 'compare cached picked', says: [' <h1>Plants</h1>', '-<p>Water me</p>', '+<p>Water me now</p>'] },
      { id: 'commit', line: 'git commit -m "{What you did}"', does: 'Saves everything you picked.', find: 'save message', before: files([file(PAGE, 'staged', 'changed')]), after: files([file(PAGE, 'commits', 'saved')]) },
    ],
  },
  {
    id: 'undo',
    name: 'Undo and fix',
    colour: 'var(--staged)',
    commands: [
      { id: 'restore', line: 'git restore {page.html}', does: "Throws away changes you haven't picked yet.", careful: 'Those changes are gone for good.', danger: true, find: 'undo discard reset checkout', before: files([file(PAGE, 'folder', 'changed')]), after: files([]) },
      { id: 'unstage', line: 'git restore --staged {page.html}', does: 'Takes a file out of the next save. Its changes stay.', find: 'undo add unstage', before: files([file(PAGE, 'staged', 'changed')]), after: files([file(PAGE, 'folder', 'changed')]) },
      { id: 'amend', line: 'git commit --amend -m "{Better note}"', does: 'Replaces your last commit. Anything you picked goes in too.', careful: "Only do this before you push. It makes a new commit, so others would still have the old one.", find: 'change message typo last commit forgot file', before: { graph: graph('A B C', { main: 'C' }) }, after: { graph: graph("A B C/1! C':B", { main: "C'" }) } },
      { id: 'revert', line: 'git revert --no-edit {HEAD}', does: 'Undoes a commit with a new one. This is the safe way for commits you already pushed.', find: 'undo commit back pushed', before: { graph: graph('A B C', { main: 'C' }) }, after: { graph: graph('A B C R', { main: 'R' }) } },
      { id: 'reset-soft', line: 'git reset --soft HEAD~1', does: 'Takes back your last commit. Its changes stay staged, ready to save again.', careful: 'Only do this before you push.', find: 'undo commit keep changes uncommit', before: { graph: graph('A B C', { main: 'C' }), ...files([], ['folder', 'staged']) }, after: { graph: graph('A B C!', { main: 'B' }), ...files([file('C.txt', 'staged', 'new')], ['folder', 'staged']) } },
      { id: 'reset-hard', line: 'git reset --hard HEAD~1', does: 'Throws away your last commit and the unsaved changes in files that Git tracks. New files you never staged stay.', careful: 'Those changes are gone for good. A lost commit can come back with `git reflog`.', danger: true, find: 'undo delete commit discard', before: { graph: graph('A B C', { main: 'C' }), ...files([file('A.txt', 'folder', 'changed')], ['folder', 'staged']) }, after: { graph: graph('A B C!', { main: 'B' }), ...files([], ['folder', 'staged']) } },
      { id: 'old-file', line: 'git restore --source {HEAD~1} {page.html}', does: 'Brings back an older version of one file. Commit it if you want to keep it.', careful: 'Unsaved changes in that file are gone for good, so commit them first.', danger: true, find: 'previous old version checkout', before: files([]), after: files([file(PAGE, 'folder', 'changed')]) },
      { id: 'untrack', title: 'Stop tracking a file', line: 'git rm --cached {.env}', does: 'Takes a file out of Git that you committed by mistake, but keeps it on your computer. Commit afterwards, and add the file to `.gitignore`.', careful: 'The file stays in your old commits. If it held a password, change that password.', find: 'untrack remove delete secret password committed mistake', before: files([file('.env', 'commits', 'saved')]), after: files([file('.env', 'staged', 'removed'), file('.env', 'folder', 'new')]) },
      { id: 'clean', title: 'Delete new files', line: 'git clean -n', does: 'Shows which new files would be deleted, but deletes nothing yet.', also: [{ line: 'git clean -f', does: 'Really deletes them. Add `-d` for new folders too.' }], careful: 'After `git clean -f`, those files are gone for good, because Git never had a copy. Always look with `-n` first.', danger: true, find: 'untracked remove delete junk', says: ['Would remove new.html'] },
    ],
  },
  {
    id: 'aside',
    name: 'Put work aside',
    colour: 'var(--folder)',
    commands: [
      { id: 'stash', line: 'git stash', does: 'Puts your unsaved changes aside, so your folder is clean.', careful: 'New files stay behind. `git stash -u` takes them too.', find: 'shelve save for later clean', before: files([file(PAGE, 'folder', 'changed')], STASH), after: files([file(PAGE, 'stash', 'put aside')], STASH) },
      { id: 'stash-pop', line: 'git stash pop', does: 'Brings back what you put aside last.', find: 'unstash get back', before: files([file(PAGE, 'stash', 'put aside')], STASH), after: files([file(PAGE, 'folder', 'changed')], STASH) },
    ],
  },
  {
    id: 'use-branches',
    name: 'Use branches',
    colour: 'var(--commits)',
    note: 'Older guides use `git checkout` for this. Today `git switch` changes branches, and `git restore` undoes changes in files.',
    commands: [
      { id: 'branches', line: 'git branch', does: "Lists your branches. The star marks the one you're on.", find: 'list see', says: ['* main', '  search'] },
      { id: 'branch', line: 'git switch -c {search}', does: 'Makes a new branch and moves you there.', find: 'create branch checkout -b', before: { graph: graph('A B', { main: 'B' }) }, after: { graph: graph('A B', { main: 'B', search: 'B' }, 'search') } },
      { id: 'switch', line: 'git switch {main}', does: 'Moves you to another branch. The files in your folder change with it.', find: 'change branch checkout', before: { graph: graph(FORK, TIPS, 'search') }, after: { graph: graph(FORK, TIPS) } },
      { id: 'merge', line: 'git merge {search}', does: "Brings another branch into the one you're on, with a commit that joins both. If a text editor opens, save and close it.", careful: 'If both changed the same line, Git stops and asks you to choose.', how: { title: 'How to fix a conflict', steps: ['Open the file that Git names. Between the marks you see your line first, then the one from the other branch.', 'Keep what you want, and delete the three lines with the marks.', 'Run `git add` with the name of the file, then `git commit`.'], file: ['<<<<<<< HEAD', '<p>Water me daily</p>', '=======', '<p>Water me weekly</p>', '>>>>>>> search'] }, find: 'join combine conflict', before: { graph: graph(FORK, TIPS) }, after: { graph: graph(`${FORK} M:C+E`, { main: 'M', search: 'E' }) } },
      { id: 'merge-abort', title: 'Get out of a merge', line: 'git merge --abort', does: 'Stops a merge with a conflict, and puts everything back to how it was before.', find: 'cancel stop conflict undo back', before: files([file(PAGE, 'folder', 'conflict')]), after: files([]) },
      { id: 'merge-fast', title: 'Merge without a new commit', line: 'git merge {search}', short: 'merge (fast-forward)', does: "When your branch has nothing new of its own, it just moves forward. Git calls this a fast-forward.", find: 'join combine fast-forward', before: { graph: graph('A B D/1 E/1', { main: 'B', search: 'E' }) }, after: { graph: graph('A B D/1 E/1', { main: 'E', search: 'E' }) } },
      { id: 'branch-delete', line: 'git branch -d {search}', does: 'Deletes a branch you have merged. Its commits stay.', find: 'remove clean up', before: { graph: graph(`${FORK} M:C+E`, { main: 'M', search: 'E' }) }, after: { graph: graph(`${FORK} M:C+E`, { main: 'M' }) } },
    ],
  },
  {
    id: 'github',
    name: 'Share on GitHub',
    colour: 'var(--github)',
    commands: [
      { id: 'remote', line: 'git remote add origin {address}', does: 'Connects this folder to an empty repository on GitHub, once.', find: 'connect link', before: { graph: graph('A B', { main: 'B' }), hub: { graph: null, linked: false } }, after: { graph: graph('A B', { main: 'B' }), hub: { graph: null, linked: true } } },
      { id: 'remotes', line: 'git remote -v', does: 'Shows which repository on GitHub this folder is connected to.', find: 'which address url check connected', says: ['origin\thttps://github.com/you/plants.git (fetch)', 'origin\thttps://github.com/you/plants.git (push)'] },
      { id: 'push-first', line: 'git push -u origin {main}', does: 'Sends a branch to GitHub for the first time.', find: 'upload send upstream', how: { title: 'When GitHub asks you to sign in', steps: ['If a browser window opens, sign in there.', 'If the terminal asks for a password, your GitHub password will not work. Install GitHub CLI from cli.github.com.', 'Run `gh auth login` and answer the questions. Then push again.'] }, before: { graph: graph('A B', { main: 'B' }), hub: { graph: null, linked: true } }, after: { graph: graph('A B', { main: 'B', 'origin/main': 'B' }), hub: { graph: graph('A B', { main: 'B' }, null), linked: true } } },
      { id: 'push', line: 'git push', does: 'Sends your new commits to GitHub.', find: 'upload send', before: { graph: graph('A B C', { main: 'C', 'origin/main': 'B' }), hub: { graph: graph('A B', { main: 'B' }, null), linked: true } }, after: { graph: graph('A B C', { main: 'C', 'origin/main': 'C' }), hub: { graph: graph('A B C', { main: 'C' }, null), linked: true } } },
      { id: 'fetch', line: 'git fetch', does: "Gets the news from GitHub, but doesn't change your own branches. `git pull` does this and then merges.", find: 'download check remote', before: { graph: graph('A B', { main: 'B', 'origin/main': 'B' }), hub: { graph: graph('A B C', { main: 'C' }, null), linked: true } }, after: { graph: graph('A B C', { main: 'B', 'origin/main': 'C' }), hub: { graph: graph('A B C', { main: 'C' }, null), linked: true } } },
      { id: 'pull', line: 'git pull', does: 'Gets new commits from GitHub and adds them to your branch.', also: [{ line: 'git pull --no-rebase', does: 'Use this when `git pull` stops, because you and GitHub both have new commits. It merges them, and a text editor may open for the message: save and close it.' }], find: 'download get update', before: { graph: graph('A B', { main: 'B', 'origin/main': 'B' }), hub: { graph: graph('A B C', { main: 'C' }, null), linked: true } }, after: { graph: graph('A B C', { main: 'C', 'origin/main': 'C' }), hub: { graph: graph('A B C', { main: 'C' }, null), linked: true } } },
      { id: 'tag', line: 'git tag {v1.0}', does: 'Gives this commit a name that never moves, such as a version.', careful: '`git push` leaves tags out. Send one with `git push origin v1.0`.', find: 'version release', before: { graph: graph('A B C', { main: 'C' }) }, after: { graph: graph('A B C', { main: 'C', 'v1.0': 'C' }) } },
    ],
  },
  {
    id: 'history',
    name: 'Look at the past',
    colour: 'var(--folder)',
    commands: [
      { id: 'log', line: 'git log', does: 'Lists the past saves, newest first. If it fills the screen, press `q` to leave.', find: 'history past commits', says: ['commit 7c09af155af8d0053cb118e8ab0818a6bdcf0696', 'Author: Sam <x@example.com>', 'Date:   Sun Jan 4 09:00:00 2026 +0000', '    Add help'] },
      { id: 'log-short', line: 'git log --oneline', does: 'The same list with one line for each commit, which is much easier to read. Each line starts with the id of the commit.', find: 'history short past commits id hash', says: ['7c09af1 Add help', 'b69dc61 Add text', '0f5718a Add page'] },
      { id: 'graph', line: 'git log --oneline --graph --all', short: 'log --graph', does: 'Draws every branch, with one line for each commit.', find: 'history tree picture visual', says: ['* 7c09af1 Add help', '| * 76d9763 Add search', '|/  ', '* b69dc61 Add text', '* 0f5718a Add page'] },
      { id: 'show', line: 'git show {b69dc61}', does: 'Shows one commit and what it changed. The id comes from `git log`.', find: 'inspect commit details', says: ['commit b69dc617d4f434451881b39e24936a358eb54675', 'Author: Sam <x@example.com>', '    Add text', ' <h1>Plants</h1>', '+<p>Water me</p>'] },
      { id: 'blame', line: 'git blame {page.html}', does: 'Shows who last changed each line, and in which commit.', find: 'who wrote author line', says: ['^0f5718a (Leo 2026-01-01 09:00:00 +0000 1) <h1>Plants</h1>', 'b69dc617 (Sam 2026-01-02 09:00:00 +0000 2) <p>Water me</p>'] },
      { id: 'detach', line: 'git switch --detach {a1b2c3d}', does: 'Visits an old commit to look around. `git switch main` brings you home.', careful: 'You are on no branch here, so make one before you save anything.', find: 'old version time travel checkout detached head', before: { graph: graph('A B C', { main: 'C' }) }, after: { graph: graph('A B C', { main: 'C' }, 'B') } },
      { id: 'bisect', title: 'Find the commit that broke it', line: 'git bisect start {HEAD} {v1.0}', does: 'Finds the commit that broke something, between a bad one and a good one. Git takes you to the middle.', also: [{ line: 'git bisect good', does: 'Say this when it still works here.' }, { line: 'git bisect bad', does: 'Say this when it is broken here.' }, { line: 'git bisect reset', does: 'Ends the search and brings you home.' }], how: { title: 'How to search', steps: ['Start with a commit that is broken and one that still worked.', 'Git takes you to a commit in the middle. Try your project there.', 'Say `git bisect good` or `git bisect bad`. Git takes you to the next one.', 'Repeat until Git names the first bad commit. Then run `git bisect reset`.'] }, find: 'search bug broke find', before: { graph: graph('A B C D E', { main: 'E', 'v1.0': 'A' }) }, after: { graph: graph('A B C D E', { main: 'E', 'v1.0': 'A' }, 'C') } },
    ],
  },
  {
    id: 'rewrite',
    name: 'Rewrite history',
    colour: 'var(--github)',
    commands: [
      { id: 'rebase', line: 'git rebase {main}', does: 'Copies the commits of your branch onto the end of another one, for a straight history.', careful: 'Never rebase commits that others already use.', find: 'straight linear move', before: { graph: graph(FORK, TIPS, 'search') }, after: { graph: graph("A B C D:B/2! E/2! D':C/1 E'/1", { main: 'C', search: "E'" }, 'search') } },
      { id: 'rebase-continue', title: 'When a rebase stops', line: 'git rebase --continue', does: 'Goes on with a rebase that stopped at a conflict, after you fixed it.', also: [{ line: 'git rebase --abort', does: 'Gives up, and puts everything back to how it was before the rebase.' }], how: { title: 'What to do at a conflict', steps: ['Open the file that Git names, keep the lines you want and delete the marks. It works the same as in a merge.', 'Run `git add` with the name of the file. Do not commit.', 'Run `git rebase --continue`. A text editor opens with the message, so save and close it. If you land in Vim, press Escape, type `:wq` and press Enter.', 'If it stops again, repeat this for the next commit.'] }, find: 'conflict stuck cancel stop', before: { graph: graph('A B C D:B/1', { main: 'C', search: 'D' }, 'C') }, after: { graph: graph("A B C D:B/2! D':C/1", { main: 'C', search: "D'" }, 'search') } },
      { id: 'squash', title: 'Squash commits into one', line: 'git rebase -i HEAD~2', short: 'rebase -i (squash)', does: 'Joins your last two commits. Use a higher number for more.', careful: 'Only do this before you push.', how: { title: 'What to do in the list', steps: ['Git opens your commits in a text editor, oldest first. Leave the first line as it is.', 'On the lines below it, change `pick` to `squash`. Then save and close the file.', 'Git opens a second file for the new message. Save and close that one too.', 'If you land in Vim, press `i` to type. Then press Escape, type `:wq` and press Enter.'], file: ['pick b69dc61 Add text', 'squash 7c09af1 Add help'] }, find: 'squash join combine interactive reorder', before: { graph: graph('A B C', { main: 'C' }) }, after: { graph: graph('A B/1! C/1! BC:A', { main: 'BC' }) } },
      { id: 'cherry-pick', line: 'git cherry-pick {a1b2c3d}', does: 'Copies one commit to the branch you are on. Here it is D.', find: 'copy single commit', before: { graph: graph(FORK, TIPS) }, after: { graph: graph("A B C D:B/1 E/1 D':C", { main: "D'", search: 'E' }) } },
      { id: 'force', line: 'git push --force-with-lease', does: 'Replaces the branch on GitHub after you rewrote yours. It stops if someone else pushed something you have not seen.', careful: 'It can wipe out commits on GitHub, so never do this on a branch that others use. Avoid plain `--force`, because it never checks.', danger: true, find: 'overwrite push rejected', before: { graph: graph("A B C/1 C':B", { main: "C'", 'origin/main': 'C' }), hub: { graph: graph('A B C', { main: 'C' }, null), linked: true } }, after: { graph: graph("A B C/1! C':B", { main: "C'", 'origin/main': "C'" }), hub: { graph: graph("A B C/1! C':B", { main: "C'" }, null), linked: true } } },
    ],
  },
  {
    id: 'rescue-work',
    name: 'Rescue lost work',
    colour: 'var(--staged)',
    commands: [
      { id: 'reflog', line: 'git reflog', does: 'Lists everywhere you have been, also commits that no branch leads to. Git keeps those for some weeks.', find: 'lost recover deleted history', says: ['7c09af1 HEAD@{0}: commit: Add help', 'b69dc61 HEAD@{1}: checkout: moving from search to main', '76d9763 HEAD@{2}: commit: Add search'] },
      { id: 'rescue', title: 'Rescue a lost commit', short: 'switch -c (rescue)', line: 'git switch -c {rescue} {a1b2c3d}', does: 'Makes a branch at any commit. With an id from `git reflog`, it brings back a lost one.', find: 'recover lost deleted restore', how: { title: 'How to find it', steps: ['Run `git reflog`. The newest thing you did is at the top.', 'Look for the message of the commit you miss, and copy the id at the start of that line.', 'Put the id at the end of this command. Your commit is back, on a branch of its own.'] }, before: { graph: graph('A B C!', { main: 'B' }) }, after: { graph: graph('A B C', { main: 'B', rescue: 'C' }, 'rescue') } },
    ],
  },
];

export const COMMANDS: readonly Command[] = TOPICS.flatMap(({ commands }) => commands);

/** Whether a command has every word someone looks for. */
export function matches({ title = '', line, does, careful = '', find = '', also = [] }: Command, search: string): boolean {
  const text = `${title} ${line} ${does} ${careful} ${find} ${also.map((one) => one.line).join(' ')}`.replace(/[{}`]/g, '').toLowerCase();
  return search.toLowerCase().split(/\s+/).filter(Boolean).every((word) => text.includes(word));
}
