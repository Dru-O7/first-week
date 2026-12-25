# Decisions

Choices made where [prd.md](prd.md) leaves something open, and places where the build differs from it.

## Project

- **Sprites are hand-drawn.** kenney.nl refuses automated downloads (HTTP 403), so the sprites are 16×16 string arrays behind a `Sprite` component, as the PRD allows. They can be swapped later.
- **Function complexity** is checked with ESLint's built-in `complexity` rule at 15. That measures cyclomatic complexity, which is close to SonarQube's cognitive complexity but not the same. The exact rule needs a plugin that isn't in the PRD's stack.
- **Lint runs inside `npm run build`**, so a wrong import between layers fails the build.
- **Only the regular weight of JetBrains Mono ships.** Emphasis comes from colour and size.

## Engine

- **`InProgress` has no `before` snapshot.** The PRD's sketch sends `--abort` back to a stored copy of the repository. Real `git merge --abort` keeps changes made to other files during the merge, so the engine does what Git does. `InProgress` holds the other commit and the default message instead.
- **`ExecResult` has two extra fields.** `problem` says why a command was refused, so help text never has to parse Git's wording. `shown` lists the file versions a command printed, so the Mimic can be unmasked by anything that shows the real line, not only by `git diff`.
- **Act 3 commands aren't in yet** (`cherry-pick`, `rebase`, `fetch`, `pull`, `tag`). Until then they get the "real command, but this dungeon doesn't use it" reply.
- **A branch counts as having an upstream when `origin` has a branch with the same name.** Real Git stores this separately.
- **Extra forms that came cheaply:** `git commit <path>`, `git restore --source`, `git reset <path>`, `git merge --no-ff` and `--ff-only`. The parity test covers them.
- **`git revert` takes one commit at a time**, and reverting a merge (`-m 1`) is left out.
- **One paused operation at a time.** Real Git lets you start a revert in the middle of a merge and pause both. The engine refuses, and says so in the game's own words. The parity test skips that case.
- **The parity test stops a script once a file with conflict markers is staged.** Such a file has several lines, and the engine's files have one.
- **The parity test ran against Git 2.54**, the version on this machine. The PRD's list was checked against 2.43.

## First playable (phase 3)

- **The Slime's files start at `burn 1`.** The PRD fixes its first cards at 4, 3 and 3. Starting lower means each card is a real change, and `git diff` shows it getting stronger.
- **Enter on an empty box runs the ghost text everywhere**, not only on the title screen. The ghost text goes away after two uses of a command, so holding Enter doesn't play the game.
- **In Guided, some hints are always spoken**, even for familiar commands: a paused merge, a staged or committed bug, and standing on a branch the enemy isn't on.
- **Bugs ignore block.** The PRD says they cost "that much HP", so block only absorbs strikes. Strike strength is rounded to the nearest whole number after the mode's percentage.
- **Undo doesn't make you forget.** A Mimic card you've read stays readable after an undo.
- **The dungeon's own map branches can't be moved or deleted.** Otherwise `git branch -D` at a fork could leave no way out.
- **Losing on the wrong branch has its own explanation**, because "not enough block" would teach the wrong lesson.
- **A few later items are in already** because saves and playtesting need them: the one-tab lock, the bug report button, the text view, the glossary, the "real Git" page and a simple death screen.
- **Glossary words are underlined in the Duck's lines, the help below errors, and the menu.** They aren't underlined in Git's own output.

## The run (phase 4)

### Map

- **The act is laid out before the first step**, from the map stream alone, so a seed gives the same map in every mode and however the player does. Five forks come first, then a camp, then the boss. Every fork has a plain fight. One fork among the second to fourth always has a camp. Elites start at the third fork.
- **The Slime is a prelude, not one of the seven rooms.** It only appears until it has been beaten once.
- **The map's `main` branch is the save file of the run.** It tracks the deck, `relics/` and `rooms/`, so drafting a file is `git add`, dropping one is `git rm`, and stars are counted from commits.
- **`git push` only works at a camp**, and a camp asks for it before anything else.

### Rewards, relics and stars

