import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import { fakeCast, tell } from './fake-cast';

/**
 * The TV page on its own (src/tv/). Any Cast device can open its address and send it messages, so
 * until the page Worker has answered a ticket with a page it shows nothing at all. The signed-in way
 * to it, with the real Worker's tickets, is in library.spec.ts.
 */
test.use({ serviceWorkers: 'block', viewport: { width: 1280, height: 720 }, isMobile: false, hasTouch: false });
test.beforeEach(() => test.skip(test.info().project.name !== 'desktop-samples', 'a TV has one size'));

const PAGES = 6;
const FIXTURE = 'e2e/fixtures/demo/captain-thimble';
const GOOD = 'good-ticket';
const book = (more: object = {}) => ({ type: 'book', ticket: GOOD, lastsMs: 600_000, pages: PAGES, aspect: 2 / 3, comic: false, at: { page: 0 }, ...more });

/** The TV page, with a Worker that takes one ticket. Returns every address it asked for. */
async function turnOn(page: Page, takes: () => string[] = () => [GOOD]): Promise<string[]> {
  await fakeCast(page.context());
  const asked: string[] = [];
  page.on('request', (r) => asked.push(r.url()));
  await page.route(/127\.0\.0\.1:8787/, (r) => {
    const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization' };
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers });
    const n = /\/tv\/pages\/(\d+)$/.exec(r.request().url())?.[1];
    if (!n || !takes().includes((r.request().headers().authorization ?? '').replace('Bearer ', ''))) return r.fulfill({ status: 401, headers, json: { error: 'ticket' } });
    return r.fulfill({ headers, contentType: 'image/webp', body: readFileSync(pageFile(Number(n))) });
  });
  await page.goto('/tv/');
  await expect.poll(() => page.evaluate(() => !!window.__started)).toBe(true);
  return asked;
}
const manifest = () => JSON.parse(readFileSync(`${FIXTURE}/${edition()}/manifest.json`, 'utf8')) as { pages: string[] };
const edition = () => (JSON.parse(readFileSync('e2e/fixtures/demo/shelf.json', 'utf8')) as { books: { id: string; editions: { id: string }[] }[] }).books.find((b) => b.id === 'captain-thimble')!.editions[0]!.id;
const pageFile = (n: number) => `${FIXTURE}/${edition()}/${manifest().pages[n]}`;

/** Black from edge to edge, no words, nothing for a screen reader, no picture, and a title that says nothing. */
async function nothing(page: Page) {
  expect(await page.title()).toBe('TV');
  expect((await page.locator('body').innerText()).trim()).toBe('');
  await expect(page.locator('#tv')).toBeEmpty();
  await expect(page.locator('img')).toHaveCount(0);
  const picture = await page.screenshot();
  const colours = await page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [img.width, img.height];
    const c = canvas.getContext('2d')!;
    c.drawImage(img, 0, 0);
    return new Set(new Uint32Array(c.getImageData(0, 0, img.width, img.height).data.buffer)).size;
  }, picture.toString('base64'));
  expect(colours).toBe(1);
}
const shown = (page: Page) => page.locator('.tv-room .leaf img').evaluateAll((all) => all.filter((i) => (i as HTMLImageElement).naturalWidth > 0).length);

test('nothing is shown without a ticket, whatever is sent', async ({ page }) => {
  const asked = await turnOn(page);
  await nothing(page);
  for (const m of [null, 'book', {}, { type: 'at', at: { page: 1 } }, { type: 'ticket', ticket: GOOD, lastsMs: 60_000 }, { ...book(), ticket: undefined }, book({ pages: 0 }), book({ at: { page: 99 } }), book({ aspect: 'x' }), { type: 'load', url: 'https://example.test/x.png' }]) await tell(page, m);
  await page.waitForTimeout(300);
  await nothing(page);
  expect(asked.filter((u) => /8787|example\.test/.test(u))).toEqual([]);
});

test('a ticket the Worker refuses shows nothing, not even an error', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const asked = await turnOn(page);
  await tell(page, book({ ticket: 'made-up', title: 'An Invented Title' }));
  await expect.poll(() => page.evaluate(() => window.__said)).toEqual([{ type: 'ticket' }]);
  await nothing(page);
  expect(await page.content()).not.toContain('Invented');
  expect(errors).toEqual([]);
  expect(asked.filter((u) => u.includes('8787'))).toEqual(['http://127.0.0.1:8787/tv/pages/0']);
  // A good one opens the same book.
  await tell(page, { type: 'ticket', ticket: GOOD, lastsMs: 60_000 });
  await expect.poll(() => shown(page)).toBeGreaterThan(0);
});

test('a ticket that runs out takes the book off the screen; a new one puts it back where it was', async ({ page }) => {
  let good = [GOOD];
  await turnOn(page, () => good);
  await tell(page, book({ lastsMs: 2500, at: { page: 2 } }));
  await expect.poll(() => shown(page)).toBeGreaterThan(1);
  good = ['second'];
  await expect(page.locator('#tv')).toBeEmpty({ timeout: 5000 });
  await nothing(page);
  expect(await page.evaluate(() => window.__said)).toEqual([{ type: 'ticket' }]);
  await tell(page, { type: 'ticket', ticket: 'second', lastsMs: 60_000 });
  await expect.poll(() => shown(page)).toBeGreaterThan(1);
  await expect(page.locator('.tv-room .leaf.turned')).not.toHaveCount(0);
});

test('two pages that turn, and a comic one view at a time, inside the screen', async ({ page }) => {
  mkdirSync('test-results/shots', { recursive: true });
  await turnOn(page);
  await tell(page, book());
  await expect.poll(() => shown(page)).toBeGreaterThan(0);
  await expect(page.locator('.tv-room .book')).toHaveAttribute('data-at', 'cover');
  await page.waitForTimeout(1000);
  await page.screenshot({ path: 'test-results/shots/tv-1-cover.png' });
  await tell(page, { type: 'at', at: { page: 3 } });
  await expect(page.locator('.tv-room .book')).toHaveAttribute('data-at', 'open');
  await page.waitForTimeout(1200);
  const box = (await page.locator('.tv-room .book').boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(1280);
  expect(box.y + box.height).toBeLessThanOrEqual(720);
  expect(Math.abs(box.y + box.height / 2 - 360)).toBeLessThan(2);
  await page.screenshot({ path: 'test-results/shots/tv-2-open.png' });

  await tell(page, book({ comic: true, at: { page: 1, box: [0, 0, 1, 0.4] } }));
  const img = page.locator('.panel-view img');
  await expect(img).toBeVisible();
  await page.waitForTimeout(1000);
  const [p, room] = [(await img.boundingBox())!, (await page.locator('.panel-view').boundingBox())!];
  expect(Math.min(Math.abs(p.width - room.width), Math.abs(p.height * 0.4 - room.height))).toBeLessThan(2);
  expect(room.width).toBeGreaterThan(1200);
  await expect(page.locator('.tv-room .book')).toBeHidden();
  await page.screenshot({ path: 'test-results/shots/tv-3-panel.png' });
  // Nothing on the TV says which book it is.
  expect((await page.locator('body').innerText()).trim()).toBe('');
  expect(await page.title()).toBe('TV');
});
