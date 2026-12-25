import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { click, edit, keep, newGame, nextStep, nextTask, save, skipTo, startDay, type as typeIn } from '../../src/game';
import type { Game } from '../../src/game';
import { isAct } from '../../src/github/site';
import type { Act } from '../../src/github/site';
import { commitById, titleOf } from '../../src/git/index';
import { DAYS, LAUNCH, isList } from '../../src/tasks';
import type { Keep } from '../../src/tasks';

const box = (page: Page) => page.getByLabel('Git command');
const next = (page: Page) => page.getByRole('button', { name: /^(Next task|Finish|Launch the app)$/ });
const cups = (page: Page, left: number) => expect(page.getByRole('img', { name: `Maya's patience: ${left} of 5 coffees left` })).toBeVisible();

async function type(page: Page, line: string): Promise<void> {
  await box(page).fill(line);
  await box(page).press('Enter');
}

/** The line to keep when two versions clash, as its button shows it. */
const lineToKeep = (game: Game, step: Keep) => game.repo.merging?.files[step.file]?.[step.keep]?.trim() ?? '';

/** Nothing wider or taller than the screen, and nothing too small to tap. */
async function fits(page: Page): Promise<void> {
  const size = page.viewportSize() ?? { width: 0, height: 0 };
  // The glow around a button that comes next never ends.
  await page.waitForFunction(() => document.getAnimations().every((one) => one.playState === 'finished' || one.effect?.getTiming().iterations === Infinity));
  const [width, height, small, cut] = await page.evaluate(() => [
    document.documentElement.scrollWidth,
    document.documentElement.scrollHeight,
    [...document.querySelectorAll('button')].filter((button) => button.offsetParent !== null && button.getBoundingClientRect().height < 43.5).map((button) => button.textContent),
    [...document.querySelectorAll('header button')].filter((button) => button.getBoundingClientRect().right > innerWidth).map((button) => button.ariaLabel),
  ]);
  expect(width).toBeLessThanOrEqual(size.width);
  expect(height).toBeLessThanOrEqual(size.height + 1);
  expect(small).toEqual([]);
  expect(cut).toEqual([]);
}

/** Takes the next step in a game that isn't on the screen. */
function forward(game: Game): Game {
  if (game.screen === 'solved') return nextTask(game);
  const step = nextStep(game);
  return typeof step === 'string' ? typeIn(game, step) : isAct(step) ? click(game, step) : isList(step) ? edit(game, step) : keep(game, step);
}
/** The start of a day, with the days before it behind the player. Which practice tasks come depends on them. */
function startOf(day: number): Game {
  if (day === 0) return startDay(newGame());
  let game = startOf(day - 1);
  while (game.screen !== 'day-done') game = forward(game);
  return startDay(game, day);
}

interface Hands {
  readonly run: (line: string) => Promise<void>;
  /** Presses a button by its name. */
  readonly press: (name: string | RegExp) => Promise<void>;
  /** Fills in a field on the GitHub page. */
  readonly fill: (label: string, text: string) => Promise<void>;
  readonly next: () => Promise<void>;
  readonly look?: () => Promise<void>;
}

/** Does something on the practice GitHub page, the way a player would. */
async function onGitHub(hands: Hands, act: Act): Promise<void> {
  const step = async (name: string | RegExp): Promise<void> => {
    await hands.press(name);
    await hands.look?.();
  };
  await step('Open GitHub');
  if (act.act === 'new-repo') {
    await step('New repository');
    await hands.fill('Repository name', act.name);
    await step('Create repository');
  } else if (act.act === 'open-pull') {
    await step('Compare & pull request');
    if (act.body) await hands.fill('Add a description', act.body);
    await step('Create pull request');
  } else if (act.act === 'open-issue') {
    await step(/^Issues/);
    await step('New issue');
    await hands.fill('Add a title', act.title);
    await step('Create');
  } else {
    await step(/^Pull requests/);
    await step(new RegExp(`#${act.number}$`));
    await step('Merge pull request');
    await step('Confirm merge');
  }
}

