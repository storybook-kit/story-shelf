import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';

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
