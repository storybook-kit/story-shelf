import { expect, test, type Locator, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { makeBook } from './make-book';

// Tall pages: the fixture comic (scripts/demo-fixture.ts), 6 x 9 pages, in the sample library.
const SHOTS = 'test-results/shots';

async function shot(page: Page, name: string) {
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/${test.info().project.name}-tall-${name}.png` });
}

/** The element's laid-out width over its height, and the box itself, once it has stopped moving. */
async function shapeOf(el: Locator) {
  const box = (await el.boundingBox())!;
  return { ...box, aspect: box.width / box.height };
}

async function read(page: Page, title: string) {
  await page.getByRole('button', { name: `Open ${title}` }).click();
  const reader = page.getByRole('dialog', { name: title });
  await expect(reader.locator('.page-label')).toHaveText('Cover', { timeout: 10_000 });
  await expect(page.locator('.lift-layer')).toHaveCount(0);
  return reader;
}

test('a tall book keeps its shape on the shelf and in the reader', async ({ page }, info) => {
  await page.goto('/sample');
  let reader = await read(page, 'Captain Thimble');
  const { width, height } = page.viewportSize()!;
  const book = await shapeOf(reader.locator('.book'));
  expect(book.aspect).toBeCloseTo(info.project.name.startsWith('desktop') ? 4 / 3 : 2 / 3, 1);
  expect(book.width).toBeLessThanOrEqual(width);
  expect(book.height).toBeLessThan(height);
  await shot(page, '1-cover');

  await reader.getByRole('button', { name: 'Open the book' }).click();
  await expect(reader.locator('.page-label')).toHaveText(info.project.name.startsWith('desktop') ? 'Pages 1–2 of 4' : 'Page 1 of 4');
  await page.waitForTimeout(1200);
  // The whole page shows: the image is the page's shape, so nothing is cropped away.
  const img = reader.locator('img[src*="p001.webp"]');
  await expect(img).toBeVisible();
  expect(await img.evaluate((i: HTMLImageElement) => i.naturalWidth / i.naturalHeight)).toBeCloseTo(2 / 3, 2);
  expect(await img.evaluate((i: HTMLImageElement) => i.clientWidth / i.clientHeight)).toBeCloseTo(2 / 3, 1);
  await shot(page, '2-open');

  // Read last, it stands face-out, still tall.
  await reader.getByRole('button', { name: 'Back to the shelf' }).click();
  await expect(reader).toHaveCount(0, { timeout: 8000 });
  await expect(page.locator('.lift-layer')).toHaveCount(0, { timeout: 5000 });
  const cover = page.locator('.faceout[data-book-cover="captain-thimble"] .cover');
  expect(await cover.evaluate((c: HTMLElement) => c.offsetWidth / c.offsetHeight)).toBeCloseTo(2 / 3, 1);
  await shot(page, '3-shelf');

  // A square book beside it is still square.
  reader = await read(page, 'Otter Counts the Stars');
  expect((await shapeOf(reader.locator('.book'))).aspect).toBeCloseTo(info.project.name.startsWith('desktop') ? 2 : 1, 1);
});

test('a PDF with tall pages is drawn tall, its spreads cut in two', async ({ page }, info) => {
  mkdirSync('test-results/books', { recursive: true });
  const pdf = `test-results/books/${info.project.name}-tall.pdf`;
  writeFileSync(pdf, await makeBook('Button and Thread', 2, [0.4, 0.5, 0.7], { tall: true }));
  await page.goto('/sample');
  await page.getByRole('button', { name: 'Manage' }).click();
  await page.locator('input[type="file"]').first().setInputFiles(pdf);
  await expect(page.getByText('Button and Thread is on this shelf')).toBeVisible({ timeout: 20_000 });
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Close' }).click({ timeout: 2000 }).catch(() => {});
  const reader = await read(page, 'Button and Thread');
  const cover = reader.locator('img[alt="Cover of Button and Thread"]');
  await expect(cover).toBeVisible();
  expect(await cover.evaluate((i: HTMLImageElement) => [i.naturalWidth, i.naturalHeight])).toEqual([1600, 2400]);
  await page.keyboard.press('ArrowRight');
  await expect(reader.locator('.page-label')).toHaveText(/ of 4$/);
});

test('a comic is read one panel at a time, both ways, and the way is remembered', async ({ page }, info) => {
  const spread = info.project.name.startsWith('desktop');
  await page.goto('/sample');
  let reader = await read(page, 'Captain Thimble');
  const toggle = reader.getByRole('button', { name: 'Panels' });
  const label = reader.locator('.page-label');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await toggle.click();
  // The cover stays the book's own.
  await expect(label).toHaveText('Cover');
  await expect(reader.locator('.panel-view')).toHaveCount(0);

  await reader.getByRole('button', { name: 'Open the book' }).click();
  await expect(label).toHaveText('Page 1 of 4, panel 1 of 3');
  const img = reader.locator('.panel-view img');
  await expect(img).toHaveAttribute('src', /p001/);
  // The view (the top 0.4 of the page) lies in the middle of the stage, as large as fits.
  const middle = (top: number, height: number) =>
    expect(async () => {
      const [p, s] = [(await img.boundingBox())!, (await reader.locator('.panel-view').boundingBox())!];
      expect(Math.abs(p.y + (top + height / 2) * p.height - (s.y + s.height / 2))).toBeLessThan(2);
      expect(Math.min(Math.abs(p.width - s.width), Math.abs(p.height * height - s.height))).toBeLessThan(2);
    }).toPass({ timeout: 5000 });
  await middle(0, 0.4);
  await expect(img).toHaveAttribute('alt', 'Panel 1 of 3');
  // Only the panel is there for a screen reader, not the book behind it.
  await expect(reader.getByRole('img')).toHaveCount(1);
  await shot(page, '4-panel');

  await reader.getByRole('button', { name: 'Next panel' }).click();
  await expect(label).toHaveText('Page 1 of 4, panel 2 of 3');
  await middle(0.3, 0.4);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(label).toHaveText('Page 2 of 4, panel 1 of 2');
  await expect(img).toHaveAttribute('src', /p002/);
  await page.keyboard.press('ArrowLeft');
  await expect(label).toHaveText('Page 1 of 4, panel 3 of 3');

  // A page without panels shows whole, and past the last page lies the back cover.
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
  await expect(label).toHaveText('Page 3 of 4');
  await expect(img).toHaveAttribute('src', /p003/);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(label).toHaveText('Back cover');
  await expect(reader.locator('.panel-view')).toHaveCount(0);
  await reader.getByRole('button', { name: 'Previous page' }).click();
  await expect(label).toHaveText('Page 4 of 4');

  // Whole pages again, at the same place; the next visit starts as the last one was left.
  await toggle.click();
  await expect(label).toHaveText(spread ? 'Pages 3–4 of 4' : 'Page 4 of 4');
  await toggle.click();
  await page.goto('/sample');
  reader = await read(page, 'Captain Thimble');
  await expect(reader.getByRole('button', { name: 'Panels' })).toHaveAttribute('aria-pressed', 'true');
  await reader.getByRole('button', { name: 'Back to the shelf' }).click();
  await expect(reader).toHaveCount(0, { timeout: 8000 });
  await expect(page.locator('.lift-layer')).toHaveCount(0, { timeout: 5000 });

  // A book without panels has no such button.
  reader = await read(page, 'Otter Counts the Stars');
  await expect(reader.getByRole('button', { name: 'Panels' })).toHaveCount(0);
});
