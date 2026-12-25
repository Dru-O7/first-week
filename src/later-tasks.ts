import { folderChanges, get, historyOf, lastCommit, savedFiles, stagedChanges, tipOf, titleOf } from './git/index';
import type { Commit, Files, Repo } from './git/index';
import type { Person, Team } from './github/site';
import type { Maker, Names, Setup, Task } from './tasks';
import { NOTE, SHARED, URL, at, begin, html, sameOnline, showed } from './setup';

// The tasks of Days 4 to 7: undoing, tidying up, rewriting history and finding what broke.

export const LATER_IDS = [
  'amend', 'stash', 'stash-pop', 'revert', 'reset-soft', 'day-four-end', 'practice-amend', 'practice-stash', 'practice-stash-pop', 'practice-revert', 'practice-reset-soft',
  'diff-staged', 'graph', 'show', 'fetch', 'branch-delete', 'tag', 'day-five-end', 'practice-diff-staged', 'practice-graph', 'practice-show', 'practice-fetch', 'practice-branch-delete', 'practice-tag',
  'rebase', 'force', 'cherry-pick', 'squash', 'day-six-end', 'practice-rebase', 'practice-force', 'practice-cherry-pick', 'practice-squash',
  'blame', 'reset-hard', 'reflog', 'rescue', 'bisect', 'day-seven-end', 'practice-reset-hard', 'practice-blame', 'practice-reflog',
] as const;
export type LaterId = (typeof LATER_IDS)[number];

const HOME = html('homepage');
/** A page that isn't there yet when the day starts. */
const PAGES: readonly (readonly [string, string])[] = [['login.html', 'login page'], ['help.html', 'help page'], ['about.html', 'about page'], ['prices.html', 'price list'], ['team.html', 'team page'], ['faq.html', 'FAQ page']];
const pageFor = ({ page }: Names, more = 0): readonly [string, string] => at(PAGES, page.length + more);

const put = (files: Files, message: string): Setup => [files, 'git add .', `git commit -m "${message}"`];
/** A coworker's commit, on GitHub and here. */
const from = (by: Person, message: string, files: Files): Setup => [{ act: 'commit', url: URL, by, message, files } satisfies Team, 'git pull'];

const past = (repo: Repo, branch = repo.head): readonly Commit[] => {
  const history = historyOf(repo, tipOf(repo, branch)?.id);
  return repo.commits.filter(({ id }) => history.has(id));
};
const clean = (repo: Repo): boolean => stagedChanges(repo).length === 0 && folderChanges(repo).every(({ kind }) => kind === 'new');
/** The short id of a commit with this message, as it is in a task's start. */
function idOf(setup: Setup, title: string): string {
  return begin(setup).commits.findLast((commit) => titleOf(commit) === title)?.id.slice(0, 7) ?? '';
}
/** Nothing that's on `main` got lost on the way. */
const keepsMain = (repo: Repo, branch: string): boolean => Object.entries(tipOf(repo, 'main')?.files ?? {}).every(([name, text]) => get(tipOf(repo, branch)?.files ?? {}, name) === text);
/** True when a branch still has the commit with this message. */
const has = (repo: Repo, title: string, branch = repo.head): boolean => past(repo, branch).some((commit) => titleOf(commit) === title);
/** True when a branch builds on the newest `main`, in one straight line. */
function onTop(repo: Repo, branch: string, count: number): boolean {
  const main = historyOf(repo, repo.branches['main']);
  const own = past(repo, branch).filter(({ id }) => !main.has(id));
  return past(repo, branch).some(({ id }) => id === repo.branches['main']) && own.length === count && own.every(({ parents }) => parents.length === 1) && keepsMain(repo, branch);
}

/** The same thing with two letters mixed up. */
const MIXED: readonly (readonly [string, string, string])[] = [['login.html', 'lgoin page', 'login page'], ['about.html', 'abuot page', 'about page'], ['help.html', 'hlep page', 'help page']];
const HALF = [`${HOME}<p>Talk to th\n`, `${HOME}<p>Sing to yo\n`, `${HOME}<p>Never forget the\n`];
const BROKEN = ['<h1>homepage</h1>\n<p>Water your phone.</p>\n', '<h1>homepage</h1>\n<p>Water your laptop.</p>\n', '<h1>homepage</h1>\n<p>Water your cat.</p>\n'];

/** A branch with work on it, while `main` moved on. */
const movedOn = ({ branch, file, thing }: Names['feature'], sent = false, more: Setup = []): Setup => [
  ...SHARED, `git switch -c ${branch}`, ...put({ [file]: html(thing) }, `Add ${thing}`), ...more, ...(sent ? [`git push -u origin ${branch}`] : []),
  { act: 'commit', url: URL, by: 'priya', message: 'Add footer', files: { 'footer.html': html('footer') } }, 'git switch main', 'git pull', `git switch ${branch}`,
];

const EXTRAS: readonly { readonly file: string; readonly fix: string; readonly wild: string; readonly said: string }[] = [
  { file: 'button.html', fix: 'Fix login button', wild: 'Paint everything pink', said: "My branch `leo-art` has one real fix, and then it gets very pink. We only want the fix." },
  { file: 'menu.html', fix: 'Fix menu text', wild: 'Add dancing logo', said: 'On `leo-art` I fixed the menu, and then my logo started dancing. We only want the menu.' },
  { file: 'search.html', fix: 'Fix search box', wild: 'Turn page upside down', said: 'I fixed the search box on `leo-art`, and then I turned the page upside down. We only want the first part.' },
];
const leoArt = (turn: number): Setup => {
  const { file, fix, wild } = at(EXTRAS, turn);
  return [...SHARED, 'git switch -c leo-art', ...put({ [file]: `<b>${fix}</b>\n` }, fix), ...put({ 'art.css': `/* ${wild} */\n` }, wild), 'git switch main'];
};

// ---- Something in the app stopped working, and nobody knows when ----

