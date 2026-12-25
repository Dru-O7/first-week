import { emptyFolder, get, lastCommit, run, savedFiles, stagedChanges, tipOf, write } from './git/index';
import type { Command, Files, Repo } from './git/index';

/** Everything the player learns to do. `git restore` and `git restore --staged` are two different things to learn. */
export const SKILLS = ['init', 'status', 'add', 'commit', 'diff', 'log', 'restore', 'unstage', 'branch', 'switch', 'merge', 'conflict'] as const;
export type Skill = (typeof SKILLS)[number];

/** How each one starts when it's typed. A conflict is settled by tapping a line. */
export const WORDS: Readonly<Record<Exclude<Skill, 'conflict'>, string>> = {
  init: 'git init',
  status: 'git status',
  add: 'git add',
  commit: 'git commit -m',
  diff: 'git diff',
  log: 'git log',
  restore: 'git restore',
  unstage: 'git restore --staged',
  branch: 'git switch -c',
  switch: 'git switch',
  merge: 'git merge',
};

/** Something the player does: a typed line, or a tap on the line to keep. */
export interface Keep {
  readonly file: string;
  readonly keep: 'ours' | 'theirs';
}
export type Step = string | Keep;

export function skillIn(step: Step | undefined): Skill | undefined {
  if (typeof step === 'object') return 'conflict';
  const found = SKILLS.filter((skill) => skill !== 'conflict' && `${step ?? ''} `.startsWith(`${WORDS[skill]} `));
  return found.sort((a, b) => (a === 'conflict' || b === 'conflict' ? 0 : WORDS[b].length - WORDS[a].length))[0];
}

export type Who = 'maya' | 'leo' | 'priya' | 'sam';
export type Mood = 'calm' | 'happy' | 'worried';

/** Something new that gets a branch of its own. */
export interface Feature {
  readonly branch: string;
  readonly file: string;
  readonly thing: string;
}

/** File names and other words that change each time a day is played. */
export interface Names {
  readonly page: string;
  readonly thing: string;
  readonly junk: string;
  readonly junkIs: string;
  readonly joke: string;
  readonly feature: Feature;
  /** Picks one of the ways to say the same thing. */
  readonly turn: number;
}

/** How a task's folder came to be: files that appear, and commands that were run. */
export type Setup = readonly (Files | string)[];

export interface Task {
  readonly id: string;
  readonly from: Who;
  readonly message: string;
  readonly goal: string;
  readonly start: Setup;
  /** Looks at the repository, never at the text typed. The "look" tasks ask which command ran instead. */
  readonly done: (repo: Repo, command: string | null) => boolean;
  readonly look?: Command;
  readonly solution: readonly Step[];
  readonly uses: readonly Skill[];
  /** The command this task shows for the first time. Priya gives it away, and nothing costs patience. */
  readonly teaches?: Skill;
  /** Files that belong in the next save. The rest should stay out. */
  readonly wanted: readonly string[];
  readonly note?: string;
  /** The branch this task makes. */
  readonly branch?: string;
  /** What Priya says before each step, in a task that shows more than one. */
  readonly guide?: (next: Step) => string;
  readonly reply: string;
  readonly lesson: string;
}

