import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { LIBRARY, seedLibrary } from './box-library';
import { connect, fakeCast } from './fake-cast';
import { makeBook } from './make-book';

// Invented people. The emulator's Firestore is reset by this file's first test.
const OWNER = 'olive.owner@example.test';
const COUSIN = 'cousin.kim@example.test';
const STRANGER = 'nobody@example.test';
const GRAN = 'gran.nogoogle@example.test';
const FIRESTORE = `http://${process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080'}`;
const PROJECT = 'demo-storybooks';
const AUTH = `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099'}`;
const SHOTS = 'test-results/shots';

async function signIn(page: Page, email: string, name: string) {
  await page.goto('/');
  await page.waitForFunction(() => typeof window.__testSignIn === 'function');
  await page.evaluate(([e, n]) => window.__testSignIn!(e!, n), [email, name]);
}

/** The latest sign-in link the Auth emulator would have emailed to this address, as it opens the app. */
async function emailedLink(email: string): Promise<string> {
  const { oobCodes } = (await (await fetch(`${AUTH}/emulator/v1/projects/${PROJECT}/oobCodes`)).json()) as { oobCodes: { email: string; requestType: string; oobLink: string }[] };
  const sent = oobCodes.filter((c) => c.email === email && c.requestType === 'EMAIL_SIGNIN').pop();
  if (!sent) throw new Error(`no sign-in link was sent to ${email}`);
  const emulated = new URL(sent.oobLink);
  const link = new URL(emulated.searchParams.get('continueUrl')!);
  for (const key of ['apiKey', 'oobCode', 'mode', 'lang']) {
    const value = emulated.searchParams.get(key);
    if (value) link.searchParams.set(key, value);
  }
  return link.toString();
}

