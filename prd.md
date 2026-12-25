# Build "First Week": a simple browser game that teaches Git and GitHub

Build a small, funny game for someone who has never used Git or GitHub. The player is the new hire at a tiny startup that makes a plant-watering reminder app. Coworkers send them tasks, and each task is solved with one to three real Git commands or a few clicks on a practice GitHub page. After finishing it, the player should be able to put their own project on GitHub and open a pull request without help.

**When fun and complexity conflict, choose simple.** There are no cards, damage numbers, energy, currencies or invented rules. If a new player needs a rule explained that isn't part of Git or GitHub, remove the rule.

Start from scratch. Don't reuse code, art or rules from an earlier version of this game. No dungeons, monsters or fantasy.

## 1. Basics

- Browser only. No backend, sign-up, login, tracking or network calls.
- Works on a laptop and on a 360 px wide phone, by typing or by tapping.
- No time limits. Progress saves in `localStorage`.
- Plain, short English. At most two short sentences on screen at a time.
- The player never has to write code. File changes are already made for them, and the job is to handle them with Git.

**Stack:** Svelte 5, TypeScript and Vite, with plain CSS and a little inline SVG. It builds to static files for any static host. Use Vitest and Playwright for tests. Add no other libraries.

## 2. How a task works

1. A coworker sends a chat message with the problem: "The login page is finally done. Can you save it in Git before I break it again?"
2. Under the message, one line states the goal: "Save `login.html`."
3. The player types a command, or taps words to build it.
4. The picture shows what the command did: files move between the boxes in section 3.
5. When the repository reaches the goal, the coworker reacts with a short, funny reply. One sentence says what was learned: "`git commit` saves everything you staged."

**Patience.** The boss starts each day with 5 points of patience, shown as five coffee cups. A real command that doesn't help uses one up. These are always free: typos, commands Git refuses, `git status`, `git log`, `git diff`, and hints. Commands that are part of a correct solution never cost patience.

**Losing.** When patience runs out, the boss sends the player home and that day starts again. Finished days stay finished. File names, messages and practice tasks change each time.

**Any correct solution counts.** Check the state of the repository, not the text typed. The only exceptions are the "look" tasks, where running the command is the goal.

## 3. The screen

The chat is at the top. Below it are four boxes in a row, always visible (stacked on phones):

`Your folder` → `Staged` → `Commits` → `GitHub`

- Files are little cards that slide between boxes. `git add` moves a card to Staged, `git commit` turns the staged cards into a dot in Commits, and `git push` copies the dots to GitHub.
- Commits are dots joined by lines, with branch names as labels and a "you are here" marker.
- The GitHub box stays greyed out until Day 3. Tapping it then opens the practice GitHub page.
- Below the boxes are the command box, tappable words and a Hint button.

**Look:** a friendly small office on a computer screen, with a light background, big text and one bright colour per box. Coworkers are simple drawn faces that change expression. Show each new idea with movement before explaining it in words.

**People:** use four invented coworkers, each with one clear joke.

- Maya, the boss. Cheerful, and runs entirely on coffee.
- Leo, the designer. Has renamed the logo file eleven times.
- Priya, the senior developer. Calm and helpful. She gives the hints.
- Sam, the other developer. Breaks things on Fridays, and also on other days.

Jokes stay in the messages. The goal and the lesson are always plain and clear.

## 4. How it teaches

Every command goes through three stages, and this matters more than anything else in the game:

1. **Copy.** The first time, Priya shows the exact command and nothing can cost patience.
2. **Remember.** One or two tasks later, only the goal is shown.
3. **Choose.** Later tasks mix old commands, so the player has to decide which one fits.

A day runs through its new tasks in order, with a practice task after every two, picked from commands already learned. If the player needed the answer or lost patience on a command, that command comes back sooner.

**Hints** have two steps: which command helps, then the full command. They're unlimited.

**Errors** show Git's own message, then one plain sentence and the fix. For example, `nothing added to commit but untracked files present` becomes "Nothing is staged yet. Use `git add` first."

## 5. The tasks

### Day 1: Save your work (Git on your computer)

| Task | Goal | Solution |
|---|---|---|
| 1 | Make Git start watching the project folder | `git init` |
| 2 | Look at what Git sees | `git status` |
| 3 | Pick `login.html` for the next save | `git add login.html` |
| 4 | Save what you picked | `git commit -m "Add login page"` |
| 5 | Save `homepage.html` but not Leo's `lunch-order.txt` | `git add homepage.html`, then `git commit -m "Add homepage"` |
| 6 | See what Sam changed inside `homepage.html` | `git diff` |
| 7 | Look at the past saves | `git log` |
| 8 | Sam's change broke `homepage.html`. Undo it | `git restore homepage.html` |
| 9 | `lunch-order.txt` was staged by mistake. Unstage it | `git restore --staged lunch-order.txt` |
| End of day | Undo the broken edit in `homepage.html` and save `contact.html` | `git restore homepage.html`, `git add contact.html`, `git commit -m "Add contact page"` |

### Day 2: Try things safely (branches)

