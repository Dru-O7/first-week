import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { encodeRun } from '../../src/app/codec';
import { hintFor } from '../../src/app/duck';
import { Player, STRONG, king } from '../fights/helpers';
import { box, checkScreen, type } from './helpers';

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (error) => expect(error).toBeNull());
  await page.goto('/?seed=E2E');
});

test('typing: from the title to the second room', async ({ page }) => {
  await expect(page.getByRole('heading', { name: 'Detached HEAD' })).toBeVisible();
  await type(page, 'git init');
  await expect(page.getByText('Changed files are your attacks.')).toBeVisible();
  await type(page, 'git add .');
  await expect(page.getByText('Commit now: 15 damage')).toBeVisible();
  await expect(page.getByText('Now strike with')).toBeVisible();
  await type(page, 'git commit -m "take that"');
  await expect(page.getByText('a saved snapshot of what you staged.').first()).toBeVisible();
  await type(page, 'git switch gremlin-nest');
  await expect(page.getByRole('heading', { name: 'One folder at a time' })).toBeVisible();
  await type(page, 'git add fire/');
  await expect(page.getByRole('heading', { name: 'Sweep up' })).toBeVisible();
  await type(page, 'git clean -f');
  await expect(page.getByRole('region', { name: 'Typo Gremlin' })).toBeVisible();
});

test('keyboard only: Enter runs the suggestion, Tab fills it in, Up brings it back', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Needs a keyboard');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Changed files are your attacks.')).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(box(page)).toHaveValue('git add .');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Commit now: 15 damage')).toBeVisible();
  await page.keyboard.press('ArrowUp');
  await expect(box(page)).toHaveValue('git add .');
  await page.keyboard.press('Escape');
  await page.keyboard.type('git comm');
  await page.keyboard.press('Tab');
  await expect(box(page)).toHaveValue('git commit ');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Commit message' })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: /gremlin-nest Typo Gremlin/ })).toBeVisible();
});