const PAGES: readonly (readonly [string, string])[] = [
  ['login.html', 'login page'],
  ['homepage.html', 'homepage'],
  ['about.html', 'about page'],
  ['plants.html', 'plant list'],
  ['settings.html', 'settings page'],
  ['reminders.html', 'reminders page'],
];
const JUNK: readonly (readonly [string, string, string])[] = [
  ['lunch-order.txt', 'lunch order', "The world isn't ready for Leo's extra pickles."],
  ['playlist.txt', 'playlist', "Nobody needs to know it's all whale songs."],
  ['cat-names.txt', 'list of cat names', "Leo doesn't even have a cat."],
];
const feature = (branch: string, file: string, thing: string): Feature => ({ branch, file, thing });
const FEATURES: readonly Feature[] = [
  feature('dark-mode', 'dark.css', 'dark mode'),
  feature('big-text', 'big-text.css', 'big text'),
  feature('cactus-tips', 'cactus.html', 'cactus tips'),
  feature('snooze', 'snooze.html', 'the snooze button'),
  feature('night-alarm', 'alarm.html', 'the night alarm'),
  feature('confetti', 'confetti.css', 'confetti'),
];
const LAST_PAGES: readonly Feature[] = [feature('pricing', 'pricing.html', 'pricing page'), feature('team', 'team.html', 'team page'), feature('faq', 'faq.html', 'FAQ page')];
/** One wrong word, and how the page reads with it. */
const TYPOS = ['pants', 'planets', 'parents'];
const SLOGANS: readonly { readonly mine: string; readonly leos: string; readonly keep: 'ours' | 'theirs' }[] = [
  { mine: 'Your plants miss you', leos: 'Drink more, leaf more', keep: 'theirs' },
  { mine: 'Save a fern today', leos: 'Wet roots, happy boots', keep: 'ours' },
  { mine: 'Be kind to your cactus', leos: 'Water now, nap later', keep: 'theirs' },
];
const at = <T>(list: readonly T[], i: number): T => list[i % list.length] as T;

/** `place` keeps practice tasks from using the same files as the tasks around them. */
export function namesFor(turn: number, place = 0): Names {
  const [page, thing] = at(PAGES, turn * 2 + place);
  const [junk, junkIs, joke] = at(JUNK, turn + place);
  return { page, thing, junk, junkIs, joke, turn, feature: at(FEATURES, turn + place) };
}

export function begin(setup: Setup): Repo {
  return setup.reduce<Repo>((repo, step) => (typeof step === 'string' ? run(repo, step).repo : write(repo, step)), emptyFolder);
}

/** Keeps TypeScript from mixing up lists of different files. */
const files = (all: Files): Files => all;
const html = (thing: string): string => `<h1>${thing}</h1>\n<p>Water your plants.</p>\n`;
const NOTE = 'extra pickles\nno onions\n';

const typo = (thing: string, turn: number): string => html(thing).replace('plants', at(TYPOS, turn));
const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

const started = (repo: Repo): boolean => repo.started;
const stagedOnly = (name: string) => (repo: Repo): boolean => stagedChanges(repo).length === 1 && stagedChanges(repo)[0]?.name === name;
const savedWithout = (name: string, junk?: string) => (repo: Repo): boolean => {
  const saved = savedFiles(repo);
  return get(saved, name) !== undefined && get(saved, name) === get(repo.folder, name) && (junk === undefined || get(saved, junk) === undefined);
};

type Maker = (names: Names) => Task;

/** Where Day 2 starts: a small app with one save. */
const OFFICE: Setup = [{ 'homepage.html': html('homepage') }, 'git init', 'git add .', 'git commit -m "Add homepage"'];
/** The same, with something new saved on a branch of its own. */
const madeOn = (branch: string, file: string, thing: string): Setup => [...OFFICE, `git switch -c ${branch}`, { [file]: html(thing) }, 'git add .', `git commit -m "Add ${thing}"`];

const TASK_IDS = [
  'init', 'status', 'add', 'commit', 'choose', 'diff', 'log',
  'restore', 'unstage', 'day-one-end', 'branch', 'branch-save', 'switch', 'merge',
  'conflict', 'day-two-end', 'practice-init', 'practice-status', 'practice-save', 'practice-diff', 'practice-log',
  'practice-restore', 'practice-unstage', 'practice-branch', 'practice-merge',
] as const;
export type TaskId = (typeof TASK_IDS)[number];

