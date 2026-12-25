# Build "Detached HEAD": a browser roguelike played with Git commands

Build a complete, polished browser game in which the player fights through a dungeon by entering real Git commands. It's for people who have never used Git. Fun comes first: players should pick up Git because they want to win.

The game succeeds when:

- someone who has never used Git beats their first enemy with a real commit within 30 seconds of opening the page, after reading at most three short sentences;
- that person loses a run, understands why, and starts another;
- everything the game taught them is true of real Git.

Build it in the phases in section 13, and stop where that section says to stop.

## 1. Fixed requirements

- Everything runs in the browser. No backend, accounts, sign-up, login or name entry.
- The page opens on a title screen, and one key press or tap starts a run.
- No analytics, cookies, ads or third-party requests. After the first visit it also works offline.
- It's fully playable by keyboard alone and by touch alone, on screens from 360 px wide.
- There are no time limits. The player can think for as long as they like.
- Progress saves on the device after every command. Closing the tab mid-fight loses nothing.

## 2. Stack

These versions were current on 25 December 2026 and install together without conflicts.

| Part | Use | Reason |
|---|---|---|
| Language | TypeScript 6.0.3, `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` | Version 7 is out, but `typescript-eslint` 8.77 only accepts versions below 6.1. Don't install `typescript@latest` |
| UI | Svelte 5.63 | Transitions, springs and list animations are built in. A small test page using all three came to 19 KB gzipped |
| Build | Vite 8.4, `@sveltejs/vite-plugin-svelte` 7.4, no SvelteKit | One page, no routes, no server |
| Battlefield | Inline SVG, with HTML and CSS for everything around it | The commit graph stays under about 60 nodes. SVG gives it text, focus, tap targets and screen reader labels |
| Sound | Web Audio with ZzFX 1.4 | Sound effects made in code, 1 KB gzipped, no audio files |
| Saves | `localStorage`, parsed with Valibot 1.6 | Saves are small. Valibot catches broken or edited ones |
| Offline | `vite-plugin-pwa` 2.0 with `registerType: 'prompt'` | An update must never reload the page in the middle of a fight |
| Tests | Vitest 5.1, fast-check 5.0, Playwright 1.66, `@axe-core/playwright` 4.14 | Section 12 |
| Lint and types | ESLint 10, `typescript-eslint` 8.77, `eslint-plugin-svelte` 3, `eslint-plugin-boundaries` 7, `svelte-check` 4 | `eslint-plugin-boundaries` enforces the layers in section 10 |
| Tooling | Node 24 (22.12 at minimum) | |
| Hosting | Any static host that lets you set response headers | The build is a folder of static files |

Don't use:

- **A game engine.** The game is turn-based, and Phaser 4 alone is 426 KB gzipped.
- **xterm.js.** It's 87 KB gzipped, and a normal text input works better with phone keyboards, autocomplete and screen readers.
- **isomorphic-git.** It's 88 KB gzipped with its file system and has no rebase, revert, reset or reflog. Write the small engine in section 8 instead.
- **Tailwind, or any component, animation, state or date library.** Scoped Svelte styles and CSS custom properties are enough.

Write Svelte 5 code only: `$state`, `$derived`, `$effect`, `$props`, `onclick`, snippets. Don't use `export let`, `$:`, `on:click`, `createEventDispatcher` or slots. Two more recent changes to watch for: fast-check 5 has no default export, so write `import * as fc from 'fast-check'`, and in `eslint-plugin-boundaries` 7 the rule is `boundaries/dependencies` with a `policies` option.

## 3. The core idea

Don't build a quiz with a fight drawn on top. The repository is the fight, and these five rules are the whole combat system:

1. **Files are attacks.** Every turn a few files in the working tree change. Each file holds one line, such as `burn 4` or `block 5`.
2. **Commits land them.** Every enemy stands on a branch. When a commit arrives on that branch, its files hit that enemy. How it got there doesn't matter: `commit`, `merge`, `cherry-pick`, `rebase` and `pull` all count.
3. **Wounds are history.** Damage is calculated from the commits on the enemy's branch. Take commits off the branch and the wounds close again.
4. **Enemies use Git too.** Their next move is always shown in advance, often as a real command such as `git reset --hard`. Players learn what dangerous commands destroy by defending against them.
5. **You are HEAD.** The hero stands on the commit HEAD points to and walks when HEAD moves. Detach HEAD, and the hero's head floats off.

Combat code compares the repository before and after a command. It never checks which command was typed. That way every valid Git solution works in the game, including ones nobody planned.

## 4. Fight rules

### A turn

1. Four random deck files change in the working tree. Each gets a new line: its base number, or 1 more or less, and never the line that's already committed. Files with uncommitted changes aren't picked.
2. The player enters as many commands as they like, then types `end` or presses **End turn**.
3. Every `hurt` line in the current commit costs the player that much HP.
4. Each enemy makes the move it announced.
5. Block resets, focus refills, and each enemy announces its next move.