test('tapping only: the first fight, without opening the keyboard', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Needs a touch screen');
  const run = page.getByRole('button', { name: 'Run', exact: true });
  await run.tap();
  await page.getByRole('button', { name: 'git add', exact: true }).tap();
  await expect(box(page)).toHaveValue('git add ');
  for (const name of ['ember', 'spark', 'torch']) await page.getByRole('button', { name: new RegExp(`^fire/${name}, burn`) }).tap();
  await expect(box(page)).toHaveValue('git add fire/ember fire/spark fire/torch ');
  await run.tap();
  await expect(page.getByText('Commit now: 15 damage')).toBeVisible();
  await page.getByRole('button', { name: 'git commit', exact: true }).tap();
  await run.tap();
  await page.getByRole('button', { name: /windy-ledge|old-chest/ }).first().tap();
  await expect(box(page)).toHaveValue(/^git switch /);
  await run.tap();
  await expect(page.getByText('a safe room', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe('INPUT');
});

test('a reload in the middle of a fight loses nothing', async ({ page }) => {
  await type(page, 'git init');
  await type(page, 'git add fire/ember');
  await page.reload();
  await expect(page.getByText('go back to act 1, room 1, with 50 HP')).toBeVisible();
  await box(page).press('Enter');
  await expect(page.getByRole('region', { name: 'Staging area' }).getByText('fire/ember')).toBeVisible();
  await expect(page.getByText('Commit now: 4 damage')).toBeVisible();
});

test('a typo costs nothing and offers the fix', async ({ page }) => {
  await type(page, 'git init');
  await type(page, 'git ad .');
  await expect(page.getByText("git: 'ad' is not a git command.").first()).toBeVisible();
  await page.getByRole('button', { name: 'git add .', exact: true }).click();
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(page.getByText('Commit now: 15 damage')).toBeVisible();
});

test('typed text is never treated as HTML', async ({ page }) => {
  await type(page, 'git init');
  await type(page, 'git add . && git commit -m "<img src=x onerror=alert(1)>"');
  await expect(page.getByRole('button', { name: /gremlin-nest/ }).first()).toBeVisible();
  expect(await page.locator('img').count()).toBe(0);
});

test('a second tab stays out of the way', async ({ page, context }) => {
  await type(page, 'git init');
  const second = await context.newPage();
  await second.goto('/');
  await expect(second.getByText('The game is open in another tab.')).toBeVisible();
});

test('nothing is requested from anywhere else', async ({ page, baseURL }) => {
  const elsewhere: string[] = [];
  page.on('request', (request) => {
    if (!request.url().startsWith(baseURL ?? '') && !request.url().startsWith('data:')) elsewhere.push(request.url());
  });
  await page.reload();
  await type(page, 'git init');
  await type(page, 'git add . && git commit -m "x"');
  expect(elsewhere).toEqual([]);
});

test('every screen passes axe and fits', async ({ page }) => {
  test.slow();
  await checkScreen(page, 'title');
  await type(page, 'git init');
  await checkScreen(page, 'first fight');
  await type(page, 'git commit -m "too soon"');
  await checkScreen(page, 'error');
  await type(page, 'git add .');
  await type(page, 'git commit');
  await checkScreen(page, 'message box');
  await page.getByRole('button', { name: 'Commit', exact: true }).click();
  await expect(page.getByRole('button', { name: /gremlin-nest Typo Gremlin/ })).toBeVisible();
  await checkScreen(page, 'fork');
  await type(page, 'git switch gremlin-nest');
  await checkScreen(page, 'lesson');
  await type(page, 'git add fire/');
  await type(page, 'git clean -f');
  await type(page, 'git add guard/ fire/ && git commit -m "block"');
  await type(page, 'end');
  await checkScreen(page, 'bug');
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByText('Words', { exact: true }).click();
  await page.getByText("What's different in real Git").click();
  await checkScreen(page, 'menu');
  await page.getByLabel('Show the battlefield as text').check();
  await page.keyboard.press('Escape');
  await checkScreen(page, 'text view');
  for (let i = 0; i < 30 && !(await page.getByRole('heading', { name: 'You fell' }).isVisible()); i += 1) await type(page, 'end');
  await expect(page.getByRole('heading', { name: 'You fell' })).toBeVisible();
  await checkScreen(page, 'death');
  await box(page).press('Enter');
  await expect(page.getByText('room 1/7')).toBeVisible(); // the Slime only comes once
});

/** The middle one of five commands' times, from Enter to a finished layout, on a processor slowed down four times. */
async function typicalTime(page: Page, lines: readonly string[]): Promise<number> {
  const client = await page.context().newCDPSession(page);
  await client.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const times: number[] = [];
  for (const line of lines) {
    await box(page).fill(line);
    times.push(
      await page.evaluate(() => {
        const form = document.querySelector('form');
        const before = performance.now();
        form?.requestSubmit();
        return new Promise<number>((resolve) => queueMicrotask(() => {
          void document.body.offsetHeight;
          resolve(performance.now() - before);
        }));
      }),
    );
  }
  times.sort((a, b) => a - b);
  console.log(`      ${times.map((ms) => ms.toFixed(0)).join(', ')} ms`);
  return times[2] ?? Infinity;
}

test('a command shows its result within 50 ms on a slow device', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Measured once');
  await type(page, 'git init');
  await type(page, 'git add . && git commit -m "x"');
  for (const line of ['git switch gremlin-nest', 'git add fire/', 'git clean -f']) await type(page, line);
  await expect(page.getByRole('button', { name: 'End turn' })).toBeVisible();
  expect(await typicalTime(page, ['git add .', 'git restore --staged .', 'git add fire/', 'git restore --staged .', 'git add .'])).toBeLessThan(50);
});

test('so does one late in the longest fight', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Measured once');
  const player = Player.in(king, { act: 2, mode: 'guided', seed: 'A', files: STRONG });
  for (let i = 0; i < 200 && player.state.phase.kind === 'fight' && player.fight.turn < 9; i += 1) player.type(hintFor(player.state)?.command ?? 'end');
  expect(player.state.phase.kind).toBe('fight');
  await page.addInitScript((run) => localStorage.setItem('detached-head/run', run), encodeRun({ state: player.state, commands: [] }));
  await page.reload();
  await box(page).press('Enter');
  await expect(page.getByRole('button', { name: 'End turn' })).toBeVisible();
  expect(await typicalTime(page, ['git status', 'git switch -c slow', 'git commit --allow-empty -m "one more"', 'git log --oneline', 'git reflog'])).toBeLessThan(50);
});