const TASKS: Readonly<Record<TaskId, Maker>> = {
  init: ({ page, thing, junk, turn }) => ({
    id: 'init',
    from: 'maya',
    message: at(['Welcome to the team! Please make Git watch our project folder, before Sam touches it.', 'Good morning again! Git needs to watch our folder, and this time I brought more coffee.', 'New day, new folder. Git has to start watching it before I finish this cup.'], turn),
    goal: 'Make Git start watching the project folder.',
    start: [{ [page]: html(thing), [junk]: NOTE }],
    done: started,
    solution: ['git init'],
    uses: ['init'],
    teaches: 'init',
    wanted: [],
    reply: 'Perfect! I feel calmer already, and that never happens.',
    lesson: '`git init` makes Git start watching a folder.',
  }),
  status: ({ page, thing, junk, turn }) => ({
    id: 'status',
    from: 'sam',
    message: at(["Something is new in this folder, and for once it wasn't me. What does Git see?", "I closed my eyes and clicked around a bit. What does Git see now?", 'Is it bad if I forgot what I did yesterday? Ask Git, please.'], turn),
    goal: 'Look at what Git sees.',
    start: [{ [page]: html(thing), [junk]: NOTE }, 'git init'],
    done: (_repo, command) => command === 'status',
    look: 'status',
    solution: ['git status'],
    uses: ['status'],
    teaches: 'status',
    wanted: [],
    reply: "Two new files, and neither is my fault. I'm framing this.",
    lesson: "`git status` shows which files Git hasn't saved yet.",
  }),
  add: ({ page, thing, junk, junkIs, turn }) => ({
    id: 'add',
    from: 'leo',
    message: at([`The ${thing} is ready, and so is my ${junkIs}. Only the ${thing} goes in the next save.`, `I left my ${junkIs} in the project again. Please pick only the ${thing}.`, `The ${thing} looks great, because I drew it. Pick it, and ignore my ${junkIs}.`], turn),
    goal: `Pick \`${page}\` for the next save.`,
    start: [{ [page]: html(thing), [junk]: NOTE }, 'git init'],
    done: stagedOnly(page),
    solution: [`git add ${page}`],
    uses: ['add'],
    teaches: 'add',
    wanted: [page],
    reply: 'Good pick. I would have renamed it first.',
    lesson: '`git add` stages a file, so it goes into the next save.',
  }),
  commit: ({ page, thing, junk, turn }) => ({
    id: 'commit',
    from: 'sam',
    message: at([`The ${thing} is finally done. Can you save it in Git before I break it again?`, `The ${thing} works, and I don't know why. Save it before it stops!`, `I'm about to "improve" the ${thing}. Better save it now.`], turn),
    goal: 'Save what you picked.',
    start: [{ [page]: html(thing), [junk]: NOTE }, 'git init', `git add ${page}`],
    done: savedWithout(page, junk),
    solution: [`git commit -m "Add ${thing}"`],
    uses: ['commit'],
    teaches: 'commit',
    wanted: [page],
    note: `Add ${thing}`,
    reply: "It's safe? Then I'm going to press every button.",
    lesson: '`git commit` saves everything you staged.',
  }),
  choose: ({ page: first, thing: firstThing, junk, junkIs, joke, turn }) => {
    const [page, thing] = at(PAGES, turn * 2 + 1);
    return {
      id: 'choose',
      from: 'maya',
      message: at([`The ${thing} is done, and customers will love it! Save it, but leave out Leo's ${junkIs}.`, `Look at that ${thing}, I could cry! Save it without Leo's ${junkIs}.`, `The ${thing} goes live after this coffee. Save it, and keep Leo's ${junkIs} out.`], turn),
      goal: `Save \`${page}\` but not Leo's \`${junk}\`.`,
      start: [{ [first]: html(firstThing), [junk]: NOTE }, 'git init', `git add ${first}`, `git commit -m "Add ${firstThing}"`, { [page]: html(thing) }],
      done: savedWithout(page, junk),
      solution: [`git add ${page}`, `git commit -m "Add ${thing}"`],
      uses: ['add', 'commit'],
      wanted: [page],
      note: `Add ${thing}`,
      reply: `Beautiful! ${joke}`,
      lesson: 'Git saves only the files you pick, so the rest stays out.',
    };
  },
  diff: ({ turn }) => ({
    id: 'diff',
    from: 'sam',
    message: at(['I changed one tiny thing on the homepage. Can you tell me what it was?', 'I fixed the homepage, or maybe I did the opposite. What did I change?', 'Something on the homepage is different, and I was the last one near it. What is it?'], turn),
    goal: 'See what changed inside `homepage.html`.',
    start: [{ 'homepage.html': html('homepage') }, 'git init', 'git add .', 'git commit -m "Add homepage"', { 'homepage.html': typo('homepage', turn) }],
    done: (_repo, command) => command === 'diff',
    look: 'diff',
    solution: ['git diff'],
    uses: ['diff'],
    teaches: 'diff',
    wanted: [],
    reply: `Water your ${at(TYPOS, turn)}. I really wrote that.`,
    lesson: '`git diff` shows the old line in red and the new line in green.',
  }),
  log: ({ page, thing, turn }) => ({
    id: 'log',
    from: 'maya',
    message: at(['Our investor wants to know what we did today. Do we have a list?', 'My mother asked what we do all day. Can Git tell her?', 'I need to look busy in a meeting. Show me everything we saved!'], turn),
    goal: 'Look at the past saves.',
    start: [{ [page]: html(thing) }, 'git init', 'git add .', `git commit -m "Add ${thing}"`, files({ 'homepage.html': html('homepage') }), 'git add .', 'git commit -m "Add homepage"', files({ 'footer.html': html('footer') }), 'git add .', 'git commit -m "Add footer"'],
    done: (_repo, command) => command === 'log',
    look: 'log',
    solution: ['git log'],
    uses: ['log'],
    teaches: 'log',
    wanted: [],
    reply: "Three whole saves! I'm putting this on the fridge.",
    lesson: '`git log` lists your commits, with the newest one first.',
  }),
  restore: ({ turn }) => ({
    id: 'restore',
    from: 'sam',
    message: at([`My change broke the homepage, and people are watering their ${at(TYPOS, turn)}. Please undo it!`, `Customers are asking how to water their ${at(TYPOS, turn)}. Please undo my change!`, `Somebody watered their ${at(TYPOS, turn)}, and it's my fault. Can you undo my change?`], turn),
    goal: 'Undo the change in `homepage.html`.',
    start: [{ 'homepage.html': html('homepage') }, 'git init', 'git add .', 'git commit -m "Add homepage"', { 'homepage.html': typo('homepage', turn) }],
    done: (repo) => repo.commits.length === 1 && get(repo.folder, 'homepage.html') === html('homepage') && stagedChanges(repo).length === 0,
    solution: ['git restore homepage.html'],
    uses: ['restore'],
    teaches: 'restore',
    wanted: [],
    reply: 'Phew. Nobody tell Maya.',
    lesson: '`git restore` brings back the saved file, and your change is gone for good.',
  }),
  unstage: ({ page, thing, junk, junkIs, turn }) => ({
    id: 'unstage',
    from: 'leo',
    message: at([`Oops, I staged my ${junkIs} by mistake. Take it out before somebody saves it!`, `My ${junkIs} is staged, and it's private. Please take it out!`, `I typed too fast, and now my ${junkIs} is staged. Can you take it out?`], turn),
    goal: `Take \`${junk}\` out of Staged.`,
    start: [{ 'homepage.html': html('homepage') }, 'git init', 'git add .', 'git commit -m "Add homepage"', { [page]: html(thing), [junk]: NOTE }, 'git add .'],
    done: stagedOnly(page),
    solution: [`git restore --staged ${junk}`],
    uses: ['unstage'],
    teaches: 'unstage',
    wanted: [page],
    note: `Add ${thing}`,
    reply: 'Thank you. That was almost history, literally.',
    lesson: '`git restore --staged` takes a file out of the next save, but keeps the file.',
  }),
  'day-one-end': ({ turn }) => ({
    id: 'day-one-end',
    from: 'maya',
    message: at(['Someone broke the homepage again, but the contact page is ready. Fix one, save the other, and go home!', 'The homepage is wrong again, and I need the contact page saved. After that you can go home!', 'One broken homepage, one new contact page, zero coffee. Fix one and save the other!'], turn),
    goal: 'Undo the edit in `homepage.html` and save `contact.html`.',
    start: [...OFFICE, { 'homepage.html': typo('homepage', turn + 1), 'contact.html': html('contact') }],
    done: (repo) => savedWithout('contact.html')(repo) && get(repo.folder, 'homepage.html') === html('homepage') && get(savedFiles(repo), 'homepage.html') === html('homepage') && stagedChanges(repo).length === 0,
    solution: ['git restore homepage.html', 'git add contact.html', 'git commit -m "Add contact page"'],
    uses: ['restore', 'add', 'commit'],
    wanted: ['contact.html'],
    note: 'Add contact page',
    reply: 'Your first day is done, and only one of us cried!',
    lesson: 'You can now save your work, look back at it and undo mistakes.',
  }),
  branch: ({ feature: { branch, thing }, turn }) => ({
    id: 'branch',
    from: 'maya',
    message: at([`Customers want ${thing}, so let's try it! Just don't break the real app.`, `I dreamed about ${thing} last night! Try it, but keep the real app safe.`, `Can our app have ${thing}? Try it somewhere safe first.`], turn),
    goal: `Make a branch called \`${branch}\` and move to it.`,
    start: OFFICE,
    done: (repo) => repo.head === branch,
    solution: [`git switch -c ${branch}`],
    uses: ['branch'],
    teaches: 'branch',
    wanted: [],
    branch,
    reply: 'A safe place to try things? I need one of those at home.',
    lesson: '`git switch -c` makes a branch, so you can try things without touching `main`.',
  }),
  'branch-save': ({ feature: { branch, file, thing }, turn }) => ({
    id: 'branch-save',
    from: 'leo',
    message: at([`I finished ${thing}, and it's my best work since the logo. Save it on this branch!`, `Behold, ${thing}! Save it here, before I change the colours again.`, `I made ${thing} in one hour and eleven versions. Save the last one on this branch.`], turn),
    goal: `Save \`${file}\` on the \`${branch}\` branch.`,
    start: [...OFFICE, `git switch -c ${branch}`, { [file]: html(thing) }],
    done: (repo) => get(tipOf(repo, branch)?.files ?? {}, file) !== undefined && get(tipOf(repo, 'main')?.files ?? {}, file) === undefined,
    solution: [`git add ${file}`, `git commit -m "Add ${thing}"`],
    uses: ['add', 'commit'],
    wanted: [file],
    note: `Add ${thing}`,
    reply: 'Saved! And `main` has no idea.',
    lesson: 'A commit goes on the branch you are on, so `main` stays as it was.',
  }),
  switch: ({ feature: { branch, file, thing }, turn }) => ({
    id: 'switch',
    from: 'sam',
    message: at([`I need the normal app for a minute, without ${thing}. Can we go back?`, `A customer found a bug in the normal app. Can we leave ${thing} for a minute?`, `Take me back to before ${thing}, please. I promise not to touch anything.`], turn),
    goal: `Go back to \`main\`, and watch \`${file}\` disappear.`,
    start: madeOn(branch, file, thing),
    done: (repo) => repo.head === 'main',
    solution: ['git switch main'],
    uses: ['switch'],
    teaches: 'switch',
    wanted: [],
    reply: "It vanished, and for once that's a good thing!",
    lesson: `\`git switch\` swaps the files in your folder, and \`${file}\` is safe on its branch.`,
  }),
  merge: ({ feature: { branch, file, thing }, turn }) => ({
    id: 'merge',
    from: 'maya',
    message: at([`I love ${thing}, and I may have cried a little! Put it in the real app.`, `Everyone loves ${thing}, even my mother! It should go in the real app.`, `I showed ${thing} to a customer, and they hugged me! Put it in the real app.`], turn),
    goal: `Bring \`${branch}\` into \`main\`.`,
    start: [...madeOn(branch, file, thing), 'git switch main'],
    done: (repo) => get(tipOf(repo, 'main')?.files ?? {}, file) !== undefined,
    solution: [`git merge ${branch}`],
    uses: ['merge'],
    teaches: 'merge',
    wanted: [],
    reply: "It's live! This calls for more coffee.",
    lesson: '`git merge` brings the commits of another branch into the one you are on.',
  }),
  conflict: ({ turn }) => {
    const { mine, leos, keep } = at(SLOGANS, turn);
    const [before, picked] = ['Water your plants', keep === 'ours' ? mine : leos];
    return {
      id: 'conflict',
      from: 'maya',
      message: `You and Leo both changed our slogan. I pick "${picked}"!`,
      goal: `Merge \`new-slogan\`, and keep "${picked}".`,
      start: [{ 'slogan.txt': `${before}\n` }, 'git init', 'git add .', 'git commit -m "Add slogan"', 'git switch -c new-slogan', { 'slogan.txt': `${leos}\n` }, 'git add .', 'git commit -m "Slogan by Leo"', 'git switch main', { 'slogan.txt': `${mine}\n` }, 'git add .', 'git commit -m "Slogan by me"'],
      done: (repo) => repo.merging === null && (lastCommit(repo)?.parents.length ?? 0) > 1 && repo.head === 'main' && get(savedFiles(repo), 'slogan.txt') === `${picked}\n`,
      solution: ['git merge new-slogan', { file: 'slogan.txt', keep }, 'git add slogan.txt', 'git commit -m "Merge slogan"'],
      uses: ['merge', 'conflict', 'add', 'commit'],
      teaches: 'conflict',
      wanted: ['slogan.txt'],
      note: 'Merge slogan',
      guide: (next) => {
        if (typeof next === 'object') return "You both changed the same line, so Git can't choose. Tap the line Maya picked.";
        if (next.startsWith('git add')) return "Good choice. Now tell Git that it's settled.";
        return next.startsWith('git commit') ? 'Last step: save the merge.' : 'Now start the merge.';
      },
      reply: "Now that's a slogan! Leo is already printing T-shirts.",
      lesson: 'This is a merge conflict: you pick the line, then use `git add` and `git commit`.',
    };
  },
  'day-two-end': ({ turn }) => {
    const { branch, file, thing } = at(LAST_PAGES, turn);
    return {
      id: 'day-two-end',
      from: 'priya',
      message: at([`The ${thing} is ready, and I trust you with all of it. New branch first, then bring it into \`main\`.`, `Last one today, the ${thing}. Save it on its own branch, then merge it.`, `You've seen every step of this. Put the ${thing} on a branch, save it, and merge it.`], turn),
      goal: `Save \`${file}\` on a new branch called \`${branch}\`, then bring it into \`main\`.`,
      start: [...OFFICE, { [file]: html(thing) }],
      done: (repo) => get(tipOf(repo, 'main')?.files ?? {}, file) !== undefined && repo.commits.some((commit) => commit.branch === branch && get(commit.files, file) !== undefined),
      solution: [`git switch -c ${branch}`, `git add ${file}`, `git commit -m "Add ${thing}"`, 'git switch main', `git merge ${branch}`],
      uses: ['branch', 'add', 'commit', 'switch', 'merge'],
      wanted: [file],
      note: `Add ${thing}`,
      branch,
      reply: "That's how real teams work. Go home before Maya finds more coffee.",
      lesson: 'New branch, save, switch back, merge: that is how teams add things.',
    };
  },
  'practice-init': ({ turn }) => ({
    id: 'practice-init',
    from: 'leo',
    message: at(['I made a second folder, just for the logo. Can Git watch this one too?', 'My logo needed more space, so it has its own folder now. Git should watch it.', 'New folder for the logo, twelfth time lucky. Can Git watch it?'], turn),
    goal: 'Make Git start watching this new folder.',
    start: [{ 'logo-final.svg': '<svg />\n', 'logo-final-2.svg': '<svg></svg>\n' }],
    done: started,
    solution: ['git init'],
    uses: ['init'],
    wanted: [],
    reply: 'Great. Now I can rename the logo in peace.',
    lesson: 'Each project folder needs `git init` once.',
  }),
  'practice-status': ({ page, thing, turn }) => ({
    id: 'practice-status',
    from: 'maya',
    message: at(["I've lost track of what's saved and what isn't. Can you check?", 'Quick question before my coffee: is everything saved?', 'A customer is on the phone! Is our work saved or not?'], turn),
    goal: 'Look at what Git sees.',
    start: [{ [page]: html(thing) }, 'git init'],
    done: (_repo, command) => command === 'status',
    look: 'status',
    solution: ['git status'],
    uses: ['status'],
    wanted: [],
    reply: "So that's where we are. Thank you, I'll sit down now.",
    lesson: '`git status` only looks, so you can run it any time.',
  }),
  'practice-save': ({ page, thing, turn }) => {
    const [old, oldThing] = at(PAGES, PAGES.findIndex(([name]) => name === page) + 1);
    return {
      id: 'practice-save',
      from: 'sam',
      message: at([`I finished the ${thing}, and it works on my computer. Save it before Friday!`, `The ${thing} is back, and it's only a little on fire. Save it, please.`, `I touched the ${thing} and nothing broke. Quick, save it!`], turn),
      goal: `Save \`${page}\`.`,
      start: [{ [old]: html(oldThing) }, 'git init', 'git add .', `git commit -m "Add ${oldThing}"`, { [page]: html(thing) }],
      done: savedWithout(page),
      solution: [`git add ${page}`, `git commit -m "Add ${thing}"`],
      uses: ['add', 'commit'],
      wanted: [page],
      note: `Add ${thing}`,
      reply: 'Saved before I could break it. New record!',
      lesson: 'Saving takes two steps: `git add`, then `git commit`.',
    };
  },
  'practice-diff': ({ page, thing, turn }) => ({
    id: 'practice-diff',
    from: 'leo',
    message: at([`Somebody touched the ${thing}, and it smells like Sam. What changed?`, `The ${thing} looks different today. Is it art, or is it Sam?`, `One word on the ${thing} hurts my eyes. Which one is new?`], turn),
    goal: `See what changed inside \`${page}\`.`,
    start: [{ [page]: html(thing) }, 'git init', 'git add .', `git commit -m "Add ${thing}"`, { [page]: typo(thing, turn + 1) }],
    done: (_repo, command) => command === 'diff',
    look: 'diff',
    solution: ['git diff'],
    uses: ['diff'],
    wanted: [],
    reply: 'I knew it. That word has Sam all over it.',
    lesson: 'Run `git diff` before you save, to check your own changes.',
  }),
  'practice-log': ({ page, thing, turn }) => ({
    id: 'practice-log',
    from: 'sam',
    message: at(['I dreamed that we saved something yesterday. Did we?', "What was the last thing we saved? I'm asking for a friend.", 'Maya wants proof that I did something. Is there a list?'], turn),
    goal: 'Look at the past saves.',
    start: [{ [page]: html(thing) }, 'git init', 'git add .', `git commit -m "Add ${thing}"`, { 'footer.html': html('footer') }, 'git add .', 'git commit -m "Add footer"'],
    done: (_repo, command) => command === 'log',
    look: 'log',
    solution: ['git log'],
    uses: ['log'],
    wanted: [],
    reply: "There it is! I'm a professional.",
    lesson: 'Clear messages make `git log` easy to read later.',
  }),
  'practice-restore': ({ page, thing, turn }) => ({
    id: 'practice-restore',
    from: 'sam',
    message: at([`I leaned on the keyboard, and the ${thing} didn't like it. Please undo my change!`, `I improved the ${thing}, and now it's worse. Undo it, please!`, `The ${thing} was fine until I helped. Can you undo my change?`], turn),
    goal: `Undo the change in \`${page}\`.`,
    start: [{ [page]: html(thing) }, 'git init', 'git add .', `git commit -m "Add ${thing}"`, { [page]: `${html(thing)}asdfghjkl\n` }],
    done: (repo) => repo.commits.length === 1 && get(repo.folder, page) === html(thing) && stagedChanges(repo).length === 0,
    solution: [`git restore ${page}`],
    uses: ['restore'],
    wanted: [],
    reply: 'Good as new. The keyboard and I are taking a break.',
    lesson: '`git restore` can only bring back what you saved, so save often.',
  }),
  'practice-unstage': ({ page, thing, junk, junkIs, turn }) => ({
    id: 'practice-unstage',
    from: 'leo',
    message: at([`I did it again, my ${junkIs} is staged. Please take it out!`, `Why is my ${junkIs} staged? Take it out, and don't read it.`, `My ${junkIs} wants to be famous. Please take it out of Staged.`], turn),
    goal: `Take \`${junk}\` out of Staged.`,
    start: [{ 'homepage.html': html('homepage') }, 'git init', 'git add .', 'git commit -m "Add homepage"', { [page]: html(thing), [junk]: NOTE }, 'git add .'],
    done: stagedOnly(page),
    solution: [`git restore --staged ${junk}`],
    uses: ['unstage'],
    wanted: [page],
    note: `Add ${thing}`,
    reply: 'Safe again. I should really use another folder.',
    lesson: 'With `--staged`, `git restore` leaves the file itself alone.',
  }),
  'practice-branch': ({ feature: { branch, thing }, turn }) => ({
    id: 'practice-branch',
    from: 'leo',
    message: at([`I have an idea for ${thing}, and nobody can stop me. Can I get a branch?`, `My next masterpiece is ${thing}. It needs a branch of its own!`, `Picture this: ${thing}. Now give it a branch, please.`], turn),
    goal: `Make a branch called \`${branch}\` and move to it.`,
    start: OFFICE,
    done: (repo) => repo.head === branch,
    solution: [`git switch -c ${branch}`],
    uses: ['branch'],
    wanted: [],
    branch,
    reply: 'My own branch! I will decorate it.',
    lesson: 'Start a new branch for every new idea.',
  }),
  'practice-merge': ({ feature: { branch, file, thing }, turn }) => ({
    id: 'practice-merge',
    from: 'sam',
    message: at([`${capital(thing)} works, and I tested it twice. Put it in the real app, please!`, `I tried to break ${thing}, and I couldn't. It's ready for the real app!`, `${capital(thing)} passed the Sam test. Please put it in the real app.`], turn),
    goal: `Bring \`${branch}\` into \`main\`.`,
    start: madeOn(branch, file, thing),
    done: (repo) => get(tipOf(repo, 'main')?.files ?? {}, file) !== undefined,
    solution: ['git switch main', `git merge ${branch}`],
    uses: ['switch', 'merge'],
    wanted: [],
    reply: "It's in, and nothing is on fire!",
    lesson: 'Go to `main` first, because `git merge` brings work to where you are.',
  }),
};

