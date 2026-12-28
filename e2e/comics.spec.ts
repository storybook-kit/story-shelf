import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { comicTitle, stockRack } from './comic-rack';

// The comics corner, in the sample library stocked with invented comics (e2e/comic-rack.ts).
test.use({ serviceWorkers: 'block' });
const SHOTS = 'test-results/shots';

async function shot(page: Page, name: string, screen = test.info().project.name.split('-')[0]) {
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/${screen}-samples-comics-${name}.png` });
}

const corner = (page: Page) => page.getByRole('dialog', { name: 'Comics', exact: true });
const inFront = (page: Page) => corner(page).getByRole('status');

async function enter(page: Page, n: number) {
  await stockRack(page, n);
  await page.goto('/sample');
  await page.getByRole('button', { name: `Comics: ${n} comic` }).click();
  await expect(corner(page)).toBeVisible();
}

/** The cover pictures in view have come, and the rack has stopped. */
async function still(page: Page) {
  await expect(page.locator('.corner .cover-title')).toHaveCount(0);
  let before = '';
  await expect(async () => {
    const now = (await page.locator('.rack-area .rack-turn').getAttribute('style', { timeout: 200 }).catch(() => '')) ?? '';
    const same = now === before;
    before = now;
    expect(same).toBe(true);
  }).toPass({ intervals: [150], timeout: 8000 });
  await page.locator('.corner').evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
}

const covers = (page: Page) => corner(page).getByRole('button', { name: /^Open / });
const names = async (page: Page) => (await covers(page).evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')!))).sort();

for (const n of [1, 2, 3, 20]) {
  test(`${n} on the rack and laid out: every cover whole, nothing off the side`, async ({ page }) => {
    await stockRack(page, n);
    // The phone's screen, or a desktop's and a tablet's held upright.
    const desktop = test.info().project.name.startsWith('desktop');
    for (const [name, size] of desktop ? ([['desktop', null], ['tablet', { width: 820, height: 1180 }]] as const) : ([['phone', null]] as const)) {
      if (size) await page.setViewportSize(size);
      await page.goto('/sample');
      const stand = page.getByRole('button', { name: `Comics: ${n} comic` });
      await stand.scrollIntoViewIfNeeded();
      await expect(stand.locator('.cover-title')).toHaveCount(0);
      await expect(page.getByRole('button', { name: `Open ${comicTitle(0)}` })).toHaveCount(0);
      await shot(page, `${n}-shelf`, name);
      await stand.click();
      await still(page);
      const [w, h] = await page.evaluate(() => [innerWidth, innerHeight]);
      const rack = (await page.locator('.corner .rack-frame').boundingBox())!;
      expect(rack.x).toBeGreaterThanOrEqual(0);
      expect(rack.x + rack.width).toBeLessThanOrEqual(w);
      await shot(page, `${n}-rack`, name);
      await page.getByRole('button', { name: /^Lay (it|them) out$/ }).click();
      await still(page);
      expect(await names(page)).toEqual(Array.from({ length: n }, (_, i) => `Open ${comicTitle(i)}`).sort());
      for (const img of await page.locator('.corner .cover img').all()) {
        const { ratio, fit, x, right } = await img.evaluate((el: HTMLImageElement) => {
          const b = el.getBoundingClientRect();
          return { ratio: (b.height / b.width) * (el.naturalWidth / el.naturalHeight), fit: getComputedStyle(el).objectFit, x: b.x, right: b.right };
        });
        // The panel has the cover's own shape, so it is filled and nothing is cut off.
        expect(ratio).toBeCloseTo(1, 1);
        expect(fit).toBe('contain');
        expect(x).toBeGreaterThanOrEqual(0);
        expect(right).toBeLessThanOrEqual(w);
      }
      if (n <= 3) expect(await page.locator('.comic-page').evaluate((el) => el.getBoundingClientRect().bottom)).toBeLessThan(h);
      await shot(page, `${n}-page`, name);
      await page.getByRole('button', { name: 'Back on the rack' }).click();
    }
  });
}

/** How far the rack has turned, in degrees; it goes on past a full turn. */
const angle = (page: Page) => page.locator('.rack-area .rack-turn').evaluate((el) => Number(/rotateY\((-?[\d.]+)deg\)/.exec((el as HTMLElement).style.transform)![1]));

test('the rack turns by button, arrow key and swipe, and a swipe opens nothing', async ({ page }) => {
  await enter(page, 3);
  await still(page);
  const at = async (i: number) => expect(inFront(page)).toHaveText(`In front: ${comicTitle(i)}`);
  await at(0);
  await page.getByRole('button', { name: 'Spin right' }).click();
  await at(1);
  await page.keyboard.press('ArrowRight');
  await at(2);
  // All the way round.
  await page.keyboard.press('ArrowRight');
  await at(0);
  await page.getByRole('button', { name: 'Spin left' }).click();
  await at(2);
  await still(page);
  const before = await angle(page);
  const area = (await page.locator('.rack-area').boundingBox())!;
  const [x, y] = [area.x + area.width / 2, area.y + area.height / 2];
  // Past half a column on any screen, so a slow machine's slow swipe turns the rack too.
  await page.mouse.move(x + 150, y);
  await page.mouse.down();
  await page.mouse.move(x + 100, y, { steps: 4 });
  await page.mouse.move(x - 150, y, { steps: 8 });
  // The rack is under the finger, not yet at rest.
  expect((await angle(page)) % 60).not.toBe(0);
  await page.mouse.up();
  await still(page);
  // One column on or more, and square to the reader again.
  expect(await angle(page)).toBeLessThanOrEqual(before - 60);
  expect(Math.abs((await angle(page)) % 60)).toBe(0);
  await expect(page.locator('.reading')).toHaveCount(0);
});

test('with reduced motion the rack steps', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await enter(page, 3);
  expect(await angle(page)).toBeCloseTo(0);
  await page.getByRole('button', { name: 'Spin right' }).click();
  expect(await angle(page)).toBe(-60);
});

test('a comic opens from the rack and goes back to it; the corner goes back to the shelf', async ({ page }) => {
  const phone = test.info().project.name.startsWith('phone');
  await enter(page, 2);
  await expect(corner(page)).toBeFocused();
  await still(page);
  // The keyboard stays in the corner: no stop on the way round is on the shelf behind it.
  for (let i = 0; i < 9; i++) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => !!document.activeElement?.closest('header.topbar, main'))).toBe(false);
  }
  await covers(page).first().click();
  const reader = page.locator('.reading.comic-room');
  await expect(reader).toBeVisible();
  await expect(page.locator('.lift-layer')).toHaveCount(0);
  // A phone reads a comic panel by panel unless the reader chose otherwise; a larger screen shows whole pages.
  await page.keyboard.press('ArrowRight');
  await expect(reader.locator('.page-label')).toHaveText(phone ? 'Page 1 of 4, panel 1 of 3' : /^Page/);
  await expect(reader.getByRole('button', { name: 'Panels' })).toHaveAttribute('aria-pressed', String(phone));
  if (phone) await expect(reader.locator('.panel-view img')).toBeVisible();
  await expect(reader.locator('.page-loading')).toHaveCount(0);
  await page.waitForTimeout(700);
  await shot(page, 'reading');
  await reader.getByRole('button', { name: 'Back to the comics' }).click();
  await expect(reader).toHaveCount(0);
  await expect(page.locator('.lift-layer')).toHaveCount(0);
  await expect(covers(page).first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(corner(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Comics: 2 comics' })).toBeFocused();
  // Its place face out on the shelf is still a storybook's.
  await expect(page.locator('.faceout')).not.toHaveAttribute('data-book-cover', /rack-/);
});

test('the corner opens on the view used last', async ({ page }) => {
  await enter(page, 3);
  await page.getByRole('button', { name: /^Lay (it|them) out$/ }).click();
  await page.reload();
  await page.getByRole('button', { name: 'Comics: 3 comics' }).click();
  await expect(page.getByRole('list', { name: 'All comics' })).toBeVisible();
});

test('no comics, no rack', async ({ page }) => {
  await stockRack(page, 0);
  await page.goto('/sample');
  await expect(page.locator('.bookcase .spine').first()).toBeVisible();
  await expect(page.locator('.comics-stand')).toHaveCount(0);
});

test('a storybook and its comic open each other from their covers', async ({ page }) => {
  await stockRack(page, 2, { alsoAs: 'captain-thimble' });
  await page.goto('/sample');
  await page.getByRole('button', { name: /Captain Thimble/ }).first().click();
  const reader = page.locator('.reading');
  await expect(page.locator('.lift-layer')).toHaveCount(0);
  await expect(reader.locator('.title-text')).toHaveText('Captain Thimble');
  await reader.getByRole('button', { name: 'Read as a comic' }).click();
  await expect(reader.locator('.title-text')).toHaveText(comicTitle(0));
  await expect(reader).toHaveClass(/comic-room/);
  await page.waitForTimeout(400);
  await shot(page, 'also');
  // Inside the comic the way across is put away.
  await page.keyboard.press('ArrowRight');
  await expect(reader.getByRole('button', { name: 'Read as a storybook' })).toHaveCount(0);
  await page.keyboard.press('ArrowLeft');
  // It belongs to the corner now.
  await reader.getByRole('button', { name: 'Back to the comics' }).click();
  await expect(page.locator('.lift-layer')).toHaveCount(0);
  await still(page);
  await covers(page).first().click();
  await reader.getByRole('button', { name: 'Read as a storybook' }).click();
  await expect(reader.locator('.title-text')).toHaveText('Captain Thimble');
  await reader.getByRole('button', { name: 'Back to the shelf' }).click();
  await expect(reader).toHaveCount(0);
  await expect(corner(page)).toHaveCount(0);
  // A book with no other telling offers none.
  await expect(page.locator('.lift-layer')).toHaveCount(0);
  await page.getByRole('button', { name: /Otter Counts/ }).first().click();
  await expect(reader.locator('.title-text')).toBeVisible();
  await expect(reader.getByRole('button', { name: /^Read as a/ })).toHaveCount(0);
});

test('a draft says so on the rack, on the page of covers and by its title', async ({ page }) => {
  await stockRack(page, 3, { status: 'draft' });
  await page.goto('/sample');
  await page.getByRole('button', { name: 'Comics: 3 comics' }).click();
  await expect(page.locator('.lift-layer')).toHaveCount(0);
  await still(page);
  const draft = page.getByRole('button', { name: `Open ${comicTitle(0)}, draft` });
  await expect(draft.locator('.mark')).toHaveText('Draft');
  await expect(page.getByRole('button', { name: `Open ${comicTitle(1)}`, exact: true }).locator('.mark')).toHaveCount(0);
  await shot(page, 'draft-rack');
  await page.getByRole('button', { name: 'Lay them out' }).click();
  await expect(draft.locator('.mark')).toBeVisible();
  await shot(page, 'draft-page');
  await draft.click();
  await expect(page.locator('.reading .status')).toHaveText('Draft');
  await expect(page.locator('.lift-layer')).toHaveCount(0);
  await shot(page, 'draft-reader');
});

const FOX = 'Fern and Fox and the Case of the Missing Moon';
const FOX_BOX = 'Fern and Fox at the End of the Garden Path';
const PARTS = [
  { number: 1, name: 'The Long Dry Spell', colour: '#c2562f' },
  { number: 2, name: 'The First Frost', colour: '#3d7f6a' },
];

/** Four comics of one series in two volumes, put on the shelf last first, one without a series, and a series of three storybooks with a picture on its box. */
const foxes = (page: Page) =>
  stockRack(
    page,
    5,
    (i) => (i === 4 ? {} : { series: FOX, seriesOrder: 40 - i, volume: PARTS[i < 2 ? 1 : 0]!, ...(i === 1 ? { alsoAs: 'story-1' } : {}) }),
    14,
    (i) => (i < 3 ? { series: FOX_BOX, seriesShort: 'Fern and Fox', seriesOrder: 30 - i, ...(i === 0 ? { boxArt: { page: 2, view: [0.02, 0.05, 0.96, 0.42] } } : {}) } : {}),
  );

test('a series: its box has a picture and its short name; its comics stand by volume; each leads to the other', async ({ page }) => {
  const phone = test.info().project.name.startsWith('phone');
  await foxes(page);
  await page.goto('/sample');
  const box = page.getByRole('button', { name: `${FOX_BOX}, 3 books` });
  await expect(box.locator('.box-art img')).toBeVisible();
  await expect(box.locator('.box-name')).toHaveText(phone ? 'Fern and Fox' : FOX_BOX);
  // Nothing of the name is cut off, and the picture is as wide as the box.
  const fit = await box.evaluate((el) => {
    const name = el.querySelector('.box-name')!;
    const label = el.querySelector('.box-label')!.getBoundingClientRect();
    const text = name.getBoundingClientRect();
    return { cut: name.scrollHeight - name.clientHeight, over: text.bottom - label.bottom, art: el.querySelector('.box-art')!.getBoundingClientRect().width - el.getBoundingClientRect().width };
  });
  expect(fit.cut).toBeLessThanOrEqual(1);
  expect(fit.over).toBeLessThanOrEqual(0);
  expect(Math.abs(fit.art)).toBeLessThan(1);
  await box.scrollIntoViewIfNeeded();
  await shot(page, 'series-box');

  // The open box, in the order of the stories, leads to the comics: the one that tells one of its stories is in front.
  await box.click();
  const tray = page.getByRole('region', { name: FOX_BOX });
  await expect(tray.locator('.tray-number')).toHaveText(['28', '29', '30']);
  await shot(page, 'series-tray');
  await tray.getByRole('button', { name: 'The comics' }).click();
  await still(page);
  const sign = page.locator('.rack-sign');
  await expect(sign).toContainText(FOX);
  await expect(sign.locator('.volume-tab')).toHaveText('Vol. 2 The First Frost');
  await expect(page.locator('.rack-area [role=status]')).toContainText(comicTitle(1));
  await shot(page, 'series-rack');

  // Laid out, each volume has its tab, in order; the comic without a series comes after.
  await page.getByRole('button', { name: 'Lay them out' }).click();
  await expect(page.locator('.comic-page-scroll .volume-tab')).toHaveText(['Vol. 1 The Long Dry Spell', 'Vol. 2 The First Frost']);
  expect(await covers(page).evaluateAll((els) => els.map((e) => e.getAttribute('data-book-cover')))).toEqual(['rack-3', 'rack-2', 'rack-1', 'rack-0', 'rack-4']);
  await shot(page, 'series-page');

  // And back: the storybooks' box, open.
  await page.getByRole('button', { name: 'The storybooks' }).click();
  await expect(corner(page)).toHaveCount(0);
  await expect(tray).toBeVisible();
  await expect(tray.locator('[data-book-cover="story-1"]')).toBeFocused();
});

test('on a small screen the rack stands below the stories, boxed or not; the corner gives back its place', async ({ page }) => {
  const phone = test.info().project.name.startsWith('phone');
  for (const stories of [0, 30]) {
    await page.context().unrouteAll();
    await stockRack(page, 1, {}, stories);
    await page.goto('/sample');
    const stand = page.getByRole('button', { name: 'Comics: 1 comic' });
    await expect(page.locator('.shelf-tools')).toHaveCount(stories ? 1 : 0);
    await stand.scrollIntoViewIfNeeded();
    await expect(stand.locator('.cover-title')).toHaveCount(0);
    const [shelf, rack] = [(await page.locator('.bookcase').boundingBox())!, (await stand.boundingBox())!];
    if (!phone) {
      // Beside the case.
      expect(rack.x).toBeGreaterThanOrEqual(shelf.x + shelf.width - 1);
      expect(rack.y).toBeLessThan(shelf.y + shelf.height);
      continue;
    }
    const gap = rack.y - (shelf.y + shelf.height);
    expect(gap).toBeGreaterThanOrEqual(0);
    expect(gap).toBeLessThan(60);
    await shot(page, `below-${stories}`);
    if (stories) {
      mkdirSync(SHOTS, { recursive: true });
      await page.screenshot({ path: `${SHOTS}/phone-samples-comics-below-${stories}-whole.png`, fullPage: true });
    }

    const before = await page.evaluate(() => scrollY);
    if (stories) expect(before).toBeGreaterThan(100);
    await stand.click();
    await expect(corner(page)).toBeVisible();
    await page.getByRole('button', { name: 'Back to the shelf' }).click();
    await expect(corner(page)).toHaveCount(0);
    await expect(stand).toBeFocused();
    await expect(stand).toBeInViewport({ ratio: 0.9 });
    expect(Math.abs((await page.evaluate(() => scrollY)) - before)).toBeLessThan(2);
  }
});
