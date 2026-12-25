import { get, lastCommit, savedFiles, stagedChanges, tipOf } from './git/index';
import type { Files, Repo, Word } from './git/index';
import { closes, isAct, tip, urlOf } from './github/site';
import type { Act, Person, Team } from './github/site';
import { LATER, LATER_IDS } from './later-tasks';
import type { App } from './later-tasks';
import { APP, LINKED, NOTE, OFFICE, SHARED, URL, WAITING, at, html, sameOnline, showed, siteOf } from './setup';
export { begin } from './setup';

/** Everything the player learns to do. `git restore` and `git restore --staged` are two different things to learn. */
export const SKILLS = ['init', 'status', 'add', 'commit', 'diff', 'log', 'restore', 'unstage', 'branch', 'switch', 'merge', 'conflict', 'new-repo', 'remote', 'push', 'pull', 'clone', 'open-pull', 'merge-pull', 'issue', 'amend', 'stash', 'stash-pop', 'revert', 'reset-soft', 'diff-staged', 'graph', 'show', 'fetch', 'branch-delete', 'tag', 'rebase', 'force', 'cherry-pick', 'squash', 'blame', 'reset-hard', 'reflog', 'bisect'] as const;
export type Skill = (typeof SKILLS)[number];

/** These are done with a tap, on the line to keep or on the GitHub page. */
const TAPPED = ['conflict', 'new-repo', 'open-pull', 'merge-pull', 'issue'] as const;
export type Typed = Exclude<Skill, (typeof TAPPED)[number]>;
export const isTyped = (skill: Skill): skill is Typed => !(TAPPED as readonly Skill[]).includes(skill);

/** How each of the others starts when it's typed. */
export const WORDS: Readonly<Record<Typed, string>> = {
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
  remote: 'git remote add origin',
  push: 'git push',
  pull: 'git pull',
  clone: 'git clone',
  amend: 'git commit --amend -m',
  stash: 'git stash',
  'stash-pop': 'git stash pop',
  revert: 'git revert --no-edit',
  'reset-soft': 'git reset --soft',
  'diff-staged': 'git diff --staged',
  graph: 'git log --oneline --graph',
  show: 'git show',
  fetch: 'git fetch',
  'branch-delete': 'git branch -d',
  tag: 'git tag',
  rebase: 'git rebase',
  force: 'git push --force-with-lease',
  'cherry-pick': 'git cherry-pick',
  squash: 'git rebase -i',
  blame: 'git blame',
  'reset-hard': 'git reset --hard',
  reflog: 'git reflog',
  bisect: 'git bisect',
};

/** A tap on the line to keep. */
export interface Keep {
  readonly file: string;
  readonly keep: 'ours' | 'theirs';
}
/** The list that `git rebase -i` opens, saved and closed with a word in front of each commit. */
export interface List {
  readonly list: readonly Word[];
}
/** Something the player does: a typed line, a tap on a line, a list in the editor, or something on the GitHub page. */
export type Step = string | Keep | List | Act;
export const isList = (step: Step | undefined): step is List => typeof step === 'object' && 'list' in step;

