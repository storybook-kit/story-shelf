import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, deleteField, doc, getDoc, getDocs, setDoc, setLogLevel, updateDoc } from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import type { Env, Fetch } from '../worker/src/env';
import { forgetDecisions, handle } from '../worker/src/index';
import { seal } from '../worker/src/seal';

// Invented people and books. Run through `bun run test:rules` (starts the emulators).
const PROJECT = 'demo-storybooks';
const OWNER = 'owner.one@example.test';
const OWNER2 = 'owner.two@example.test';
const COUSIN = 'cousin@example.test';
const STRANGER = 'stranger@example.test';

let env: RulesTestEnvironment;

const as = (email: string, verified = true) => env.authenticatedContext(email, { email, email_verified: verified }).firestore();

beforeAll(async () => {
  // Refusals are the point of most tests here; keep the SDK from logging each one.
  setLogLevel('silent');
  env = await initializeTestEnvironment({ projectId: PROJECT, firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } });
});
afterAll(async () => {
  await env.cleanup();
});
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'meta/access'), { owners: [OWNER, OWNER2] });
    await setDoc(doc(db, 'books/garden'), { title: 'The Garden', cloth: '#5f7a6e', order: 1, edition: { version: 'e1', files: ['fileGardenCover01'] } });
    await setDoc(doc(db, 'books/harbour'), { title: 'The Harbour', cloth: '#9a6b78', order: 2, edition: null });
    await setDoc(doc(db, `access/${COUSIN}`), { name: 'Cousin', books: ['harbour'] });
  });
});

