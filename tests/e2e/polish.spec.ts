import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { box, checkScreen, type } from './helpers';

/** Waits until the service worker holds the whole game. */
async function stored(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
}

test('after the first visit the game works offline', async ({ page, context }) => {
  await page.goto('/');
  await stored(page);
  await context.setOffline(true);
  for (const address of ['/', '/?seed=OFFLINE']) {
    await page.goto(address);
    await expect(page.getByRole('heading', { name: 'Detached HEAD' })).toBeVisible();
  }
  expect(await page.evaluate(async () => (await document.fonts.load('22px "Departure Mono"')).length)).toBe(1);
  await type(page, 'git init');
  await type(page, 'git add . && git commit -m "no network"');
  await expect(page.locator('.door').first()).toBeVisible();
  await page.reload();
  await expect(page.getByText(/^Press Enter to go back to act 1/)).toBeVisible();
});

test("today's dungeon starts with one tap, and its result can be copied", async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const today = new Date().toISOString().slice(0, 10);
  await page.getByRole('button', { name: `Play today's dungeon, ${today}` }).click();
  await type(page, 'git add . && git commit -m "first blood"');
  await page.locator('.door').first().click();
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  const fallen = page.getByRole('heading', { name: 'You fell' });
  for (let i = 0; i < 60 && !(await fallen.isVisible()); i += 1) {
    const lesson = page.getByText('a safe room', { exact: true });
    if (await lesson.isVisible()) await box(page).press('Enter');
    else await type(page, 'end');
  }
  await expect(fallen).toBeVisible();
  await checkScreen(page, 'the end of a daily run');
  await page.getByRole('button', { name: 'Copy result' }).click();
  await expect(page.getByText('Copied.')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(new RegExp(`^Detached HEAD, daily ${today}\nFell in act 1, room 1, to the .+ \\(Guided\\)\n1 commit, the last one "first blood"$`));
});

test('sound waits for a key or a tap, and mute is remembered', async ({ page }) => {
  await page.addInitScript(() => {
    const real = AudioContext;
    const opened = { count: 0 };
    Object.assign(globalThis, { opened });
    globalThis.AudioContext = class extends real {
      constructor() {
        super();
        opened.count += 1;
      }
    };
  });
  const count = (): Promise<number> => page.evaluate(() => (globalThis as unknown as { opened: { count: number } }).opened.count);
  await page.goto('/');
  expect(await count()).toBe(0);
  const mute = page.getByRole('button', { name: 'Mute' });
  await mute.click();
  await type(page, 'git init');
  await type(page, 'git add .');
  expect(await count()).toBe(0);
  await page.reload();
  await expect(mute).toHaveAttribute('aria-pressed', 'true');
  await mute.click();
  await expect.poll(count).toBe(1);
});

test('progress moves to another device as text', async ({ page, browser }) => {
  await page.goto('/');
  await page.getByRole('radio', { name: /Hard/ }).check();
  await page.getByRole('button', { name: 'Move your progress' }).click();
  await checkScreen(page, 'move your progress');
  const text = await page.getByLabel(/^Your banked stars/).inputValue();
  const other = await (await browser.newContext()).newPage();
  await other.goto(page.url());
  await other.getByRole('button', { name: 'Move your progress' }).click();
  const theirs = other.getByLabel(/^Paste the text/);
  await theirs.fill('<b>nonsense</b>');
  await other.getByRole('button', { name: 'Use this progress' }).click();
  await expect(other.getByText("That isn't a profile from this game")).toBeVisible();
  await theirs.fill(text);
  await other.getByRole('button', { name: 'Use this progress' }).click();
  await expect(other.getByRole('radio', { name: /Hard/ })).toBeChecked();
  await other.context().close();
});

test('the next command does not wait for the last animation', async ({ page }) => {
  await page.goto('/?seed=S1');
  await type(page, 'git init');
  await type(page, 'git add .');
  await type(page, 'git restore --staged .');
  await type(page, 'git add .');
  const moving = await page.evaluate(() => document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity && Number(a.currentTime) > 170).length);
  expect(moving).toBe(0);
  await expect(page.getByText('Everything is staged.')).toBeVisible();
});
