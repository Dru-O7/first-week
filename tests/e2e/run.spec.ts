import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { encodeRun } from '../../src/app/codec';
import { Player, act2, act3, king, tagged } from '../fights/helpers';
import { box, checkScreen, type } from './helpers';

const phase = async (page: Page): Promise<string> => {
  const shown = async (name: string | RegExp): Promise<boolean> => page.getByRole('heading', { name }).isVisible();
  if (await shown('v1.0 is out')) return 'cleared';
  if (await shown('One command left')) return 'release';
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

test('the whole of Act 1, following only the Duck, with every kind of screen checked', async ({ page }) => {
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
    if (now === 'fork' && (await page.locator('.door', { hasText: 'bat-cave' }).isVisible())) break;
    if (now === 'fell') break;
    await followDuck(page);
  }
  await expect(page.getByText('room 1/7')).toBeVisible();
  await checkScreen(page, 'the first fork of Act 2');
  expect([...checked]).toEqual(expect.arrayContaining(['fight', 'fork', 'lesson', 'incident', 'reward', 'camp', 'camp, pushed']));
  await page.getByRole('button', { name: /^Relics/ }).click();
  await checkScreen(page, 'relics');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByText('Leave to the title screen').click();
  await expect(page.getByText(/stars banked/)).toBeVisible();
});

/** Opens the game on a prepared run, the way a reload would. */
async function resume(page: Page, player: Player): Promise<void> {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript((run) => localStorage.setItem('detached-head/run', run), encodeRun({ state: player.state, commands: [] }));
  await page.goto('/');
  await box(page).press('Enter');
}

const hydra = Player.in({ kind: 'boss', branch: 'hydra-lake', enemy: 'hydra' }, { act: 1, mode: 'guided' });
const strong = [{ path: 'fire/meteor', line: 'burn 8' }, { path: 'fire/comet', line: 'burn 7' }, { path: 'fire/lava', line: 'burn 7' }, { path: 'guard/bastion', line: 'block 8' }, { path: 'guard/tower', line: 'block 8' }];
const FIGHTS: readonly (readonly [string, Player, string])[] = [
  ...(['bats', 'reaper', 'saboteur', 'knight'] as const).map((enemy) => [enemy, act2(enemy, { mode: 'guided' }), 'reward'] as const),
  ['hydra', hydra, 'fork'],
  ...(['magpie', 'tide', 'spaghetti', 'pruner'] as const).map((enemy) => [enemy, act3(enemy, { mode: 'guided' }), 'reward'] as const),
  ['king', Player.in(king, { act: 2, mode: 'guided', seed: 'A', files: strong }), 'release'],
];

for (const [enemy, player, end] of FIGHTS) {
  test(`the ${enemy} can be beaten by following the Duck`, async ({ page }) => {
    test.setTimeout(90_000);
    page.on('pageerror', (error) => expect(error).toBeNull());
    await resume(page, player);
    const checked = new Set<string>();
    for (let i = 0; i < 200; i += 1) {
      await page.keyboard.press('Shift');
      const now = await phase(page);
      const kind = now !== 'fight' ? now : (await page.locator('.conflict').first().isVisible()) ? 'conflict' : (await page.locator('.stash').isVisible()) ? 'stash' : 'fight';
      if (!checked.has(kind)) await checkScreen(page, `${enemy}, ${kind}`);
      checked.add(kind);
      if (now !== 'fight') break;
      await followDuck(page);
    }
    expect([...checked]).toContain(end);
  });
}

test('a conflict can be settled by tapping a side', async ({ page }) => {
  const player = act2('knight', { mode: 'guided' }).type('git add fire/ && git commit -m work').type('end').type('git add . && git stash').type('git switch mirror && git merge main');
  await resume(page, player);
  const run = page.getByRole('button', { name: 'Run', exact: true });
  await page.locator('.conflict').getByRole('button', { name: /main \(theirs\)/ }).click();
  await expect(box(page)).toHaveValue(/^git checkout --theirs (\S+) && git add \1$/);
  await run.click();
  await expect(page.locator('.conflict')).toHaveCount(0);
  await page.getByRole('button', { name: 'git commit --no-edit' }).click();
  await run.click();
  await expect(page.getByText(/You kept /).first()).toBeAttached(); // phones fold it into the log
  await page.locator('.stash').click();
  await expect(box(page)).toHaveValue('git stash pop');
});

test('the text view tells an Act 2 fight in words', async ({ page }) => {
  await resume(page, act2('knight', { mode: 'guided' }).type('git add fire/ && git commit -m work'));
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByLabel(/text/i).first().click();
  await page.keyboard.press('Escape');
  await expect(page.getByText(/^Mirror Knight on mirror, which is protected: HP 45 of 45\. Merging main would do \d+ damage\.$/).first()).toBeVisible();
  await checkScreen(page, 'text view of a group');
});

test('a camp where someone pushed first: push, pull, push again', async ({ page }) => {
  await resume(page, Player.in({ kind: 'camp', branch: 'harbour-camp' }, { act: 2, mode: 'guided' }));
  await checkScreen(page, 'a camp that is behind');
  const run = page.getByRole('button', { name: 'Run', exact: true });
  await type(page, 'git push');
  await expect(page.getByText('Someone pushed before you.').first()).toBeVisible();
  await page.locator('main').getByRole('button', { name: 'git pull' }).click();
  await run.click();
  await page.locator('main').getByRole('button', { name: 'git push' }).click();
  await run.click();
  await expect(page.getByRole('heading', { name: 'Do one thing before you go' })).toBeVisible();
});

test('the last command of a run is a tag, and the victory screen shows it', async ({ page }) => {
  page.on('pageerror', (error) => expect(error).toBeNull());
  await resume(page, tagged(''));
  await checkScreen(page, 'release');
  await page.locator('main').getByRole('button', { name: 'git tag v1.0' }).click();
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'v1.0 is out' })).toBeVisible();
  await expect(page.getByText('(tag: v1.0)')).toBeVisible();
  await checkScreen(page, 'victory');
  await page.getByRole('button', { name: 'Start another run' }).click();
  await expect(page.getByRole('button', { name: 'End turn' })).toBeVisible();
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
