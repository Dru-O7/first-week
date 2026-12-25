# Detached HEAD

A browser roguelike you play with real Git commands. Files are attacks, commits land them, and enemies use Git too. It's made for people who have never used Git.

Everything runs in the browser. There is no server, no account and no tracking. After the first visit it also works offline.

A run is saved after every command. "Play today's dungeon" gives everyone the same dungeon for a day, and "Move your progress" copies stars, lessons and settings to another device.

## Run it

You need Node 22.12 or newer (24 is recommended).

```sh
npm install
npm run dev
```

## Checks

| Command | What it does |
|---|---|
| `npm run check` | Types, for TypeScript and Svelte |
| `npm test` | Engine, rules and content tests. Needs `git` on your path |
| `npm run sim` | Five bots play 1,000 seeded runs each. Fails if a win rate leaves its target. `npm run sim 100` is quicker and rougher, and `npm run sim 1000 4` plays only the fourth bot |
| `npm run build` | Lints, including the layer rules, then builds into `dist/` |
| `npm run size` | Fails if the build is over its size budget |
| `npm run test:e2e` | Plays the built game in Chromium |
| `npm run verify` | All of the above, in order |

The browser tests need Chromium once: `npx playwright install chromium`.

## How the code is laid out

| Folder | Job | May import |
|---|---|---|
| `src/engine` | A small Git simulator, tested against real Git | nothing |
| `src/game` | Fight rules and the run | `engine` |
| `src/content` | Enemies, files, Duck rules and text | types from `game` |
| `src/app` | Use cases, saves and what the screen shows | `game`, `content` |
| `src/adapters` | Browser storage, clipboard, sound, updates, locks | `app` |
| `src/ui` | Svelte components | `app` |

`tools/bots.ts` holds the balance bots, and `tests/` has one folder per kind of test.

A wrong import fails `npm run build`.

## Hosting

`dist/` is a folder of static files. The host must send the headers in `public/_headers`. Netlify and Cloudflare Pages read that file as it is. Offline play needs HTTPS, or `localhost`.

The full design is in [prd.md](prd.md). Choices it left open are in [DECISIONS.md](DECISIONS.md).