Changes the player didn't commit stay in the working tree. It holds at most 8 changed files, bugs included. When it's full, no more files change.

### Focus

The player has 2 focus per turn, and 3 after beating the first boss. A command costs 1 focus if it creates a commit or moves one of the player's branches. Everything else is free, including looking, staging, stashing, switching, making branches, fetching and pushing.

Find the cost by running the command on the current state and comparing the result. Show it next to the input before the player presses Enter. With no focus left, refuse such a command and change nothing.

### File lines

| Line | Effect |
|---|---|
| `burn N` | N damage to the enemy on the branch the commit lands on |
| `block N` | Absorbs N damage until the player's next turn. Works as soon as it's committed, on any branch |
| `chill N` | The next strike from the enemy on that branch is N weaker |
| `hurt N` | A bug. Harmless until committed. While it's in the current commit, it costs N HP at the end of every turn |

A line can hold two effects, such as `burn 3, block 2`. Block and chill trigger once per file version.

**Same-folder bonus.** A commit of two or more files that all come from one folder is 50% stronger, rounded up. This applies to burn, block and chill. It rewards small, focused commits and gives the player a reason to type `git add fire/` instead of `git add .`

### Damage

Never store an enemy's HP. Calculate it from its branch with the function in section 8:

- Walk the commits that have joined the branch since the fight began, oldest first. Merge commits add nothing themselves.
- For each commit, add up the `burn` of every file version that hasn't appeared earlier in the walk.
- Apply the same-folder bonus, then subtract the enemy's armour once per commit.

This makes `reset`, `--amend`, `rebase` and repeated merges work without special cases, and none of them can be used to farm damage. An enemy that reaches 0 HP stays beaten even if its branch is rewound later. The Hydra's heads are the only exception.

### Merge conflicts are loot

When both branches changed the same file, the merge pauses and shows both lines side by side, each labelled with its branch name. The player picks one with `git checkout --ours <file>` or `--theirs <file>`, or by tapping it, then stages it and commits. The line they keep becomes that file's new base for the rest of the run. A conflict is a free upgrade for a player who reads both sides, and a curse for one who keeps `hurt 4` without looking.

### Modes

| Mode | HP | Enemy strikes | Undo | Hints |
|---|---|---|---|---|
| Guided (default) | 50 | 80% | Any number, within the turn | Offered automatically |
| Standard | 40 | 100% | Once per turn | On request |
| Hard | 32 | 120% | None | On request |

The starting deck has 10 files: `fire/ember`, `fire/torch`, `fire/spark`, `fire/flare` and `fire/cinder` (base `burn 4`), `fire/blaze` (base `burn 5`), and `guard/oak`, `guard/iron`, `guard/shell` and `guard/wall` (base `block 4`).

## 5. Enemies

Moves repeat in the order listed. The Act 1 numbers come from a quick simulation, so start with them. Acts 2 and 3 are first guesses. Tune all of them with the simulator in section 12.

**Act 1, the Working Tree.** One enemy at a time, on `main`.

| Enemy | HP | Moves | What beats it |
|---|---|---|---|
| Sleepy Slime | 10 | Strike 3 | `git add .` and `git commit`. Always the first fight of a first run, with three `fire/` files (4, 3, 3) |
| Typo Gremlin | 24 | Drops an untracked `typo.bug` (`hurt 3`), strike 12, strike 12 | Staging by folder. `git clean -f` removes the bug, `git restore --staged` unstages it, `git revert` undoes it once it's committed |
| Gust Imp | 28 | Strike 14, `git restore .`, strike 18 | Staged files survive `git restore .`, so stage what you want to keep |
| Mimic | 30 | Turns one of your next cards into `???` (really `hurt 5`), strike 15, strike 15 | `git diff` shows the real line. `git restore <file>` throws it away |
| **Boss: the Monolith** | 70, armour 4 | Strike 18, `git restore .`, strike 24, `git reset --hard` | Saving up files from one folder and committing them together before the reset. Drops +1 focus |

**Act 2, the Branches.**

| Enemy | HP | Where it stands and what it does | What beats it |
|---|---|---|---|
| Echo Bats | 22 each | One each on `bat-1`, `bat-2` and `bat-3`. You start on `bat-1`. Each strikes 5 every turn | Commit on one branch, then switch to the others and merge it in |
| Reset Reaper | 60, armour 6 | On `main`. Strike 16, `git reset --hard` | `git stash` before the reset, `git stash pop` after it |
| Saboteur | 65 | On `main`. Strike 14, commits `oops.bug` (`hurt 4`) to your branch, strike 14. Files you staged stay staged | `git log` to find the commit, `git revert <commit>` to undo it |
| Mirror Knight | 45 | On protected `mirror`. You start on `main`. Every turn it strikes 12 and commits a cracked copy (`hurt 4`) of a file from your latest commit on `main` | Work on `main`, merge into `mirror`, keep your side of the conflict |
| **Boss: Merge Hydra** | 3 heads, 40 each | Heads on `head-1`, `head-2` and `head-3`. You start on `main`, where no head stands. Each head strikes 6 every turn. Fallen heads regrow at the end of the turn unless all three are down | Prepare commits on `main`, then merge `main` into all three heads in one turn |