/** Plays one day on the page. A copy of the game beside it knows what the next step is. */
async function playDay(page: Page, day: number, hands: Hands): Promise<void> {
  let game = startOf(day);
  while (game.screen !== 'day-done') {
    await hands.look?.();
    if (game.screen === 'solved') {
      await expect(page.getByText('You learned')).toBeVisible();
      await hands.next();
      game = nextTask(game);
      continue;
    }
    const step = nextStep(game);
    if (typeof step === 'string') {
      await hands.run(step);
      game = typeIn(game, step);
    } else if (isAct(step)) {
      await onGitHub(hands, step);
      game = click(game, step);
      if (game.screen === 'task') await hands.press('← Your computer');
    } else if (isList(step)) {
      for (const [i, word] of step.list.entries()) if (word === 'squash') await hands.press(`pick ${titleOf(commitById(game.repo, game.repo.list?.commits[i]) ?? { message: '' })}`);
      await hands.look?.();
      await hands.press('Save and close');
      game = edit(game, step);
    } else {
      await hands.press(new RegExp(`${lineToKeep(game, step)}$`));
      game = keep(game, step);
    }
  }
  await expect(page.getByRole('heading', { name: day === LAUNCH ? 'We launched!' : day === DAYS.length - 1 ? "You're Head of Git!" : `Day ${day + 1} is done` })).toBeVisible();
  await hands.look?.();
}

/** Opens the game at the start of a day. */
async function open(page: Page, day: number): Promise<void> {
  await page.addInitScript((text) => localStorage.getItem('first-week') ?? localStorage.setItem('first-week', text), save(day === 0 ? newGame() : startOf(day)));
  await page.goto('/');
  if (day === 0) await page.getByRole('button', { name: 'Start Day 1' }).click();
}

const keyboard = (page: Page): Hands => ({
  run: (line) => type(page, line),
  press: async (name) => {
    await page.getByRole('button', { name, exact: true }).focus();
    await page.keyboard.press('Enter');
  },
  fill: (label, text) => page.getByLabel(label).fill(text),
  next: async () => {
    await expect(next(page)).toBeFocused();
    await page.keyboard.press('Enter');
  },
  look: () => fits(page),
});

const fingers = (page: Page): Hands => ({
  run: async (line) => {
    const words = page.getByRole('group', { name: 'Words to tap' }).getByRole('button');
    for (let rest = line; rest !== ''; ) {
      // A commit's button says its id and its message.
      const offers = await words.evaluateAll((buttons) => buttons.map(({ ariaLabel }) => ariaLabel ?? ''));
      const wordOf = (offer: string): string => /^[0-9a-f]{7}(?= )/.exec(offer)?.[0] ?? offer;
      const best = offers.filter((offer) => `${rest} `.startsWith(`${wordOf(offer)} `)).sort((a, b) => b.length - a.length)[0];
      expect(best, `a word to tap for "${rest}", out of ${offers.join(', ')}`).toBeDefined();
      await words.filter({ visible: true }).nth(offers.indexOf(best ?? '')).tap();
      rest = rest.slice(wordOf(best ?? '').length).trim();
    }
    await expect(box(page)).toHaveValue(line);
    await expect(box(page)).not.toBeFocused(); // the keyboard of the phone never has to open
    await page.getByRole('button', { name: 'Run', exact: true }).tap();
  },
  press: (name) => page.getByRole('button', { name, exact: true }).tap(),
  // Every field has an idea to tap.
  fill: async (label, text) => {
    await page.getByRole('button', { name: text, exact: true }).tap();
    await expect(page.getByLabel(label)).toHaveValue(text);
  },
  next: () => next(page).tap(),
});

for (const day of DAYS.keys()) {
  test(`Day ${day + 1} with the keyboard only`, async ({ page }) => {
    const errors: string[] = [];
    const outside: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('request', (request) => {
      if (new URL(request.url()).hostname !== 'localhost') outside.push(request.url());
    });
    await open(page, day);
    await playDay(page, day, keyboard(page));
    expect(errors).toEqual([]);
    expect(outside).toEqual([]);
  });

  test(`Day ${day + 1} by tapping only`, async ({ page }, info) => {
    test.skip(info.project.name !== 'phone', 'only makes sense on a touch screen');
    await open(page, day);
    await playDay(page, day, fingers(page));
  });

  test(`Day ${day + 1} fits on a small laptop`, async ({ page }, info) => {
    test.skip(info.project.name !== 'laptop', 'laptop only');
    await page.setViewportSize({ width: 1280, height: 650 });
    await open(page, day);
    await playDay(page, day, keyboard(page));
  });
}

