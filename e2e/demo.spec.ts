import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { makeBook } from './make-book';

// The sample library: three invented fixture books (scripts/demo-fixture.ts, served by scripts/dev-samples.ts), open to anyone without signing in.
// These run beside the library's tests, so none may touch the emulated Firestore: a test that must goes in library.spec.ts.
const SHOTS = 'test-results/shots';

async function shot(page: Page, name: string) {
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/${test.info().project.name}-demo-${name}.png` });
}

test('reading again: a finished book opens at the start; one left part-way offers both', async ({ page }, info) => {
  const spread = info.project.name.startsWith('desktop');
  const first = spread ? 'Pages 1–2 of 6' : 'Page 1 of 6';
  await page.goto('/sample');
  const open = async () => {
    await page.getByRole('button', { name: 'Open Otter Counts the Stars' }).click();
    const reader = page.getByRole('dialog', { name: 'Otter Counts the Stars' });
    await expect(reader.locator('.page-label')).toHaveText('Cover', { timeout: 10_000 });
    return reader;
  };
  const close = async (reader: ReturnType<Page['getByRole']>) => {
    await reader.getByRole('button', { name: 'Back to the shelf' }).click();
    await expect(reader).toHaveCount(0, { timeout: 8000 });
    await expect(page.locator('.lift-layer')).toHaveCount(0, { timeout: 5000 });
  };

  // Read to the back cover: Read again turns back to the first page.
  let reader = await open();
  await expect(reader.getByRole('button', { name: 'Start over' })).toHaveCount(0);
  await reader.getByRole('button', { name: 'Open the book' }).click();
  await expect(reader.locator('.page-label')).toHaveText(first);
  await page.keyboard.press('End');
  await expect(reader.locator('.page-label')).toHaveText('Back cover');
  await expect(reader.getByRole('button', { name: 'Next page' })).toHaveCount(0);
  await page.waitForTimeout(800);
  await shot(page, 'reread-1-back-cover');
  await reader.getByRole('button', { name: 'Read again' }).click();
  await expect(reader.locator('.page-label')).toHaveText(first);

  // Left on the last page, the book opens at the start next time.
  await page.keyboard.press('End');
  await expect(reader.locator('.page-label')).toHaveText('Back cover');
  await page.keyboard.press('ArrowLeft');
  await expect(reader.locator('.page-label')).toHaveText(spread ? 'Pages 5–6 of 6' : 'Page 6 of 6');
  await close(reader);
  reader = await open();
  await expect(reader.getByRole('button', { name: 'Start over' })).toHaveCount(0);
  await reader.getByRole('button', { name: 'Open the book' }).click();
  await expect(reader.locator('.page-label')).toHaveText(first);

  // Left part-way, it offers both: Continue reading goes back there, Start over to the first page.
  await page.keyboard.press('ArrowRight');
  const middle = spread ? 'Pages 3–4 of 6' : 'Page 2 of 6';
  await expect(reader.locator('.page-label')).toHaveText(middle);
  await close(reader);
  reader = await open();
  await page.waitForTimeout(800);
  await shot(page, 'reread-2-part-way');
  await reader.getByRole('button', { name: 'Continue reading' }).click();
  await expect(reader.locator('.page-label')).toHaveText(middle);
  await close(reader);
  reader = await open();
  await reader.getByRole('button', { name: 'Start over' }).click();
  await expect(reader.locator('.page-label')).toHaveText(first);

  // Jumping from part-way straight to the back cover also finishes the book.
  await page.keyboard.press('ArrowRight');
  await expect(reader.locator('.page-label')).toHaveText(middle);
  await page.keyboard.press('End');
  await expect(reader.locator('.page-label')).toHaveText('Back cover');
  await close(reader);
  reader = await open();
  await expect(reader.getByRole('button', { name: 'Start over' })).toHaveCount(0);
  await reader.getByRole('button', { name: 'Open the book' }).click();
  await expect(reader.locator('.page-label')).toHaveText(first);

  // From the keyboard, Space presses the focused button rather than turning the page.
  await page.keyboard.press('ArrowRight');
  await close(reader);
  reader = await open();
  await reader.getByRole('button', { name: 'Start over' }).focus();
  await page.keyboard.press(' ');
  await expect(reader.locator('.page-label')).toHaveText(first);
  await page.keyboard.press('End');
  await expect(reader.locator('.page-label')).toHaveText('Back cover');
  // Read again waits for the turn to the back cover to finish.
  await expect(reader.getByRole('button', { name: 'Read again' })).toBeEnabled();
  await reader.getByRole('button', { name: 'Read again' }).focus();
  await page.keyboard.press(' ');
  await expect(reader.locator('.page-label')).toHaveText(first);
  await expect(reader.locator('.bookworm')).toHaveCount(0);

  // After Start over, Space reads on rather than pressing the Back that took its place.
  await page.keyboard.press('ArrowRight');
  await close(reader);
  reader = await open();
  await reader.getByRole('button', { name: 'Start over' }).click();
  await expect(reader.locator('.page-label')).toHaveText(first);
  await page.waitForTimeout(900);
  await page.keyboard.press(' ');
  await expect(reader.locator('.page-label')).toHaveText(middle);

  // Pressing Enter on Next to the end and once more stays on the back cover.
  await page.keyboard.press('Home');
  await expect(reader.locator('.page-label')).toHaveText(first);
  await page.waitForTimeout(900);
  await reader.getByRole('button', { name: 'Next page' }).focus();
  for (let i = 0; i < 6 && (await reader.locator('.page-label').textContent()) !== 'Back cover'; i++) {
    await page.keyboard.press('Enter');
    await page.waitForTimeout(900);
  }
  await expect(reader.locator('.page-label')).toHaveText('Back cover');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(900);
  await expect(reader.locator('.page-label')).toHaveText('Back cover');
  await close(reader);

  // Opened from the keyboard, Space opens the book and turns its pages.
  await page.getByRole('button', { name: 'Open Otter Counts the Stars' }).focus();
  await page.keyboard.press('Enter');
  reader = page.getByRole('dialog', { name: 'Otter Counts the Stars' });
  await expect(reader.locator('.page-label')).toHaveText('Cover', { timeout: 10_000 });
  await page.waitForTimeout(800);
  await page.keyboard.press(' ');
  await expect(reader.locator('.page-label')).toHaveText(first);
  await page.waitForTimeout(900);
  await page.keyboard.press(' ');
  await expect(reader.locator('.page-label')).toHaveText(middle);

  // Escape closes it, and focus is back on the book on the shelf.
  await page.keyboard.press('Escape');
  await expect(reader).toHaveCount(0, { timeout: 8000 });
  await expect(page.locator('.faceout[data-book-cover="otter-counts-the-stars"]')).toBeFocused({ timeout: 5000 });
});

test('curiosities: hidden delights in the sample library, none in the way of reading', async ({ page }, info) => {
  const spread = info.project.name.startsWith('desktop');
  const note = page.locator('.egg-note.shown');
  await page.goto('/sample');
  await expect(page.getByRole('button', { name: 'Open The Slowest Snail in the Whole Orchard' })).toBeVisible();
  // Nothing found yet, so nothing says there is anything to find.
  await expect(page.getByRole('button', { name: /Curiosities found/ })).toHaveCount(0);

  // The plant flowers for someone who keeps tapping it.
  const plant = page.getByRole('button', { name: 'The plant', exact: true });
  for (let i = 0; i < 3; i++) await plant.click();
  await expect(page.getByRole('button', { name: 'The plant, in flower' })).toBeVisible();
  await expect(note).toContainText('The plant blooms (1 of 8)');

  // Evening on the shelf: three knocks on the library's name.
  const name = page.getByRole('heading', { name: 'Story Shelf' });
  for (let i = 0; i < 3; i++) await name.click();
  await expect(page.locator('.room.evening')).toHaveCount(1);
  await expect(note).toContainText('Evening on the shelf');

  // The books hop: the old code on a keyboard, or drumming on a shelf board.
  if (spread) for (const key of ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a']) await page.keyboard.press(key);
  else for (let i = 0; i < 4; i++) await page.locator('.board').first().click();
  await expect(page.locator('.bookcase.hopping')).toHaveCount(1);
  await expect(note).toContainText('The books hop');
  await page.waitForTimeout(800);
  await shot(page, 'eggs-1-evening');

  // The list: what was found, and a hint for the rest.
  const list = page.getByRole('button', { name: /Curiosities found: 3 of 8/ });
  await list.click();
  await expect(page.locator('#curiosity-list')).toContainText('Press and hold a picture.');
  await expect(page.locator('#curiosity-list .found')).toHaveCount(3);
  await shot(page, 'eggs-2-list');
  await list.click();

  // A book of the visitor's own, with a night-time spread.
  mkdirSync('test-results/books', { recursive: true });
  writeFileSync(`test-results/books/${test.info().project.name}-night.pdf`, await makeBook('A Night Walk', 2, [0.3, 0.4, 0.6], { night: 1 }));
  await page.getByRole('button', { name: 'Manage' }).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Add a book' }).click();
  await (await chooser).setFiles(`test-results/books/${test.info().project.name}-night.pdf`);
  await expect(page.locator('.toast[role="status"]')).toContainText('A Night Walk is on this shelf', { timeout: 30_000 });
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Open A Night Walk' }).click();
  const reader = page.getByRole('dialog', { name: 'A Night Walk' });
  await expect(reader.locator('.page-label')).toHaveText('Cover', { timeout: 10_000 });

  // A closer look: press and hold the cover. Letting go turns nothing.
  const cover = reader.locator('.face.front.cover img').first();
  await expect(cover).toBeVisible();
  const box = (await cover.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.45);
  await page.mouse.down();
  await expect(page.locator('.loupe')).toBeVisible();
  await page.mouse.move(box.x + box.width * 0.55, box.y + box.height * 0.4);
  await shot(page, 'eggs-3-loupe');
  await page.mouse.up();
  await expect(page.locator('.loupe')).toHaveCount(0);
  await expect(reader.locator('.page-label')).toHaveText('Cover');
  await expect(note).toContainText('A closer look');

  // The bookplate: three knocks on the title. Escape puts it away and leaves the book open.
  const title = reader.locator('.title-text');
  for (let i = 0; i < 3; i++) await title.click();
  const plate = page.getByRole('region', { name: 'Bookplate' });
  await expect(plate).toContainText('Opened once on this device');
  await expect(plate.getByRole('button', { name: 'Close' })).toBeFocused();
  await page.waitForTimeout(500);
  await shot(page, 'eggs-4-bookplate');
  await page.keyboard.press('Escape');
  await expect(plate).toHaveCount(0);
  await expect(reader).toBeVisible();
  await expect(reader.locator('.stage')).toBeFocused();

  // Fireflies come out on the night-time spread after a while.
  await reader.getByRole('button', { name: 'Open the book' }).click();
  await expect(reader.locator('.page-label')).toHaveText(spread ? 'Pages 1–2 of 4' : 'Page 1 of 4');
  await expect(reader.locator('.fireflies').first()).toBeVisible({ timeout: 8000 });
  await expect(note).toContainText('Fireflies');
  await page.waitForTimeout(1800);
  await shot(page, 'eggs-5-fireflies');
  // For a reader who asks for less motion they stay still.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await reader.locator('.fireflies span').first().evaluate((e) => getComputedStyle(e).animationName)).toBe('none');
  await page.emulateMedia({ reducedMotion: 'no-preference' });

  // Past the end: the back cover is the last place, and someone else was reading too.
  await page.keyboard.press('End');
  await expect(reader.locator('.page-label')).toHaveText('Back cover');
  await expect(reader.getByRole('button', { name: 'Read again' })).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(reader.locator('.bookworm')).toContainText('The end! I read it too.');
  await expect(reader.locator('.page-label')).toHaveText('Back cover');
  await page.waitForTimeout(800);
  await shot(page, 'eggs-6-bookworm');

  await reader.getByRole('button', { name: 'Back to the shelf' }).click();
  await expect(reader).toHaveCount(0, { timeout: 8000 });
  await expect(page.getByRole('button', { name: /Curiosities found: 7 of 8/ })).toBeVisible();
});

test('a sample book with night-time pages: fireflies over pages from the samples Worker', async ({ page }, info) => {
  // Its pages come from another origin, so telling night from day needs them loaded for CORS.
  await page.goto('/sample');
  await page.getByRole('button', { name: 'Open Otter Counts the Stars' }).click();
  const reader = page.getByRole('dialog', { name: 'Otter Counts the Stars' });
  await expect(reader.locator('.page-label')).toHaveText('Cover', { timeout: 10_000 });
  await reader.getByRole('button', { name: 'Open the book' }).click();
  const spread = info.project.name.startsWith('desktop');
  await expect(reader.locator('.page-label')).toHaveText(spread ? 'Pages 1–2 of 6' : 'Page 1 of 6');
  await expect(reader.locator('.fireflies')).toHaveCount(0);
  for (let i = 0; i < (spread ? 1 : 2); i++) await reader.getByRole('button', { name: 'Next page' }).click();
  await expect(reader.locator('.page-label')).toHaveText(spread ? 'Pages 3–4 of 6' : 'Page 3 of 6');
  await expect(reader.locator('.fireflies').first()).toBeVisible({ timeout: 8000 });
  await expect(page.locator('.egg-note')).toContainText('Fireflies');
  await page.waitForTimeout(1800);
  await shot(page, 'night-sample');
});