**Act 3, the Remote.**

| Enemy | HP | Where it stands and what it does | What beats it |
|---|---|---|---|
| Magpie | 80 | On `main`. Strikes 16 every turn. Its nest is a branch called `nest`: a bug, then `fire/stolen` (`burn 20`), then another bug | `git log nest`, then `git cherry-pick` only the good commit |
| Tide Caller | 140 | On `main`. Strikes 14 every turn. After each turn a teammate pushes a `burn 15` commit to `origin/main`, always in a new file so it never conflicts | `git fetch` to see it, `git pull` to land it |
| Spaghetti Beast | 90 | On protected `main`. You start on `feature`. Every turn it strikes 14 and commits to a file of its own on `main`. It has 8 armour for each merge commit that joined `main` | Stash, `git rebase main`, then switch and merge. A fast-forward makes no merge commit |
| Branch Reaper | 85 | On `main`. Opens with `git branch -D storm`, deleting a branch with three strong commits. Then strikes 18 every turn | `git reflog` still lists them, and `git merge <commit>` brings them back |
| **Boss: the Headless King** | 160 | On `main`. Three phases, listed below | Listed below |

The Headless King's phases only move forward, even if his HP goes back up:

1. **From the start:** `git checkout --detach`, strike 16. Commits made while detached land on no branch. The answer is `git switch -c rescue`, `git switch main`, `git merge rescue`.
2. **From 100 HP:** `git reset --hard HEAD~2` on whatever branch the player stands on, strike 20. If that's `main`, his wounds close. The answer is `git reflog` and `git reset --hard HEAD@{1}`, or standing on another branch when he swings.
3. **From 45 HP:** both commands and a strike, in turn.

Rules for every enemy:

- Enemies use the same `execute` function as the player and get the same refusals. If Git would refuse the command, the move visibly fails. Git won't delete the branch you're standing on, for example, so standing on it is a real defence.
- The Mirror Knight and the Spaghetti Beast commit from their own worktree, so they can't do it while the player is standing on their branch. Git has the same rule: two worktrees can't check out one branch.
- Protected branches carry a padlock. They refuse direct commits and cherry-picks, so changes arrive by merge. Finishing a paused merge with `git commit` is allowed. Tell the player that hosting services add this rule and Git itself doesn't.
- The Mimic only fakes tracked files, because `git diff` and `git restore` can't act on untracked ones.
- An elite is an enemy from the current act with 50% more HP and one extra move from the same act.

## 6. A run

**The map is a repository too**, run by the same engine. Each act has seven rooms: five picked at forks, then a camp, then the boss. At a fork the game creates two or three branches from `main`, each named after its room, such as `gremlin-nest` or `quiet-camp`. The player picks one with `git switch <name>`. Clearing the room commits it to that branch and fast-forwards `main` to it. Paths not taken stay on the map as stubs.

| Room | What happens |
|---|---|
| Fight | Win to pick 1 of 3 new files, or skip |
| Elite | Harder. Drops a relic |
| Lesson | A tiny safe room where the way out is to use one new command once |
| Incident | A broken repository and a picture of the goal. No HP at risk, unlimited undo. Solve it for a relic |
| Camp | `git push`, then choose one: heal 30%, add 2 to a file's number, or remove a file from the deck |
| Chest | A free relic |

The same seed always gives the same map. At least one fork per act offers a camp. When a path leads to an enemy that needs a command the player hasn't learned, a lesson sits on that path right before it, bosses included. Lessons don't count towards the seven rooms, and they stop appearing once learned, in later runs too.

**Incidents:**

- Wrong branch: move the last commit from `main` to `feature`.
- Bad release: undo an old commit without removing anything from history.
- Leaked secret: commit the `fire/` file and keep `secrets.env` out.
- Interrupted work: put unfinished work aside, commit a fix on `hotfix`, come back and restore it.
- Lost and found: bring back a deleted branch.
- Two truths: merge `left` and `right`, keeping the line the note asks for.

Each one has a start state, a check on the final repository, and one known solution. Any route to the goal counts.

**Files.** Ship 20 that can be drafted, in `fire/`, `guard/` and `ice/`, with numbers from 3 to 8. At least three deck styles should be able to win: a few huge commits, many small ones, and a guard-heavy deck that outlasts bosses. A newly drafted file is untracked the first time it appears in a fight, so `git commit -am` misses it.

**Relics.** Each is a real Git feature or a common tool around it, and its tooltip explains the real thing in one sentence.