async function shot(page: Page, name: string) {
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/${test.info().project.name}-${name}.png` });
}

test.describe.configure({ mode: 'serial' });

test('the library: owner publishes and shares, readers see only their books', async ({ page, browser }, info) => {
  // Fresh emulator data and the first owner (the admin step scripts/admin.ts does in production).
  await fetch(`${FIRESTORE}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  const seeded = await fetch(`${FIRESTORE}/v1/projects/${PROJECT}/databases/(default)/documents/meta/access`, {
    method: 'PATCH',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: { owners: { arrayValue: { values: [{ stringValue: OWNER }] } } } }),
  });
  expect(seeded.ok).toBe(true);

  mkdirSync('test-results/books', { recursive: true });
  writeFileSync('test-results/books/lighthouse.pdf', await makeBook('The Lighthouse Cat', 4, [0.34, 0.44, 0.56]));
  writeFileSync('test-results/books/garden.pdf', await makeBook('A Song for the Garden', 3, [0.37, 0.48, 0.43]));

  // Signed out: the welcome, no books.
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
  await shot(page, '0-welcome');

  // The owner adds two books from their PDFs.
  await signIn(page, OWNER, 'Olive Owner');
  await expect(page.getByRole('button', { name: 'Manage' })).toBeVisible();
  await expect(page.getByText('The shelf is empty')).toBeVisible();
  await page.getByRole('button', { name: 'Manage' }).click();
  await expect(page.getByText('Connected as owner@example.test')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Use another Google account' })).toBeVisible();
  await expect(page.getByText(/Pages published before still come from/)).toHaveCount(0);

  // While pages are being moved to another Drive, Manage says where the rest still come from.
  await page.getByRole('button', { name: 'Close' }).click();
  await page.route('**/owner/drive', (route) =>
    route.request().method() === 'GET' ? route.fulfill({ json: { connected: true, account: 'new-drive@example.test', movingFrom: OWNER } }) : route.continue(),
  );
  await page.getByRole('button', { name: 'Manage' }).click();
  await expect(page.getByText(`Pages published before still come from ${OWNER}'s Drive`)).toBeVisible();
  // The sheet fades in; the picture is of it settled.
  await page.waitForTimeout(600);
  await shot(page, '1-manage-moving-drive');
  await page.getByRole('button', { name: 'Close' }).click();
  await page.unroute('**/owner/drive');
  await page.getByRole('button', { name: 'Manage' }).click();
  await expect(page.getByText('Connected as owner@example.test')).toBeVisible();

  for (const [file, title] of [
    ['lighthouse.pdf', 'The Lighthouse Cat'],
    ['garden.pdf', 'A Song for the Garden'],
  ] as const) {
    if (file === 'garden.pdf') {
      // A pick that never answers can be cancelled, and leaves Manage as it was.
      await page.evaluate(() => {
        window.__testDrivePick = () => new Promise<File | null>(() => {});
      });
      await page.getByRole('button', { name: 'Add from Drive' }).click();
      await expect(page.getByText('Opening Google Drive...')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Cancel', exact: true })).toBeFocused();
      await page.getByRole('button', { name: 'Cancel', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Add from Drive' })).toBeVisible();

      // From Drive: Google's picker and download are stood in for with the same PDF's bytes.
      const bytes = [...readFileSync(`test-results/books/${file}`)];
      await page.evaluate(([b, name]) => {
        window.__testDrivePick = async () => new File([new Uint8Array(b as number[])], name as string, { type: 'application/pdf' });
      }, [bytes, file] as const);
      await page.getByRole('button', { name: 'Add from Drive' }).click();
    } else {
      const chooser = page.waitForEvent('filechooser');
      await page.getByRole('button', { name: 'Add a book' }).click();
      await (await chooser).setFiles(`test-results/books/${file}`);
    }
    await expect(page.getByLabel('Title of the new book')).toHaveValue(title);
    await page.getByRole('button', { name: 'Put it on the shelf' }).click();
    await expect(page.locator('.toast[role="status"]')).toContainText(`${title} is on the shelf`, { timeout: 60_000 });
  }
  await expect(page.getByText('10 pages, published')).toBeVisible();
  await expect(page.getByText('8 pages, published')).toBeVisible();

  // Share only the garden book with the cousin.
  await page.getByLabel('Email address', { exact: true }).fill(COUSIN);
  await page.getByLabel('Name', { exact: true }).fill('Cousin Kim');
  await page.getByRole('group', { name: 'Books to share' }).getByRole('button', { name: 'A Song for the Garden' }).click();
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  await expect(page.locator('.toast[role="status"]')).toContainText(`Shared with ${COUSIN}`);
  await expect(page.getByRole('group', { name: 'Books for Cousin Kim' }).getByRole('button', { name: 'A Song for the Garden' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('group', { name: 'Books for Cousin Kim' }).getByRole('button', { name: 'The Lighthouse Cat' })).toHaveAttribute('aria-pressed', 'false');
  await shot(page, '1-manage');
  await page.getByRole('button', { name: 'Close' }).click();

  // The owner's shelf has both.
  await expect(page.getByRole('button', { name: 'Open The Lighthouse Cat' })).toBeVisible();
  await expect(page.locator('.faceout .label')).toHaveText('new on the shelf');
  await expect(page.getByRole('button', { name: 'Open A Song for the Garden' })).toBeVisible();
  await shot(page, '2-owner-shelf');

  // The cousin sees only the book shared with them.
  const cousinContext = await browser.newContext(info.project.use);
  const cousin = await cousinContext.newPage();
  await signIn(cousin, COUSIN, 'Kim Cousin');
  await expect(cousin.getByRole('button', { name: 'Open A Song for the Garden' })).toBeVisible();
  await expect(cousin.getByRole('button', { name: 'Open The Lighthouse Cat' })).toHaveCount(0);
  await expect(cousin.getByRole('button', { name: 'Manage' })).toHaveCount(0);
  await shot(cousin, '3-reader-shelf');

  // ...and the page server refuses them the other book, whatever the screen shows.
  const token = await cousin.evaluate(() => window.__testIdToken!());
  const lighthouseId = 'the-lighthouse-cat';
  const refused = await fetch(`http://127.0.0.1:8787/books/${lighthouseId}/pages/0`, { headers: { Authorization: `Bearer ${token}` } });
  expect(refused.status).toBe(404);
  const allowed = await fetch('http://127.0.0.1:8787/books/a-song-for-the-garden/pages/0', { headers: { Authorization: `Bearer ${token}` } });
  expect(allowed.status).toBe(200);
  const noToken = await fetch('http://127.0.0.1:8787/books/a-song-for-the-garden/pages/0');
  expect(noToken.status).toBe(401);

  // Reading: take the book off the shelf, open it, turn pages, put it back.
  await cousin.getByRole('button', { name: 'Open A Song for the Garden' }).click();
  const reader = cousin.getByRole('dialog', { name: 'A Song for the Garden' });
  await expect(reader).toBeVisible({ timeout: 10_000 });
  const spread = info.project.name === 'desktop';
  // It lands closed, on its cover, and waits to be opened.
  await expect(reader.locator('.page-label')).toHaveText('Cover');
  await cousin.waitForTimeout(1500);
  await expect(reader.locator('.leaf.turned')).toHaveCount(0);
  await shot(cousin, '4-cover');
  await reader.getByRole('button', { name: 'Open the book' }).click();
  await expect(reader.locator('.page-label')).toHaveText(spread ? 'Pages 1–2 of 6' : 'Page 1 of 6', { timeout: 10_000 });
  await cousin.waitForTimeout(1200);
  await expect.poll(() => reader.locator('.leaf.turned').count()).toBe(1);
  const visibleImages = () => reader.locator('img').evaluateAll((imgs) => imgs.filter((i) => (i as HTMLImageElement).complete && (i as HTMLImageElement).naturalWidth > 0).length);
  await expect.poll(visibleImages, { timeout: 10_000 }).toBeGreaterThan(2);
  await shot(cousin, '4-reading-open');
  // Only the leaves near the open place are drawn (8 pages, one leaf each on a phone).
  if (!spread) expect(await reader.locator('.leaf').count()).toBeLessThan(8);

  await reader.getByRole('button', { name: 'Next page' }).click();
  await expect(reader.locator('.page-label')).toHaveText(spread ? 'Pages 3–4 of 6' : 'Page 2 of 6');
  await cousin.keyboard.press('ArrowRight');
  await expect(reader.locator('.page-label')).toHaveText(spread ? 'Pages 5–6 of 6' : 'Page 3 of 6');
  await cousin.waitForTimeout(1000);
  await shot(cousin, '5-turned');
  // Left part-way, one page back from the end.
  await cousin.keyboard.press('ArrowLeft');
  await expect(reader.locator('.page-label')).toHaveText(spread ? 'Pages 3–4 of 6' : 'Page 2 of 6');

  await reader.getByRole('button', { name: 'Back to the shelf' }).click();
  await expect(reader).toHaveCount(0, { timeout: 8000 });
  // Put back face-out, as the book being read; reopening returns to the same place.
  await expect(cousin.locator('[data-book-cover="a-song-for-the-garden"]')).toBeVisible();
  await expect(cousin.locator('.lift-layer')).toHaveCount(0, { timeout: 5000 });
  await expect(cousin.locator('.faceout .label')).toHaveText('reading now');
  await shot(cousin, '6-back-on-shelf');
  await cousin.getByRole('button', { name: 'Open A Song for the Garden' }).click();
  await expect(cousin.getByRole('dialog').locator('.page-label')).toHaveText('Cover', { timeout: 10_000 });
  await cousin.getByRole('dialog').getByRole('button', { name: 'Continue reading' }).click();
  await expect(cousin.getByRole('dialog').locator('.page-label')).toHaveText(spread ? 'Pages 3–4 of 6' : 'Page 2 of 6', { timeout: 10_000 });
  await cousinContext.close();

  // Someone not invited sees an empty shelf and no way in.
  const strangerContext = await browser.newContext(info.project.use);
  const stranger = await strangerContext.newPage();
  await signIn(stranger, STRANGER, 'No Body');
  await expect(stranger.getByText('No books on your shelf yet')).toBeVisible();
  await shot(stranger, '7-empty-shelf');
  await expect(stranger.locator('.spine')).toHaveCount(0);
  await strangerContext.close();

  // Replacing a book's PDF moves the old pages to Drive's bin.
  const before = (await (await fetch('http://127.0.0.1:8787/__drive')).json()) as { trashed: number };
  await page.getByRole('button', { name: 'Manage' }).click();
  const chooser = page.waitForEvent('filechooser');
  await page.locator('.row-card', { hasText: 'A Song for the Garden' }).getByRole('button', { name: 'Replace with a new PDF' }).click();
  await (await chooser).setFiles('test-results/books/garden.pdf');
  await expect(page.locator('.toast[role="status"]')).toContainText('new edition is on the shelf', { timeout: 60_000 });
  const after = (await (await fetch('http://127.0.0.1:8787/__drive')).json()) as { trashed: number };
  expect(after.trashed - before.trashed).toBe(8);
});

test('on a TV: a reader shows a book that is shared with them; the TV follows, and closing the book ends it', async ({ browser }, info) => {
  const context = await browser.newContext(info.project.use);
  await fakeCast(context);
  const phone = await context.newPage();
  // Tickets that run out soon, so the test sees them replaced.
  let tickets = 0;
  await phone.route(/8787\/books\/[^/]+\/tv$/, async (route) => {
    const res = await route.fetch();
    if (route.request().method() !== 'POST') return route.fulfill({ response: res });
    tickets++;
    // One renewal fails, as when the Wi-Fi drops for a moment.
    if (tickets === 2) return route.abort();
    await route.fulfill({ response: res, json: { ...(await res.json()), lastsMs: 8000 } });
  });
  await signIn(phone, COUSIN, 'Kim Cousin');
  // The TV is nobody: its own browser, with no sign-in.
  const tvContext = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await fakeCast(tvContext);
  const tv = await tvContext.newPage();
  await tv.goto('/tv/');
  const sent = await connect(phone, tv);

  await phone.getByRole('button', { name: 'Open A Song for the Garden' }).click();
  const reader = phone.getByRole('dialog', { name: 'A Song for the Garden' });
  const button = reader.getByRole('button', { name: 'Show on TV' });
  await expect(button).toHaveAttribute('aria-pressed', 'false', { timeout: 10_000 });
  expect(await phone.evaluate(() => window.__castOptions?.receiverApplicationId)).toBe('TESTCAST');
  await expect(tv.locator('#tv')).toBeEmpty();
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  const pictures = () => tv.locator('.leaf img').evaluateAll((all) => all.filter((i) => (i as HTMLImageElement).naturalWidth > 0).length);
  await expect.poll(pictures).toBeGreaterThan(0);
  await expect(tv.locator('.book')).toHaveAttribute('data-at', 'cover');

  await reader.getByRole('button', { name: /Open the book|Continue reading/ }).click();
  await expect(tv.locator('.book')).toHaveAttribute('data-at', 'open');
  const before = await tv.locator('.leaf.turned').count();
  for (let i = 0; i < 2; i++) await phone.keyboard.press('ArrowRight');
  await expect.poll(() => tv.locator('.leaf.turned').count()).toBeGreaterThanOrEqual(before);
  await phone.waitForTimeout(1200);
  await shot(phone, 'tv-1-phone');
  await tv.screenshot({ path: `${SHOTS}/${info.project.name}-tv-2-screen.png` });

  // New tickets go over, also after a renewal that failed, and the show goes on.
  await expect.poll(() => sent.filter((m) => m.type === 'ticket').length, { timeout: 30_000 }).toBeGreaterThan(1);
  await expect.poll(pictures).toBeGreaterThan(0);
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  // No title, address or person is sent, and none is on the TV.
  expect(JSON.stringify(sent)).not.toMatch(/Garden|garden|Kim|cousin|https?:/);
  expect((await tv.locator('body').innerText()).trim()).toBe('');

  await reader.getByRole('button', { name: 'Back to the shelf' }).click();
  await expect.poll(() => tv.isClosed(), { timeout: 10_000 }).toBe(true);
  await context.close();
  await tvContext.close();
});

test('a special day: an owner sets one; opening the book on that day shows its note', async ({ page }) => {
  await signIn(page, OWNER, 'Olive Owner');
  await page.getByRole('button', { name: 'Manage' }).click();
  const row = page.locator('.row-card', { hasText: 'The Lighthouse Cat' });
  await row.getByRole('button', { name: 'Edit' }).click();
  // A new day starts on today's date.
  await row.getByRole('button', { name: 'Add a day' }).click();
  await row.getByLabel('Day 1: note').fill('An invented day to remember');
  await shot(page, 'special-day-1-manage');
  await row.getByRole('button', { name: 'Save' }).click();
  await expect(row.getByRole('button', { name: 'Edit' })).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();

  await page.getByRole('button', { name: 'Open The Lighthouse Cat' }).click();
  const reader = page.getByRole('dialog', { name: 'The Lighthouse Cat' });
  await expect(reader.locator('.occasion')).toContainText('An invented day to remember', { timeout: 10_000 });
  await expect(page.locator('.egg-note.shown')).toContainText('A special day');
  await page.waitForTimeout(1200);
  await shot(page, 'special-day-2-cover');
  // Opened, the note steps aside for the pages.
  await reader.getByRole('button', { name: /Open the book|Continue reading/ }).click();
  await expect(reader.locator('.occasion')).toHaveCount(0);
});

test('a reader without a Google account signs in with a link sent to their email', async ({ browser }, info) => {
  // An owner shared one book with them, as Manage does.
  const granted = await fetch(`${FIRESTORE}/v1/projects/${PROJECT}/databases/(default)/documents/access/${GRAN}`, {
    method: 'PATCH',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: { books: { arrayValue: { values: [{ stringValue: 'a-song-for-the-garden' }] } } } }),
  });
  expect(granted.ok).toBe(true);

  // They ask for a link on their tablet.
  const tabletContext = await browser.newContext(info.project.use);
  const tablet = await tabletContext.newPage();
  await tablet.goto('/');
  await tablet.getByRole('button', { name: 'No Google account? Get a sign-in link by email' }).click();
  await expect(tablet.getByLabel('Your email address')).toBeFocused();
  await tablet.getByLabel('Your email address').fill('Gran.NoGoogle@example.test');
  await tablet.getByRole('button', { name: 'Email me a link' }).click();
  await expect(tablet.locator('.sent-line')).toHaveText(`Sent. Open the link in the email to ${GRAN}; it works once.`);
  await shot(tablet, 'link-1-sent');
  const first = await emailedLink(GRAN);

  // Opened on another device, the link asks for the address again; only that address works.
  const phoneContext = await browser.newContext(info.project.use);
  const phone = await phoneContext.newPage();
  await phone.goto(first);
  const confirm = phone.getByLabel('Your email address');
  await expect(confirm).toBeFocused();
  await confirm.fill('someone.else@example.test');
  await phone.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(phone.getByRole('alert')).toHaveText("That isn't the address the link was sent to.");
  await shot(phone, 'link-2-confirm');
  // There is a way back to the welcome, and the link stays usable.
  await phone.getByRole('button', { name: 'Use Google, or ask for a new link' }).click();
  await expect(phone.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
  await expect(phone.getByLabel('Your email address')).toBeFocused();
  expect(new URL(phone.url()).search).toBe('');
  await phone.goto(first);
  await confirm.fill(GRAN);
  await phone.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(phone.getByRole('button', { name: 'Open A Song for the Garden' })).toBeVisible({ timeout: 10_000 });
  await expect(phone.getByRole('button', { name: 'Open The Lighthouse Cat' })).toHaveCount(0);
  expect(new URL(phone.url()).search).toBe('');
  // The page Worker serves them as it serves a Google sign-in: their book, and nothing else.
  const token = await phone.evaluate(() => window.__testIdToken!());
  const page0 = (id: string) => fetch(`http://127.0.0.1:8787/books/${id}/pages/0`, { headers: { Authorization: `Bearer ${token}` } });
  expect((await page0('a-song-for-the-garden')).status).toBe(200);
  expect((await page0('the-lighthouse-cat')).status).toBe(404);
  await phoneContext.close();

  // A used link does not work again.
  const laterContext = await browser.newContext(info.project.use);
  const later = await laterContext.newPage();
  await later.goto(first);
  await later.getByLabel('Your email address').fill(GRAN);
  await later.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(later.getByRole('alert')).toHaveText('That link has expired or was already used. You can ask for a new one.');
  await expect(later.getByLabel('Your email address')).toBeVisible();
  expect(new URL(later.url()).search).toBe('');
  await laterContext.close();

  // On the device that asked, the used link is refused, and the address kept for it goes too.
  await tablet.goto(first);
  await expect(tablet.getByRole('alert')).toHaveText('That link has expired or was already used. You can ask for a new one.');
  expect(await tablet.evaluate(() => Object.keys(localStorage).filter((k) => k.includes('link-email')))).toEqual([]);

  // There, a new link signs in with no more typing.
  await tablet.getByLabel('Your email address').fill(GRAN);
  await tablet.getByRole('button', { name: 'Email me a link' }).click();
  await expect(tablet.locator('.sent-line')).toContainText('Sent.');
  await tablet.goto(await emailedLink(GRAN));
  await expect(tablet.getByRole('button', { name: 'Open A Song for the Garden' })).toBeVisible({ timeout: 10_000 });
  expect(await tablet.evaluate(() => Object.keys(localStorage).filter((k) => k.includes('link-email')))).toEqual([]);
  await shot(tablet, 'link-3-shelf');
  await tabletContext.close();
});

test('an owner marks a book final; new pages make it a draft again', async ({ page }) => {
  await signIn(page, OWNER, 'Olive Owner');
  const title = 'A Song for the Garden';
  const row = page.locator('.row-card', { hasText: title }).first();
  const mark = async (status: string) => {
    await row.getByRole('button', { name: 'Edit' }).click();
    await row.getByLabel('Status').selectOption(status);
    await row.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(row.getByRole('button', { name: 'Edit' })).toBeVisible();
  };
  await page.getByRole('button', { name: 'Manage' }).click();
  await mark('final');
  await expect(row).toContainText(', final');
  await row.locator('input[type=file]').setInputFiles('test-results/books/garden.pdf');
  await expect(row).toContainText(', draft', { timeout: 30_000 });
  await row.getByRole('button', { name: 'Edit' }).click();
  await expect(row.getByLabel('Status')).toHaveValue('draft');
  await row.getByLabel('Status').scrollIntoViewIfNeeded();
  await shot(page, 'status-manage');
  await row.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  const book = page.getByRole('button', { name: `Open ${title}, draft` });
  await expect(book.locator('.mark')).toHaveText('Draft');
  await shot(page, 'status-shelf');
  // None takes the mark away.
  await page.getByRole('button', { name: 'Manage' }).click();
  await mark('');
  await expect(row).not.toContainText(', draft');
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByRole('button', { name: `Open ${title}`, exact: true })).toBeVisible();
  await expect(page.locator('.mark')).toHaveCount(0);
});

test('taking a comic off the shelf takes its id out of the storybook that names it', async ({ page }) => {
  await signIn(page, OWNER, 'Olive Owner');
  await expect(page.getByRole('button', { name: 'Manage' })).toBeVisible();
  const comic = { id: 'the-lighthouse-comic', title: 'The Lighthouse Comic', cloth: '#24306e', kind: 'Comic' };
  await seedLibrary(page, [comic], { firestore: FIRESTORE, project: PROJECT, pages: 'http://127.0.0.1:8787', firstOrder: 90 });
  const storybook = `${FIRESTORE}/v1/projects/${PROJECT}/databases/(default)/documents/books/the-lighthouse-cat`;
  const admin = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
  const named = await fetch(`${storybook}?updateMask.fieldPaths=alsoAs`, { method: 'PATCH', headers: admin, body: JSON.stringify({ fields: { alsoAs: { stringValue: comic.id } } }) });
  expect(named.ok).toBe(true);

  await page.reload();
  await page.getByRole('button', { name: 'Manage' }).click();
  const row = page.locator('.row-card', { hasText: comic.title });
  await row.getByRole('button', { name: 'Edit' }).click();
  page.once('dialog', (d) => void d.accept());
  await row.getByRole('button', { name: 'Remove from the shelf' }).click();
  await expect(row).toHaveCount(0);
  const { fields } = (await (await fetch(storybook, { headers: admin })).json()) as { fields: Record<string, unknown> };
  expect(fields).toHaveProperty('title');
  expect(fields).not.toHaveProperty('alsoAs');
});

test('box sets: a small library stands on a plain shelf; a large one in boxes, with a tray, favourites and ages', async ({ page }, info) => {
  test.setTimeout(180_000);
  // The phone project is a 412 px phone; the desktop one stands in for a 1024 px tablet here.
  const size = info.project.name === 'phone' ? 'phone' : 'tablet';
  if (size === 'tablet') await page.setViewportSize({ width: 1024, height: 1366 });
  const boxShot = async (name: string) => {
    mkdirSync(SHOTS, { recursive: true });
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SHOTS}/boxes-${size}-${name}.png`, fullPage: true, animations: 'disabled' });
  };
  const seed = { firestore: FIRESTORE, project: PROJECT, pages: 'http://127.0.0.1:8787' };

  await signIn(page, OWNER, 'Olive Owner');
  await expect(page.getByRole('button', { name: 'Open The Lighthouse Cat' })).toBeVisible();

  // An owner sets a book's kind and ages in Manage, and clears them again.
  const bookDoc = async (id: string) => ((await (await fetch(`${FIRESTORE}/v1/projects/${PROJECT}/databases/(default)/documents/books/${id}`, { headers: { Authorization: 'Bearer owner' } })).json()) as { fields: Record<string, unknown> }).fields;
  await page.getByRole('button', { name: 'Manage' }).click();
  const row = page.locator('.row-card', { hasText: 'A Song for the Garden' });
  await row.getByRole('button', { name: 'Edit' }).click();
  await row.getByLabel('Series', { exact: true }).fill('Garden Songs');
  await row.getByLabel('Number in the series').fill('2');
  await row.getByLabel('Kind').fill('Bedtime verse');
  await row.getByLabel('Ages').fill('0-3');
  await row.getByRole('button', { name: 'Save' }).click();
  await expect(row.getByRole('button', { name: 'Edit' })).toBeVisible();
  await expect.poll(async () => (await bookDoc('a-song-for-the-garden')).series).toEqual({ stringValue: 'Garden Songs' });
  expect(await bookDoc('a-song-for-the-garden')).toMatchObject({ seriesOrder: { integerValue: '2' }, kind: { stringValue: 'Bedtime verse' }, ages: { stringValue: '0-3' } });
  await row.getByRole('button', { name: 'Edit' }).click();
  await expect(row.getByLabel('Series', { exact: true })).toHaveValue('Garden Songs');
  for (const field of ['Series', 'Number in the series', 'Kind', 'Ages']) await row.getByLabel(field, { exact: true }).fill('');
  await row.getByRole('button', { name: 'Save' }).click();
  await expect(row.getByRole('button', { name: 'Edit' })).toBeVisible();
  await expect.poll(async () => Object.keys(await bookDoc('a-song-for-the-garden')).filter((k) => ['series', 'seriesOrder', 'kind', 'ages'].includes(k))).toEqual([]);
  await page.getByRole('button', { name: 'Close' }).click();

  // A small library: eight books on a plain shelf, a series between two bookends.
  const small = LIBRARY.filter((b) => b.small);
  await seedLibrary(page, small, { ...seed, firstOrder: 10 });
  await page.reload();
  await expect(page.getByRole('button', { name: 'Open Little Kettle Sings' })).toBeVisible();
  await expect(page.locator('.bookend')).toHaveCount(2);
  await expect(page.locator('.box')).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'For ages' })).toHaveCount(0);
  await boxShot('small');

  // A large library: boxes, and only the face-out book's cover is fetched on load.
  await seedLibrary(page, LIBRARY.filter((b) => !b.small), { ...seed, firstOrder: 20 });
  const covers = new Set<string>();
  page.on('request', (r) => {
    const m = /:8787\/books\/([^/]+)\/pages\/0\b/.exec(r.url());
    if (m) covers.add(m[1]!);
  });
  await page.reload();
  const moss = page.getByRole('button', { name: 'Moss the Badger, 6 books' });
  await expect(moss).toBeVisible();
  await expect(page.locator('.spine')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Little Kettle, 3 books' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Bedtime verse, 5 books' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'More books, 4 books' })).toBeVisible();
  await expect(page.locator('.shelf-count')).toHaveText('41 books in 10 boxes');
  // No favourites yet: no favourites box.
  await expect(page.locator('.box-favourites')).toHaveCount(0);
  await page.waitForTimeout(1500);
  const faceOut = (await page.locator('.faceout').getAttribute('data-book-cover'))!;
  expect([...covers]).toEqual([faceOut]);
  await boxShot('large');

  // Opening a box: its tray, in reading order and numbered; focus goes to the first cover.
  await moss.click();
  const tray = page.getByRole('region', { name: 'Moss the Badger' });
  await expect(tray).toBeVisible();
  await expect(moss).toHaveAttribute('aria-expanded', 'true');
  await expect(tray.locator('.tray-number')).toHaveText(['1', '2', '3', '4', '5', '6']);
  await expect(tray.getByRole('button', { name: /^Open / })).toHaveCount(6);
  await expect(tray.getByRole('button', { name: 'Open Moss the Badger, book 1' })).toBeFocused();
  const mossIds = LIBRARY.filter((b) => b.series === 'Moss the Badger').map((b) => b.id);
  await expect.poll(() => [...covers].filter((id) => mossIds.includes(id)).length).toBeGreaterThan(1);
  // Covers come only for the open box (and the face-out book).
  expect([...covers].every((id) => id === faceOut || mossIds.includes(id))).toBe(true);
  await page.waitForTimeout(600);
  await boxShot('open');

  // Escape puts the box back and gives it focus.
  await page.keyboard.press('Escape');
  await expect(tray).toHaveCount(0);
  await expect(moss).toBeFocused();
  await expect(moss).toHaveAttribute('aria-expanded', 'false');
  // Enter opens it again from the keyboard; the close button puts it back too.
  await page.keyboard.press('Enter');
  await expect(tray).toBeVisible();
  await tray.getByRole('button', { name: 'Put the box back' }).click();
  await expect(tray).toHaveCount(0);
  await expect(moss).toBeFocused();

  // A book from the tray lifts off and opens on its cover, where a heart makes it a favourite.
  await moss.click();
  await tray.getByRole('button', { name: 'Open Moss and the Muddy Lane, book 2' }).click();
  const reader = page.getByRole('dialog', { name: 'Moss and the Muddy Lane' });
  await expect(reader).toBeVisible({ timeout: 10_000 });
  await expect(reader.locator('.page-label')).toHaveText('Cover');
  const heart = reader.getByRole('button', { name: 'Favourite' });
  await expect(heart).toHaveAttribute('aria-pressed', 'false');
  await heart.click();
  await expect(heart).toHaveAttribute('aria-pressed', 'true');
  // The heart is not the cover: the book stays closed.
  await expect(reader.locator('.page-label')).toHaveText('Cover');
  await page.waitForTimeout(500);
  await shot(page, 'boxes-favourite');
  await reader.getByRole('button', { name: 'Back to the shelf' }).click();
  await expect(reader).toHaveCount(0, { timeout: 8000 });
  await expect(page.locator('.lift-layer')).toHaveCount(0, { timeout: 5000 });
  const favourites = page.getByRole('button', { name: 'Favourites, 1 book' });
  await expect(favourites).toBeVisible();
  await expect(page.locator('.faceout')).toHaveAttribute('data-book-cover', 'moss-and-the-muddy-lane');
  await expect(page.locator('.faceout .label')).toHaveText('reading now');
  // Per device: still there after a reload.
  await page.reload();
  await expect(favourites).toBeVisible();
  await boxShot('favourites');

  // The age chips filter the boxes.
  const ages = page.getByRole('group', { name: 'For ages' });
  await expect(ages.getByRole('button')).toHaveText(['All', '0-3', '2-5', '4-7']);
  await expect(ages.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
  await ages.getByRole('button', { name: '0-3' }).click();
  await expect(ages.getByRole('button', { name: '0-3' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Little Kettle, 3 books' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Counting, 4 books' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Moss the Badger/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^More books/ })).toHaveCount(0);
  // The favourite is for 4 to 7: its box empties and goes.
  await expect(page.locator('.box-favourites')).toHaveCount(0);
  await expect(page.locator('.shelf-count')).toHaveText('12 books in 3 boxes');
  await boxShot('ages');
  await ages.getByRole('button', { name: '4-7' }).click();
  await expect(page.getByRole('button', { name: 'Moss the Badger, 6 books' })).toBeVisible();
  await expect(favourites).toBeVisible();
  await ages.getByRole('button', { name: 'All' }).click();

  // Out of Favourites again: the box goes when it is empty.
  await favourites.click();
  await page.getByRole('region', { name: 'Favourites' }).getByRole('button', { name: 'Open Moss and the Muddy Lane' }).click();
  await expect(reader).toBeVisible({ timeout: 10_000 });
  await reader.getByRole('button', { name: 'Favourite' }).click();
  await expect(reader.getByRole('button', { name: 'Favourite' })).toHaveAttribute('aria-pressed', 'false');
  await reader.getByRole('button', { name: 'Back to the shelf' }).click();
  await expect(reader).toHaveCount(0, { timeout: 8000 });
  await expect(page.locator('.box-favourites')).toHaveCount(0);
});

test('the sample library: no sign-in, sample books only, nothing reaches the family library', async ({ page }, info) => {
  // A family book exists; the sample library must never show it or ask for it.
  const seeded = await fetch(`${FIRESTORE}/v1/projects/${PROJECT}/databases/(default)/documents/books/a-family-book`, {
    method: 'PATCH',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: { title: { stringValue: 'A Family Book' }, cloth: { stringValue: '#6b4f3a' }, order: { integerValue: '1' }, edition: { nullValue: null } } }),
  });
  expect(seeded.ok).toBe(true);
  const private_: string[] = [];
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (u.port === '8787' || u.port === '8080' || u.pathname.includes('/books/')) private_.push(r.url());
  });

  await page.goto('/');
  await page.getByRole('button', { name: 'Look around with sample books' }).click();
  await expect(page).toHaveURL(/\/sample$/);
  await expect(page.getByText('Every book here is made up')).toBeVisible();
  const snail = page.getByRole('button', { name: 'Open The Slowest Snail in the Whole Orchard' });
  await expect(snail).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open Otter Counts the Stars' })).toBeVisible();
  await expect(page.getByText('A Family Book')).toHaveCount(0);
  await shot(page, 'demo-1-shelf');

  // Reading, and the same page in another art edition.
  await snail.click();
  const reader = page.getByRole('dialog', { name: 'The Slowest Snail in the Whole Orchard' });
  await expect(reader.locator('.page-label')).toHaveText('Cover', { timeout: 10_000 });
  await reader.getByRole('button', { name: 'Open the book' }).click();
  const spread = info.project.name === 'desktop';
  await expect(reader.locator('.page-label')).toHaveText(spread ? 'Pages 1–2 of 8' : 'Page 1 of 8');
  await reader.getByRole('button', { name: 'Next page' }).click();
  const label = spread ? 'Pages 3–4 of 8' : 'Page 2 of 8';
  await expect(reader.locator('.page-label')).toHaveText(label);
  const art = reader.getByLabel('Art edition');
  await expect(art).toHaveValue(/^the-slowest-snail\/pencil\/[0-9a-f]{12}$/);
  const showing = reader.locator('.leaf:not(.turned) .face.front img').last();
  await expect(showing).toHaveAttribute('src', /:8788\/the-slowest-snail\/pencil\/p\d{3}\.webp\?v=[0-9a-f]{12}$/);
  await art.selectOption({ label: 'Paint edition' });
  await expect(reader.locator('.page-label')).toHaveText(label);
  await expect(reader.locator(`img[src*="/the-slowest-snail/paint/"]`).first()).toBeVisible();
  await page.waitForTimeout(1000);
  await shot(page, 'demo-2-other-edition');
  await reader.getByRole('button', { name: 'Back to the shelf' }).click();
  await expect(reader).toHaveCount(0, { timeout: 8000 });

  // Adding a book draws it in this tab only.
  mkdirSync('test-results/books', { recursive: true });
  writeFileSync(`test-results/books/${info.project.name}-visitor.pdf`, await makeBook('My Own Test Book', 2, [0.6, 0.42, 0.47]));
  await page.getByRole('button', { name: 'Manage' }).click();
  await expect(page.getByRole('button', { name: 'Connect Google Drive' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Add from Drive' })).toBeDisabled();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Add a book' }).click();
  await (await chooser).setFiles(`test-results/books/${info.project.name}-visitor.pdf`);
  await expect(page.locator('.toast[role="status"]')).toContainText('My Own Test Book is on this shelf', { timeout: 30_000 });
  await shot(page, 'demo-3-manage');
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Open My Own Test Book' }).click();
  await page.getByRole('dialog', { name: 'My Own Test Book' }).getByRole('button', { name: 'Open the book' }).click();
  await expect(page.getByRole('dialog').locator('img[src^="blob:"]').first()).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Back to the shelf' }).click();

  // Leaving returns to the sign-in; the sample library asked the family library for nothing.
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
  expect(private_).toEqual([]);
});
