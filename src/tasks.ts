import { emptyFolder, get, run, savedFiles, stagedChanges, write } from './git/index';
import type { Command, Files, Repo } from './git/index';

export type Who = 'maya' | 'leo' | 'priya' | 'sam';
export type Mood = 'calm' | 'happy' | 'worried';

/** File names and other words that change each time a day is played. */
export interface Names {
  readonly page: string;
  readonly thing: string;
  readonly junk: string;
  readonly junkIs: string;
  readonly joke: string;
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
  readonly solution: readonly string[];
  readonly uses: readonly Command[];
  /** The command this task shows for the first time. Priya gives it away, and nothing costs patience. */
  readonly teaches?: Command;
  /** Files that belong in the next save. The rest should stay out. */
  readonly wanted: readonly string[];
  readonly note?: string;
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
const at = <T>(list: readonly T[], i: number): T => list[i % list.length] as T;

/** `place` keeps practice tasks from using the same files as the tasks around them. */
export function namesFor(turn: number, place = 0): Names {
  const [page, thing] = at(PAGES, turn * 2 + place);
  const [junk, junkIs, joke] = at(JUNK, turn + place);
  return { page, thing, junk, junkIs, joke, turn };
}

export function begin(setup: Setup): Repo {
  return setup.reduce<Repo>((repo, step) => (typeof step === 'string' ? run(repo, step).repo : write(repo, step)), emptyFolder);
}

const html = (thing: string): string => `<h1>${thing}</h1>\n<p>Water your plants.</p>\n`;
const NOTE = 'extra pickles\nno onions\n';

const started = (repo: Repo): boolean => repo.started;
const stagedOnly = (name: string) => (repo: Repo): boolean => stagedChanges(repo).length === 1 && stagedChanges(repo)[0]?.name === name;
const savedWithout = (name: string, junk?: string) => (repo: Repo): boolean => {
  const saved = savedFiles(repo);
  return get(saved, name) !== undefined && get(saved, name) === get(repo.folder, name) && (junk === undefined || get(saved, junk) === undefined);
};

type Maker = (names: Names) => Task;

const TASKS = {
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
} satisfies Record<string, Maker>;

export type TaskId = keyof typeof TASKS;
export const isTaskId = (id: unknown): id is TaskId => typeof id === 'string' && Object.hasOwn(TASKS, id);
export const taskFor = (id: TaskId, names: Names): Task => TASKS[id](names);

/** One day's work. After every two new tasks comes one to practise what's been learned so far. */
export interface Day {
  readonly name: string;
  readonly about: string;
  readonly steps: readonly (TaskId | 'practice')[];
}
export const DAY_ONE: Day = { name: 'Day 1', about: 'Save your work', steps: ['init', 'status', 'practice', 'add', 'commit', 'practice', 'choose'] };
export const PRACTICE: readonly TaskId[] = ['practice-init', 'practice-status', 'practice-save'];

/** Priya's first hint for each command: which one helps, but not the whole line. */
export const FIRST_HINT: Readonly<Record<Command, string>> = {
  init: 'The command that makes Git watch a folder is `git init`.',
  status: '`git status` shows what Git sees.',
  add: '`git add` picks a file for the next save. Put the file name after it.',
  commit: '`git commit` saves what you picked. It needs `-m` and a short note in quotes.',
  diff: '`git diff` shows what changed inside a file.',
  log: '`git log` lists the past saves.',
  restore: '`git restore` puts a file back, and `--staged` takes it out of the next save.',
};