describe('books', () => {
  test('owners read and list every book', async () => {
    await assertSucceeds(getDoc(doc(as(OWNER), 'books/garden')));
    await assertSucceeds(getDocs(collection(as(OWNER2), 'books')));
  });

  test('an owner email in another case still counts', async () => {
    await assertSucceeds(getDoc(doc(as('Owner.One@Example.test'), 'books/garden')));
  });

  test('an invited reader reads only the books granted to them', async () => {
    await assertSucceeds(getDoc(doc(as(COUSIN), 'books/harbour')));
    await assertFails(getDoc(doc(as(COUSIN), 'books/garden')));
  });

  test('readers cannot list the shelf', async () => {
    await assertFails(getDocs(collection(as(COUSIN), 'books')));
  });

  test('strangers, unverified emails and signed-out visitors read nothing', async () => {
    await assertFails(getDoc(doc(as(STRANGER), 'books/harbour')));
    await assertFails(getDoc(doc(as(COUSIN, false), 'books/harbour')));
    await assertFails(getDoc(doc(as(OWNER, false), 'books/garden')));
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'books/harbour')));
  });

  test('a signed-out visitor, such as one in the sample library, can neither list nor read anything', async () => {
    const anon = env.unauthenticatedContext().firestore();
    await assertFails(getDocs(collection(anon, 'books')));
    await assertFails(getDoc(doc(anon, 'books/garden')));
    await assertFails(getDocs(collection(anon, 'access')));
    await assertFails(getDoc(doc(anon, `access/${COUSIN}`)));
    await assertFails(getDoc(doc(anon, 'meta/access')));
  });

  test('only owners write books, with the known fields', async () => {
    await assertSucceeds(setDoc(doc(as(OWNER), 'books/lighthouse'), { title: 'The Lighthouse', cloth: '#56708f', order: 3, edition: null }));
    await assertFails(setDoc(doc(as(COUSIN), 'books/harbour'), { title: 'Mine now', cloth: '#000000', order: 1, edition: null }));
    await assertFails(setDoc(doc(as(OWNER), 'books/lighthouse'), { title: 'x', cloth: 'red', order: 3, edition: null }));
    await assertFails(setDoc(doc(as(OWNER), 'books/lighthouse'), { title: 'x', cloth: '#56708f', order: 3, edition: null, public: true }));
    await assertFails(setDoc(doc(as(OWNER), 'books/Bad Id'), { title: 'x', cloth: '#56708f', order: 3, edition: null }));
    await assertFails(deleteDoc(doc(as(COUSIN), 'books/harbour')));
  });

  test('art editions: owners write at most eight; the book’s readers read them', async () => {
    const art = (n: number) => ({ id: `art${n}`, label: `Art ${n}`, version: `v${n}`, files: [`fileArt${n}Cover`] });
    const harbour = (e: unknown) => setDoc(doc(as(OWNER), 'books/harbour'), { title: 'The Harbour', cloth: '#9a6b78', order: 2, edition: art(1), editions: e });
    const eight = [1, 2, 3, 4, 5, 6, 7, 8].map(art);
    await assertSucceeds(harbour(eight));
    await assertFails(harbour([...eight, art(9)]));
    await assertFails(harbour('every style'));
    await assertFails(setDoc(doc(as(COUSIN), 'books/harbour'), { title: 'The Harbour', cloth: '#9a6b78', order: 2, edition: art(1), editions: [art(1)] }));
    await assertSucceeds(harbour([art(1), art(2)]));
    const read = await assertSucceeds(getDoc(doc(as(COUSIN), 'books/harbour')));
    expect(read.data()?.editions).toHaveLength(2);
    await assertFails(getDoc(doc(as(STRANGER), 'books/harbour')));
  });

  test('special days: owners write at most six; the book’s readers, and only they, read them', async () => {
    const day = (n: number) => ({ on: `01-${String(n).padStart(2, '0')}`, note: 'An invented day' });
    const days = [1, 2, 3, 4, 5, 6].map(day);
    const harbour = (d: unknown) => setDoc(doc(as(OWNER), 'books/harbour'), { title: 'The Harbour', cloth: '#9a6b78', order: 2, edition: null, days: d });
    await assertSucceeds(harbour(days));
    await assertFails(harbour([...days, day(7)]));
    await assertFails(harbour('every day'));
    // Each day is checked, wherever it is in the list: its date, its note, and nothing else in it.
    for (const bad of [{ on: '13-01', note: 'x' }, { on: '1-5', note: 'x' }, { on: '02-30x', note: 'x' }, { on: '03-04', note: '' }, { on: '03-04', note: 'x'.repeat(81) }, { on: '03-04', note: 'x', extra: 1 }, 'a string'])
      for (const at of [0, 5]) await assertFails(harbour(days.map((d, i) => (i === at ? bad : d))));
    // Eighty characters, counted as characters, not bytes.
    await assertSucceeds(harbour([{ on: '02-29', note: 'é'.repeat(80) }]));
    await assertSucceeds(harbour(days));
    await assertFails(setDoc(doc(as(COUSIN), 'books/harbour'), { title: 'The Harbour', cloth: '#9a6b78', order: 2, edition: null, days }));
    const read = await assertSucceeds(getDoc(doc(as(COUSIN), 'books/harbour')));
    expect(read.data()?.days).toHaveLength(6);
    await assertFails(getDoc(doc(as(STRANGER), 'books/harbour')));
  });

  test('series, number in the series, kind, ages, the other telling and the status: owners set them within their limits; the book’s readers read them', async () => {
    const base = { title: 'The Harbour', cloth: '#9a6b78', order: 2, edition: null };
    const harbour = (extra: Record<string, unknown>) => setDoc(doc(as(OWNER), 'books/harbour'), { ...base, ...extra });
    const good = { series: 'Harbour Tales', seriesOrder: 2, kind: 'Bedtime verse', ages: '4-7', alsoAs: 'harbour-comic', status: 'draft', seriesShort: 'Harbour', volume: { number: 2, name: 'Low Tide', colour: '#3d7f6a' }, boxArt: { page: 7, view: [0, 0.25, 1, 0.5] } };
    await assertSucceeds(harbour(good));
    await assertSucceeds(harbour({ series: 's'.repeat(60), seriesOrder: 1.5, kind: 'k'.repeat(40), ages: 'a'.repeat(10) }));
    // Each is optional: a book with none of them, or only some, is fine.
    await assertSucceeds(harbour({}));
    await assertSucceeds(harbour({ kind: 'Counting' }));
    await assertSucceeds(harbour({ status: 'final' }));
    for (const bad of [
      { series: '' },
      { series: 's'.repeat(61) },
      { series: 3 },
      { seriesOrder: '2' },
      { seriesOrder: null },
      { kind: '' },
      { kind: 'k'.repeat(41) },
      { kind: ['Counting'] },
      { ages: '' },
      { ages: 'a'.repeat(11) },
      { ages: 4 },
      { alsoAs: '' },
      { alsoAs: 'The Comic' },
      { alsoAs: 'a'.repeat(41) },
      { alsoAs: ['harbour-comic'] },
      { alsoAs: 'harbour' },
      { status: 'Draft' },
      { seriesShort: 's'.repeat(25) },
      { seriesShort: '' },
      { volume: 2 },
      { volume: { number: 2, name: 'Low Tide' } },
      { volume: { number: '2', name: 'Low Tide', colour: '#3d7f6a' } },
      { volume: { number: 2, name: '', colour: '#3d7f6a' } },
      { volume: { number: 2, name: 'n'.repeat(41), colour: '#3d7f6a' } },
      { volume: { number: 2, name: 'Low Tide', colour: 'teal' } },
      { volume: { number: 2, name: 'Low Tide', colour: '#3d7f6a', more: 1 } },
      { boxArt: 'p007.webp' },
      { boxArt: { page: 7 } },
      { boxArt: { page: 1.5, view: [0, 0, 1, 1] } },
      { boxArt: { page: -1, view: [0, 0, 1, 1] } },
      { boxArt: { page: 7, view: [0, 0, 1] } },
      { boxArt: { page: 7, view: [0, 0, 1, '1'] } },
      { boxArt: { page: 7, view: [-0.1, 0, 1, 1] } },
      { boxArt: { page: 7, view: [0, 0, 0, 1] } },
      { boxArt: { page: 7, view: [0.5, 0, 0.6, 1] } },
      { boxArt: { page: 7, view: [0, 0.5, 1, 0.6] } },
      { boxArt: { page: 7, view: [0, 0, 1, 1], url: 'x' } },
      { status: '' },
      { status: true },
      { shelf: 'top' },
    ])
      await assertFails(harbour({ ...good, ...bad }));
    // Only owners write them.
    await assertFails(setDoc(doc(as(COUSIN), 'books/harbour'), { ...base, ...good }));
    await assertFails(updateDoc(doc(as(COUSIN), 'books/harbour'), { series: 'Mine' }));
    await assertFails(updateDoc(doc(as(COUSIN), 'books/harbour'), { status: 'final' }));
    await assertSucceeds(harbour(good));
    const read = await assertSucceeds(getDoc(doc(as(COUSIN), 'books/harbour')));
    expect(read.data()).toMatchObject(good);
    // Taking the other telling off the shelf takes its id out of this book.
    await assertFails(updateDoc(doc(as(COUSIN), 'books/harbour'), { alsoAs: deleteField() }));
    await assertSucceeds(updateDoc(doc(as(OWNER), 'books/harbour'), { alsoAs: deleteField() }));
    await assertFails(getDoc(doc(as(STRANGER), 'books/harbour')));
  });
});

