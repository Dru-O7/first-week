# First Week

A small, funny browser game that teaches Git and GitHub to people who have never used them. You're the new hire at a tiny startup, and each task is solved with real Git commands.

Everything runs in the browser. There is no server, no account and no tracking.

**Done so far:** Day 1 (saving, looking back, undoing) and Day 2 (branches, merging, a conflict). The full plan is in [prd.md](prd.md).

## Run it

You need Node 22.12 or newer.

```sh
npm install
npm run dev
```

## Checks

| Command | What it does |
|---|---|
| `npm test` | Tests the rules, and plays random sessions in the pretend Git and in real Git to compare every answer. Needs `git` on your path |
| `npm run build` | Checks types, then builds static files into `dist/` |
| `npm run test:e2e` | Plays the built game in Chromium, by typing and by tapping. Run `npx playwright install chromium` once first |

## Where things are

| Path | What it holds |
|---|---|
| `src/git/` | A small Git simulator made of pure functions |
| `src/tasks.ts` | Every task: who asks, the goal, the start, the solution and the replies |
| `src/plan.ts` | Finds the shortest way to a goal, for hints and patience |
| `src/game.ts` | The days, patience, practice tasks and saving |
| `src/ui/` | Svelte components |