| Relic | Effect |
|---|---|
| `.gitignore` | `git add .` skips `*.bug` files |
| Pre-commit hook | Stops the first commit in each fight that contains a `hurt` line |
| rerere | A conflict you've solved once this run solves itself the next time |
| autostash | `git merge` and `git rebase` stash your changes first and restore them after |
| Worktree | One more file changes each turn |
| Signed commits | A commit with exactly one file ignores armour |
| Blame | Shows each enemy's next two moves |
| Git LFS | The working tree holds 12 changed files instead of 8 |
| CI runner | Every commit without bugs also gives `block 2` |
| Reflog charm | Once per run, dying rewinds the fight to its start |

**Stars and push.** Each cleared room's commit carries stars. `git push` at a camp banks them. Stars that weren't pushed are lost on death. Banked stars unlock more files and relics for future runs: more variety, never more raw power. In Act 3, the push is rejected because another adventurer pushed first. `git pull` brings in their commit, which gives the player a free file, and then the push works.

**Death.** Show the run as a commit log made of the player's own messages. Then name what killed them and what would have helped, in one or two sentences: "The Monolith ran `git reset --hard`. Your four staged files weren't committed, so they were lost." One key starts the next run.

**Victory.** The last command of a winning run is `git tag v1.0`.

**Daily run.** The seed comes from the UTC date, so everyone gets the same dungeon. A button copies a short text result with the date, how far the player got, their commit count and their last commit message.

## 7. Making it easy for beginners

### The first minute

1. The command box on the title screen already shows `git init` as ghost text. Enter, Tab or a tap runs it.
2. A sleeping slime stands at the end of a branch called `main`. Three `fire/` cards slide into the working tree. The Duck says: "Changed files are your attacks. Load them with `git add .`"
3. The cards slide into the staging area. The Duck says: "Now strike with `git commit`." The ghost text reads `git commit -m "take that"`.
4. The cards fold into a commit, it drops onto `main`, and the slime takes 15 damage and falls. The Duck says: "That was a commit: a saved snapshot of what you staged."
5. The path splits into two branches. `git switch gremlin-nest` walks there.

### Entering commands

- There is one command box. Players can type, or tap command buttons and cards to fill it in, so a whole run works without a keyboard. On a phone, tapping a button must not open the on-screen keyboard.
- Tab completes commands, paths, branches and commit ids. Up and Down walk through history. `&&` chains commands and stops at the first failure.
- In Guided mode, ghost text suggests the next command when the player has used it fewer than two times, or after 10 seconds without input.
- `add .` without `git` works too. The log shows the full command.
- `git commit` without `-m` opens a small message box with a suggestion already filled in.
- Turn off autocapitalise, autocorrect and spellcheck on the input. Phone keyboards also turn `--` into a long dash and straight quotes into curly ones, so convert those back before parsing.
- Every supported command works from the first minute. The acts decide what the game teaches, not what it allows.

### The Duck

A rubber duck gives hints, free and unlimited. Each press goes one step further: what's about to happen, which command helps and why, then the exact command, ready to run. Build it as an ordered list of `{ when(state), say, command }` rules. Lines are 15 words at most. A player who does nothing except follow the Duck must be able to finish Act 1.

### Teaching order

| When | New commands |
|---|---|
| Title and first fight | `git init`, `git add .`, `git commit -m` |
| First fork | `git switch` |
| First camp | `git push` |
| Act 1 | `git status`, `git add <path>`, `git restore --staged`, `git diff`, `git restore`, `git clean -f`, `git revert HEAD`, `git commit -am` |
| Act 2 | `git merge`, `git merge --abort`, `--ours` and `--theirs`, `git stash`, `git stash pop`, `git log`, `git revert <commit>`, `git commit --amend` |
| Act 3 | `git fetch`, `git pull`, `git cherry-pick`, `git rebase`, `git switch -c`, `git reflog`, `git reset`, `git branch <name> <commit>` |

After two losses to the same enemy, offer its lesson room again from the title screen.

### Errors

A typo or a refused command never costs focus, HP or a turn. Show Git's own message, because players will meet it again in real life. Below it, add one plain sentence and a button with the fix.

| Git says | Add |
|---|---|
| `git: 'comit' is not a git command. See 'git --help'.` | Did you mean `git commit`? |
| `fatal: pathspec 'fier/' did not match any files` | There's no `fier/`. Did you mean `fire/`? |
| `no changes added to commit` | Nothing is staged yet. Use `git add` first. |
| `error: Your local changes to the following files would be overwritten by checkout: fire/ember` | `fire/ember` is different on that branch. Commit it or stash it, then switch. |
| `CONFLICT (content): Merge conflict in fire/ember` | Both branches changed `fire/ember`. Pick the line you want to keep. |
| `! [rejected] main -> main (fetch first)` | Someone pushed before you. Run `git pull`, then push again. |