describe('access', () => {
  test('a person reads their own grant; owners read and list all', async () => {
    await assertSucceeds(getDoc(doc(as(COUSIN), `access/${COUSIN}`)));
    await assertSucceeds(getDocs(collection(as(OWNER), 'access')));
    await assertFails(getDocs(collection(as(COUSIN), 'access')));
    await assertFails(getDoc(doc(as(STRANGER), `access/${COUSIN}`)));
  });

  test('readers cannot grant themselves a book', async () => {
    await assertFails(updateDoc(doc(as(COUSIN), `access/${COUSIN}`), { books: ['harbour', 'garden'] }));
    await assertFails(setDoc(doc(as(STRANGER), `access/${STRANGER}`), { books: ['garden'] }));
  });

  test('owners grant books, to lowercase addresses only', async () => {
    await assertSucceeds(setDoc(doc(as(OWNER), `access/${STRANGER}`), { books: ['garden'], name: 'Friend' }));
    await assertFails(setDoc(doc(as(OWNER), 'access/Mixed@Example.test'), { books: ['garden'] }));
    await assertFails(setDoc(doc(as(OWNER), `access/${STRANGER}`), { books: ['garden'], owner: true }));
  });

  test('meta/access: owners only, and an owner cannot remove themself', async () => {
    await assertFails(getDoc(doc(as(COUSIN), 'meta/access')));
    await assertSucceeds(getDoc(doc(as(OWNER), 'meta/access')));
    await assertSucceeds(updateDoc(doc(as(OWNER), 'meta/access'), { owners: [OWNER] }));
    await assertFails(updateDoc(doc(as(OWNER), 'meta/access'), { owners: [OWNER2] }));
    await assertFails(updateDoc(doc(as(COUSIN), 'meta/access'), { owners: [COUSIN] }));
    await assertFails(deleteDoc(doc(as(OWNER), 'meta/access')));
  });
});

