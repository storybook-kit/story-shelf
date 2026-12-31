import { beforeEach, describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { b64url, sha256 } from '../src/b64';
import type { Env, Fetch } from '../src/env';
import { forgetAccessTokens } from '../src/google';
import { forgetDecisions, handle, PUBLISH_MOVE_MAX } from '../src/index';
import { seal } from '../src/seal';

/** Moving the pages to another owner's Drive: two invented accounts, each with its own Drive. */

const SEAL_KEY = btoa('worker-test seal key, not a secret!!');
const ORIGIN = 'https://shelf.example.test';
const PUBLISH_KEY = 'invented-publish-key-for-tests';

class MemoryKV {
  data = new Map<string, string>();
  async get(k: string) {
    return this.data.get(k) ?? null;
  }
  async put(k: string, v: string) {
    this.data.set(k, v);
  }
  async delete(k: string) {
    this.data.delete(k);
  }
  async list({ prefix }: { prefix: string }) {
    return { keys: [...this.data.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) };
  }
}

interface File {
  name: string;
  parent?: string;
  body: Uint8Array;
  trashed: boolean;
}

const md5 = (b: Uint8Array) => createHash('md5').update(b).digest('hex');

/** Google for two accounts: each refresh token gives its own access token, which sees its own Drive only. */
function twoDrives() {
  const drives: Record<string, Map<string, File>> = { 'old-access': new Map(), 'new-access': new Map() };
  const calls: { url: string; method: string; drive: string }[] = [];
  let next = 0;
  let corrupt = false;
  const fetchImpl: Fetch = async (url, init) => {
    const auth = (new Headers(init?.headers).get('Authorization') ?? '').replace('Bearer ', '');
    const u = new URL(url);
    calls.push({ url, method: init?.method ?? 'GET', drive: auth });
    if (url.includes('/documents/meta/access')) return auth === 'tok-owner' ? Response.json({ fields: {} }) : new Response('{}', { status: 403 });
    if (u.pathname === '/token') {
      const body = new URLSearchParams(String(init?.body));
      if (body.get('grant_type') === 'authorization_code') {
        const who = body.get('code') === 'code-new' ? 'new' : body.get('code') === 'code-third' ? 'third' : 'old';
        const idToken = `x.${btoa(JSON.stringify({ email: `${who}@example.test` }))}.y`;
        return Response.json({ access_token: `${who}-access`, refresh_token: `${who}-refresh`, expires_in: 3600, scope: 'openid https://www.googleapis.com/auth/drive.file', id_token: idToken });
      }
      return Response.json({ access_token: body.get('refresh_token')!.replace('refresh', 'access'), expires_in: 3600 });
    }
    const drive = drives[auth];
    if (!drive) return new Response('{}', { status: 401 });
    if (u.pathname === '/drive/v3/files' && (init?.method ?? 'GET') === 'GET') {
      const q = u.searchParams.get('q') ?? '';
      if (q.includes("mimeType = 'application/vnd.google-apps.folder'")) return Response.json({ files: [] });
      const parent = /'([^']+)' in parents/.exec(q)?.[1];
      return Response.json({ files: [...drive.entries()].filter(([, f]) => f.parent === parent && !f.trashed).map(([id, f]) => ({ id, name: f.name, md5Checksum: md5(f.body) })) });
    }
    if (u.pathname === '/drive/v3/files' && init?.method === 'POST') return Response.json({ id: `folder${++next}` });
    if (u.pathname === '/upload/drive/v3/files') {
      const raw = new Uint8Array(await new Response(init!.body as Blob).arrayBuffer());
      const text = new TextDecoder('latin1').decode(raw);
      const name = /"name":"([^"]+)"/.exec(text)![1]!;
      const parent = /"parents":\["([^"]+)"\]/.exec(text)?.[1];
      const boundary = /^--(\S+)\r\n/.exec(text)![1]!;
      const start = text.indexOf('\r\n\r\n', text.indexOf('\r\n\r\n') + 4) + 4;
      const end = text.lastIndexOf(`\r\n--${boundary}--`);
      const body = raw.slice(start, end);
      if (corrupt) body[0] = (body[0]! + 1) % 256;
      const id = `moved${String(++next).padStart(8, '0')}`;
      drive.set(id, { name, parent, body, trashed: false });
      return Response.json({ id, md5Checksum: md5(body) });
    }
    const id = /^\/drive\/v3\/files\/([^/]+)$/.exec(u.pathname)?.[1];
    const f = id ? drive.get(id) : undefined;
    if (!f || (f.trashed && init?.method !== 'PATCH')) return new Response('{}', { status: 404 });
    if (init?.method === 'PATCH') {
      f.trashed = true;
      return Response.json({});
    }
    if (u.searchParams.get('alt') === 'media') return new Response(f.body, { headers: { 'Content-Type': 'image/webp' } });
    return Response.json({ name: f.name, md5Checksum: md5(f.body), trashed: f.trashed });
  };
  return {
    drives,
    calls,
    fetchImpl,
    corruptUploads: () => {
      corrupt = true;
    },
  };
}