### Words

Underline these words wherever they appear in help text. Tapping one shows its meaning.

- **Working tree:** your files as they are right now, including changes you haven't committed.
- **Staging area:** the changes you've picked for your next commit.
- **Commit:** a saved snapshot of your files, with a message and a link to the commit before it.
- **Branch:** a name that points at a commit and moves forward when you commit.
- **HEAD:** where you are now. Usually it points at a branch.
- **Merge:** bringing another branch's commits into the one you're on.
- **Conflict:** both sides changed the same lines, so Git asks you which to keep.
- **Remote:** a copy of the repository somewhere else. `origin` is its usual name.

## 8. The Git engine

Write the engine as pure TypeScript functions with no dependencies. Nothing is ever mutated.

```ts
type CommitId = string;   // 7 hex characters
type VersionId = string;  // new for every edit of a file
type Path = string;       // "fire/ember"

interface FileVersion { readonly id: VersionId; readonly line: string } // line: "burn 4"
type Tree = ReadonlyMap<Path, FileVersion>;

interface Commit {
  readonly id: CommitId;
  readonly parents: readonly CommitId[]; // none for the first commit, two for a merge
  readonly tree: Tree;
  readonly message: string;
  readonly author: 'player' | 'enemy' | 'teammate';
}

type Head =
  | { readonly kind: 'branch'; readonly name: string }
  | { readonly kind: 'detached'; readonly commit: CommitId };

interface StashEntry { readonly base: CommitId; readonly index: Tree; readonly workingTree: Tree }
interface ReflogEntry { readonly commit: CommitId; readonly action: string }

interface InProgress { // a paused merge, cherry-pick, revert or rebase
  readonly kind: 'merge' | 'cherry-pick' | 'revert' | 'rebase';
  readonly conflicts: ReadonlyMap<Path, { readonly ours: FileVersion | null; readonly theirs: FileVersion | null }>;
  readonly before: Repo; // what --abort goes back to
}

interface Repo {
  readonly commits: ReadonlyMap<CommitId, Commit>;       // in creation order
  readonly branches: ReadonlyMap<string, CommitId>;
  readonly tags: ReadonlyMap<string, CommitId>;
  readonly tracking: ReadonlyMap<string, CommitId>;      // origin/* as last fetched
  readonly origin: ReadonlyMap<string, CommitId> | null; // what the remote really holds; never show unfetched commits
  readonly head: Head;
  readonly index: Tree;                                  // the staging area
  readonly workingTree: Tree;
  readonly stash: readonly StashEntry[];
  readonly reflog: readonly ReflogEntry[];               // newest first
  readonly inProgress: InProgress | null;
}

interface ExecResult {
  readonly repo: Repo;                // the same reference when nothing changed
  readonly ok: boolean;
  readonly output: readonly string[]; // Git's own wording, shortened
}

declare function execute(repo: Repo, command: string): ExecResult;

// For enemies who commit from their own worktree and teammates who push from their own clone.
// Enemy commits go to a local branch, teammate commits go to `origin`.
declare function commitElsewhere(
  repo: Repo, branch: string, changes: Tree, message: string, author: 'enemy' | 'teammate',
): Repo;
```

This is the damage rule from section 4. It belongs in `game/`:

```ts
interface Hit { readonly commit: CommitId; readonly damage: number }

// `start` holds the commits that were on this enemy's branch when the fight began.
// Don't pass every commit in the repository: branches such as `nest` and `storm` must still count.
export function damageHistory(
  repo: Repo, branch: string, start: ReadonlySet<CommitId>, armour = 0,
): readonly Hit[] {
  const seen = new Set<VersionId>();
  for (const id of start) for (const file of repo.commits.get(id)?.tree.values() ?? []) seen.add(file.id);

  const hits: Hit[] = [];
  for (const commit of oldestFirst(repo, branch)) {
    if (start.has(commit.id) || commit.parents.length > 1) continue;
    const fresh = changedFiles(repo, commit).filter(([, file]) => !seen.has(file.id));
    for (const [, file] of fresh) seen.add(file.id);

    const burn = fresh.reduce((sum, [, file]) => sum + effect(file.line, 'burn'), 0);
    if (burn === 0) continue;
    const folders = new Set(fresh.map(([path]) => folderOf(path)));
    const bonus = fresh.length > 1 && folders.size === 1 ? 1.5 : 1;
    hits.push({ commit: commit.id, damage: Math.max(0, Math.ceil(burn * bonus) - armour) });
  }
  return hits;
}
```

The helpers are yours to write. `oldestFirst` returns the commits reachable from a branch in creation order. `changedFiles` compares a commit with its first parent. `folderOf` returns the top folder, or the file's own name if it sits in the root. `effect` reads a number out of a line. An enemy's HP is `maxHp + regrown - total damage`, where `regrown` is 0 for everything except Hydra heads. The Spaghetti Beast's armour is also calculated from history, so rewinding a merge commit takes the armour away again.

