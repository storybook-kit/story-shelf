import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { makeBook } from './make-book';

// The sample library: invented books from demo/ (scripts/dev-samples.ts here), open to anyone without signing in.
const FIRESTORE = `http://${process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080'}`;
const PROJECT = 'demo-storybooks';
const SHOTS = 'test-results/shots';

async function shot(page: Page, name: string) {
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/${test.info().project.name}-demo-${name}.png` });
}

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
  const kettle = page.getByRole('button', { name: 'Open The Moon Kettle' });
  await expect(kettle).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open A Hedgehog Goes Sailing' })).toBeVisible();
  await expect(page.getByText('A Family Book')).toHaveCount(0);
  await shot(page, '1-shelf');

  // Reading, and the same page in another art edition.
  await kettle.click();
  const reader = page.getByRole('dialog', { name: 'The Moon Kettle' });
  await expect(reader.locator('.page-label')).toHaveText('Cover', { timeout: 10_000 });
  await reader.getByRole('button', { name: 'Open the book' }).click();
  const spread = info.project.name === 'desktop';
  await expect(reader.locator('.page-label')).toHaveText(spread ? 'Pages 1–2 of 12' : 'Page 1 of 12');
  await reader.getByRole('button', { name: 'Next page' }).click();
  const label = spread ? 'Pages 3–4 of 12' : 'Page 2 of 12';
  await expect(reader.locator('.page-label')).toHaveText(label);
  const art = reader.getByLabel('Art edition');
  await expect(art).toHaveValue(/^the-moon-kettle\/amber\/[0-9a-f]{12}$/);
  const showing = reader.locator('.leaf:not(.turned) .face.front img').last();
  await expect(showing).toHaveAttribute('src', /:8788\/the-moon-kettle\/amber\/p\d{3}\.webp\?v=[0-9a-f]{12}$/);
  await art.selectOption({ label: 'Blue wash' });
  await expect(reader.locator('.page-label')).toHaveText(label);
  await expect(reader.locator(`img[src*="/the-moon-kettle/blue/"]`).first()).toBeVisible();
  await page.waitForTimeout(1000);
  await shot(page, '2-other-edition');
  await reader.getByRole('button', { name: 'Back to the shelf' }).click();
  await expect(reader).toHaveCount(0, { timeout: 8000 });

  // Adding a book draws it in this tab only.
  mkdirSync('test-results/books', { recursive: true });
  writeFileSync('test-results/books/visitor.pdf', await makeBook('My Own Test Book', 2, [0.6, 0.42, 0.47]));
  await page.getByRole('button', { name: 'Manage' }).click();
  await expect(page.getByRole('button', { name: 'Connect Google Drive' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Add from Drive' })).toBeDisabled();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Add a book' }).click();
  await (await chooser).setFiles('test-results/books/visitor.pdf');
  await expect(page.getByRole('status')).toContainText('My Own Test Book is on this shelf', { timeout: 30_000 });
  await shot(page, '3-manage');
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
