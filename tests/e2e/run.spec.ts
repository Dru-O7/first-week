import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { box, checkScreen, type } from './helpers';

const phase = async (page: Page): Promise<string> => {
  const shown = async (name: string | RegExp): Promise<boolean> => page.getByRole('heading', { name }).isVisible();
  if (await shown('Act 1 cleared')) return 'cleared';
  if (await shown('You fell')) return 'fell';
  if (await shown('On the floor')) return 'reward';
  if (await shown('A camp, with a line to origin')) return 'camp';
  if (await shown('Do one thing before you go')) return 'camp, pushed';
  if (await page.getByText('an incident, nothing can hurt you', { exact: true }).isVisible()) return 'incident';
  if (await page.getByText('a safe room', { exact: true }).isVisible()) return 'lesson';
  return (await page.getByRole('button', { name: 'End turn' }).isVisible()) ? 'fight' : 'fork';
};

/** Asks the Duck until it gives the command, then runs it. */
async function followDuck(page: Page): Promise<void> {
  const ask = page.getByRole('button', { name: /^Ask the Duck/ });
  const use = page.locator('.duck .use');
  while (!(await use.isVisible())) await ask.click();
  await use.click();
  await page.getByRole('button', { name: 'Run', exact: true }).click();
}

test('a whole run, following only the Duck, with every kind of screen checked', async ({ page }) => {
  test.setTimeout(150_000);
  page.on('pageerror', (error) => expect(error).toBeNull());
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?seed=S1');
  await type(page, 'git init');
  const checked = new Set<string>();
  for (let i = 0; i < 250; i += 1) {
    await page.keyboard.press('Shift'); // skips the end of a winning blow
    const now = await phase(page);
    if (!checked.has(now)) {
      await checkScreen(page, now);
      checked.add(now);
    }
    if (now === 'cleared' || now === 'fell') break;
    await followDuck(page);
  }
  expect([...checked]).toEqual(expect.arrayContaining(['fight', 'fork', 'lesson', 'incident', 'reward', 'camp', 'camp, pushed', 'cleared']));
  await page.getByRole('button', { name: /^Relics/ }).click();
  await checkScreen(page, 'relics');
  await page.keyboard.press('Escape');
  await box(page).press('Enter');
  await expect(page.getByText('room 1/7')).toBeVisible();
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByText('Leave to the title screen').click();
  await expect(page.getByText(/stars banked/)).toBeVisible();
});

test('rewards, camps and doors work by tapping alone', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Needs a touch screen');
  await page.goto('/?seed=S1');
  await type(page, 'git init');
  const run = page.getByRole('button', { name: 'Run', exact: true });
  for (let i = 0; i < 40; i += 1) {
    await page.keyboard.press('Shift'); // skips the end of a winning blow
    if ((await phase(page)) === 'reward') break;
    await followDuck(page);
  }
  await page.getByRole('button', { name: /take it$/ }).first().tap();
  await run.tap();
  await expect(page.getByText('joins your deck').first()).toBeVisible();
  await page.locator('.door').last().tap();
  await expect(box(page)).toHaveValue(/^git switch /);
});