### Commands to support

`init`, `status`, `add`, `restore [--staged]`, `rm`, `clean -n | -f [-d]`, `commit [-m] [-a] [--amend]`, `log [--oneline] [--graph] [--all] [<branch>]`, `diff [--staged]`, `show`, `branch [-d | -D] [<name> [<commit>]]`, `switch [-c] [--detach]`, `switch -`, `checkout` (the older forms of switch and restore, plus `-b`, `--detach`, `--ours`, `--theirs`), `merge`, `stash [push | pop | list]`, `revert`, `reset [--soft | --mixed | --hard]`, `reflog`, `cherry-pick`, `rebase`, `fetch`, `pull`, `push` and `tag`. Support `--abort` and `--continue` for merge, cherry-pick, revert and rebase. Accept `HEAD`, `HEAD~2`, `HEAD^`, `HEAD@{1}`, branch names, `origin/main` and short commit ids wherever Git does.

Any other Git command gets a friendly reply: it's real, but this dungeon doesn't use it.

### Behaviour that must match real Git

These were checked against Git 2.43. If this document and Git ever disagree, follow Git and tell me.

- `git add .` stages new files too. `git commit -am` skips them.
- `git restore .` copies from the staging area. Staged changes survive and untracked files are left alone.
- `git restore --staged` on a new file makes it untracked again.
- `git reset --hard` drops staged and unstaged changes and deletes files that were staged but never committed. Untracked files stay.
- `git clean -f` removes untracked files but skips untracked folders without `-d`. That's why bug files sit in the root.
- `git stash` takes staged and unstaged changes and leaves untracked files. If `git stash pop` hits a conflict, the stash entry is kept.
- `git switch` carries uncommitted changes along, but refuses if one of those files differs between the two branches. It also refuses in the middle of a merge.
- `git merge` fast-forwards when it can. Any merge refuses if it would overwrite an uncommitted change. A merge that needs a merge commit also refuses if anything is staged.
- `git cherry-pick` and `git revert` refuse if anything is staged. Unrelated unstaged changes are fine.
- `git rebase` refuses if any tracked file has uncommitted changes. During a rebase, `--ours` means the branch being rebased onto.
- Cherry-picking a change that's already there stops without making a commit.
- The same change on both sides merges cleanly. Different changes to one file conflict, and so does deleting it on one side and editing it on the other.
- `git branch -D` refuses to delete the branch HEAD is on.
- `git checkout --detach` works with uncommitted changes. New commits then belong to no branch.
- `git push` is rejected when `origin` has commits the player doesn't have. `git pull` is fetch plus merge, as with `pull.rebase=false`.
- `HEAD@{1}` is where HEAD was before its last move.

### Simplifications

- Every file has exactly one line, so comparing whole files finds the same conflicts Git would.
- Every repository starts with one commit. There is no empty repository.
- Commit ids come from a small non-cryptographic hash of the content, so a seed always gives the same ids.
- Two edits with the same text are still different versions.
- Merges and reverts would open an editor in real Git. Here they use the default message.

List what the game changes or adds (focus, protected branches, made-up commit ids) on an in-game page called "What's different in real Git".

## 9. Screen, look and feel

```
+------------------------------------------------------------------------------+
| HP 38/50      Focus 2/2      Act 1, room 3      Stars 6, 2 not pushed   [=]  |
+------------------------------------------------------------------------------+
|                                                                              |
|  main  (a1f)----(9c2)----(e07)  HEAD             GUST IMP   HP 18/28         |
|                                                  next: git restore .         |
|                                                  unstaged changes will go    |
|                                                                              |
+---------------------------------------+--------------------------------------+
| WORKING TREE   changed files          | STAGING AREA   next commit           |
| [fire/ember   burn 4]                 | [fire/spark   burn 5]                |
| [guard/oak    block 4]                | [fire/torch   burn 3]                |
| [typo.bug     hurt 3]                 | commit now: 12 damage                |
+---------------------------------------+--------------------------------------+
| DUCK  Staged files survive git restore. Stage what you want to keep.         |
| $ git add fire/ember                                      free   [End turn]  |
| [git add] [git commit] [git diff] [git status] [more]                        |
+------------------------------------------------------------------------------+
```

- The last command's output appears above the input, four lines at most, and opens into the full log.
- The staging area always shows what a commit would do right now.
- On phones the battlefield is on top, the two trays become rows that scroll sideways, and the Duck, input and buttons stay pinned above the keyboard. Follow `visualViewport` for this.

**Look.** A dungeon in 1-bit pixel tiles, lit by one lamp: dark, flat and crisp. Use the 16×16 sprites from Kenney's 1-Bit Pack (CC0, https://kenney.nl/assets/1-bit-pack), coloured with CSS and scaled by whole numbers. If you can't download it, draw your own 16×16 sprites as string arrays behind the same `Sprite` component, so they can be swapped later. No gradients, glow, glass panels, or emoji as artwork.

