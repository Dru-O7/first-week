import AxeBuilder from '@axe-core/playwright';
import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

export const box = (page: Page): ReturnType<Page['getByLabel']> => page.getByLabel('Git command');

export async function type(page: Page, line: string): Promise<void> {
  await box(page).fill(line);
  await box(page).press('Enter');
}

/** Everything to tap that is under 44 px one way or the other. Glossary words inside a sentence don't count, as in WCAG. */
function smallTargets(page: Page): Promise<readonly string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('button:not(.word), input, textarea, summary, a[href]')].flatMap((element) => {
      const target = element.closest('label') ?? element;
      const { width, height } = target.getBoundingClientRect();
      const seen = width > 0 && height > 0 && getComputedStyle(element).visibility !== 'hidden';
      return seen && (width < 43.5 || height < 43.5) ? [`${element.textContent.trim() || element.ariaLabel || element.tagName}: ${Math.round(width)} by ${Math.round(height)}`] : [];
    }),
  );
}

const widerBy = (page: Page): Promise<number> => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** The browser's 200% zoom halves the space the page has. The command box has to stay in reach. */
async function checkZoomed(page: Page, name: string): Promise<void> {
  const size = page.viewportSize();
  if (!size || size.width < 700) return;
  await page.setViewportSize({ width: size.width / 2, height: size.height / 2 });
  expect(await widerBy(page), `${name} is wider than the screen at 200%`).toBeLessThanOrEqual(0);
  if (await box(page).isVisible()) {
    await box(page).scrollIntoViewIfNeeded();
    await expect(box(page), `${name} at 200%`).toBeInViewport();
  }
  await page.setViewportSize(size);
}

/** Waits until nothing has moved for a few frames. One look isn't enough: cards start to fade in a moment after a command. */
function settled(page: Page): Promise<unknown> {
  return page.evaluate(async () => {
    for (let still = 0; still < 10; still += 1) {
      await new Promise(requestAnimationFrame);
      const moving = document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity);
      if (moving.length > 0) still = 0;
      await Promise.all(moving.map((a) => a.finished.catch(() => undefined)));
    }
  });
}

/** No accessibility violations, nothing wider than the screen, and nothing too small to tap. */
export async function checkScreen(page: Page, name: string): Promise<void> {
  await settled(page);
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(violations.map((v) => `${name}: ${v.id} ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
  expect(await widerBy(page), `${name} is wider than the screen`).toBeLessThanOrEqual(0);
  expect(await smallTargets(page), `${name} has small targets`).toEqual([]);
  await checkZoomed(page, name);
}
