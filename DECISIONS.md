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
- **Act 2 and 3 commands aren't in yet** (`stash`, `cherry-pick`, `rebase`, `fetch`, `pull`, `tag`). Until then they get the "real command, but this dungeon doesn't use it" reply.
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
- **A line kept from a merge conflict doesn't become the file's new base yet.** No Act 1 enemy causes conflicts, so this rule arrives with Act 2.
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
- **Eight of the ten relics are in.** rerere and autostash act on merges with conflicts and on stashes, so they come with Act 2.
- **Five relics and twelve files can turn up from the start.** The rest unlock with banked stars and are different, not stronger.
- **The `.gitignore` relic uses real ignore rules in the engine**, checked against real Git. Ignored files are also skipped by `git clean` and `git status`, as in Git.

### Lessons and incidents

- **Lessons are data:** steps that set up a small repository, goals, and hints. Incidents work the same way and are built from the seed.
- **The lessons before each enemy:** Gremlin (stage a folder, clean), Imp (stage a folder), Mimic (diff, restore), Monolith (stage a folder, unstage).
- **Two of the six incidents are in:** Leaked secret and Bad release. The other four need Act 2 and 3 commands.
- **`git revert` has no lesson of its own.** Bad release and the Duck teach it.
- **Practice after two losses** plays that enemy's lessons without the fight. It's only offered when no run is saved, so it can't overwrite one.

### Balance

- **The Monolith has 78 HP instead of 70, and the Mimic has 28 HP and strikes for 12 instead of 30 and 15.** With the PRD's numbers the bot that reads enemy moves cleared Hard in 77% of runs, above the 55 to 75% target. All other Act 1 numbers are the PRD's.
- **The simulator runs through Vite**, which already compiles the game, so it needs no new dependency.
- **Bots that aren't testing the lessons start with every lesson learned.** The Duck bot starts as a new player.

### Saves

- **Run saves are at version 2.** A run saved by phase 3 is set aside with a message. Profiles from phase 3 still load.