async function setup() {
  const kv = new MemoryKV();
  const env: Env = {
    FIREBASE_PROJECT_ID: 'demo-test',
    GOOGLE_CLIENT_ID: 'client.apps.example',
    GOOGLE_CLIENT_SECRET: 'not-a-real-secret',
    SEAL_KEY,
    APP_ORIGINS: ORIGIN,
    STORE: kv as unknown as KVNamespace,
    PUBLISH_KEY_SHA256: await sha256(PUBLISH_KEY),
  };
  const g = twoDrives();
  await kv.put('drive', await seal(SEAL_KEY, 'drive', { refreshToken: 'old-refresh', account: 'old@example.test' }));
  await kv.put('folder:', 'oldRoot');
  await kv.put('folder:garden', 'oldGarden');
  // Pages published to the first Drive, and one file there that is no page.
  g.drives['old-access']!.set('oldPage000001', { name: 'p0123456789abcdef-000.webp', body: new Uint8Array([1, 2, 3]), trashed: false });
  g.drives['old-access']!.set('oldPage000002', { name: 'e1-001.png', body: new Uint8Array([4, 5]), trashed: false });
  g.drives['old-access']!.set('oldNotAPage01', { name: 'notes.txt', body: new Uint8Array([6]), trashed: false });
  return { env, kv, g };
}

const req = (path: string, token: string, init: RequestInit = {}) =>
  new Request(`https://pages.example.test${path}`, { ...init, headers: { Origin: ORIGIN, Authorization: `Bearer ${token}`, ...(init.headers as Record<string, string>) } });
const post = (path: string, body: unknown, token = PUBLISH_KEY) => req(path, token, { method: 'POST', body: JSON.stringify(body) });
const connect = (code: string) => post('/owner/drive', { code }, 'tok-owner');

beforeEach(() => {
  forgetAccessTokens();
  forgetDecisions();
});

describe('connecting another Drive', () => {
  test('keeps the grant it replaces and forgets the old folders', async () => {
    const { env, kv, g } = await setup();
    const res = await handle(connect('code-new'), env, g.fetchImpl);
    expect(await res.json()).toEqual({ connected: true, account: 'new@example.test', movingFrom: 'old@example.test' });
    expect(kv.data.get('drive:previous')).toStartWith('v1.');
    expect(kv.data.has('folder:')).toBe(false);
    expect(kv.data.has('folder:garden')).toBe(false);
    const status = await handle(req('/owner/drive', 'tok-owner'), env, g.fetchImpl);
    expect(await status.json()).toEqual({ connected: true, account: 'new@example.test', movingFrom: 'old@example.test' });
  });

  test('connecting the same account again keeps no previous grant', async () => {
    const { env, kv, g } = await setup();
    await handle(connect('code-old'), env, g.fetchImpl);
    expect(kv.data.has('drive:previous')).toBe(false);
    expect(kv.data.get('folder:garden')).toBe('oldGarden');
  });

  test('a third account is refused while a move is unfinished; going back is allowed', async () => {
    const { env, kv, g } = await setup();
    await handle(connect('code-new'), env, g.fetchImpl);
    const third = await handle(connect('code-third'), env, g.fetchImpl);
    expect(third.status).toBe(409);
    expect(await third.json()).toEqual({ error: 'drive-moving' });
    const back = await handle(connect('code-old'), env, g.fetchImpl);
    expect(await back.json()).toEqual({ connected: true, account: 'old@example.test', movingFrom: 'new@example.test' });
    expect(kv.data.has('drive:previous')).toBe(true);
  });
});