test('mistakes: a free one, one that costs a coffee, hints, and a reload in between', async ({ page }) => {
  await open(page, 0);
  for (const lines of [['git init'], ['git status'], ['git init'], ['git add login.html'], ['git commit -m "Add login page"'], ['git add settings.html', 'git commit -m "Add settings page"']]) {
    for (const line of lines) await type(page, line);
    await next(page).click();
  }
  await type(page, 'git commit -m "too early"');
  await expect(page.getByText('nothing added to commit but untracked files present')).toBeVisible();
  await expect(page.getByText('Nothing is staged yet.')).toBeVisible();
  await cups(page, 5);
  await type(page, 'git add lunch-order.txt');
  await expect(page.getByText('It cost Maya one coffee.')).toBeVisible();
  await cups(page, 4);
  await fits(page);
  await page.reload();
  await cups(page, 4);
  const hint = page.getByRole('button', { name: 'Hint', exact: true });
  await hint.click();
  await hint.click();
  await fits(page);
  await page.getByRole('button', { name: 'Use git add homepage.html' }).click();
  await expect(box(page)).toHaveValue('git add homepage.html');
  for (let i = 0; i < 4; i += 1) await type(page, 'git init');
  await expect(page.getByRole('heading', { name: 'Out of coffee' })).toBeVisible();
  await page.getByRole('button', { name: 'Start Day 1 again' }).click();
  await cups(page, 5);
  await expect(page.getByText('about.html')).toBeVisible();
});

test('from Day 1 to Day 2, and out of coffee there', async ({ page }) => {
  let game = startDay(newGame());
  while (!(game.step === DAYS[0]!.steps.length - 1 && game.screen === 'solved')) game = game.screen === 'solved' ? nextTask(game) : typeIn(game, String(nextStep(game)));
  await page.addInitScript((text) => localStorage.getItem('first-week') ?? localStorage.setItem('first-week', text), save(game));
  await page.goto('/');
  await next(page).click();
  await page.getByRole('button', { name: 'Start Day 2' }).click();
  await expect(page.getByRole('heading', { name: 'Day 2: Try things safely' })).toBeVisible();
  await page.getByRole('button', { name: 'Start Day 2' }).click();
  await cups(page, 5);
  await type(page, 'git switch -c dark-mode');
  await next(page).click();
  for (let i = 0; i < 5; i += 1) await type(page, 'git switch main');
  await page.getByRole('button', { name: 'Start Day 2 again' }).click();
  await cups(page, 5);
  await expect(page.getByText('Make a branch called')).toBeVisible();
});

test('a merge can wait: reload in the middle of a conflict, then pick the other line first', async ({ page }) => {
  let game = startDay(newGame(), 1);
  while (!game.repo.merging) game = game.screen === 'solved' ? nextTask(game) : typeIn(game, String(nextStep(game)));
  await page.addInitScript((text) => localStorage.getItem('first-week') ?? localStorage.setItem('first-week', text), save(game));
  await page.goto('/');
  await page.reload();
  const mine = page.getByRole('button', { name: 'Your plants miss you' });
  const leos = page.getByRole('button', { name: 'Drink more, leaf more' });
  await mine.click();
  await expect(mine).toHaveAttribute('aria-pressed', 'true');
  await leos.click();
  await expect(leos).toHaveAttribute('aria-pressed', 'true');
  await type(page, 'git add slogan.txt');
  await type(page, 'git commit -m "Merge slogan"');
  await expect(page.getByText('You learned')).toBeVisible();
});

test('Day 3 opens with a word about GitHub, and tapping the address puts it behind the command', async ({ page }) => {
  let game = startDay(newGame(), 1);
  game = { ...game, screen: 'day-done' };
  await page.addInitScript((text) => localStorage.getItem('first-week') ?? localStorage.setItem('first-week', text), save(game));
  await page.goto('/');
  await page.getByRole('button', { name: 'Start Day 3' }).click();
  await expect(page.getByText('GitHub is a website that keeps a copy online')).toBeVisible();
  await page.getByRole('button', { name: 'Start Day 3' }).click();
  // Another name than the suggested one is fine too.
  await page.getByRole('button', { name: 'Open GitHub' }).click();
  await expect(page.getByText('Practice page, not the real GitHub')).toBeVisible();
  await page.getByRole('button', { name: 'New repository' }).click();
  await page.getByLabel('Repository name').fill('green things');
  await page.getByLabel('Repository name').press('Enter');
  await expect(page.getByText('You learned')).toBeVisible();
  await expect(page.getByText('https://github.example/team/green-things.git')).toBeVisible();
  await next(page).click();
  // From the box, and with the address first.
  await page.getByRole('button', { name: 'https://github.example/team/plant-app.git' }).click();
  await page.getByRole('button', { name: 'git remote add origin' }).click();
  await expect(box(page)).toHaveValue('git remote add origin https://github.example/team/plant-app.git');
  await page.getByRole('button', { name: 'Clear' }).click();
  // From the GitHub page, with the command half typed.
  await box(page).fill('git remote add origin');
  await page.getByRole('button', { name: 'Open GitHub' }).click();
  await page.getByRole('button', { name: /plant-app\.git$/ }).click();
  await expect(box(page)).toHaveValue('git remote add origin https://github.example/team/plant-app.git');
  await box(page).press('Enter');
  await expect(page.getByText('You learned')).toBeVisible();
});