/** An unsigned ID token: the emulator accepts these, production Firestore does not. */
function emulatorToken(email: string): string {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  return `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ iss: `https://securetoken.google.com/${PROJECT}`, aud: PROJECT, sub: email, user_id: email, email, email_verified: true, iat: now, exp: now + 3600, auth_time: now, firebase: { sign_in_provider: 'google.com' } })}.`;
}

describe('the page Worker under these rules', () => {
  const kv = new Map<string, string>();
  const workerEnv = (): Env => ({
    FIREBASE_PROJECT_ID: PROJECT,
    GOOGLE_CLIENT_ID: 'client.apps.example',
    GOOGLE_CLIENT_SECRET: 'not-a-real-secret',
    SEAL_KEY: btoa('rules-test seal key, not a secret!!'),
    APP_ORIGINS: '',
    FIRESTORE_URL: 'http://127.0.0.1:8080',
    STORE: { get: async (k: string) => kv.get(k) ?? null, put: async (k: string, v: string) => void kv.set(k, v) } as unknown as KVNamespace,
  });
  // Firestore is the real emulator; Google (token, Drive) is stood in for.
  const fetchImpl: Fetch = async (url, init) => {
    const u = new URL(url);
    if (u.origin === 'http://127.0.0.1:8080') return fetch(url, init);
    if (u.hostname === 'oauth2.googleapis.com') return Response.json({ access_token: 'drive-access', expires_in: 3600 });
    if (u.hostname === 'www.googleapis.com' && u.searchParams.get('alt') === 'media') return new Response('page', { headers: { 'Content-Type': 'image/webp' } });
    return new Response('unexpected', { status: 500 });
  };

  beforeEach(async () => {
    forgetDecisions();
    kv.set('drive', await seal(workerEnv().SEAL_KEY, 'drive', { refreshToken: 'r', account: OWNER }));
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'books/harbour'), {
        title: 'The Harbour',
        cloth: '#9a6b78',
        order: 2,
        edition: { version: 'e1', files: ['fileHarbourCover1'] },
        editions: [{ id: 'chalk', label: 'Chalk', version: 'c1', files: ['fileHarbourChalk1'] }],
      });
    });
  });

  const page = (book: string, email: string, art = '') =>
    handle(new Request(`https://pages.example.test/books/${book}/pages/0${art ? `?e=${art}` : ''}`, { headers: { Authorization: `Bearer ${emulatorToken(email)}` } }), workerEnv(), fetchImpl);

  test('serves a granted book to its reader', async () => {
    const res = await page('harbour', COUSIN);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('page');
  });

  test('refuses a book the reader was not given', async () => {
    expect((await page('garden', COUSIN)).status).toBe(404);
    expect((await page('harbour', STRANGER)).status).toBe(404);
  });

  test('serves a granted book’s art edition to its reader, and to no one else', async () => {
    expect((await page('harbour', COUSIN, 'chalk')).status).toBe(200);
    expect((await page('harbour', STRANGER, 'chalk')).status).toBe(404);
    expect((await page('harbour', COUSIN, 'nope')).status).toBe(404);
  });

  test('owners get every book', async () => {
    expect((await page('garden', OWNER)).status).toBe(200);
  });
});