describe('pages during a move', () => {
  test('a page not yet moved is read from the Drive connected before', async () => {
    const { env, g } = await setup();
    await handle(connect('code-new'), env, g.fetchImpl);
    // The TV route serves a file id with no Firestore check, which keeps this test to Drive alone.
    const ticket = await seal(SEAL_KEY, 'tv-ticket', { files: ['oldPage000001'], until: Date.now() + 60_000 });
    const res = await handle(req('/tv/pages/0', ticket), env, g.fetchImpl);
    expect(res.status).toBe(200);
    expect([...new Uint8Array(await res.arrayBuffer())]).toEqual([1, 2, 3]);
    expect(g.calls.filter((c) => c.url.includes('alt=media')).map((c) => c.drive)).toEqual(['new-access', 'old-access']);
  });

  test('without a previous grant a missing page stays missing', async () => {
    const { env, g } = await setup();
    const ticket = await seal(SEAL_KEY, 'tv-ticket', { files: ['nowhere00001'], until: Date.now() + 60_000 });
    expect((await handle(req('/tv/pages/0', ticket), env, g.fetchImpl)).status).toBe(404);
  });
});

describe('the move routes', () => {
  test('move copies pages into the new Drive, checked by MD5, and answers new ids and SHA-256', async () => {
    const { env, kv, g } = await setup();
    await handle(connect('code-new'), env, g.fetchImpl);
    const res = await handle(post('/publish/move', { book: 'garden', files: ['oldPage000001', 'oldPage000002'] }), env, g.fetchImpl);
    expect(res.status).toBe(200);
    const { moved } = (await res.json()) as { moved: { from: string; id: string; md5: string; sha256: string }[] };
    expect(moved.map((m) => m.from)).toEqual(['oldPage000001', 'oldPage000002']);
    const fresh = g.drives['new-access']!;
    expect(moved.map((m) => fresh.get(m.id)?.name)).toEqual(['p0123456789abcdef-000.webp', 'e1-001.png']);
    expect(moved[0]!.md5).toBe(md5(new Uint8Array([1, 2, 3])));
    expect(moved[0]!.sha256).toBe(b64url(await crypto.subtle.digest('SHA-256', new Uint8Array([1, 2, 3]))));
    expect(kv.data.get('folder:garden')).toBeTruthy();
    // The originals stay where they were.
    expect(g.drives['old-access']!.get('oldPage000001')!.trashed).toBe(false);

    // A file the connected Drive already holds is answered as it is: a repeated run copies nothing.
    const again = await handle(post('/publish/move', { book: 'garden', files: [moved[0]!.id] }), env, g.fetchImpl);
    expect(((await again.json()) as { moved: unknown[] }).moved).toEqual([{ from: moved[0]!.id, id: moved[0]!.id, md5: moved[0]!.md5 }]);
    expect(fresh.size).toBe(2);
  });

  test('a copy whose answer was lost is found in the book folder, not made again', async () => {
    const { env, g } = await setup();
    await handle(connect('code-new'), env, g.fetchImpl);
    const first = (await (await handle(post('/publish/move', { book: 'garden', files: ['oldPage000001'] }), env, g.fetchImpl)).json()) as { moved: { id: string; md5: string }[] };
    // The script never saw that answer, and asks for the original again.
    const again = (await (await handle(post('/publish/move', { book: 'garden', files: ['oldPage000001'] }), env, g.fetchImpl)).json()) as { moved: unknown[] };
    expect(again.moved).toEqual([{ from: 'oldPage000001', id: first.moved[0]!.id, md5: first.moved[0]!.md5 }]);
    expect(g.drives['new-access']!.size).toBe(1);
  });

  test('check reads the connected Drive alone', async () => {
    const { env, g } = await setup();
    await handle(connect('code-new'), env, g.fetchImpl);
    const { moved } = (await (await handle(post('/publish/move', { book: 'garden', files: ['oldPage000001'] }), env, g.fetchImpl)).json()) as { moved: { id: string; sha256: string }[] };
    const res = await handle(post('/publish/check', { files: [moved[0]!.id, 'oldPage000002'] }), env, g.fetchImpl);
    expect(await res.json()).toEqual({
      checked: [
        { id: moved[0]!.id, sha256: moved[0]!.sha256, bytes: 3 },
        { id: 'oldPage000002', sha256: null, bytes: 0 },
      ],
    });
  });

  test('a copy that does not match goes to the bin and the move fails', async () => {
    const { env, g } = await setup();
    await handle(connect('code-new'), env, g.fetchImpl);
    g.corruptUploads();
    const res = await handle(post('/publish/move', { book: 'garden', files: ['oldPage000001'] }), env, g.fetchImpl);
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: 'move-mismatch' });
    expect([...g.drives['new-access']!.values()].every((f) => f.trashed)).toBe(true);
  });

  test('only page files are moved, only during a move, and only with the publish key', async () => {
    const { env, g } = await setup();
    expect((await handle(post('/publish/move', { book: 'garden', files: ['oldPage000001'] }), env, g.fetchImpl)).status).toBe(409);
    await handle(connect('code-new'), env, g.fetchImpl);
    expect((await handle(post('/publish/move', { book: 'garden', files: ['oldNotAPage01'] }), env, g.fetchImpl)).status).toBe(403);
    expect((await handle(post('/publish/move', { book: 'garden', files: ['oldPage000001'] }, 'tok-owner'), env, g.fetchImpl)).status).toBe(403);
    expect((await handle(post('/publish/check', { files: ['oldPage000001'] }, 'not-the-key'), env, g.fetchImpl)).status).toBe(403);
    expect((await handle(post('/publish/move', { book: 'Not A Book', files: ['oldPage000001'] }), env, g.fetchImpl)).status).toBe(400);
    const many = Array.from({ length: PUBLISH_MOVE_MAX + 1 }, (_, i) => `oldPage${String(i).padStart(6, '0')}`);
    expect((await handle(post('/publish/move', { book: 'garden', files: many }), env, g.fetchImpl)).status).toBe(400);
    expect(g.drives['new-access']!.size).toBe(0);
  });

  test('after done, a book that still names an original opens its copy', async () => {
    const { env, g } = await setup();
    await handle(connect('code-new'), env, g.fetchImpl);
    const { moved } = (await (await handle(post('/publish/move', { book: 'garden', files: ['oldPage000001'] }), env, g.fetchImpl)).json()) as { moved: { id: string }[] };
    const done = await handle(post('/publish/move/done', { moved: { oldPage000001: moved[0]!.id } }), env, g.fetchImpl);
    expect(await done.json()).toEqual({ done: true, followed: 1, from: 'old@example.test' });
    // A Manage tab loaded before the move saved the book back with the original id.
    const ticket = await seal(SEAL_KEY, 'tv-ticket', { files: ['oldPage000001'], until: Date.now() + 60_000 });
    const before = g.calls.length;
    const res = await handle(req('/tv/pages/0', ticket), env, g.fetchImpl);
    expect(res.status).toBe(200);
    expect([...new Uint8Array(await res.arrayBuffer())]).toEqual([1, 2, 3]);
    // Read from the new Drive only: first the original id (not there), then its copy.
    expect(g.calls.slice(before).filter((c) => c.url.includes('alt=media')).map((c) => [c.drive, c.url.includes(moved[0]!.id)])).toEqual([
      ['new-access', false],
      ['new-access', true],
    ]);
    // A map that is not ids is refused.
    expect((await handle(post('/publish/move/done', { moved: { 'a b': 'x' } }), env, g.fetchImpl)).status).toBe(400);
    expect((await handle(post('/publish/move/done', { moved: ['oldPage000001'] }), env, g.fetchImpl)).status).toBe(400);
  });

  test('done forgets the previous grant; its pages are then no longer read', async () => {
    const { env, kv, g } = await setup();
    await handle(connect('code-new'), env, g.fetchImpl);
    // A bare call is refused and changes nothing.
    expect((await handle(post('/publish/move/done', {}), env, g.fetchImpl)).status).toBe(400);
    expect(kv.data.has('drive:previous')).toBe(true);
    const res = await handle(post('/publish/move/done', { moved: {} }), env, g.fetchImpl);
    expect(await res.json()).toEqual({ done: true, followed: 0, from: 'old@example.test' });
    expect(kv.data.has('drive:previous')).toBe(false);
    const ticket = await seal(SEAL_KEY, 'tv-ticket', { files: ['oldPage000001'], until: Date.now() + 60_000 });
    expect((await handle(req('/tv/pages/0', ticket), env, g.fetchImpl)).status).toBe(404);
    expect((await handle(post('/publish/move/done', { moved: {} }, 'tok-owner'), env, g.fetchImpl)).status).toBe(403);
  });

  test('a second move leads an original of the first to the newest copy', async () => {
    const { env, kv, g } = await setup();
    await kv.put('drive:moved', JSON.stringify({ firstOrig0001: 'secondCopy001', other0000001: 'keptCopy00001' }));
    await handle(connect('code-new'), env, g.fetchImpl);
    const res = await handle(post('/publish/move/done', { moved: { secondCopy001: 'thirdCopy0001' } }), env, g.fetchImpl);
    expect(await res.json()).toEqual({ done: true, followed: 3, from: 'old@example.test' });
    expect(JSON.parse(kv.data.get('drive:moved')!)).toEqual({ firstOrig0001: 'thirdCopy0001', other0000001: 'keptCopy00001', secondCopy001: 'thirdCopy0001' });
  });
});
