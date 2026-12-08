import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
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
  await expect(cousin.getByRole('dialog').locator('.page-label')).toHaveText(spread ? 'Pages 5–6 of 6' : 'Page 3 of 6', { timeout: 10_000 });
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