- **A reward is an untracked file on the floor.** `git add <file>` takes it and the dungeon commits it with the room. `skip` leaves it.
- **Elites drop a relic instead of three files**, since the PRD lists only the relic for them.
- **Camps add 2 to a file's first number**, so a file with two effects doesn't gain twice as much.
- **Stars:** fight 1, chest 1, elite 2, incident 2, boss 3. Beating the boss pushes them, because no camp follows it yet.
- **Six relics and twelve files can turn up from the start.** The rest unlock with banked stars and are different, not stronger.
- **The `.gitignore` relic uses real ignore rules in the engine**, checked against real Git. Ignored files are also skipped by `git clean` and `git status`, as in Git.

### Lessons and incidents

- **Lessons are data:** steps that set up a small repository, goals, and hints. Incidents work the same way and are built from the seed.
- **The lessons before each enemy:** Gremlin (stage a folder, clean), Imp (stage a folder), Mimic (diff, restore), Monolith (stage a folder, unstage).
- **Act 1 has two of the six incidents:** Leaked secret and Bad release.
- **`git revert` has no lesson of its own.** Bad release and the Duck teach it.
- **Practice after two losses** plays that enemy's lessons without the fight. It's only offered when no run is saved, so it can't overwrite one.

### Balance

- **The Monolith has 78 HP instead of 70, and the Mimic has 28 HP and strikes for 12 instead of 30 and 15.** With the PRD's numbers the bot that reads enemy moves cleared Hard in 77% of runs, above the 55 to 75% target. All other Act 1 numbers are the PRD's.
- **The simulator runs through Vite**, which already compiles the game, so it needs no new dependency.
- **Bots that aren't testing the lessons start with every lesson learned.** The Duck bot starts as a new player.

### Saves

- **Run saves are at version 3.** A run saved by an earlier phase is set aside with a message. Profiles from phase 3 on still load.

## The Branches (phase 5)

### Git

- **`git stash drop` is in, though the PRD doesn't list it.** When a pop ends in a conflict, Git keeps the entry and tells you to drop it, so that has to work.
- **`rerere` and `autostash` are engine settings**, like the real `rerere.enabled` and `merge.autoStash`. The two relics only switch them on, and the parity test runs scripts with them on and off.
- **What rerere remembers lasts for the whole run**, across fights.
- **`git checkout -b <name>` in the middle of a merge drops the merge and keeps the conflict**, because real Git does. `git switch -c` refuses instead.

### Enemies

- **Enemies are still only data.** Groups, protected branches, moves made every turn and regrowing heads are settings any enemy could have.
- **A protected branch refuses commits made directly on it.** Merge commits, fast-forwards and moving it back are fine. The refusal says that hosting services add this rule and Git doesn't.
- **The Mirror Knight can't commit while the player stands on `mirror`.** It works from its own worktree, and Git won't check out one branch in two worktrees. It copies a file from the latest commit the player made themselves on `main`, never a bug.
- **The Saboteur's commit is a real `git commit <path>`**, so it fails in the middle of a merge, on a protected branch, and when the `.gitignore` relic ignores `*.bug`.
- **Heads grow back after the enemies have struck.** A head that is down doesn't strike that turn.
- **An elite group has 50% more HP on every body, but only the first one gets the extra move.**
- **Block is shared.** Strikes use it up one after another.

### Rules

- **A line kept from a merge conflict becomes the file's base line** for the rest of the run, as the PRD says. It is written to the map when the fight is won.
- **Files whose changes sit in the stash aren't drawn again** and don't count towards the limit of eight. Otherwise a pop would keep running into newer changes.
- **From Act 2 the Duck answers a hard reset with the stash.** In Act 1 it says to commit.

### Map

- **Act 2 always offers a camp at its first fork.** Players come out of the Monolith fight hurt, and half of the runs that reached Act 2 with the "reads enemy moves" bot on Hard had 11 HP or less. The PRD only asks for a camp somewhere in each act, so HP isn't refilled between acts.
- **Each act uses two incidents.** Act 2 picks its two out of Wrong branch, Interrupted work and Two truths. Lost and found needs the reflog, so it comes with Act 3.
- **Beating the last act there is ends the run.** For now that's Act 2.

### Balance

- **All Act 2 numbers are the PRD's.** The only target that covers Act 2 is for a whole run, and that needs Act 3.
