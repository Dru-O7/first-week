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

- **The path has four rooms.** The Slime comes first, then the other three Act 1 enemies in the order the player picks at each fork. The full seven-room map comes in phase 4. A room that wasn't picked is offered again under another name, because its first branch stays on the map as a stub.
- **The Slime's files start at `burn 1`.** The PRD fixes its first cards at 4, 3 and 3. Starting lower means each card is a real change, and `git diff` shows it getting stronger.
- **Enter on an empty box runs the ghost text everywhere**, not only on the title screen. The ghost text goes away after two uses of a command, so holding Enter doesn't play the game.
- **In Guided, some hints are always spoken**, even for familiar commands: a paused merge, a staged or committed bug, and standing on a branch the enemy isn't on.
- **Bugs ignore block.** The PRD says they cost "that much HP", so block only absorbs strikes. Strike strength is rounded to the nearest whole number after the mode's percentage.
- **Undo doesn't make you forget.** A Mimic card you've read stays readable after an undo.
- **The dungeon's own map branches can't be moved or deleted.** Otherwise `git branch -D` at a fork could leave no way out.
- **Losing on the wrong branch has its own explanation**, because "not enough block" would teach the wrong lesson.
- **A few later items are in already** because saves and playtesting need them: the one-tab lock, the bug report button, the text view, the glossary, the "real Git" page and a simple death screen.
- **Left for later phases, as planned:** sound, offline play, the daily run, profile export, the Monolith, camps, rewards, relics, stars and the balance simulator.
- **A line kept from a merge conflict doesn't become the file's new base yet.** No Act 1 enemy causes conflicts, so this rule arrives with Act 2.
- **Glossary words are underlined in the Duck's lines, the help below errors, and the menu.** They aren't underlined in Git's own output.