test('launch: a pull request without the issue number is taken back, and the form keeps its title', async ({ page }) => {
  let game = startDay(newGame(), 2);
  while (game.task !== 'launch' || typeof nextStep(game) === 'string') game = forward(game);
  await page.addInitScript((text) => localStorage.getItem('first-week') ?? localStorage.setItem('first-week', text), save(game));
  await page.goto('/');
  await page.getByRole('button', { name: 'Open GitHub' }).click();
  await page.getByRole('button', { name: 'Compare & pull request' }).click();
  await page.getByLabel('Add a title').fill('My fix');
  await page.getByRole('button', { name: 'Create pull request' }).click();
  await expect(page.getByText('so the issue closes by itself.')).toBeVisible();
  await expect(page.getByLabel('Add a title')).toHaveValue('My fix');
  await cups(page, 5);
  await page.getByRole('button', { name: 'Fixes #1', exact: true }).click();
  await page.getByRole('button', { name: 'Create pull request' }).click();
  await page.getByRole('button', { name: 'Merge pull request' }).click();
  await page.getByRole('button', { name: 'Confirm merge' }).click();
  await expect(page.getByText('Issue #1 is closed.')).toBeVisible();
});

test('the answer stays hidden until the second hint', async ({ page }) => {
  await open(page, 0);
  for (const line of ['git init', 'git status', 'git init', 'git add login.html']) {
    await type(page, line);
    await next(page).click();
  }
  const answer = 'git commit -m "Add login page"';
  await expect(box(page)).toHaveAttribute('placeholder', 'git ...');
  await expect(page.getByText(answer)).toHaveCount(0);
  const hint = page.getByRole('button', { name: 'Hint', exact: true });
  await hint.click();
  await expect(page.getByText(answer)).toHaveCount(0);
  await hint.click();
  await expect(page.getByText(answer)).toBeVisible();
  await cups(page, 5);
});

/** Opens a saved game, wherever it is. */
async function openAt(page: Page, game: Game): Promise<void> {
  await page.addInitScript((text) => localStorage.getItem('first-week') ?? localStorage.setItem('first-week', text), save(game));
  await page.goto('/');
}

