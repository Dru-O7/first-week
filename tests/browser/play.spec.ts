import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { keep, newGame, nextStep, nextTask, save, startDay, type as typeIn } from '../../src/game';
import type { Game } from '../../src/game';
import { DAYS } from '../../src/tasks';
import type { Step } from '../../src/tasks';

const box = (page: Page) => page.getByLabel('Git command');
const next = (page: Page) => page.getByRole('button', { name: /^(Next task|Finish)$/ });
const cups = (page: Page, left: number) => expect(page.getByRole('img', { name: `Maya's patience: ${left} of 5 coffees left` })).toBeVisible();

async function type(page: Page, line: string): Promise<void> {
  await box(page).fill(line);
  await box(page).press('Enter');
}

/** The line to keep when two versions clash, as its button shows it. */
const lineToKeep = (game: Game, step: Exclude<Step, string>) => game.repo.merging?.files[step.file]?.[step.keep]?.trim() ?? '';

/** Nothing wider or taller than the screen, and nothing too small to tap. */
async function fits(page: Page): Promise<void> {
  const size = page.viewportSize() ?? { width: 0, height: 0 };
  await page.waitForFunction(() => document.getAnimations().length === 0);
  const [width, height, small] = await page.evaluate(() => [
    document.documentElement.scrollWidth,
    document.documentElement.scrollHeight,
    [...document.querySelectorAll('button')].filter((button) => button.getBoundingClientRect().height < 43.5).map((button) => button.textContent),
  ]);
  expect(width).toBeLessThanOrEqual(size.width);
  expect(height).toBeLessThanOrEqual(size.height + 1);
  expect(small).toEqual([]);
}

interface Hands {
  readonly run: (line: string) => Promise<void>;
  readonly keep: (text: string) => Promise<void>;
  readonly next: () => Promise<void>;
  readonly look?: () => Promise<void>;
}

/** Plays one day on the page. A copy of the game beside it knows what the next step is. */
async function playDay(page: Page, day: number, hands: Hands): Promise<void> {
  let game = startDay(newGame(), day);
  while (game.screen !== 'day-done') {
    await hands.look?.();
    if (game.screen === 'solved') {
      await expect(page.getByText('You learned')).toBeVisible();
      await hands.next();
      game = nextTask(game);
      continue;
    }
    const step = nextStep(game);
    if (typeof step === 'string') await hands.run(step);
    else await hands.keep(lineToKeep(game, step));
    game = typeof step === 'string' ? typeIn(game, step) : keep(game, step);
  }
  await expect(page.getByRole('heading', { name: `Day ${day + 1} is done` })).toBeVisible();
  await hands.look?.();
}

/** Opens the game at the start of a day. */
async function open(page: Page, day: number): Promise<void> {
  await page.addInitScript((text) => localStorage.getItem('first-week') ?? localStorage.setItem('first-week', text), save(day === 0 ? newGame() : startDay(newGame(), day)));
  await page.goto('/');
  if (day === 0) await page.getByRole('button', { name: 'Start Day 1' }).click();
}

const keyboard = (page: Page): Hands => ({
  run: (line) => type(page, line),
  keep: async (text) => {
    await page.getByRole('button', { name: text }).focus();
    await page.keyboard.press('Enter');
  },
  next: async () => {
    await expect(next(page)).toBeFocused();
    await page.keyboard.press('Enter');
  },
  look: () => fits(page),
});

const fingers = (page: Page): Hands => ({
  run: async (line) => {
    const [, command = '', rest] = /^(git (?:switch -c|restore --staged|commit -m|\S+))(?: (.+))?$/.exec(line) ?? [];
    for (const word of [command, ...(rest === undefined ? [] : [rest])]) await page.getByRole('group', { name: 'Words to tap' }).getByRole('button', { name: word, exact: true }).tap();
    await expect(box(page)).toHaveValue(line);
    await expect(box(page)).not.toBeFocused(); // the keyboard of the phone never has to open
    await page.getByRole('button', { name: 'Run', exact: true }).tap();
  },
  keep: (text) => page.getByRole('button', { name: text }).tap(),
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

test('typed text is never treated as HTML', async ({ page }) => {
  await open(page, 0);
  await type(page, '<img src=x onerror=alert(1)>');
  await expect(page.getByText('$ <img src=x onerror=alert(1)>')).toBeVisible();
  await expect(page.locator('img[src]')).toHaveCount(0);
});