export function skillIn(step: Step | undefined): Skill | undefined {
  if (isList(step)) return 'squash';
  if (typeof step === 'object') return !isAct(step) ? 'conflict' : step.act === 'open-issue' ? 'issue' : step.act;
  const found = SKILLS.filter(isTyped).filter((skill) => `${step ?? ''} `.startsWith(`${WORDS[skill]} `));
  return found.sort((a, b) => WORDS[b].length - WORDS[a].length)[0];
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

/** How a task's start came to be: files that appear, commands that were run, and what happened on GitHub. */
export type Setup = readonly (Files | string | Act | Team)[];

export interface Task {
  readonly id: string;
  readonly from: Who;
  readonly message: string;
  readonly goal: string;
  readonly start: Setup;
  /** Looks at the repository, never at the text typed. The "look" tasks ask which command ran and what it showed instead. */
  readonly done: (repo: Repo, command: string | null, output?: readonly string[]) => boolean;
  readonly look?: string;
  readonly solution: readonly Step[];
  readonly uses: readonly Skill[];
  /** The command this task shows for the first time. Nothing costs patience, and the answer is behind the Hint button. */
  readonly teaches?: Skill;
  /** Files that belong in the next save. The rest should stay out. */
  readonly wanted: readonly string[];
  readonly note?: string;
  /** The branch this task makes, or the name it gives to a commit. */
  readonly branch?: string;
  readonly tag?: string;
  /** What the app does when you try it, in a task that searches for a broken commit. */
  readonly app?: App;
  /** Says what's wrong when a click on GitHub led somewhere the task can't go on from. That click is taken back. */
  readonly stop?: (repo: Repo) => string | null;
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
  { mine: 'Save a fern today', leos: 'Dry fern, sad fern', keep: 'ours' },
  { mine: 'Be kind to your cactus', leos: 'Water now, nap later', keep: 'theirs' },
];

/** `place` keeps practice tasks from using the same files as the tasks around them. */
export function namesFor(turn: number, place = 0): Names {
  const [page, thing] = at(PAGES, turn * 2 + place);
  const [junk, junkIs, joke] = at(JUNK, turn + place);
  return { page, thing, junk, junkIs, joke, turn, feature: at(FEATURES, turn + place) };
}

/** Keeps TypeScript from mixing up lists of different files. */
const files = (all: Files): Files => all;

const typo = (thing: string, turn: number): string => html(thing).replace('plants', at(TYPOS, turn));
const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

const started = (repo: Repo): boolean => repo.started;
const stagedOnly = (name: string) => (repo: Repo): boolean => stagedChanges(repo).length === 1 && stagedChanges(repo)[0]?.name === name;
const savedWithout = (name: string, junk?: string) => (repo: Repo): boolean => {
  const saved = savedFiles(repo);
  return get(saved, name) !== undefined && get(saved, name) === get(repo.folder, name) && (junk === undefined || get(saved, junk) === undefined);
};

export type Maker = (names: Names) => Task;

/** The same, with something new saved on a branch of its own. */
const madeOn = (branch: string, file: string, thing: string): Setup => [...OFFICE, `git switch -c ${branch}`, { [file]: html(thing) }, 'git add .', `git commit -m "Add ${thing}"`];

// ---- Day 3 ----

/** A bug that gets fixed on a branch, and the small change Priya asks for afterwards. */
interface Fix {
  readonly branch: string;
  readonly file: string;
  readonly thing: string;
  readonly wrong: string;
  readonly right: string;
  readonly better: string;
  readonly said: string;
  readonly reply: string;
}
const FIXES: readonly Fix[] = [
  { branch: 'fix-signup', file: 'signup.html', thing: 'signup button', wrong: 'Sing up', right: 'Sign up', better: 'Join us', said: 'The button says "Sing up", so I sang for an hour. You fixed it on your branch, so send it to GitHub!', reply: 'My neighbours thank you.' },
  { branch: 'fix-search', file: 'search.html', thing: 'search button', wrong: 'Sarch', right: 'Search', better: 'Find my plant', said: "The button says \"Sarch\", and I thought that was a plant. You fixed it on your branch, so send it to GitHub!", reply: "I've been watering a Sarch all week." },
  { branch: 'fix-menu', file: 'menu.html', thing: 'menu button', wrong: 'Hoem', right: 'Home', better: 'My plants', said: 'The menu says "Hoem", and I\'m afraid to tap it. You fixed it on your branch, so send it to GitHub!', reply: "I tapped it, and I'm still here!" },
];
const button = (text: string): string => `<h1>Plants</h1>\n<button>${text}</button>\n`;
/** The fix is saved on its branch, but only here. */
const fixedHere = ({ branch, file, thing, wrong, right }: Fix): Setup => [...OFFICE, { [file]: button(wrong) }, 'git add .', `git commit -m "Add ${thing}"`, { act: 'new-repo', name: APP }, `git remote add origin ${URL}`, 'git push -u origin main', `git switch -c ${branch}`, { [file]: button(right) }, 'git add .', `git commit -m "Fix ${thing}"`];
const sent = (fix: Fix): Setup => [...fixedHere(fix), `git push -u origin ${fix.branch}`];
const asked = (fix: Fix): Setup => [...sent(fix), { act: 'open-pull', url: URL, branch: fix.branch, title: `Fix ${fix.thing}` }];

interface Bug {
  readonly title: string;
  readonly file: string;
  readonly thing: string;
  readonly wrong: string;
  readonly right: string;
  readonly said: string;
}
const BUGS: readonly Bug[] = [
  { title: 'The alarm rings at 3 am', file: 'alarm.html', thing: 'alarm time', wrong: 'Ring at 3:00', right: 'Ring at 9:00', said: 'The alarm rang at 3 am, and I watered my plants in pyjamas. Can you report that bug?' },
  { title: 'The cactus gets water every hour', file: 'cactus.html', thing: 'cactus plan', wrong: 'Water every hour', right: 'Water every month', said: 'The app told me to water my cactus every hour, and now it swims. Can you report that bug?' },
  { title: 'The fern is called Kevin', file: 'fern.html', thing: 'fern name', wrong: 'Name: Kevin', right: 'Name: Fern', said: 'The app calls every fern Kevin, and I only named one of them. Can you report that bug?' },
];
const OTHER_PROJECTS: readonly (readonly [string, string, string])[] = [
  ['plant-jokes', 'jokes.html', 'plant jokes'],
  ['leaf-shop', 'shop.html', 'leaf shop'],
  ['cactus-club', 'club.html', 'cactus club'],
];
/** A project that so far is only on GitHub. */
const elsewhere = ([name, file, thing]: readonly [string, string, string], by: Person): Setup => [
  { act: 'new-repo', name },
  { act: 'commit', url: urlOf(name), by, message: `Add ${thing}`, files: { [file]: html(thing) } },
  { act: 'commit', url: urlOf(name), by: 'priya', message: 'Add readme', files: { 'readme.txt': `${thing}\n` } },
];

const TASK_IDS = [
  'init', 'status', 'add', 'commit', 'choose', 'diff', 'log',
  'restore', 'unstage', 'day-one-end', 'branch', 'branch-save', 'switch', 'merge',
  'conflict', 'day-two-end', 'practice-init', 'practice-status', 'practice-save', 'practice-diff', 'practice-log',
  'practice-restore', 'practice-unstage', 'practice-branch', 'practice-merge',
  'new-repo', 'remote', 'push', 'pull', 'clone', 'push-branch', 'open-pull', 'review', 'merge-pull', 'issue', 'launch',
  'practice-connect', 'practice-push', 'practice-pull', 'practice-clone', 'practice-ask', 'practice-issue',
  ...LATER_IDS,
] as const;
export type TaskId = (typeof TASK_IDS)[number];

const TASKS: Readonly<Record<TaskId, Maker>> = {
  ...LATER,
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
    done: showed('diff', 'homepage.html'),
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
        if (next.startsWith('git add')) return "Good choice. Now stage the file with `git add`, so Git knows it's settled.";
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
    done: showed('diff', page),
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
  'new-repo': ({ turn }) => ({
    id: 'new-repo',
    from: 'maya',
    message: at(['Our whole app lives on your laptop, and Sam just walked by with a full cup. Give it a home on GitHub too!', 'I had a bad dream about your laptop and a swimming pool. Give our app a home on GitHub!', 'If your laptop goes on holiday, so does our app. It needs a home on GitHub!'], turn),
    goal: 'Create an empty repository on GitHub.',
    start: OFFICE,
    done: (repo) => Object.keys(repo.online).length > 0,
    solution: [{ act: 'new-repo', name: APP }],
    uses: ['new-repo'],
    teaches: 'new-repo',
    wanted: [],
    reply: 'We have a home on the internet! I already told my mother.',
    lesson: 'A repository on GitHub is an online home for one project.',
  }),
  remote: ({ turn }) => ({
    id: 'remote',
    from: 'priya',
    message: at(['Your folder has the app, and GitHub has an empty repository. They have never met, so introduce them.', "GitHub doesn't know your folder yet, and your folder doesn't know GitHub. Let's fix that.", 'The new repository is still empty and a bit lonely. Connect your folder to it.'], turn),
    goal: 'Connect your folder to the repository on GitHub.',
    start: WAITING,
    done: (repo) => siteOf(repo) !== undefined,
    solution: [`git remote add origin ${URL}`],
    uses: ['remote'],
    teaches: 'remote',
    wanted: [],
    reply: 'They know each other now. Nothing was sent yet, so that comes next.',
    lesson: '`git remote add origin` tells Git the address on GitHub, and `origin` is its short name.',
  }),
  push: ({ turn }) => ({
    id: 'push',
    from: 'sam',
    message: at(["I'd like a copy of the app that isn't on a laptop. I just sat on mine.", 'My laptop made a sad noise, and now it smells like toast. Is the app on GitHub yet?', 'I want to see the app on GitHub, and I promise to only look. Can you send it?'], turn),
    goal: 'Send your commits to GitHub.',
    start: LINKED,
    done: (repo) => sameOnline(repo, 'main'),
    solution: ['git push -u origin main'],
    uses: ['push'],
    teaches: 'push',
    wanted: [],
    reply: "It's online! Now I can break it from anywhere.",
    lesson: '`git push -u origin main` sends your commits, and after that `git push` is enough.',
  }),
  pull: ({ page, thing, turn }) => ({
    id: 'pull',
    from: 'priya',
    message: at([`I added the ${thing} while you were at lunch. It's on GitHub, so go and get it.`, `The ${thing} is finished, and I pushed it to GitHub. You don't have it yet.`, `I pushed the ${thing} this morning. Get it before you go on.`], turn),
    goal: "Get Priya's commit from GitHub.",
    start: [...SHARED, { act: 'commit', url: URL, by: 'priya', message: `Add ${thing}`, files: { [page === 'homepage.html' ? 'help.html' : page]: html(thing) } }],
    done: (repo) => sameOnline(repo, 'main'),
    solution: ['git pull'],
    uses: ['pull'],
    teaches: 'pull',
    wanted: [],
    reply: 'Now we both have it, and nobody had to send an email.',
    lesson: "`git pull` brings your team's new commits from GitHub to your computer.",
  }),
  clone: ({ turn }) => {
    const project = at(OTHER_PROJECTS, turn);
    return {
      id: 'clone',
      from: 'leo',
      message: at([`We have a second project, \`${project[0]}\`, and it needs a better logo. Can you copy it to your computer?`, `Did you know about \`${project[0]}\`? I need a copy on your computer, for art.`, `Nobody has touched \`${project[0]}\` since my third logo. Copy it to your computer, please.`], turn),
      goal: `Copy the project \`${project[0]}\` to your computer.`,
      start: elsewhere(project, 'leo'),
      done: (repo) => siteOf(repo) !== undefined && lastCommit(repo) !== undefined,
      solution: [`git clone ${urlOf(project[0])}`],
      uses: ['clone'],
      teaches: 'clone',
      wanted: [],
      reply: 'You have all of it, even my old commits. Please ignore the first ten.',
      lesson: '`git clone` makes a new folder with the whole project and all its commits.',
    };
  },
  'push-branch': ({ turn }) => {
    const fix = at(FIXES, turn);
    return {
      id: 'push-branch',
      from: 'sam',
      message: fix.said,
      goal: `Send your branch \`${fix.branch}\` to GitHub.`,
      start: fixedHere(fix),
      done: (repo) => sameOnline(repo, fix.branch),
      solution: [`git push -u origin ${fix.branch}`],
      uses: ['push'],
      wanted: [],
      reply: fix.reply,
      lesson: 'The first push of every new branch needs `-u origin` and its name.',
    };
  },
  'open-pull': ({ turn }) => {
    const fix = at(FIXES, turn);
    return {
      id: 'open-pull',
      from: 'priya',
      message: at(['Your branch is on GitHub, but the fix isn\'t in `main` yet. Ask us to add it.', 'I see your branch on GitHub. Open a pull request, so I can read it before it goes in.', "We never put things straight into `main` here, because of Sam. Ask us first."], turn),
      goal: `Open a pull request for \`${fix.branch}\`.`,
      start: sent(fix),
      done: (repo) => siteOf(repo)?.pulls.some(({ branch }) => branch === fix.branch) ?? false,
      solution: [{ act: 'open-pull', url: URL, branch: fix.branch, title: `Fix ${fix.thing}` }],
      uses: ['open-pull'],
      teaches: 'open-pull',
      wanted: [],
      reply: "I see it. I'll read it with a cup of tea.",
      lesson: 'A pull request asks your team to add your branch to `main`.',
    };
  },
  review: ({ turn }) => {
    const fix = at(FIXES, turn);
    return {
      id: 'review',
      from: 'priya',
      message: `The button should say "${fix.better}". That change is in your folder, so save it and send it.`,
      goal: `Save \`${fix.file}\` and send it to your pull request.`,
      start: [...asked(fix), { act: 'review', url: URL, number: 1, by: 'priya', text: `Can the button say "${fix.better}"?` }, { [fix.file]: button(fix.better) }],
      done: (repo) => {
        const site = siteOf(repo);
        return site !== undefined && get(tip(site, fix.branch)?.files ?? {}, fix.file) === button(fix.better) && site.pulls.some(({ branch, merged }) => branch === fix.branch && !merged);
      },
      solution: [`git add ${fix.file}`, `git commit -m "Change ${fix.thing}"`, 'git push'],
      uses: ['add', 'commit', 'push'],
      wanted: [fix.file],
      note: `Change ${fix.thing}`,
      stop: (repo) => (siteOf(repo)?.pulls.some(({ merged }) => merged) ? "It isn't ready to merge yet. Send your change first." : null),
      reply: 'The pull request has your new commit already. No second one needed.',
      lesson: 'A pull request follows its branch, so every new push updates it.',
    };
  },
  'merge-pull': ({ turn }) => {
    const fix = at(FIXES, turn);
    return {
      id: 'merge-pull',
      from: 'priya',
      message: at(["Looks good to me, and I don't say that often. Merge it, then update your computer.", 'I read every line, and there was only one. Merge it, then update your computer.', 'Approved! Merge it before Sam sees it, then update your computer.'], turn),
      goal: 'Merge the pull request, then get the new `main`.',
      start: [...asked(fix), { act: 'review', url: URL, number: 1, by: 'priya', text: 'Looks good to me!' }],
      done: (repo) => repo.head === 'main' && sameOnline(repo, 'main') && (siteOf(repo)?.pulls.some(({ merged }) => merged !== null) ?? false),
      solution: [{ act: 'merge-pull', url: URL, number: 1 }, 'git switch main', 'git pull'],
      uses: ['merge-pull', 'switch', 'pull'],
      teaches: 'merge-pull',
      wanted: [],
      guide: (next) => {
        if (typeof next === 'object') return 'Now merge the pull request on GitHub.';
        return next === 'git pull' ? "Now get what's new on GitHub." : 'GitHub has the fix in `main`, but your computer doesn\'t yet. Go to `main` first.';
      },
      reply: 'Merged, updated, done. I might even smile.',
      lesson: 'Merging happens on GitHub, so run `git pull` on `main` afterwards.',
    };
  },
  issue: ({ turn }) => {
    const bug = at(BUGS, turn);
    return {
      id: 'issue',
      from: 'sam',
      message: bug.said,
      goal: 'Report the bug as an issue on GitHub.',
      start: SHARED,
      done: (repo) => (siteOf(repo)?.issues.length ?? 0) > 0,
      solution: [{ act: 'open-issue', url: URL, title: bug.title }],
      uses: ['issue'],
      teaches: 'issue',
      wanted: [],
      reply: "Now it's official. It might not even be my fault!",
      lesson: 'An issue is a note about a bug or an idea that the whole team can see.',
    };
  },
  launch: ({ turn }) => {
    const { title, file, thing, wrong, right } = at(BUGS, turn);
    return {
      id: 'launch',
      from: 'maya',
      message: at(['We launch today, and issue #1 is still open! The fix is in your folder, and the rest is up to you.', "Launch day, and I'm on cup nine! The fix for issue #1 is in your folder, so bring it home.", 'The whole world is waiting, or at least my mother! The fix for issue #1 is in your folder.'], turn),
      goal: 'Fix issue #1 with a pull request that says `Fixes #1`, then update `main`.',
      start: [...OFFICE, { [file]: `<p>${wrong}</p>\n` }, 'git add .', `git commit -m "Add ${thing}"`, { act: 'new-repo', name: APP }, `git remote add origin ${URL}`, 'git push -u origin main', { act: 'open-issue', url: URL, title, by: 'you' }, { [file]: `<p>${right}</p>\n` }],
      done: (repo) => {
        const site = siteOf(repo);
        return repo.head === 'main' && sameOnline(repo, 'main') && site !== undefined && site.issues.some(({ number, open }) => number === 1 && !open) && get(tip(site, 'main')?.files ?? {}, file) === `<p>${right}</p>\n`;
      },
      solution: ['git switch -c fix-1', `git add ${file}`, `git commit -m "Fix ${thing}"`, 'git push -u origin fix-1', { act: 'open-pull', url: URL, branch: 'fix-1', title: `Fix ${thing}`, body: 'Fixes #1' }, { act: 'merge-pull', url: URL, number: 2 }, 'git switch main', 'git pull'],
      uses: ['branch', 'add', 'commit', 'push', 'open-pull', 'merge-pull', 'switch', 'pull'],
      wanted: [file],
      note: `Fix ${thing}`,
      branch: 'fix-1',
      stop: (repo) => {
        const site = siteOf(repo);
        return site?.pulls.some((pull) => !pull.merged && !closes(site, pull).includes(1)) ? 'Write `Fixes #1` in the description, so the issue closes by itself.' : null;
      },
      reply: "The fix is in, the issue closed itself, and we're ready to launch! I need to sit down.",
      lesson: 'Issue, branch, pull request, merge, pull: this is how teams work on GitHub.',
    };
  },
  'practice-connect': ({ turn }) => {
    const name = at(['logo-files', 'logo-museum', 'leos-logos'], turn);
    return {
      id: 'practice-connect',
      from: 'leo',
      message: at(['My logo wants to be on GitHub too. Give it a repository, and connect this folder.', 'The logo has fans now, so it needs a repository of its own. Connect this folder to it, please.', 'I saved my logo eleven times on this computer and zero times online. Make a repository and connect it!'], turn),
      goal: 'Create a repository on GitHub, and connect this folder to it.',
      start: [{ 'logo-final.svg': '<svg />\n' }, 'git init', 'git add .', 'git commit -m "Add logo"'],
      done: (repo) => siteOf(repo) !== undefined,
      solution: [{ act: 'new-repo', name }, `git remote add origin ${urlOf(name)}`],
      uses: ['new-repo', 'remote'],
      wanted: [],
      reply: 'Beautiful. I shall rename it tonight.',
      lesson: 'You connect each folder once, and Git remembers the address.',
    };
  },
  'practice-push': ({ page, thing, turn }) => ({
    id: 'practice-push',
    from: 'maya',
    message: at([`The ${thing} is saved, but I can't see it on GitHub! Can you send it?`, `I told a customer that the ${thing} is on GitHub. Quick, make it true!`, `You saved the ${thing}, and I'm so proud! Now show it to GitHub.`], turn),
    goal: 'Send your new commit to GitHub.',
    start: [...SHARED, { [page === 'homepage.html' ? 'help.html' : page]: html(thing) }, 'git add .', `git commit -m "Add ${thing}"`],
    done: (repo) => sameOnline(repo, 'main'),
    solution: ['git push'],
    uses: ['push'],
    wanted: [],
    reply: 'I see it! I pressed reload nine times.',
    lesson: 'A commit stays on your computer until you push it.',
  }),
  'practice-pull': ({ feature: { file, thing }, turn }) => ({
    id: 'practice-pull',
    from: 'sam',
    message: at([`I made ${thing} all by myself, and I pushed it to GitHub. Do you have it yet?`, `Guess who pushed ${thing} without breaking anything? Get it while it still works!`, `${capital(thing)} is on GitHub, and it only took me four tries. You need it on your computer.`], turn),
    goal: "Get Sam's commit from GitHub.",
    start: [...SHARED, { act: 'commit', url: URL, by: 'sam', message: `Add ${thing}`, files: { [file]: html(thing) } }],
    done: (repo) => sameOnline(repo, 'main'),
    solution: ['git pull'],
    uses: ['pull'],
    wanted: [],
    reply: 'It works on your computer too? This is my best day.',
    lesson: 'Run `git pull` before you start, so you have the newest version.',
  }),
  'practice-clone': ({ turn }) => {
    const project = at(OTHER_PROJECTS, turn + 1);
    return {
      id: 'practice-clone',
      from: 'maya',
      message: at([`Our investor asked about \`${project[0]}\`, and I said you're an expert! Get a copy, quickly.`, `I forgot that we own \`${project[0]}\`. Can you copy it to your computer, so we can look?`, `Remember \`${project[0]}\`? Me neither, so get a copy and tell me what it is.`], turn),
      goal: `Copy the project \`${project[0]}\` to your computer.`,
      start: elsewhere(project, 'sam'),
      done: (repo) => siteOf(repo) !== undefined && lastCommit(repo) !== undefined,
      solution: [`git clone ${urlOf(project[0])}`],
      uses: ['clone'],
      wanted: [],
      reply: "So that's what we made last year. It's not bad!",
      lesson: 'A cloned folder is connected already, so it needs no `git remote add`.',
    };
  },
  'practice-ask': ({ feature: { branch, file, thing }, turn }) => ({
    id: 'practice-ask',
    from: 'leo',
    message: at([`${capital(thing)} is saved on your computer, and I want applause. Show it to the team!`, `The team should see ${thing} before I change my mind. Can you ask them to add it?`, `I believe the world needs ${thing}. Let's ask the team.`], turn),
    goal: `Send \`${branch}\` to GitHub and open a pull request for it.`,
    start: [...SHARED, `git switch -c ${branch}`, { [file]: html(thing) }, 'git add .', `git commit -m "Add ${thing}"`],
    done: (repo) => siteOf(repo)?.pulls.some((pull) => pull.branch === branch) ?? false,
    solution: [`git push -u origin ${branch}`, { act: 'open-pull', url: URL, branch, title: `Add ${thing}` }],
    uses: ['push', 'open-pull'],
    wanted: [],
    reply: 'Now everyone can admire it, line by line.',
    lesson: 'Push the branch first, because GitHub can only show what it has.',
  }),
  'practice-issue': ({ turn }) => {
    const bug = at(BUGS, turn + 1);
    return {
      id: 'practice-issue',
      from: 'sam',
      message: bug.said,
      goal: 'Report the bug as an issue on GitHub.',
      start: SHARED,
      done: (repo) => (siteOf(repo)?.issues.length ?? 0) > 0,
      solution: [{ act: 'open-issue', url: URL, title: bug.title }],
      uses: ['issue'],
      wanted: [],
      reply: 'Two bugs, two issues. I feel so organised.',
      lesson: 'Give each bug an issue of its own, with a title that says what goes wrong.',
    };
  },
};

export const isTaskId = (id: unknown): id is TaskId => (TASK_IDS as readonly unknown[]).includes(id);
export const taskFor = (id: TaskId, names: Names): Task => TASKS[id](names);

/** One day's work. A practice task comes after every two new ones and before the last, so every command gets used from memory. */
export interface Day {
  readonly name: string;
  readonly about: string;
  readonly steps: readonly (TaskId | 'practice')[];
  readonly summary: string;
  /** What to know before the first task. */
  readonly intro?: string;
}
export const DAYS: readonly Day[] = [
  {
    name: 'Day 1',
    about: 'Save your work',
    steps: ['init', 'status', 'practice', 'add', 'commit', 'practice', 'choose', 'diff', 'practice', 'log', 'restore', 'practice', 'unstage', 'day-one-end'],
    summary: 'You can save your work, look back at it and undo mistakes.',
  },
  {
    name: 'Day 2',
    about: 'Try things safely',
    steps: ['branch', 'branch-save', 'practice', 'switch', 'merge', 'practice', 'conflict', 'practice', 'day-two-end'],
    summary: 'You can try things on a branch, bring them into `main` and settle a conflict.',
    intro: 'So far, all your saves are in one line, and Git calls it `main`. Today you start a second line, a branch, where you can try things without breaking the app.',
  },
  {
    name: 'Day 3',
    about: 'Work with the team',
    steps: ['new-repo', 'remote', 'practice', 'push', 'pull', 'practice', 'clone', 'push-branch', 'practice', 'open-pull', 'review', 'practice', 'merge-pull', 'issue', 'practice', 'launch'],
    summary: 'You can put a project on GitHub, open a pull request and work with a team.',
    intro: 'Git saves your work on your computer. GitHub is a website that keeps a copy online, so you can share it and work with others.',
  },
  {
    name: 'Day 4',
    about: 'Fix your mistakes',
    steps: ['amend', 'stash', 'practice', 'stash-pop', 'practice', 'revert', 'practice', 'reset-soft', 'practice', 'day-four-end'],
    summary: 'You can fix a commit, put work aside and undo things without losing them.',
    intro: 'Everyone makes mistakes with Git, even me. Today you learn how to fix them.',
  },
  {
    name: 'Day 5',
    about: 'Keep it tidy',
    steps: ['diff-staged', 'graph', 'practice', 'show', 'practice', 'fetch', 'practice', 'branch-delete', 'tag', 'practice', 'day-five-end'],
    summary: 'You can look before you save or pull, clean up branches and name a version.',
  },
  {
    name: 'Day 6',
    about: 'Rewrite history',
    steps: ['rebase', 'force', 'practice', 'cherry-pick', 'practice', 'squash', 'practice', 'day-six-end'],
    summary: 'You can move commits, copy them and join them into one.',
    intro: 'Today you change commits that already exist. Only do that on your own branches, and never on `main`.',
  },
  {
    name: 'Day 7',
    about: 'Save the day',
    steps: ['blame', 'reset-hard', 'practice', 'reflog', 'rescue', 'practice', 'bisect', 'practice', 'day-seven-end'],
    summary: 'You can find out who, when and why, and bring back what was lost.',
  },
];
/** The app launches after this day. Everything later is for those who want more. */
export const LAUNCH = 2;
/** Where a player can start: from nothing, or with some Git behind them. */
export const LEVELS: readonly { readonly day: number; readonly who: string }[] = [
  { day: 0, who: "I'm new to Git" },
  { day: 3, who: 'I know the basics' },
  { day: 5, who: 'I use Git every day' },
];
export const PRACTICE: readonly TaskId[] = ['practice-init', 'practice-status', 'practice-save', 'practice-diff', 'practice-log', 'practice-restore', 'practice-unstage', 'practice-branch', 'practice-merge', 'practice-connect', 'practice-pull', 'practice-push', 'practice-clone', 'practice-ask', 'practice-issue', ...LATER_IDS.filter((id) => id.startsWith('practice-'))];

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
  'new-repo': 'This one happens on GitHub. Look for **New repository**.',
  remote: '`git remote add origin` connects your folder to GitHub. Put the address after it.',
  push: '`git push` sends commits to GitHub. The first time, a branch needs `-u origin` and its name too.',
  pull: '`git pull` gets new commits from GitHub.',
  clone: '`git clone` copies a project from GitHub. Put its address after it.',
  'open-pull': 'This one happens on GitHub. Look for **Compare & pull request**.',
  'merge-pull': 'This one happens on GitHub. Open the pull request, and look for **Merge pull request**.',
  issue: 'This one happens on GitHub. Look under **Issues**.',
  amend: '`git commit --amend` replaces the last commit. It needs `-m` and the message in quotes.',
  stash: '`git stash` puts unsaved changes aside.',
  'stash-pop': '`git stash pop` brings back what you put aside.',
  revert: '`git revert` undoes a commit with a new one. Put `--no-edit` and the commit after it: `HEAD` is the last one.',
  'reset-soft': '`git reset --soft` takes commits back but keeps their changes. `HEAD~1` means one commit back.',
  'diff-staged': '`git diff` can also show what is staged. It needs one more word for that.',
  graph: '`git log` can draw. Add `--oneline` and `--graph`.',
  show: '`git show` prints a commit and what it changed.',
  fetch: '`git fetch` gets the news from GitHub, but leaves your files alone.',
  'branch-delete': '`git branch -d` deletes a branch. Put its name after it.',
  tag: '`git tag` gives the commit you are on a name. Put the name after it.',
  rebase: '`git rebase` puts your branch on top of another one. Put the name of that one after it.',
  force: '`git push` needs an extra word here: `--force-with-lease`.',
  'cherry-pick': '`git cherry-pick` copies one commit. Put its id after it.',
  squash: '`git rebase -i` opens a list of commits. `HEAD~2` puts the last two in it, and `squash` joins one with the one above.',
  blame: '`git blame` shows who changed each line. Put the file name after it.',
  'reset-hard': '`git reset --hard` goes to another commit and throws away the rest. Put `HEAD~1` or an id after it.',
  reflog: '`git reflog` lists everything that happened here.',
  bisect: '`git bisect` searches for the commit that broke something. It takes `start`, `good`, `bad` and `reset`.',
};

/** Every click of something that happens on the GitHub page. */
export const clicksOf = (step: Act): string =>
  ({
    'new-repo': 'Open GitHub and tap **New repository**. Type a name, then tap **Create repository**.',
    'open-pull': `Open GitHub and tap **Compare & pull request**. ${step.act === 'open-pull' && step.body ? `Write \`${step.body}\` in the description, then tap` : 'Check the title, then tap'} **Create pull request**.`,
    'merge-pull': 'Open GitHub and tap **Pull requests**. Choose yours, then tap **Merge pull request** and **Confirm merge**.',
    'open-issue': 'Open GitHub and tap **Issues**, then **New issue**. Type a title, then tap **Create**.',
  })[step.act];