| Task | Goal | Solution |
|---|---|---|
| 1 | Make a branch called `dark-mode` and move to it | `git switch -c dark-mode` |
| 2 | Save `dark.css` on this branch | `git add dark.css`, `git commit -m "Add dark mode"` |
| 3 | Go back to `main`, and watch `dark.css` disappear | `git switch main` |
| 4 | Maya loves it. Bring `dark-mode` into `main` | `git merge dark-mode` |
| 5 | You and Leo both changed the slogan in `slogan.txt`. Keep the one Maya picked | `git merge new-slogan`, tap the line to keep, `git add slogan.txt`, `git commit -m "Merge new slogan"` |
| End of day | Add `pricing.html` on a new branch, then merge it into `main` | `git switch -c pricing`, `git add pricing.html`, `git commit -m "Add pricing page"`, `git switch main`, `git merge pricing` |

### Day 3: Work with the team (GitHub)

Open with one screen: "Git saves your work on your computer. GitHub is a website that keeps a copy online, so you can share it and work with others."

| Task | Goal | Solution |
|---|---|---|
| 1 | Create an empty repository on GitHub | On the page: **New repository**, type a name, **Create repository** |
| 2 | Connect your folder to it | `git remote add origin <url>` (tapping the URL pastes it) |
| 3 | Send your commits to GitHub | `git push -u origin main` |
| 4 | Priya pushed a commit. Get it | `git pull` |
| 5 | Copy the company's other project to your computer | `git clone <url>` |
| 6 | Send your branch `fix-signup` to GitHub | `git push -u origin fix-signup` |
| 7 | Ask for your branch to be added to `main` | On the page: **Compare & pull request**, add a title, **Create pull request** |
| 8 | Priya reviewed it and asked for a change to `signup.html`. Send it | `git add signup.html`, `git commit -m "Fix signup button"`, `git push`. The open pull request updates by itself |
| 9 | Merge the pull request and update your computer | On the page: **Merge pull request**. Then `git switch main`, `git pull` |
| 10 | Report a bug so the team can see it | On the page: **Issues**, **New issue**, add a title, submit it |
| Launch day | Fix issue #1 from start to finish | `git switch -c fix-1`, `git add`, `git commit`, `git push -u origin fix-1`, open a pull request with "Fixes #1" in its description, merge it, `git switch main`, `git pull`. Merging closes the issue |

Tasks start with everything they need already set up. From Day 2 on, `git init` has already been run.

**The practice GitHub page** has only what these tasks use: a file list, commits, branches, issues and pull requests with changed lines in green and red. Use GitHub's names for the buttons and place them where a user would expect, but give the page its own look, without GitHub's logo. Label it "Practice page, not the real GitHub". It never asks for an email address or password.

### The end: do it for real

The app launches, the team celebrates, and Maya gives the player a permanent job. Then show a checklist for the player's own project, with copy buttons:

1. Install Git and create a GitHub account (links to git-scm.com and github.com).
2. Tell Git who you are: `git config --global user.name "Your Name"` and `git config --global user.email "you@example.com"`.
3. In your project folder: `git init -b main`, `git add .`, `git commit -m "First commit"`.
4. Create an empty repository on GitHub, then run the `git remote add` and `git push` commands from Day 3.

Add two warnings: GitHub will ask you to sign in the first time you push, and you should never commit passwords or secret keys.

Also give the player a one-page cheat sheet of every command they learned. They can open it at any time.

## 6. Code

- `src/git/`: a small in-memory Git simulator in pure functions. It supports only the commands in section 5, plus `git switch <branch>`, `git branch`, `git add .` and `git merge --abort`. Any other command gets: "That's a real Git command, but you don't need it here."
- `src/github/`: the pretend remote, issues and pull requests.
- `src/tasks.ts`: every task as data: who sends it, message, goal, start state, goal check, solution, hints, lesson and reply.
- `src/ui/`: Svelte components. Use Svelte 5 syntax only (`$state`, `$derived`, `$props`, `onclick`).
- In the game, `git init` always starts on `main`.
- Show typed text as plain text, never as HTML.

## 7. Tests

- Each task's written solution solves it in the simulator.
- For tasks that use only commands, run the same solution in real Git in a temporary folder and compare the files, commits and branches. The game must never teach something false.
- No step in a written solution costs patience.
- Playwright plays Day 1 by typing, and again by tapping only at 360×640.

## 8. Build order

1. Build Day 1, tasks 1 to 5, with the chat, the four boxes, hints and patience. **Then stop and let me play it.**
2. After I say yes: the rest of Day 1, then Day 2.
3. Day 3 with the practice GitHub page. **Stop and let me play it again.**
4. The launch, final checklist, cheat sheet, sound and polish.

Look at screenshots on laptop and phone sizes after each step, and fix anything confusing or cramped. If you want to add a feature that isn't listed here, ask first.

## 9. Commits

Commit under my Git identity only. Never list Claude or any other AI tool as a co-author: no `Co-Authored-By` line and no "Generated with" line in commits or pull requests, even if adding them is your default. If you're running in Claude Code, put this in `.claude/settings.json` before the first commit, keeping anything that's already there:

```json
{
  "attribution": {
    "commit": "",
    "pr": "",
    "sessionUrl": false
  }
}
```