test('the cheat sheet grows with what the player learned, and never gives the current task away', async ({ page }) => {
  await open(page, 0);
  const sheet = page.getByRole('dialog', { name: 'Cheat sheet' });
  const look = page.getByRole('button', { name: 'Cheat sheet' });
  await look.click();
  await expect(sheet.getByText('Nothing here yet.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await box(page).fill('git ini');
  await look.click();
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(box(page)).toHaveValue('git ini'); // what was typed is still there
  await type(page, 'git init');
  await look.click();
  await expect(sheet.getByText('Makes Git watch this folder, with a branch called main.')).toBeVisible();
  await expect(sheet.locator('dt')).toHaveCount(1);
  await expect(sheet.getByRole('button', { name: 'Checklist for your own project' })).toHaveCount(0);
  await fits(page);
});

test('the launch, the checklist with its copy buttons, and starting over', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  let game = startOf(2);
  while (!(game.task === 'launch' && game.screen === 'solved')) game = forward(game);
  await openAt(page, game);
  await next(page).click();
  await expect(page.getByRole('heading', { name: 'We launched!' })).toBeVisible();
  await page.getByRole('button', { name: 'Now do it for real' }).click();
  const list = page.getByRole('dialog', { name: 'Now do it for real' });
  await list.getByRole('button', { name: 'Copy git config --global user.name "Your Name"' }).click();
  await expect(list.getByText('Copied').first()).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('git config --global user.name "Your Name"');
  for (const link of await list.getByRole('link').all()) {
    await expect(link).toHaveAttribute('href', /^https:\/\/(git-scm\.com|github\.com|cli\.github\.com)/);
    await expect(link).toHaveAttribute('target', '_blank');
  }
  await fits(page);
  await list.getByLabel(/Get Git and GitHub/).check();
  await page.reload();
  await page.getByRole('button', { name: 'Now do it for real' }).click();
  await expect(list.getByLabel(/Get Git and GitHub/)).toBeChecked();
  for (const tick of await list.getByRole('checkbox').all()) await tick.check();
  await expect(list.getByText('Your project is on GitHub!')).toBeVisible();
  await list.getByRole('button', { name: 'Close' }).click();
  // The checklist and the whole sheet stay, also in a new first week.
  await page.getByRole('button', { name: 'Start at another day' }).click();
  await page.getByRole('button', { name: /^Day 1/ }).click();
  await page.getByRole('button', { name: 'Cheat sheet' }).click();
  await expect(page.getByText('Gets new commits from GitHub.')).toBeVisible();
  await page.getByRole('button', { name: 'Checklist for your own project' }).click();
  await expect(list.getByRole('checkbox').first()).toBeChecked();
});

test('sound: a note with each command, and silence after switching it off', async ({ page }) => {
  await page.addInitScript(() => {
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (when) {
      document.documentElement.dataset['notes'] = String(Number(document.documentElement.dataset['notes'] ?? 0) + 1);
      start.call(this, when);
    };
  });
  await open(page, 0);
  const notes = () => page.evaluate(() => Number(document.documentElement.dataset['notes'] ?? 0));
  expect(await notes()).toBe(0);
  await type(page, 'git init');
  await expect.poll(notes).toBeGreaterThan(0);
  const sound = page.getByRole('button', { name: 'Sound' });
  await expect(sound).toHaveAttribute('aria-pressed', 'true');
  await sound.click();
  await page.reload();
  await expect(sound).toHaveAttribute('aria-pressed', 'false');
  await next(page).click();
  await type(page, 'git status');
  await expect(page.getByText('You learned')).toBeVisible();
  expect(await notes()).toBe(0);
});

test('commands in pictures: search, play, copy, and back to the game', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('request', (request) => {
    if (new URL(request.url()).hostname !== 'localhost') problems.push(request.url());
  });
  await page.goto('/');
  await fits(page);
  await page.getByRole('link', { name: 'Git commands in pictures' }).click();
  await expect(page.getByRole('heading', { name: 'Git commands in pictures' })).toBeVisible();
  await expect(page.getByText(/\b(basic|intermediate|expert)\b/i)).toHaveCount(0);
  const [wide, small] = await page.evaluate(() => [document.documentElement.scrollWidth - innerWidth, [...document.querySelectorAll<HTMLElement>('button, header a')].filter((one) => one.offsetParent !== null && one.getBoundingClientRect().height < 43.5).length]);
  expect([wide, small]).toEqual([0, 0]);

  // Every file name is on one line and inside its picture.
  expect(await page.evaluate(() => [...document.querySelectorAll('.file')].filter((file) => {
    const [name, all, frame] = [file.querySelector('b')?.getBoundingClientRect(), file.getBoundingClientRect(), file.closest('.frame')?.getBoundingClientRect()];
    return !name || !frame || name.height > 24 || name.right > all.right || all.right > frame.right;
  }).length)).toBe(0);

  // The topic stops below the bar at the top, not behind it.
  await page.getByRole('link', { name: 'Rewrite history' }).filter({ visible: true }).click();
  await expect(page.getByRole('heading', { name: 'Rewrite history' })).toBeInViewport();
  await expect.poll(() => page.evaluate(() => (document.querySelector('#rewrite h2')?.getBoundingClientRect().top ?? 0) - (document.querySelector('header')?.getBoundingClientRect().bottom ?? 0))).toBeGreaterThanOrEqual(0);

  // Playing jumps to the start, and from there the file only moves forwards: from the folder down to staged.
  const tops = await page.evaluate(() => new Promise<number[]>((done) => {
    const frame = document.querySelector('#add .after .frame');
    const found: number[] = [];
    document.querySelector<HTMLElement>('#add .pictures > button')?.click();
    const start = performance.now();
    const look = (): void => {
      const file = [...(frame?.querySelectorAll('.cards:not(.room) .file') ?? [])].findLast((one) => one.textContent.startsWith('page.html'));
      found.push((file?.getBoundingClientRect().top ?? NaN) - (frame?.getBoundingClientRect().top ?? NaN));
      if (performance.now() - start < 2000) requestAnimationFrame(look);
      else done(found);
    };
    requestAnimationFrame(look);
  }));
  expect((tops.at(-1) ?? 0) - (tops[0] ?? 0)).toBeGreaterThan(40);
  expect(tops.filter((top, i) => top < (tops[i - 1] ?? top) - 1)).toEqual([]);

  await page.getByRole('searchbox').fill('fast-forward');
  await expect(page.getByRole('button', { name: /^Copy / })).toHaveCount(1);
  await page.getByRole('button', { name: 'Copy git merge search' }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('git merge search');
  const main = page.locator('#merge-fast figure').nth(1).locator('.tag.on');
  const end = await main.getAttribute('style');
  await page.getByRole('button', { name: 'Play git merge search' }).click();
  await expect(main).not.toHaveAttribute('style', end ?? '');
  await expect(main).toHaveAttribute('style', end ?? '');
  await page.getByRole('searchbox').fill('banana');
  await expect(page.getByText('Nothing here matches "banana".')).toBeVisible();
  await page.getByRole('link', { name: /^Play/ }).click();
  await expect(page.getByRole('button', { name: 'Start Day 1' })).toBeVisible();
  expect(problems).toEqual([]);
});

test('dark mode follows the computer until someone chooses, on both pages', async ({ page }) => {
  const theme = () => page.evaluate(() => document.documentElement.dataset['theme']);
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  expect(await theme()).toBe('dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect.poll(theme).toBe('light');
  await page.getByRole('button', { name: 'Dark mode' }).click();
  expect(await theme()).toBe('dark');
  await page.goto('/commands.html');
  expect(await theme()).toBe('dark');
  await expect(page.getByRole('button', { name: 'Dark mode' })).toHaveAttribute('aria-pressed', 'true');
  await page.goto('/');
  // During a task on a phone, the switch is in the cheat sheet.
  await page.getByRole('button', { name: 'Start Day 1' }).click();
  await fits(page);
  await page.getByRole('button', { name: 'Cheat sheet' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Dark mode' }).click();
  expect(await theme()).toBe('light');
  await page.reload();
  expect(await theme()).toBe('light');
});

test('typed text is never treated as HTML', async ({ page }) => {
  await open(page, 0);
  await type(page, '<img src=x onerror=alert(1)>');
  await expect(page.getByText('$ <img src=x onerror=alert(1)>')).toBeVisible();
  await expect(page.locator('img[src]')).toHaveCount(0);
});

test('someone who knows Git starts later, and the days before count as finished', async ({ page }) => {
  await page.goto('/');
  await fits(page);
  await page.getByRole('button', { name: 'I use Git every day' }).click();
  await expect(page.getByText('never on main.')).toBeVisible();
  await page.getByRole('button', { name: 'Start Day 6' }).click();
  await expect(page.getByText('on top of the newest main')).toBeVisible();
  await page.getByRole('button', { name: 'Cheat sheet' }).click();
  const sheet = page.getByRole('dialog', { name: 'Cheat sheet' });
  await expect(sheet.getByText('Fix your mistakes')).toBeVisible();
  await expect(sheet.getByText('Rewrite history')).toHaveCount(0);
  await expect(sheet.getByRole('button', { name: 'Checklist for your own project' })).toBeVisible();
});

test('after the launch there is more to learn, and the last day has its own end', async ({ page }) => {
  await openAt(page, { ...startDay(newGame(), LAUNCH), screen: 'day-done' });
  await page.getByRole('button', { name: 'Learn more on Day 4' }).click();
  await page.getByRole('button', { name: 'Start Day 4' }).click();
  await expect(page.getByText("Change the last commit's message")).toBeVisible();
  await page.evaluate((text) => localStorage.setItem('first-week', text), save({ ...skipTo(newGame(), DAYS.length - 1), screen: 'day-done' }));
  await page.reload();
  await expect(page.getByRole('heading', { name: "You're Head of Git!" })).toBeVisible();
  await fits(page);
  await page.getByRole('button', { name: 'Start at another day' }).click();
  await page.getByRole('button', { name: /^Day 1/ }).click();
  await expect(page.getByRole('heading', { name: 'Day 1' })).toBeVisible();
  await cups(page, 5);
});

test('the list of commits: change a word and back, a hint, a reload, and closing it unchanged', async ({ page }) => {
  let game = startOf(5);
  while (!game.repo.list) game = forward(game);
  await openAt(page, game);
  await expect(box(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'pick Fix typo', exact: true }).click();
  await page.getByRole('button', { name: 'squash Fix typo', exact: true }).click();
  await expect(page.getByRole('button', { name: /^squash/ })).toHaveCount(0);
  await page.reload();
  await page.getByRole('button', { name: 'Save and close' }).click();
  await expect(page.getByText('Nothing changed, because every line still says pick.')).toBeVisible();
  await cups(page, 5);
  await type(page, 'git rebase -i HEAD~3');
  const hint = page.getByRole('button', { name: 'Hint', exact: true });
  await hint.click();
  await hint.click();
  await expect(page.getByText('everywhere except in the first line')).toBeVisible();
  await fits(page);
});

test('a search shows where you are, what the app does, and what is known already', async ({ page }) => {
  let game = startOf(6);
  while (!game.repo.bisect) game = forward(game);
  await openAt(page, game);
  const commits = page.getByRole('region', { name: 'Commits' });
  await expect(commits.getByText('HEAD', { exact: true })).toBeVisible();
  await expect(commits.getByText('v1.0', { exact: true })).toBeVisible();
  await expect(commits.getByText('bad', { exact: true })).toHaveCount(1);
  await expect(page.getByText('The alarm rings at 3 am')).toBeVisible();
  await type(page, 'git bisect bad');
  await expect(page.getByText('The alarm rings at 9 am')).toBeVisible();
});

test('work put aside waits in a drawer, and what changed is in view after a diff', async ({ page }) => {
  let game = startOf(3);
  while (game.task !== 'stash') game = forward(game);
  await openAt(page, game);
  await type(page, 'git stash');
  await expect(page.getByRole('region', { name: 'Your folder' }).getByText('Put aside')).toBeVisible();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate((text) => localStorage.setItem('first-week', text), save(startOf(4)));
  await page.reload();
  await type(page, 'git diff --staged');
  await expect(page.getByText('+<p>Plant food: 500 dollars</p>')).toBeInViewport({ ratio: 0.95 });
});

test('the first screen says what this game teaches, and Day 2 says what main is', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('you learn Git, which keeps every version of your files')).toBeVisible();
  await fits(page);
  await openAt(page, { ...startDay(newGame()), screen: 'day-done' });
  await page.evaluate((text) => localStorage.setItem('first-week', text), save({ ...startDay(newGame()), screen: 'day-done' }));
  await page.reload();
  await page.getByRole('button', { name: 'Start Day 2' }).click();
  await expect(page.getByText('Git calls it main')).toBeVisible();
  await fits(page);
  await page.getByRole('button', { name: 'Start Day 2' }).click();
  await expect(page.getByText('Make a branch called')).toBeVisible();
});

test('whoever started too late can go back to Day 1, and is told what that means', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'I know the basics' }).click();
  await page.getByRole('button', { name: 'Start Day 4' }).click();
  await page.getByRole('button', { name: 'Cheat sheet' }).click();
  await page.getByRole('button', { name: 'Start at another day' }).click();
  const days = page.getByRole('dialog', { name: 'Start at another day' });
  await expect(days.getByText('You leave Day 4')).toBeVisible();
  await fits(page);
  await days.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('heading', { name: 'Day 4' })).toBeVisible();
  await page.getByRole('button', { name: 'Cheat sheet' }).click();
  await page.getByRole('button', { name: 'Start at another day' }).click();
  await days.getByRole('button', { name: /^Day 1/ }).click();
  await expect(page.getByRole('heading', { name: 'Day 1' })).toBeVisible();
  await expect(page.getByText('Make Git start watching the project folder.')).toBeVisible();
});