/** What you see when you try the app, before and after somebody broke it. */
export interface App {
  readonly file: string;
  readonly good: string;
  readonly works: string;
  readonly broken: string;
}
interface Break {
  readonly app: App;
  readonly bad: string;
  /** Which of the commits after `v1.0` did it. */
  readonly at: number;
  readonly what: string;
}
const BREAKS: readonly Break[] = [
  { app: { file: 'alarm.html', good: '<p>Ring at 9:00</p>\n', works: 'The alarm rings at 9 am', broken: 'The alarm rings at 3 am' }, bad: '<p>Ring at 3:00</p>\n', at: 1, what: 'the alarm' },
  { app: { file: 'counter.html', good: '<p>You have 4 plants</p>\n', works: 'It counts 4 plants', broken: 'It counts minus 4 plants' }, bad: '<p>You have -4 plants</p>\n', at: 2, what: 'the plant counter' },
  { app: { file: 'weather.html', good: '<p>Sunny today</p>\n', works: 'It says sunny', broken: 'It says snow in July' }, bad: '<p>Snow in July</p>\n', at: 1, what: 'the weather' },
  { app: { file: 'greeting.html', good: '<p>Hello!</p>\n', works: 'It says hello', broken: 'It says goodbye' }, bad: '<p>Goodbye!</p>\n', at: 2, what: 'the greeting' },
];
const LITTLE: readonly (readonly [Person, string, string])[] = [['leo', 'Rename logo', 'logo-12.svg'], ['priya', 'Add tests', 'tests.txt'], ['sam', 'Tidy up', 'tidy.txt'], ['priya', 'Add footer', 'footer.html']];
function broken({ app, bad, at: when }: Break): { readonly start: Setup; readonly title: string; readonly steps: readonly string[] } {
  const start: Setup = [
    ...SHARED, ...put({ [app.file]: app.good }, 'Get ready for launch'), 'git push', 'git tag v1.0',
    ...LITTLE.map(([by, message, file], i): Team => ({ act: 'commit', url: URL, by, message, files: { [file]: `${message}\n`, ...(i === when ? { [app.file]: bad } : {}) } })), 'git pull',
  ];
  // The search always looks at the second commit first, and then at the one beside it.
  const steps = ['git bisect start HEAD v1.0', ...(when === 1 ? ['git bisect bad', 'git bisect good'] : ['git bisect good', 'git bisect bad']), 'git bisect reset'];
  return { start, title: LITTLE[when]?.[1] ?? '', steps };
}
const culprit = (repo: Repo, title: string): boolean => repo.commits.some((commit) => commit.id === repo.found && titleOf(commit) === title);

type Rest = Partial<Pick<Task, 'look' | 'teaches' | 'wanted' | 'note' | 'branch' | 'tag' | 'app' | 'guide'>>;
const task = (parts: Omit<Task, 'wanted'> & Rest): Task => ({ wanted: [], ...parts });