export const isTaskId = (id: unknown): id is TaskId => (TASK_IDS as readonly unknown[]).includes(id);
export const taskFor = (id: TaskId, names: Names): Task => TASKS[id](names);

/** One day's work. A practice task comes after every two new ones and before the last, so every command gets used from memory. */
export interface Day {
  readonly name: string;
  readonly about: string;
  readonly steps: readonly (TaskId | 'practice')[];
  readonly summary: string;
}
export const DAYS: readonly Day[] = [
  {
    name: 'Day 1',
    about: 'Save your work',
    steps: ['init', 'status', 'practice', 'add', 'commit', 'practice', 'choose', 'diff', 'practice', 'log', 'restore', 'practice', 'unstage', 'practice', 'day-one-end'],
    summary: 'You can save your work, look back at it and undo mistakes.',
  },
  {
    name: 'Day 2',
    about: 'Try things safely',
    steps: ['branch', 'branch-save', 'practice', 'switch', 'merge', 'practice', 'conflict', 'practice', 'day-two-end'],
    summary: 'You can try things on a branch, bring them into `main` and settle a conflict.',
  },
];
export const PRACTICE: readonly TaskId[] = ['practice-init', 'practice-status', 'practice-save', 'practice-diff', 'practice-log', 'practice-restore', 'practice-unstage', 'practice-branch', 'practice-merge'];

/** Priya's first hint: which command helps, but not the whole line. */
export const FIRST_HINT: Readonly<Record<Skill, string>> = {
  init: 'The command that makes Git watch a folder is `git init`.',
  status: '`git status` shows what Git sees.',
  add: '`git add` picks a file for the next save. Put the file name after it.',
  commit: '`git commit` saves what you picked. It needs `-m` and a short note in quotes.',
  diff: '`git diff` shows what changed inside a file.',
  log: '`git log` lists the past saves.',
  restore: '`git restore` brings back the saved version. Put the file name after it.',
  unstage: '`git restore --staged` takes a file out of the next save. Put the file name after it.',
  branch: '`git switch -c` makes a new branch and moves you there. Put its name after it.',
  switch: '`git switch` moves you to another branch. Put its name after it.',
  merge: '`git merge` brings another branch into the one you are on. Put its name after it.',
  conflict: 'Tap the line that should stay.',
};