test('a branch and a tag may have the same name', async ({ page }) => {
  let game = startOf(4);
  while (game.task !== 'tag') game = forward(game);
  await openAt(page, game);
  await type(page, 'git branch v1.0');
  await type(page, 'git tag v1.0');
  await expect(page.getByText('You learned')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Commits' }).getByText('v1.0', { exact: true })).toHaveCount(2);
  await page.reload();
  await expect(page.getByText('You learned')).toBeVisible();
});

test('an old tab follows the newer one, and never saves over it', async ({ page, context }) => {
  await open(page, 0);
  const other = await context.newPage();
  await other.goto('/');
  await type(other, 'git init');
  await expect(page.getByText('You learned')).toBeVisible();
  await next(other).click();
  await expect(page.getByText('Look at what Git sees.')).toBeVisible();
  await type(page, 'git status');
  await expect(other.getByText('You learned')).toBeVisible();
});

test('a reload in the middle of a task keeps what was said and chosen', async ({ page }) => {
  let game = startOf(5);
  while (!game.repo.list) game = forward(game);
  await openAt(page, game);
  await page.getByRole('button', { name: 'pick Fix typo', exact: true }).click();
  await expect(page.getByRole('button', { name: 'squash Fix typo', exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'squash Fix typo', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Hint', exact: true }).click();
  const said = page.locator('.bubble');
  const text = await said.innerText();
  await page.reload();
  await expect(said).toHaveText(text, { useInnerText: true });
});

test('the Back button closes the GitHub page, and a half-filled form is still there later', async ({ page }) => {
  let game = startOf(2);
  while (game.task !== 'issue') game = forward(game);
  await page.goto('/commands.html');
  await openAt(page, game);
  await page.getByRole('button', { name: 'Open GitHub' }).click();
  const github = page.getByRole('region', { name: 'Practice GitHub' });
  await github.getByRole('button', { name: /^Issues/ }).click();
  await github.getByRole('button', { name: 'New issue' }).click();
  await github.getByLabel('Add a title').fill('Half a tit');
  await page.goBack();
  await expect(github).toBeHidden();
  await expect(box(page)).toBeVisible();
  await page.getByRole('button', { name: 'Open GitHub' }).click();
  await expect(github.getByLabel('Add a title')).toHaveValue('Half a tit');
  await github.getByRole('button', { name: '← Your computer' }).click();
  await expect(github).toBeHidden();
  await page.getByRole('button', { name: 'Open GitHub' }).click();
  await expect(github).toBeVisible();
  // The page adds one step to the way back, however often it opens.
  await page.goBack();
  await expect(github).toBeHidden();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Git commands in pictures' })).toBeVisible();
});

test('the keyboard always has somewhere to go', async ({ page, isMobile }) => {
  test.skip(isMobile, 'for people with a keyboard');
  await openAt(page, startOf(2));
  await page.getByRole('button', { name: 'Open GitHub' }).click();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  const screen = page.getByRole('group', { name: 'Page', exact: true });
  await expect(screen).toBeFocused();
  expect(await screen.evaluate((one) => getComputedStyle(one).outlineStyle)).toBe('solid');
  await page.getByRole('button', { name: 'New repository' }).press('Enter');
  await expect(screen).toBeFocused();
  await page.getByRole('button', { name: '← Your computer' }).press('Enter');
  await expect(box(page)).toBeFocused();
});

test('a repository name that is taken says so', async ({ page }) => {
  let game = startOf(2);
  while (game.task !== 'remote') game = forward(game);
  await openAt(page, game);
  await page.getByRole('button', { name: 'Open GitHub' }).click();
  await page.getByRole('button', { name: 'team', exact: true }).click();
  await page.getByRole('button', { name: 'New repository' }).click();
  await page.getByLabel('Repository name').fill('plant app');
  await page.getByRole('button', { name: 'Create repository' }).click();
  await expect(page.getByRole('alert')).toHaveText('The team already has a repository called plant-app. Pick another name.');
  await fits(page);
  await page.getByLabel('Repository name').fill('plant app 2');
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('on a phone, Run puts the keyboard away and shows the answer', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'only phones have that keyboard');
  let game = startOf(0);
  while (game.task !== 'choose') game = forward(game);
  await openAt(page, game);
  await box(page).tap();
  // The browser says so when its keyboard covers a part of the page. Here there is none, so it's made up.
  await page.evaluate(() => Object.defineProperty(visualViewport, 'height', { configurable: true, get: () => 330 }));
  await type(page, 'git status');
  await expect(box(page)).not.toBeFocused();
  // The file names are what matters, and the empty space makes room for them.
  for (const name of ['homepage.html', 'lunch-order.txt']) await expect(page.getByRole('log').getByText(name)).toBeInViewport({ ratio: 0.9 });
  expect(await page.getByRole('log').evaluate((one) => one.clientHeight)).toBeGreaterThan(90);
  await fits(page);
});

test('messages are read out by one part of the page that never goes away', async ({ page }) => {
  await open(page, 0);
  const live = page.locator('.live');
  await expect(live).toHaveAttribute('aria-live', 'polite');
  await live.evaluate((one) => { one.dataset['same'] = 'yes'; });
  await type(page, 'git init');
  await expect(live).toContainText('I feel calmer already');
  await expect(live).toHaveAttribute('data-same', 'yes');
});
