import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const box = (page: Page) => page.getByLabel('Git command');
const next = (page: Page) => page.getByRole('button', { name: /^(Next task|Finish)$/ });

async function type(page: Page, line: string): Promise<void> {
  await box(page).fill(line);
  await box(page).press('Enter');
}

async function tapRun(page: Page, ...words: string[]): Promise<void> {
  for (const word of words) await page.getByRole('group', { name: 'Words to tap' }).getByRole('button', { name: word, exact: true }).tap();
  await page.getByRole('button', { name: 'Run', exact: true }).tap();
}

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

const DAY = [['git init'], ['git status'], ['git init'], ['git add login.html'], ['git commit -m "Add login page"'], ['git add settings.html', 'git commit -m "Add settings page"'], ['git add homepage.html', 'git commit -m "Add homepage"']];

test('Day 1 by typing, with the keyboard only', async ({ page }) => {
  const errors: string[] = [];
  const outside: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => {
    if (new URL(request.url()).hostname !== 'localhost') outside.push(request.url());
  });
  await page.goto('/');
  const start = page.getByRole('button', { name: 'Start Day 1' });
  await expect(start).toBeFocused();
  await page.keyboard.press('Enter');
  for (const lines of DAY) {
    await fits(page);
    for (const line of lines) await type(page, line);
    await expect(page.getByText('You learned')).toBeVisible();
    await fits(page);
    await expect(next(page)).toBeFocused();
    await page.keyboard.press('Enter');
  }
  await expect(page.getByRole('heading', { name: 'You can save your work' })).toBeVisible();
  expect(errors).toEqual([]);
  expect(outside).toEqual([]);
});

test('Day 1 by tapping only', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'only makes sense on a touch screen');
  await page.goto('/');
  await page.getByRole('button', { name: 'Start Day 1' }).tap();
  const taps = [[['git init']], [['git status']], [['git init']], [['git add', 'login.html']], [['git commit -m', '"Add login page"']], [['git add', 'settings.html'], ['git commit -m', '"Add settings page"']], [['git add', 'homepage.html'], ['git commit -m', '"Add homepage"']]];
  for (const lines of taps) {
    for (const words of lines) await tapRun(page, ...words);
    expect(await box(page).count()).toBe(0); // solved, and the keyboard never had to open
    await next(page).tap();
  }
  await expect(page.getByRole('heading', { name: 'You can save your work' })).toBeVisible();
});

test('mistakes: a free one, one that costs a coffee, hints, and a reload in between', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start Day 1' }).click();
  for (const lines of DAY.slice(0, 6)) {
    for (const line of lines) await type(page, line);
    await next(page).click();
  }
  const cups = (left: number) => expect(page.getByRole('img', { name: `Maya's patience: ${left} of 5 coffees left` })).toBeVisible();
  await type(page, 'git commit -m "too early"');
  await expect(page.getByText('nothing added to commit but untracked files present')).toBeVisible();
  await expect(page.getByText('Nothing is staged yet.')).toBeVisible();
  await cups(5);
  await type(page, 'git add lunch-order.txt');
  await expect(page.getByText('It cost Maya one coffee.')).toBeVisible();
  await cups(4);
  await fits(page);
  await page.reload();
  await cups(4);
  const hint = page.getByRole('button', { name: 'Hint', exact: true });
  await hint.click();
  await hint.click();
  await fits(page);
  await page.getByRole('button', { name: 'Use git add homepage.html' }).click();
  await expect(box(page)).toHaveValue('git add homepage.html');
  for (let i = 0; i < 4; i += 1) await type(page, 'git init');
  await expect(page.getByRole('heading', { name: 'Out of coffee' })).toBeVisible();
  await page.getByRole('button', { name: 'Start Day 1 again' }).click();
  await cups(5);
  await expect(page.getByText('about.html')).toBeVisible();
});

test('typed text is never treated as HTML', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start Day 1' }).click();
  await type(page, '<img src=x onerror=alert(1)>');
  await expect(page.getByText('$ <img src=x onerror=alert(1)>')).toBeVisible();
  await expect(page.locator('img[src]')).toHaveCount(0);
});

test('a small laptop screen still holds everything', async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop', 'laptop only');
  await page.setViewportSize({ width: 1280, height: 650 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Start Day 1' }).click();
  for (const lines of DAY) {
    await fits(page);
    for (const line of lines) await type(page, line);
    await fits(page);
    await next(page).click();
  }
});