| Token | Value | Meaning |
|---|---|---|
| `--night` | `#15171C` | Page background |
| `--slab` | `#20242C` | Panels |
| `--bone` | `#EDE6D6` | Text |
| `--dust` | `#A39C8C` | Secondary text |
| `--ember` | `#FF8A3D` | Fire, HEAD, main button (with `--night` text) |
| `--moss` | `#8FCB6B` | Guard, success |
| `--frost` | `#7CC4E8` | Ice, links, remote |
| `--bug` | `#FF6B7A` | Bugs, damage, errors |
| `--coin` | `#F2C94C` | Stars |

All of the text colours pass WCAG AA on both backgrounds. Every colour also comes with an icon or a word, so nothing depends on colour alone.

**Type.** Departure Mono for headings and numbers, only at 22, 33 or 44 px, where its pixels stay sharp. JetBrains Mono for commands, cards and body text, at 14 px or larger. Host both yourself as Latin WOFF2 files, about 22 KB each. Both use the SIL Open Font License, so include the licence files.

**Motion.** Every command has a visible, physical result:

- Staging: cards slide across, 160 ms.
- Commit: staged cards fold into a commit that drops onto the branch, 240 ms. The player's message pops up above it like a battle cry.
- Hit: a 60 ms freeze, a 4 px shake and a damage number.
- Merge: the incoming commits land one after another, 90 ms apart and 900 ms in total at most. Make this the most satisfying moment in the game.
- Rewind: removed commits fade and the wounds close in reverse.
- Detached HEAD: the hero's head floats off and bobs until it's back on a branch.

Rules resolve instantly, and animation only plays back what already happened. If the player enters another command, finish running animations at once. With `prefers-reduced-motion`, use short fades instead of movement.

**Sound.** One short sound each for stage, commit, hit, merge, conflict, block, hurt, win and lose. Start audio only after the first key press or tap. Include a mute button and remember its setting.

**Personality.** Enemies type their commands into the log with their own prompt: `gremlin $ git restore .` Suggested commit messages are short and funny ("fix", "fix fix", "this time for real"). Hide a few secrets: `git gud` gives 1 focus once per run, `sudo` gets a dry reply, and `rm -rf /` makes the lights flicker and does nothing else.

## 10. Code structure

```
src/
  engine/     Git simulator. Imports nothing from the other folders
  game/       Fight rules, map, deck, relics, run reducer. Imports engine
  content/    Enemies, files, relics, lessons, incidents, Duck rules, text. Imports types from game
  app/        Use cases and ports: dispatch, save, resume, daily seed. Imports game and content
  adapters/   localStorage, Web Audio, clipboard, clock. Implement the ports in app
  ui/         Svelte components. Talk only to app
tests/        parity/, properties/, fights/, e2e/
tools/sim.ts  Balance bots
```

- A wrong import between layers fails the build.
- `dispatch(state, action)` returns `{ state, events }`. The UI plays the events in order and never calculates a rule.
- `engine`, `game` and `content` never touch the DOM, storage, `Math.random` or `Date`. All randomness comes from one seed, split into separate streams for map, draws, rewards and enemies, so an extra roll in one doesn't change the others.
- Adding an enemy, relic, file, lesson or incident means adding an entry in `content/` (data and small pure functions), not editing the rules.
- Use discriminated unions for actions, events and errors, with exhaustive switches. No `any` and no non-null assertions. Keep every function at a cognitive complexity of 15 or less, so SonarQube's default rules pass.

**Saves:**

- After every command, store `{ version, seed, mode, state, commands }`. Resume from `state`. Use `seed` and `commands` for a "Copy bug report" button.
- Parse every save before using it. If one is broken or has an unknown version, move it to a backup key and start fresh with a clear message.
- If storage is blocked or full, the game still runs and says that progress won't be kept.
- Two open tabs would overwrite each other's saves. Hold a Web Lock (`navigator.locks`) while playing, and have a second tab say the game is open elsewhere.
- Let players copy and paste their profile as text, so they can move to another device without an account.

## 11. Accessibility, speed and safety

**Accessibility**

- Meet WCAG 2.2 AA. axe reports no violations on any screen.
- Announce each command's result and each enemy's next move through a polite live region.
- Offer a text view of the battlefield to everyone: branches, commits, enemies, HP and HEAD as a list.
- Touch targets are at least 44 px, and the layout works at 200% zoom.

**Speed, checked in CI**

- JavaScript is at most 120 KB gzipped. The first load is at most 300 KB including fonts and sprites.
- A command shows its result within 50 ms with Chromium's CPU throttled 4×.
- Animate only `transform` and `opacity`.

**Safety**

