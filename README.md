# First Week

A small, funny browser game that teaches Git and GitHub to people who have never used them.

You're the new hire at a tiny startup that makes a plant-watering app. Your coworkers send you tasks, and you solve them with real Git commands and a practice GitHub page. By the end you can put a project of your own on GitHub.

**[Play it in your browser](https://dru-o7.github.io/first-week/)**, on a laptop or a phone.

Only need to look something up? **[See Git commands in pictures](https://dru-o7.github.io/first-week/commands.html)**, a cheat sheet that shows your project before and after each one.

## What you learn

| Day | You learn to | With |
|---|---|---|
| 1. Save your work | Save, look back and undo mistakes | `init`, `status`, `add`, `commit`, `diff`, `log`, `restore` |
| 2. Try things safely | Work on a branch, merge it and settle a conflict | `switch`, `merge` |
| 3. Work with the team | Share your work and get it reviewed | `remote`, `push`, `pull`, `clone`, pull requests, issues |
| 4. Fix your mistakes | Change a commit, put work aside and undo safely | `commit --amend`, `stash`, `revert`, `reset --soft` |
| 5. Keep it tidy | Look before you save or pull, clean up and name a version | `diff --staged`, `log --graph`, `show`, `fetch`, `branch -d`, `tag` |
| 6. Rewrite history | Move, copy and join commits on your own branch | `rebase`, `push --force-with-lease`, `cherry-pick`, `rebase -i` |
| 7. Save the day | Find out who broke what, and bring back lost work | `blame`, `reset --hard`, `reflog`, `bisect` |

The app launches after Day 3, and you get a checklist for your own first project, with commands to copy. Days 4 to 7 are for going further. If you know some Git already, you can start at Day 4 or Day 6.

## How it plays

- **Type or tap.** It works on a laptop and on a phone.
- **Four boxes show what Git does.** Files move from your folder to Staged, Commits and GitHub.
- **Any correct solution counts.** The game checks the result, not what you typed.
- **Hints are free.** The first press says which command helps, and the second shows the whole line.
- **Mistakes cost coffee.** A real command that doesn't help uses up one of the boss's five cups. With none left, the day starts again. Typos, looking around and new commands never cost any.
- **The cheat sheet is always one tap away.** It lists every command you've learned so far. It also lets you start at another day.

Everything runs in your browser, and your progress is saved there. There is no account, no server and no tracking. The practice GitHub page isn't connected to the real one.

## Run it

You need [Node](https://nodejs.org) 22.12 or newer.

```sh
npm install
npm run dev
```

Then open the address it prints.

Every change to `main` goes online by itself once the tests pass, through GitHub Pages. To host it somewhere else, run `npm run build` and upload the `dist/` folder.

## Work on it

| Command | What it does |
|---|---|
| `npm test` | Tests the rules, and compares the pretend Git with real Git. Needs `git` installed |
| `npm run build` | Checks the types, then builds the game into `dist/` |
| `npm run test:e2e` | Plays the built game in a browser, by typing and by tapping. Run `npm run build` first, and `npx playwright install chromium` once |

The game must never teach something false. That's why the tests run every task's solution, the checklist, every command on the picture page and hundreds of random commands in real Git too, always in temporary folders.

| Path | What it holds |
|---|---|
| `src/git/` | The pretend Git, made of pure functions |
| `src/github/` | The practice GitHub: repositories, issues and pull requests |
| `src/tasks.ts` | The days, and the tasks of Days 1 to 3: who asks, the goal, the start, the solution and the replies |
| `src/later-tasks.ts` | The tasks of Days 4 to 7 |
| `src/sheet.ts` | The cheat sheet and the checklist |
| `src/guide/` | The page with commands in pictures. The commands are in `commands.ts` |
| `src/plan.ts` | Finds the shortest way to a goal, for hints and patience |
| `src/game.ts` | The days, patience, practice tasks and saving |
| `src/ui/` | The screens, in Svelte. The practice GitHub page is in `src/ui/page/` |

The original plan is in [prd.md](prd.md).
