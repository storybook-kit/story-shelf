import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';

// The six sample books left the demo on 2026-12-12; demo/ is empty until the free sampler book
// arrives. These tests open named sample books, so they wait for the sampler and are rewritten for it.
test.skip(true, 'demo/ holds no books until the free sampler book arrives');

// The demo-only site (scripts/demo-site.ts) as a static host serves it under /story-shelf/: the
// sample library alone. It asks nothing of any other address: no Firebase, no page Worker.
const SITE = 'http://127.0.0.1:4190';

test('the demo-only site: the sample library alone, from its own folder, nothing from elsewhere', async ({ page }) => {
  const elsewhere: string[] = [];
  page.on('request', (r) => {
    if (new URL(r.url()).origin !== SITE) elsewhere.push(r.url());
  });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto('/story-shelf/');
  await expect(page.getByText('Every book here is made up')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open Tansy and the Sleepless Dragon' })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole('button', { name: 'Open The Best Puddle in the Whole Farmyard' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sign in' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Sign in with Google' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'storybook-kit/story-shelf' })).toHaveAttribute('href', 'https://github.com/storybook-kit/story-shelf');
  mkdirSync('test-results/shots', { recursive: true });
  await page.screenshot({ path: 'test-results/shots/demo-site-shelf.png' });

  // Reading: pages come from the site's own demo/ folder.
  await page.getByRole('button', { name: 'Open The Best Puddle in the Whole Farmyard' }).click();
  const reader = page.getByRole('dialog', { name: 'The Best Puddle in the Whole Farmyard' });
  await expect(reader.locator('.page-label')).toHaveText('Cover', { timeout: 10_000 });
  await reader.getByRole('button', { name: 'Open the book' }).click();
  await expect(reader.locator('.page-label')).toHaveText('Page 1 of 24');
  await expect(reader.locator('.leaf:not(.turned) .face.front img').last()).toHaveAttribute('src', /^\/story-shelf\/demo\/the-best-puddle\/codex-cut-paper\/p\d{3}\.webp\?v=[0-9a-f]{12}$/);
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/shots/demo-site-reading.png' });
  await reader.getByRole('button', { name: 'Back to the shelf' }).click();
  await expect(reader).toHaveCount(0, { timeout: 8000 });

  // Manage is the demo's: shown, but it reaches nothing.
  await page.getByRole('button', { name: 'Manage' }).click();
  await expect(page.getByRole('button', { name: 'Add a book' })).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();

  expect(elsewhere).toEqual([]);
  expect(errors).toEqual([]);
});

// A phone's reading bar: the whole title on up to two lines, beside a narrow back button, clear of
// the page. The longest sample title, which has an art-edition choice too, and a shorter one. At
// 320px, which stands in for a 412px phone with its text set about 1.3 times larger, the title may
// step down a size to stay within two lines.
for (const width of [320, 360, 412]) {
  test(`the reader's title on a ${width}px phone: whole, on two lines at most, clear of the page`, async ({ page }) => {
    await page.setViewportSize({ width, height: 860 });
    await page.goto('/story-shelf/');
    for (const title of ['The Best Puddle in the Whole Farmyard', 'Clover and the Honey Dance']) {
      await page.getByRole('button', { name: `Open ${title}` }).click();
      const reader = page.getByRole('dialog', { name: title });
      await reader.getByRole('button', { name: 'Open the book' }).click({ timeout: 10_000 });
      await reader.getByRole('button', { name: 'Next page' }).click();
      await page.waitForTimeout(900);

      const text = reader.locator('.reading-bar .title-text');
      await expect(text).toHaveText(title);
      const fit = await text.evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const lines = new Set(Array.from(range.getClientRects(), (r) => Math.round(r.top))).size;
        const box = range.getBoundingClientRect();
        return { lines, left: box.left, right: box.right, bottom: box.bottom, clipped: el.scrollWidth > el.clientWidth + 1, size: parseFloat(getComputedStyle(el).fontSize) };
      });
      expect(fit.lines).toBeLessThanOrEqual(2);
      expect(fit.clipped).toBe(false);
      expect(fit.left).toBeGreaterThanOrEqual(0);
      expect(fit.right).toBeLessThanOrEqual(width);
      if (width >= 360) expect(fit.size).toBe(17);
      else expect(fit.size).toBeGreaterThanOrEqual(13);

      const back = (await reader.getByRole('button', { name: 'Back to the shelf' }).boundingBox())!;
      expect(back.width).toBeLessThan(90);
      const pageTop = (await reader.locator('.book').boundingBox())!.y;
      const choice = reader.getByLabel('Art edition');
      const barBottom = (await choice.count()) ? (await choice.boundingBox())!.y + (await choice.boundingBox())!.height : fit.bottom;
      expect(barBottom).toBeLessThan(pageTop);
      if (width === 412) await page.screenshot({ path: `test-results/shots/demo-site-title-${title.split(' ').at(-1)!.toLowerCase()}-412.png` });

      await reader.getByRole('button', { name: 'Back to the shelf' }).click();
      await expect(reader).toHaveCount(0, { timeout: 8000 });
      // The book flies back to its place; the shelf takes the next tap once it has landed.
      await page.waitForTimeout(1500);
    }
  });
}