export const LATER: Readonly<Record<LaterId, Maker>> = {
  // ---- Day 4 ----
  amend: ({ turn }) => {
    const [file, wrong, right] = at(MIXED, turn);
    return task({
      id: 'amend', from: 'maya',
      message: at([`I read our commits to the investor, and one says "Add ${wrong}". Can you fix that before she asks?`, `Why does our last commit say "Add ${wrong}"? Please fix it, my mother reads these!`, `The last commit says "Add ${wrong}", and I can't unsee it. Fix it before you push!`], turn),
      goal: `Change the last commit's message to "Add ${right}".`,
      start: [...SHARED, ...put({ [file]: html(right) }, `Add ${wrong}`)],
      done: (repo) => past(repo).length === 2 && titleOf(lastCommit(repo) ?? { message: '' }).toLowerCase().includes(right.toLowerCase()) && get(savedFiles(repo), file) !== undefined,
      solution: [`git commit --amend -m "Add ${right}"`], uses: ['amend'], teaches: 'amend', note: `Add ${right}`,
      reply: 'Perfect! I shall read it to her with a dramatic voice.',
      lesson: '`git commit --amend` replaces your last commit, so use it before you push.',
    });
  },
  stash: ({ turn }) => task({
    id: 'stash', from: 'sam',
    message: at(["Stop typing, I need your computer for a minute! Put your half-finished work somewhere safe.", 'Something is on fire, and for once it is the code! Put your unfinished work aside, quickly.', "I need a clean folder, and yours has half a sentence in it. Can you put that aside?"], turn),
    goal: 'Put your unfinished change in `homepage.html` aside.',
    start: [...SHARED, { 'homepage.html': at(HALF, turn) }],
    done: (repo) => repo.stash.length === 1 && clean(repo) && past(repo).length === 1 && get(repo.folder, 'homepage.html') === HOME,
    solution: ['git stash'], uses: ['stash'], teaches: 'stash',
    reply: 'So clean! I almost feel bad about touching it.',
    lesson: '`git stash` puts your unsaved changes aside, so the folder is clean again.',
  }),
  'stash-pop': ({ turn }) => task({
    id: 'stash-pop', from: 'sam',
    message: at(['The fire is out, and it was only my toast. You can have your work back now.', "I'm done, and nothing broke that wasn't broken before. Take your work back out!", 'All fixed! Now where did you put that half sentence?'], turn),
    goal: 'Take the work you put aside back out.',
    start: [...SHARED, { 'homepage.html': at(HALF, turn) }, 'git stash'],
    done: (repo) => repo.stash.length === 0 && get(repo.folder, 'homepage.html') === at(HALF, turn),
    solution: ['git stash pop'], uses: ['stash-pop'], teaches: 'stash-pop',
    reply: 'Right in the middle of a word. Beautiful.',
    lesson: '`git stash pop` brings back what you put aside.',
  }),
  revert: ({ turn }) => task({
    id: 'revert', from: 'sam',
    message: at(['My last commit told everyone to water their phone. It is on GitHub already, so please undo it properly!', 'Someone watered their laptop because of my last commit. Everybody has it already, so undo it with a new one!', 'My last commit says "Water your cat", and the cats are angry. It is on GitHub already, so please undo it properly!'], turn),
    goal: "Undo Sam's last commit with a new commit.",
    start: [...SHARED, ...from('sam', 'Improve homepage', { 'homepage.html': at(BROKEN, turn) })],
    done: (repo) => past(repo).length === 3 && has(repo, 'Improve homepage') && get(savedFiles(repo), 'homepage.html') === HOME && clean(repo),
    solution: ['git revert --no-edit HEAD'], uses: ['revert'], teaches: 'revert',
    reply: 'My mistake is history now, and so is the fix.',
    lesson: '`git revert` undoes a commit by adding a new one, so it is safe after a push.',
  }),
  'reset-soft': (names) => {
    const [[page, thing], { junk, junkIs, turn }] = [pageFor(names), names];
    return task({
      id: 'reset-soft', from: 'leo',
      message: at([`I saved the ${thing} too early, and my ${junkIs} went in with it. Take that commit back, but don't lose the files!`, `That last commit was an accident, like most of my art. Take it back, but keep the files!`, `My finger slipped, and now my ${junkIs} is in a commit. Undo the commit, but keep the work!`], turn),
      goal: 'Take back the last commit, but keep its files staged.',
      start: [...SHARED, ...put({ [page]: html(thing), [junk]: NOTE }, `Add ${thing}`)],
      done: (repo) => past(repo).length === 1 && get(repo.staged, page) !== undefined && get(repo.staged, junk) !== undefined,
      solution: ['git reset --soft HEAD~1'], uses: ['reset-soft'], teaches: 'reset-soft',
      reply: 'As if it never happened. Can you do that with my haircut?',
      lesson: '`git reset --soft HEAD~1` takes back your last commit and keeps its changes staged.',
    });
  },
  'day-four-end': (names) => {
    const [[page, thing], { junk, junkIs, turn }] = [pageFor(names, 1), names];
    return task({
      id: 'day-four-end', from: 'maya',
      message: at([`You saved the ${thing}, and Leo's ${junkIs} is in the same commit! Get it out before you push, then go home.`, `The ${thing} is saved, but Leo's ${junkIs} sneaked in. Fix that commit, and the day is yours!`, `One last thing: Leo's ${junkIs} is in your last commit! Take it out, and keep the ${thing}.`], turn),
      goal: `Take \`${junk}\` out of the last commit, but keep \`${page}\` in it.`,
      start: [...SHARED, ...put({ [page]: html(thing), [junk]: NOTE }, `Add ${thing}`)],
      done: (repo) => past(repo).length === 2 && past(repo).every(({ files }) => get(files, junk) === undefined) && get(savedFiles(repo), page) !== undefined,
      solution: ['git reset --soft HEAD~1', `git restore --staged ${junk}`, `git commit -m "Add ${thing}"`], uses: ['reset-soft', 'unstage', 'commit'], wanted: [page], note: `Add ${thing}`,
      reply: 'Nobody will ever know, except the five of us. Go home!',
      lesson: 'As long as a commit is only on your computer, you can take it back and make a better one.',
    });
  },
  'practice-amend': (names) => {
    const [[page, thing], { turn }] = [pageFor(names, 2), names];
    return task({
      id: 'practice-amend', from: 'leo',
      message: at([`You saved the ${thing}, but my colours didn't make it in! They belong in the same commit.`, `The ${thing} looks naked without \`colours.css\`. Put it into the same commit, please.`, `I finished the colours one minute after your commit. Can they still get in?`], turn),
      goal: 'Put `colours.css` into your last commit too.',
      start: [...SHARED, ...put({ [page]: html(thing) }, `Add ${thing}`), { 'colours.css': 'h1 { color: green }\n' }],
      done: (repo) => past(repo).length === 2 && get(savedFiles(repo), 'colours.css') !== undefined && get(savedFiles(repo), page) !== undefined,
      solution: ['git add colours.css', `git commit --amend -m "Add ${thing}"`], uses: ['add', 'amend'], wanted: ['colours.css'], note: `Add ${thing}`,
      reply: 'Green, like it was always there.',
      lesson: 'Anything you stage before `git commit --amend` goes into the last commit too.',
    });
  },
  'practice-stash': ({ feature: { branch }, turn }) => task({
    id: 'practice-stash', from: 'priya',
    message: at(['I need you on `main` for a minute, but you have unsaved work. Put it aside, then come over.', 'Git won\'t let you go to `main` with that half-finished change. Put it aside first.', "Can you look at something on `main`? Your change isn't ready to save, so put it aside."], turn),
    goal: 'Put your change aside, then go to `main`.',
    start: [...SHARED, `git switch -c ${branch}`, ...put({ 'homepage.html': `${HOME}<p>New!</p>\n` }, 'Start something new'), { 'homepage.html': `${HOME}<p>New and bett\n` }],
    done: (repo) => repo.head === 'main' && repo.stash.length === 1,
    solution: ['git stash', 'git switch main'], uses: ['stash', 'switch'],
    reply: 'Clean folder, right branch. That was quick.',
    lesson: 'When unsaved changes keep you from switching, `git stash` clears the way.',
  }),
  'practice-stash-pop': ({ feature: { branch }, turn }) => task({
    id: 'practice-stash-pop', from: 'priya',
    message: at(["Thanks, that's all I needed on `main`. Go back to your branch and take your work out.", "We're done here on `main`. Your work is still put aside, so go back and pick it up.", 'You can go on with your own work now. Your branch and your stash are waiting.'], turn),
    goal: `Go back to \`${branch}\` and take your work back out.`,
    start: [...SHARED, `git switch -c ${branch}`, ...put({ 'homepage.html': `${HOME}<p>New!</p>\n` }, 'Start something new'), { 'homepage.html': `${HOME}<p>New and bett\n` }, 'git stash', 'git switch main'],
    done: (repo) => repo.head === branch && repo.stash.length === 0 && get(repo.folder, 'homepage.html') === `${HOME}<p>New and bett\n`,
    solution: [`git switch ${branch}`, 'git stash pop'], uses: ['switch', 'stash-pop'],
    reply: 'Good. Now finish that sentence.',
    lesson: 'Go to the right branch first, because `git stash pop` puts the work where you are.',
  }),
  'practice-revert': ({ turn }) => {
    const [message, file] = at([['Make everything pink', 'pink.css'], ['Add spinning logo', 'spin.css'], ['Use tiny letters', 'tiny.css']], turn);
    return task({
      id: 'practice-revert', from: 'maya',
      message: at(["Leo made the whole app pink, and it's on GitHub! Undo his commit, and send that to GitHub too.", "Leo's logo spins now, and I feel seasick! Undo his commit, and send that to GitHub too.", 'Leo made all the letters tiny, and now I need new glasses! Undo his commit, and send that to GitHub too.'], turn),
      goal: "Undo Leo's last commit with a new one, and send it to GitHub.",
      start: [...SHARED, ...from('leo', message, { [file]: `/* ${message} */\n` })],
      done: (repo) => past(repo, 'main').length === 3 && has(repo, message, 'main') && get(tipOf(repo, 'main')?.files ?? {}, file) === undefined && sameOnline(repo, 'main'),
      solution: ['git revert --no-edit HEAD', 'git push'], uses: ['revert', 'push'],
      reply: 'My eyes thank you! Leo needs a minute.',
      lesson: 'Your team gets the undo like any other commit, because a revert is one.',
    });
  },
  'practice-reset-soft': (names) => {
    const [[page, thing], [other, otherThing], { turn }] = [pageFor(names, 3), pageFor(names, 4), names];
    return task({
      id: 'practice-reset-soft', from: 'sam',
      message: at(['I made two commits on your computer while you got coffee. Take them back, but keep the files!', 'Those last two commits were me, and I was only testing. Undo both, but keep the work!', 'Two commits before breakfast was too much. Take both back, but keep their files.'], turn),
      goal: 'Take back the last two commits, but keep their files staged.',
      start: [...SHARED, ...put({ [page]: html(thing) }, 'Test'), ...put({ [other]: html(otherThing) }, 'Test again')],
      done: (repo) => past(repo).length === 1 && get(repo.staged, page) !== undefined && get(repo.staged, other) !== undefined,
      solution: ['git reset --soft HEAD~2'], uses: ['reset-soft'],
      reply: 'Two steps back, and nothing got lost!',
      lesson: '`HEAD~1` means one commit back, and `HEAD~2` means two.',
    });
  },

  // ---- Day 5 ----
  'diff-staged': ({ turn }) => {
    const [good, bad] = ['<p>Plant food: 5 dollars</p>\n', at(['<p>Plant food: 500 dollars</p>\n', '<p>Plant food: 5 hugs</p>\n', '<p>Dog food: 5 dollars</p>\n'], turn)];
    return task({
      id: 'diff-staged', from: 'priya',
      message: at(['Sam staged something in the shop, and `git diff` shows nothing. Look at it before you save it.', "There's a staged change in the shop, and nobody remembers it. What is it?", 'Always read what you are about to save. What did Sam stage in the shop?'], turn),
      goal: 'See what changed in the files that are staged.',
      start: [...SHARED, ...put({ 'shop.html': good }, 'Add shop'), { 'shop.html': bad }, 'git add .'],
      done: showed('diff-staged', 'shop.html'),
      look: 'diff-staged', solution: ['git diff --staged'], uses: ['diff-staged'], teaches: 'diff-staged',
      reply: at(['500 dollars? Good thing you looked.', 'Paid in hugs? Good thing you looked.', 'We sell dog food now? Good thing you looked.'], turn),
      lesson: '`git diff --staged` shows what the next commit will save.',
    });
  },
  graph: ({ feature: { branch, file, thing }, turn }) => task({
    id: 'graph', from: 'leo',
    message: at(["`git log` is only text, and I'm a visual person. Can Git draw our commits?", 'I want to print our commits as a poster. Does Git do drawings?', "I heard that branches look like a tree. Can I see ours?"], turn),
    goal: 'Look at the past saves as a graph.',
    start: [...SHARED, `git switch -c ${branch}`, ...put({ [file]: html(thing) }, `Add ${thing}`), 'git switch main', ...put({ 'footer.html': html('footer') }, 'Add footer'), `git merge ${branch}`],
    done: (_repo, command) => command === 'graph',
    look: 'graph', solution: ['git log --oneline --graph'], uses: ['graph'], teaches: 'graph',
    reply: "It's a masterpiece, and I didn't even draw it.",
    lesson: '`git log --oneline --graph` draws your commits, one line for each.',
  }),
  show: ({ turn }) => {
    const name = at(['Kevin', 'Princess', 'Bob'], turn);
    return task({
      id: 'show', from: 'maya',
      message: at(["The last commit only says \"Small fix\", and that's never good! What did it change?", 'Sam called his commit "Small fix". I\'m scared, so what did it change?', 'Someone saved a "Small fix" while I got coffee! What is in it?'], turn),
      goal: 'See what the last commit changed.',
      start: [...SHARED, ...put({ 'fern.html': '<p>Name: Fern</p>\n' }, 'Add fern'), 'git push', ...from('sam', 'Small fix', { 'fern.html': `<p>Name: ${name}</p>\n` })],
      done: showed('show', 'Small fix'),
      look: 'show', solution: ['git show'], uses: ['show'], teaches: 'show',
      reply: `Our fern is called ${name} now? I need to sit down.`,
      lesson: '`git show` prints the last commit and what it changed.',
    });
  },
  fetch: (names) => {
    const [[page, thing], { turn }] = [pageFor(names), names];
    return task({
      id: 'fetch', from: 'priya',
      message: at(['I may have pushed something this morning. Check what is new, but leave your files as they are.', "Before you pull, you can look first. Get the news from GitHub, and nothing else.", 'There might be something new on GitHub. Find out without touching your own files.'], turn),
      goal: "Get the news from GitHub, without changing your files.",
      start: [...SHARED, { act: 'commit', url: URL, by: 'priya', message: `Add ${thing}`, files: { [page]: html(thing) } }],
      done: (repo) => repo.tracking['main'] !== repo.branches['main'] && past(repo, 'main').length === 1 && Object.values(repo.online)[0]?.branches['main'] === repo.tracking['main'],
      solution: ['git fetch'], uses: ['fetch'], teaches: 'fetch',
      reply: 'See it there, one step ahead of you? Your own files did not move.',
      lesson: '`git fetch` only gets the news, and `git pull` also puts it into your files.',
    });
  },
  'branch-delete': ({ feature: { branch, file, thing }, turn }) => task({
    id: 'branch-delete', from: 'priya',
    message: at([`\`${branch}\` is in \`main\`, so nobody needs the branch any more. Please tidy up.`, `We merged \`${branch}\` a while ago. Old branches collect dust, so delete it.`, `Do you still need \`${branch}\`? It's merged, so you can throw the branch away.`], turn),
    goal: `Delete the branch \`${branch}\`.`,
    start: [...SHARED, `git switch -c ${branch}`, ...put({ [file]: html(thing) }, `Add ${thing}`), 'git switch main', `git merge ${branch}`],
    done: (repo) => tipOf(repo, branch) === undefined && get(tipOf(repo, 'main')?.files ?? {}, file) !== undefined,
    solution: [`git branch -d ${branch}`], uses: ['branch-delete'], teaches: 'branch-delete',
    reply: 'The commits are still in `main`. Only the label is gone.',
    lesson: '`git branch -d` deletes a merged branch, and its commits stay in `main`.',
  }),
  tag: ({ turn }) => task({
    id: 'tag', from: 'maya',
    message: at(['This is the version our customers get, so it needs a name! I like `v1.0`.', 'We need to find this exact version again next year. Call it `v1.0`!', 'My mother asked which version she has. Let\'s call this one `v1.0`!'], turn),
    goal: 'Give the last commit the name `v1.0`.',
    start: [...SHARED, ...put({ 'welcome.html': html('welcome') }, 'Get ready for launch')],
    done: (repo) => repo.tags['v1.0'] !== undefined && repo.tags['v1.0'] === repo.branches['main'],
    solution: ['git tag v1.0'], uses: ['tag'], teaches: 'tag', tag: 'v1.0',
    reply: 'Version one point zero! I got a little emotional.',
    lesson: '`git tag` gives a commit a name that stays, so you can always find it again.',
  }),
  'day-five-end': ({ feature: { branch, file, thing }, turn }) => task({
    id: 'day-five-end', from: 'priya',
    message: at([`Let's release ${thing} today. Merge it, delete the branch, and tag the result.`, `${thing.charAt(0).toUpperCase()}${thing.slice(1)} is ready for \`v2.0\`. Merge it, tidy up, and name the version.`, 'Last one today, a real release. Merge the branch, delete it, and tag what you get.'], turn),
    goal: `Bring \`${branch}\` into \`main\`, delete the branch, and name the result \`v2.0\`.`,
    start: [...SHARED, 'git tag v1.0', `git switch -c ${branch}`, ...put({ [file]: html(thing) }, `Add ${thing}`), 'git switch main'],
    done: (repo) => tipOf(repo, branch) === undefined && get(tipOf(repo, 'main')?.files ?? {}, file) !== undefined && repo.tags['v2.0'] === repo.branches['main'],
    solution: [`git merge ${branch}`, `git branch -d ${branch}`, 'git tag v2.0'], uses: ['merge', 'branch-delete', 'tag'], tag: 'v2.0',
    reply: 'A clean release. I might frame that graph.',
    lesson: 'Merge, delete the branch, tag: that keeps a project easy to read.',
  }),
  'practice-diff-staged': ({ turn }) => task({
    id: 'practice-diff-staged', from: 'sam',
    message: at(['I staged a change to the welcome text, and now I forgot what it was. Can you look?', 'Before you save my welcome text, please check it. I wrote it on a Friday.', 'Is my new welcome text any good? It is staged already.'], turn),
    goal: 'See what changed in the files that are staged.',
    start: [...SHARED, ...put({ 'welcome.html': '<p>Welcome!</p>\n' }, 'Add welcome text'), { 'welcome.html': '<p>Oh no, a customer!</p>\n' }, 'git add .'],
    done: showed('diff-staged', 'welcome.html'),
    look: 'diff-staged', solution: ['git diff --staged'], uses: ['diff-staged'],
    reply: "It's honest, at least.",
    lesson: 'After `git add`, a plain `git diff` shows nothing, so add `--staged`.',
  }),
  'practice-graph': ({ feature: { branch, file, thing }, turn }) => task({
    id: 'practice-graph', from: 'priya',
    message: at([`Was ${thing} made on a branch of its own? The graph can tell you.`, 'Two lines of work came together here. Look at the graph to see where.', 'I like to look at the graph before I go home. Try it, too.'], turn),
    goal: 'Look at the past saves as a graph.',
    start: [...SHARED, `git switch -c ${branch}`, ...put({ [file]: html(thing) }, `Add ${thing}`), 'git switch main', ...put({ 'menu.html': html('menu') }, 'Add menu'), `git merge ${branch}`],
    done: (_repo, command) => command === 'graph',
    look: 'graph', solution: ['git log --oneline --graph'], uses: ['graph'],
    reply: 'Two lines, one merge. Very tidy.',
    lesson: 'Add `--all` to `git log --oneline --graph` to see every branch at once.',
  }),
  'practice-show': ({ turn }) => task({
    id: 'practice-show', from: 'sam',
    message: at(['I just made a commit with my elbow. What is in it?', 'My last commit says "stuff", and I believe that. What stuff was it?', "I saved something, but I wasn't looking. Can you tell me what?"], turn),
    goal: 'See what the last commit changed.',
    start: [...SHARED, ...from('sam', 'Stuff', { 'stuff.txt': at(['jjjjjjjjjj\n', 'buy milk\n', 'is this thing on?\n'], turn) })],
    done: showed('show', 'Stuff'),
    look: 'show', solution: ['git show'], uses: ['show'],
    reply: "Ah, that. I'd like to say it was on purpose.",
    lesson: 'Put an id from `git log` after `git show` to see an older commit.',
  }),
  'practice-fetch': ({ turn }) => task({
    id: 'practice-fetch', from: 'leo',
    message: at(['I pushed a new logo, but don\'t put it in your files yet! Just see that it exists.', "Is my logo on GitHub? Check, but don't pull it, it's not ready for your eyes.", 'I pushed logo number thirteen. Get the news, but keep your files as they are.'], turn),
    goal: 'Get the news from GitHub, without changing your files.',
    start: [...SHARED, { act: 'commit', url: URL, by: 'leo', message: 'Add logo 13', files: { 'logo-13.svg': '<svg />\n' } }],
    done: (repo) => repo.tracking['main'] !== repo.branches['main'] && past(repo, 'main').length === 1 && Object.values(repo.online)[0]?.branches['main'] === repo.tracking['main'],
    solution: ['git fetch'], uses: ['fetch'],
    reply: 'It exists! That is all I ever wanted.',
    lesson: 'After `git fetch`, `git status` tells you how far behind you are.',
  }),
  'practice-branch-delete': ({ feature: { branch, file, thing }, turn }) => task({
    id: 'practice-branch-delete', from: 'maya',
    message: at([`I found an old branch called \`${branch}\`, and we merged it long ago! Please clean up.`, `Is \`${branch}\` still lying around? It's merged, so throw it out!`, `Spring cleaning! \`${branch}\` is merged, so it can go.`], turn),
    goal: `Delete the branch \`${branch}\`.`,
    start: [...SHARED, `git switch -c ${branch}`, ...put({ [file]: html(thing) }, `Add ${thing}`), 'git switch main', `git merge ${branch}`, `git switch ${branch}`],
    done: (repo) => tipOf(repo, branch) === undefined && get(tipOf(repo, 'main')?.files ?? {}, file) !== undefined,
    solution: ['git switch main', `git branch -d ${branch}`], uses: ['switch', 'branch-delete'],
    reply: 'So tidy! If only my desk had a command for that.',
    lesson: "You can't delete the branch you are on, so go to `main` first.",
  }),
  'practice-tag': ({ turn }) => task({
    id: 'practice-tag', from: 'maya',
    message: at(['We fixed the one thing that bothered everybody! That deserves the name `v1.1`.', 'A customer sent a cake, so this version must be good. Call it `v1.1`!', "Let's give this version to the customers. Its name is `v1.1`!"], turn),
    goal: 'Give the last commit the name `v1.1`.',
    start: [...SHARED, 'git tag v1.0', ...put({ 'thanks.html': html('thanks') }, 'Fix the one thing')],
    done: (repo) => repo.tags['v1.1'] !== undefined && repo.tags['v1.1'] === repo.branches['main'],
    solution: ['git tag v1.1'], uses: ['tag'], tag: 'v1.1',
    reply: 'One point one! We are practically a big company.',
    lesson: '`git push` leaves tags at home, so send one with `git push origin` and its name.',
  }),

  // ---- Day 6 ----
  rebase: ({ feature, turn }) => task({
    id: 'rebase', from: 'priya',
    message: at([`While you worked on \`${feature.branch}\`, I added a footer to \`main\`. Move your work on top of it.`, `Your branch started before my last commit. Put it on top of the new \`main\`, without a merge.`, `\`main\` moved on without you. Let's pretend you started \`${feature.branch}\` today.`], turn),
    goal: `Put \`${feature.branch}\` on top of the newest \`main\`.`,
    start: movedOn(feature),
    done: (repo) => onTop(repo, feature.branch, 1),
    solution: ['git rebase main'], uses: ['rebase'], teaches: 'rebase',
    reply: 'One straight line. Now it reads like a story.',
    lesson: '`git rebase main` makes your commits again on top of the newest `main`.',
  }),
  force: ({ feature, turn }) => task({
    id: 'force', from: 'priya',
    message: at(['You rebased a branch that was on GitHub already. A normal push won\'t work now, and there is a safe way around it.', 'GitHub still has your old commits, and you have new ones. Replace them, but carefully.', 'You have new commits in place of the old ones. Tell GitHub, but be careful.'], turn),
    goal: `Send your rewritten \`${feature.branch}\` to GitHub.`,
    start: [...movedOn(feature, true), 'git rebase main'],
    done: (repo) => sameOnline(repo, feature.branch) && onTop(repo, feature.branch, 1),
    solution: ['git push --force-with-lease'], uses: ['force'], teaches: 'force',
    reply: 'Good. If somebody else had pushed there, Git would have stopped you.',
    lesson: '`git push --force-with-lease` replaces commits on GitHub, so only use it on your own branch.',
  }),
  'cherry-pick': ({ turn }) => {
    const { file, fix, said } = at(EXTRAS, turn);
    const start = leoArt(turn);
    return task({
      id: 'cherry-pick', from: 'leo',
      message: said,
      goal: `Copy only the commit "${fix}" to \`main\`.`,
      start,
      done: (repo) => get(tipOf(repo, 'main')?.files ?? {}, file) !== undefined && get(tipOf(repo, 'main')?.files ?? {}, 'art.css') === undefined,
      solution: [`git cherry-pick ${idOf(start, fix)}`], uses: ['cherry-pick'], teaches: 'cherry-pick',
      reply: 'You took the boring one. I respect that.',
      lesson: '`git cherry-pick` copies one commit to the branch you are on.',
    });
  },
  squash: (names) => {
    const [[page, thing], { turn }] = [pageFor(names), names];
    return task({
      id: 'squash', from: 'priya',
      message: at([`You needed three commits for one ${thing}, and two of them fix typos. Make it one before you share it.`, 'Nobody needs to see your typos. Join those three commits into one.', `I only want to read one commit about the ${thing}. Can you join these three?`], turn),
      goal: 'Join your last three commits into one.',
      start: [...SHARED, ...put({ [page]: `<h1>${thing}</h1>\n<p>Watr your plnts.</p>\n` }, `Add ${thing}`), ...put({ [page]: `<h1>${thing}</h1>\n<p>Water your plnts.</p>\n` }, 'Fix typo'), ...put({ [page]: html(thing) }, 'Fix typo again')],
      done: (repo) => past(repo).length === 2 && get(savedFiles(repo), page) === html(thing),
      solution: ['git rebase -i HEAD~3', { list: ['pick', 'squash', 'squash'] }], uses: ['squash'], teaches: 'squash', note: `Add ${thing}`,
      guide: (next) => (typeof next === 'object' ? 'Git opened a list of your commits. Tap `pick` to change it to `squash`, and that commit joins the one above it.' : 'Now open the list of your last three commits.'),
      reply: 'One clean commit. Your typos are our secret.',
      lesson: '`git rebase -i` opens a list, and `squash` joins a commit with the one above it.',
    });
  },
  'day-six-end': ({ feature, turn }) => {
    const { branch, file, thing } = feature;
    return task({
      id: 'day-six-end', from: 'priya',
      message: at([`Let's get \`${branch}\` ready for review. Put it on top of \`main\`, make it one commit, and send it.`, `I'll read \`${branch}\` tonight, with tea. One commit, on top of \`main\`, and on GitHub, please.`, `Last one today, and it's all you learned. One tidy commit on top of \`main\`, then send it.`], turn),
      goal: `Put \`${branch}\` on top of \`main\` as one commit, and send it to GitHub.`,
      start: movedOn(feature, true, put({ [file]: `${html(thing)}<p>Enjoy!</p>\n` }, 'Fix typo')),
      done: (repo) => onTop(repo, branch, 1) && sameOnline(repo, branch) && get(tipOf(repo, branch)?.files ?? {}, file) === `${html(thing)}<p>Enjoy!</p>\n`,
      solution: ['git rebase main', 'git rebase -i HEAD~2', { list: ['pick', 'squash'] }, 'git push --force-with-lease'], uses: ['rebase', 'squash', 'force'], note: `Add ${thing}`,
      reply: 'I have nothing to complain about. That never happens.',
      lesson: 'Tidy your own branch before others read it, and leave `main` alone.',
    });
  },
  'practice-rebase': ({ feature, turn }) => task({
    id: 'practice-rebase', from: 'sam',
    message: at([`Priya pushed a footer, and now \`${feature.branch}\` is behind. Can you put it on top?`, `I want to try \`${feature.branch}\` together with the new footer. Move it on top of \`main\`, please.`, `\`${feature.branch}\` and \`main\` went different ways, like my socks. Line them up!`], turn),
    goal: `Put \`${feature.branch}\` on top of the newest \`main\`.`,
    start: movedOn(feature),
    done: (repo) => onTop(repo, feature.branch, 1),
    solution: ['git rebase main'], uses: ['rebase'],
    reply: 'Now everything is in one line. So satisfying!',
    lesson: 'Rebase your own branch, but never one that others work on.',
  }),
  'practice-force': ({ feature: { branch, file, thing }, turn }) => task({
    id: 'practice-force', from: 'maya',
    message: at([`Your commit on GitHub says "Ad ${thing}", and now people think we sell ads! Fix it there too.`, `One letter is missing in "Ad ${thing}", and it's on GitHub already! Please fix both.`, `The investor saw "Ad ${thing}" on GitHub! Fix the message, here and there.`], turn),
    goal: `Change the message to "Add ${thing}", and send it to GitHub.`,
    start: [...SHARED, `git switch -c ${branch}`, ...put({ [file]: html(thing) }, `Ad ${thing}`), `git push -u origin ${branch}`],
    done: (repo) => sameOnline(repo, branch) && past(repo, branch).length === 2 && titleOf(tipOf(repo, branch) ?? { message: '' }).toLowerCase().startsWith('add '),
    solution: [`git commit --amend -m "Add ${thing}"`, 'git push --force-with-lease'], uses: ['amend', 'force'], note: `Add ${thing}`,
    reply: 'All better! The investor blinked, and it was gone.',
    lesson: 'Changing a commit that is on GitHub always needs `--force-with-lease` afterwards.',
  }),
  'practice-cherry-pick': ({ turn }) => {
    const { file, fix, wild } = at(EXTRAS, turn + 1);
    const start = leoArt(turn + 1);
    return task({
      id: 'practice-cherry-pick', from: 'priya',
      message: at([`"${fix}" on \`leo-art\` is good, and "${wild}" is not. You know what to do.`, `We need "${fix}" from \`leo-art\` today. The rest can stay there forever.`, `There is one good commit on \`leo-art\`: "${fix}". Get only that one.`], turn),
      goal: `Copy only the commit "${fix}" to \`main\`.`,
      start,
      done: (repo) => get(tipOf(repo, 'main')?.files ?? {}, file) !== undefined && get(tipOf(repo, 'main')?.files ?? {}, 'art.css') === undefined,
      solution: [`git cherry-pick ${idOf(start, fix)}`], uses: ['cherry-pick'],
      reply: 'Exactly that one, and nothing pink. Thank you.',
      lesson: 'The copy gets an id of its own, and the old commit stays where it was.',
    });
  },
  'practice-squash': (names) => {
    const [[page, thing], { turn }] = [pageFor(names, 1), names];
    return task({
      id: 'practice-squash', from: 'leo',
      message: at([`My ${thing} has two commits, because I forgot the comma. Can it be one?`, 'One idea, two commits. That hurts my eyes, so please join them.', `I'd like one perfect commit for the ${thing}. Right now it's one, and an "oops".`], turn),
      goal: 'Join your last two commits into one.',
      start: [...SHARED, ...put({ [page]: `<h1>${thing}</h1>\n` }, `Add ${thing}`), ...put({ [page]: html(thing) }, 'Oops')],
      done: (repo) => past(repo).length === 2 && get(savedFiles(repo), page) === html(thing),
      solution: ['git rebase -i HEAD~2', { list: ['pick', 'squash'] }], uses: ['squash'], note: `Add ${thing}`,
      reply: 'One commit, no oops. That is art.',
      lesson: 'The number after `HEAD~` says how many commits the list shows.',
    });
  },

  // ---- Day 7 ----
  blame: ({ turn }) => {
    const name = at(['Kevin', 'Princess', 'Bob'], turn);
    return task({
      id: 'blame', from: 'maya',
      message: at([`Our fern is called ${name} again, and I want to know who did it! Who wrote that line?`, `Who named the fern ${name}? I'm not angry, I'm just very curious!`, `Somebody called our fern ${name}, and nobody admits it! Can Git tell us?`], turn),
      goal: 'Find out who wrote each line of `fern.html`.',
      start: [...SHARED, ...from('leo', 'Add fern', { 'fern.html': '<h1>Fern</h1>\n<p>Name: Fern</p>\n<p>Likes: shade</p>\n' }), ...from('sam', 'Small fix', { 'fern.html': `<h1>Fern</h1>\n<p>Name: ${name}</p>\n<p>Likes: shade</p>\n` })],
      done: showed('blame', `Name: ${name}`),
      look: 'blame', solution: ['git blame fern.html'], uses: ['blame'], teaches: 'blame',
      reply: "It was Sam! Honestly, I'm not even surprised.",
      lesson: '`git blame` shows who last changed each line of a file, and in which commit.',
    });
  },
  'reset-hard': ({ turn }) => task({
    id: 'reset-hard', from: 'sam',
    message: at(['A cat walked over your keyboard, and then I pressed commit. Please make it all go away!', 'I tested the homepage with my forehead, and saved it. Throw that commit away, with everything in it!', 'I leaned on your keyboard and made a commit. Nobody needs it, so throw it all away!'], turn),
    goal: 'Throw away the last commit, together with its changes.',
    start: [...SHARED, ...put({ 'homepage.html': at(['fffffffffffff\n', 'nnbbvvggh\n', ';;;;;;lllllll\n'], turn) }, at(['Meow', 'Ouch', 'Oops'], turn))],
    done: (repo) => past(repo).length === 1 && clean(repo) && get(repo.folder, 'homepage.html') === HOME,
    solution: ['git reset --hard HEAD~1'], uses: ['reset-hard'], teaches: 'reset-hard',
    reply: "It's gone, and you never saw me here.",
    lesson: '`git reset --hard` throws away commits and unsaved changes, so look twice before you use it.',
  }),
  reflog: (names) => {
    const [[page, thing], { turn }] = [pageFor(names), names];
    return task({
      id: 'reflog', from: 'sam',
      message: at([`I threw away the commit with the ${thing}, and it was the good one! Does Git remember what happened?`, `The ${thing} is gone, and it was me, and \`git log\` knows nothing! Is there another list?`, `Hypothetically, if someone threw away the ${thing} with \`--hard\`, would Git remember it?`], turn),
      goal: 'Look at everything that happened here, even the lost commits.',
      start: [...SHARED, ...put({ [page]: html(thing) }, `Add ${thing}`), 'git reset --hard HEAD~1'],
      done: (_repo, command) => command === 'reflog',
      look: 'reflog', solution: ['git reflog'], uses: ['reflog'], teaches: 'reflog',
      reply: "It's there, with an id in front of it! I could kiss this list.",
      lesson: '`git reflog` lists every commit you were on, even the lost ones.',
    });
  },
  rescue: (names) => {
    const [[page, thing], { turn }] = [pageFor(names), names];
    const start: Setup = [...SHARED, ...put({ [page]: html(thing) }, `Add ${thing}`), 'git reset --hard HEAD~1'];
    return task({
      id: 'rescue', from: 'sam',
      message: at([`You saw the lost ${thing} in the reflog, right? Go back to it before Maya notices!`, `The reflog has the id of my lost ${thing}. Can you go back to that commit?`, `So the ${thing} isn't really gone? Then please bring it back!`], turn),
      goal: `Bring back the lost commit "Add ${thing}".`,
      start,
      done: (repo) => Object.keys(repo.branches).some((branch) => get(tipOf(repo, branch)?.files ?? {}, page) !== undefined),
      solution: [`git reset --hard ${idOf(start, `Add ${thing}`)}`], uses: ['reset-hard'],
      reply: 'You are a wizard, and I owe you lunch.',
      lesson: 'Git keeps lost commits for weeks, so with the id from `git reflog` you can go back.',
    });
  },
  bisect: ({ turn }) => {
    const found = at(BREAKS, turn);
    const { start, title, steps } = broken(found);
    return task({
      id: 'bisect', from: 'maya',
      message: at([`${found.what.charAt(0).toUpperCase()}${found.what.slice(1)} worked in \`v1.0\`, and now it doesn't! One of the four commits since then broke it.`, `Something broke ${found.what} since \`v1.0\`! There are four new commits, so which one was it?`, `In \`v1.0\`, ${found.what} was fine! Find the commit that broke it, so we know what to fix.`], turn),
      goal: `Find the commit that broke ${found.what}, then go back to \`main\`.`,
      start,
      done: (repo) => culprit(repo, title) && repo.bisect === null,
      solution: steps, uses: ['bisect'], teaches: 'bisect', app: found.app,
      guide: (next) => {
        if (next === 'git bisect good') return 'Git took you to an older commit. Try the app: it works here, so tell Git that this one is good.';
        if (next === 'git bisect bad') return "Git took you to another commit. Try the app: it's broken here, so tell Git that this one is bad.";
        return next === 'git bisect reset' ? 'Git found the commit that broke it. Now stop the search, to go back to `main`.' : 'Start the search with a broken commit, and then one that worked.';
      },
      reply: 'Two tries for four commits? You are a detective!',
      lesson: '`git bisect` halves the list each time, so even a thousand commits take only ten tries.',
    });
  },
  'day-seven-end': ({ turn }) => {
    const found = at(BREAKS, turn + 1);
    const { start, title, steps } = broken(found);
    return task({
      id: 'day-seven-end', from: 'priya',
      message: at([`Now ${found.what} is wrong too, and it worked in \`v1.0\`. Find the commit, undo it, and I'll have nothing left to teach you.`, `One last search: ${found.what} broke after \`v1.0\`. Find out which commit did it, then undo it safely.`, `Since \`v1.0\`, somebody broke ${found.what}. Find the commit, then undo it with a new one.`], turn),
      goal: `Find the commit that broke ${found.what}, and undo it on \`main\`.`,
      start,
      done: (repo) => repo.bisect === null && get(tipOf(repo, 'main')?.files ?? {}, found.app.file) === found.app.good && past(repo, 'main').length === 7 && has(repo, title, 'main'),
      solution: [...steps, `git revert --no-edit ${idOf(start, title)}`], uses: ['bisect', 'revert'], app: found.app,
      reply: 'You found it, you fixed it, and nobody panicked. I have nothing left to teach you.',
      lesson: 'Search with `git bisect`, undo with `git revert`: that is how experts fix things.',
    });
  },
  'practice-blame': ({ turn }) => {
    const [good, bad] = at([['Water: weekly', 'Water: never'], ['Sun: some', 'Sun: set it on fire'], ['Mood: calm', 'Mood: angry']], turn);
    return task({
      id: 'practice-blame', from: 'leo',
      message: at([`The cactus page says "${bad}", and people are asking me about it. Who wrote that?`, `"${bad}" is on the cactus page, and I only do logos. Who was it?`, `Somebody wrote "${bad}" on my cactus page. I demand a name!`], turn),
      goal: 'Find out who wrote each line of `cactus.html`.',
      start: [...SHARED, ...from('leo', 'Add cactus', { 'cactus.html': `<h1>Cactus</h1>\n<p>${good}</p>\n` }), ...from('sam', 'Update cactus', { 'cactus.html': `<h1>Cactus</h1>\n<p>${bad}</p>\n` })],
      done: showed('blame', bad),
      look: 'blame', solution: ['git blame cactus.html'], uses: ['blame'],
      reply: 'Sam. I shall draw him with big ears.',
      lesson: 'With the id from `git blame`, `git show` tells you the rest of the story.',
    });
  },
  'practice-reset-hard': (names) => {
    const [[page, thing], { turn }] = [pageFor(names, 2), names];
    return task({
      id: 'practice-reset-hard', from: 'leo',
      message: at([`I tried something bold with the ${thing}, and it's terrible. Make the commit disappear!`, `My new ${thing} is saved, and I regret everything. Throw that commit away, please.`, `Nobody may ever see my last commit. Throw it away, with the ${thing} in it!`], turn),
      goal: 'Throw away the last commit, together with its changes.',
      start: [...SHARED, ...put({ [page]: '<blink>ART</blink>\n' }, `Be bold with ${thing}`)],
      done: (repo) => past(repo).length === 1 && clean(repo) && get(repo.folder, page) === undefined,
      solution: ['git reset --hard HEAD~1'], uses: ['reset-hard'],
      reply: 'Gone. We will never speak of it.',
      lesson: 'If a commit is on GitHub already, use `git revert` and not `git reset`.',
    });
  },
  'practice-reflog': (names) => {
    const [[page, thing], { turn }] = [pageFor(names, 3), names];
    return task({
      id: 'practice-reflog', from: 'maya',
      message: at([`I can't find the ${thing} in \`git log\`, and I know we had it! Where did it go?`, `Didn't we have a ${thing} this morning? Ask Git what happened here!`, `The ${thing} was there, and now it isn't! What happened on this computer?`], turn),
      goal: 'Look at everything that happened here, even the lost commits.',
      start: [...SHARED, ...put({ [page]: html(thing) }, `Add ${thing}`), 'git reset --hard HEAD~1'],
      done: (_repo, command) => command === 'reflog',
      look: 'reflog', solution: ['git reflog'], uses: ['reflog'],
      reply: 'So somebody threw it away. I have a feeling about who!',
      lesson: 'The reflog is only on your computer, so GitHub knows nothing about it.',
    });
  },
};