- Treat everything typed, pasted or loaded as untrusted: commit messages, branch names, seeds in the URL and imported profiles. Render it as text and never with `{@html}`.
- Limits: 200 characters per command, 72 per commit message, 64 KB per imported profile. Seeds must match `[A-Z0-9-]{1,16}`.
- The command parser is a hand-written tokenizer. It never evaluates input or builds a regular expression from it.
- Send this header: `Content-Security-Policy: default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'`

## 12. Tests and balance

1. **Engine against real Git.** This is the most important test, because it's what stops the game from teaching something false. fast-check generates random command scripts. Run each one in the engine and in real Git in a temporary folder, then compare whether each command succeeded, the commits and files on every branch, HEAD, the staging area, the working tree and the number of stashes. Run at least 200 scripts in CI. Don't compare output text or commit ids. Write the version id into each real file, so two edits with the same text still count as different. Use an isolated Git config with `init.defaultBranch=main` and `pull.rebase=false`, so nobody's own settings change the result.
2. **Engine properties.** It never throws, whatever the input. It never mutates its input. Read-only commands return the same reference. Every branch, tag and HEAD points at a commit that exists.
3. **Fights.** Each enemy has a test that plays its intended solution and one that plays a different valid solution. Repeating `cherry-pick`, `--amend` or `rebase` with the same files never counts them twice. Squashing two commits from one folder with `git reset --soft` can add the same-folder bonus, and that's intended.
4. **Content.** Each incident's known solution works on 500 seeds. Every command the Duck suggests runs without an error in the state that triggered it.
5. **Browser.** The first minute by typing, the first fight by tapping only at 360×640, a reload in mid-fight, offline play after the first load, a second tab, no third-party requests, and axe on every screen.
6. **Simulator.** `npm run sim` plays 1,000 seeded runs per bot and prints win rates, turns and commands per fight.

| Bot | Mode | Target |
|---|---|---|
| Stages everything, commits once per turn | Guided | Clears Act 1 in 70 to 85% of runs |
| The same bot | Standard | Clears Act 1 in under 20% |
| Only follows the Duck | Guided | Clears Act 1 in at least 90% |
| Reads enemy moves, stages by folder | Standard | Clears Act 1 in at least 95%, the whole run in 35 to 50% |
| The same bot | Hard | Clears Act 1 in 55 to 75% |

A rough simulation of Act 1 with the numbers in section 5 gave the first bot 78% on Guided and 5% on Standard. The bot that reads enemy moves got 100% on Standard and 63% on Hard. Act 1 fights took 6 to 10 commands and the boss 15 to 27. A full run should take 25 to 30 minutes.

## 13. Build order

Finish each phase, including its checks, before starting the next.

1. **Skeleton.** Project, commit settings (section 14), README, layers, lint, CI, size check and a deployed title screen. *Done when* CI passes and a wrong import between layers fails it.
2. **Engine for Act 1.** Every command taught up to the end of Act 1, plus `merge`, which the map needs. *Done when* 200 random scripts match real Git.
3. **First playable.** The first minute, the four regular Act 1 enemies in a row, the Duck, error help, undo, autosave and the phone layout. *Done when* the first fight passes in Playwright by typing and by tapping. **Then stop and let me play it.** If this isn't fun, more content won't fix it.
4. **The run.** Map, forks, camps, rewards, relics, the Monolith, the death screen and the simulator. *Done when* the Act 1 targets are met.
5. **Act 2.** Its commands, enemies, lessons and incidents. *Done when* every Act 2 fight test passes.
6. **Act 3.** The same for Act 3, plus the victory screen. *Done when* the bot that reads enemy moves clears a whole Standard run in 35 to 50% of attempts.
7. **Polish.** Sound, motion, daily run, offline play, accessibility and final balance. *Done when* every test and budget in sections 11 and 12 passes.

## 14. How to work

- After each phase, run every check and commit. Then report what can be played, what failed and what you decided.
- Commit under my Git identity only. Never list Claude or any other AI tool as a co-author: no `Co-Authored-By` line and no "Generated with" line in commits or pull requests, even if adding them is your default. If you're running in Claude Code, also put this in `.claude/settings.json` before the first commit, keeping anything that's already there:

  ```json
  {
    "attribution": {
      "commit": "",
      "pr": "",
      "sessionUrl": false
    }
  }
  ```

- After each phase from 3 onward, look at real screenshots at 1280×800 and 360×640. Fix anything clipped, overlapping or hard to read.
- Leave unfinished features out of the interface. No dead buttons, "coming soon" labels or placeholder text.
- Where this document leaves a choice open, take the simplest option and note it in `DECISIONS.md`. Ask me only if a choice would change the rules in sections 3 and 4.
- Don't add a dependency that isn't in section 2 without asking.
- Not in this version: accounts, leaderboards, multiplayer, music, a level editor, `git bisect`, interactive rebase, submodules, opening real repositories, or translations.