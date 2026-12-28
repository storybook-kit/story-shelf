import { beforeEach, describe, expect, test } from 'bun:test';
import type { Env, Fetch } from '../src/env';
import { forgetAccessTokens } from '../src/google';
import { forgetDecisions, handle, TICKET_MS } from '../src/index';
import { seal } from '../src/seal';
import { sha256 } from '../src/b64';

const SEAL_KEY = btoa('worker-test seal key, not a secret!!');
const ORIGIN = 'https://shelf.example.test';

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

const PUBLISH_KEY = 'invented-publish-key-for-tests';

function makeEnv(kv = new MemoryKV()): Env {
  return {
    FIREBASE_PROJECT_ID: 'demo-test',
    GOOGLE_CLIENT_ID: 'client.apps.example',
    GOOGLE_CLIENT_SECRET: 'not-a-real-secret',
    SEAL_KEY,
    APP_ORIGINS: `${ORIGIN} http://localhost:4180`,
    STORE: kv as unknown as KVNamespace,
    PUBLISH_KEY_SHA256: '',
  };
}

/** Invented data: who may read what, as the rules would answer it. */
const TOKENS: Record<string, { owner: boolean; books: string[] }> = {
  'tok-owner': { owner: true, books: ['garden', 'harbour'] },
  'tok-reader': { owner: false, books: ['harbour'] },
  'tok-stranger': { owner: false, books: [] },
};
const BOOKS: Record<string, { files: string[]; art?: Record<string, string[]> }> = {
  garden: { files: ['fileGardenCover01', 'fileGardenPage02'], art: { chalk: ['fileGardenChalk01'] } },
  harbour: { files: ['fileHarbourCover1', 'fileHarbourPage02'] },
};

interface Call {
  url: string;
  init?: RequestInit;
}

function fakeGoogle() {
  const calls: Call[] = [];
  const fetchImpl: Fetch = async (url, init) => {
    calls.push({ url, init });
    const auth = new Headers(init?.headers).get('Authorization') ?? '';
    const doc = /documents\/(.+)$/.exec(url)?.[1];
    if (doc) {
      const who = TOKENS[auth.replace('Bearer ', '')];
      if (!who) return new Response('{}', { status: 401 });
      if (doc === 'meta/access') return who.owner ? Response.json({ fields: { owners: { arrayValue: { values: [] } } } }) : new Response('{}', { status: 403 });
      const book = doc.replace('books/', '');
      if (!who.owner && !who.books.includes(book)) return new Response('{}', { status: 403 });
      const b = BOOKS[book];
      if (!b) return new Response('{}', { status: 404 });
      return Response.json({
        fields: {
          title: { stringValue: book },
          edition: { mapValue: { fields: { version: { stringValue: 'e1' }, files: { arrayValue: { values: b.files.map((f) => ({ stringValue: f })) } } } } },
          ...(b.art
            ? {
                editions: {
                  arrayValue: {
                    values: Object.entries(b.art).map(([id, files]) => ({
                      mapValue: { fields: { id: { stringValue: id }, version: { stringValue: `v-${id}` }, files: { arrayValue: { values: files.map((f) => ({ stringValue: f })) } } } },
                    })),
                  },
                },
              }
            : {}),
        },
      });
    }
    const u = new URL(url);
    if (u.hostname === 'oauth2.googleapis.com' && u.pathname === '/token') {
      const body = new URLSearchParams(String(init?.body));
      if (body.get('grant_type') === 'authorization_code') {
        const idToken = `x.${btoa(JSON.stringify({ email: 'Owner@Example.test' }))}.y`;
        return Response.json({ access_token: 'drive-access', refresh_token: 'drive-refresh', expires_in: 3600, scope: 'openid https://www.googleapis.com/auth/drive.file', id_token: idToken });
      }
      return Response.json({ access_token: 'drive-access', expires_in: 3600 });
    }
    if (url.includes('/drive/v3/files/') && url.endsWith('alt=media')) {
      if (auth !== 'Bearer drive-access') return new Response('', { status: 401 });
      return new Response(new Uint8Array([1, 2, 3]), { headers: { 'Content-Type': 'image/webp' } });
    }
    if (url.includes('/drive/v3/files?q=')) return Response.json({ files: [] });
    if (url.includes('/drive/v3/files?fields=id')) return Response.json({ id: `folder${calls.length}` });
    if (url.includes('/upload/drive/v3/files')) return Response.json({ id: 'newPageFile0001' });
    if (/\/drive\/v3\/files\/[^?]+$/.test(url) && init?.method === 'PATCH') return Response.json({});
    if (url.includes('fileGone') && url.endsWith('fields=name')) return new Response('{}', { status: 404 });
    if (url.includes('/drive/v3/files/') && url.endsWith('fields=name')) return Response.json({ name: url.includes('filePublished') ? 'p0123456789abcdef-000.webp' : 'e1-000.webp' });
    return new Response('unexpected', { status: 500 });
  };
  return { calls, fetchImpl };
}

async function connected(env: Env) {
  await env.STORE.put('drive', await seal(SEAL_KEY, 'drive', { refreshToken: 'drive-refresh', account: 'owner@example.test' }));
}

const req = (path: string, token?: string, init: RequestInit = {}) =>
  new Request(`https://pages.example.test${path}`, { ...init, headers: { Origin: ORIGIN, ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(init.headers as Record<string, string>) } });

beforeEach(() => {
  forgetDecisions();
  forgetAccessTokens();
});

describe('pages', () => {
  test('a reader gets a page of a book granted to them', async () => {
    const env = makeEnv();
    await connected(env);
    const g = fakeGoogle();
    const res = await handle(req('/books/harbour/pages/1', 'tok-reader'), env, g.fetchImpl);
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('image/webp');
    expect(res.headers.get('Cache-Control')).toContain('private');
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
    expect(g.calls.some((c) => c.url.includes('fileHarbourPage02'))).toBe(true);
  });

  test('a reader gets 404 for a book not granted, and Drive is never asked', async () => {
    const env = makeEnv();
    await connected(env);
    const g = fakeGoogle();
    const res = await handle(req('/books/garden/pages/0', 'tok-reader'), env, g.fetchImpl);
    expect(res.status).toBe(404);
    expect(g.calls.some((c) => c.url.includes('googleapis.com/drive') || c.url.includes('token'))).toBe(false);
  });

  test('refused and missing books look the same', async () => {
    const env = makeEnv();
    await connected(env);
    const a = await handle(req('/books/garden/pages/0', 'tok-stranger'), env, fakeGoogle().fetchImpl);
    const b = await handle(req('/books/nothing-here/pages/0', 'tok-owner'), env, fakeGoogle().fetchImpl);
    expect([a.status, b.status]).toEqual([404, 404]);
    expect(await a.json()).toEqual(await b.json());
  });

  test('no token, or a token Firestore rejects, is 401', async () => {
    const env = makeEnv();
    expect((await handle(req('/books/garden/pages/0'), env, fakeGoogle().fetchImpl)).status).toBe(401);
    expect((await handle(req('/books/garden/pages/0', 'tok-forged'), env, fakeGoogle().fetchImpl)).status).toBe(401);
  });

  test('a page past the end is 404', async () => {
    const env = makeEnv();
    await connected(env);
    expect((await handle(req('/books/garden/pages/9', 'tok-owner'), env, fakeGoogle().fetchImpl)).status).toBe(404);
  });

  test('one Firestore read per reader and book within the decision window', async () => {
    const env = makeEnv();
    await connected(env);
    const g = fakeGoogle();
    const t = 1_000_000;
    await handle(req('/books/harbour/pages/0', 'tok-reader'), env, g.fetchImpl, t);
    await handle(req('/books/harbour/pages/1', 'tok-reader'), env, g.fetchImpl, t + 1000);
    expect(g.calls.filter((c) => c.url.includes('documents/')).length).toBe(1);
    await handle(req('/books/harbour/pages/1', 'tok-reader'), env, g.fetchImpl, t + 3 * 60_000);
    expect(g.calls.filter((c) => c.url.includes('documents/')).length).toBe(2);
  });

  test('bad book ids never reach Firestore', async () => {
    const env = makeEnv();
    const g = fakeGoogle();
    const res = await handle(req('/books/..%2Fmeta/pages/0', 'tok-owner'), env, g.fetchImpl);
    expect(res.status).toBe(404);
    expect(g.calls.length).toBe(0);
  });

  test('without a connected Drive the reader is told, not served', async () => {
    const res = await handle(req('/books/harbour/pages/0', 'tok-reader'), makeEnv(), fakeGoogle().fetchImpl);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'drive-not-connected' });
  });
});

describe('owner routes', () => {
  test('connecting Drive is for owners only', async () => {
    const env = makeEnv();
    const g = fakeGoogle();
    const body = JSON.stringify({ code: 'one-time-code' });
    const no = await handle(req('/owner/drive', 'tok-reader', { method: 'POST', body }), env, g.fetchImpl);
    expect(no.status).toBe(403);
    expect(g.calls.some((c) => c.url.includes('token'))).toBe(false);
    const yes = await handle(req('/owner/drive', 'tok-owner', { method: 'POST', body }), env, g.fetchImpl);
    expect(await yes.json()).toEqual({ connected: true, account: 'owner@example.test' });
    const stored = await env.STORE.get('drive');
    expect(stored).toStartWith('v1.');
    expect(stored).not.toContain('drive-refresh');
    const status = await handle(req('/owner/drive', 'tok-owner'), env, g.fetchImpl);
    expect(await status.json()).toEqual({ connected: true, account: 'owner@example.test' });
  });

  test('an owner uploads a page into the book folder', async () => {
    const env = makeEnv();
    await connected(env);
    const g = fakeGoogle();
    const res = await handle(req('/owner/books/garden/pages/3?edition=e2', 'tok-owner', { method: 'PUT', body: new Uint8Array([9, 9]), headers: { 'Content-Type': 'image/webp' } }), env, g.fetchImpl);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: 'newPageFile0001' });
    expect(await env.STORE.get('folder:garden')).toBeTruthy();
    const upload = g.calls.find((c) => c.url.includes('/upload/'))!;
    const text = await new Response(upload.init!.body as Blob).text();
    expect(text).toContain('"name":"e2-003.webp"');
    // A second page reuses the remembered folders.
    const before = g.calls.filter((c) => c.url.includes('files?q=')).length;
    await handle(req('/owner/books/garden/pages/4?edition=e2', 'tok-owner', { method: 'PUT', body: new Uint8Array([9]), headers: { 'Content-Type': 'image/webp' } }), env, g.fetchImpl);
    expect(g.calls.filter((c) => c.url.includes('files?q=')).length).toBe(before);
  });

  test('readers cannot upload or trash', async () => {
    const env = makeEnv();
    await connected(env);
    const put = await handle(req('/owner/books/harbour/pages/0?edition=e2', 'tok-reader', { method: 'PUT', body: new Uint8Array([1]), headers: { 'Content-Type': 'image/webp' } }), env, fakeGoogle().fetchImpl);
    const trash = await handle(req('/owner/trash', 'tok-reader', { method: 'POST', body: JSON.stringify({ files: ['fileHarbourCover1'] }) }), env, fakeGoogle().fetchImpl);
    expect([put.status, trash.status]).toEqual([403, 403]);
  });

  test('uploads must be images of a sane size', async () => {
    const env = makeEnv();
    await connected(env);
    const res = await handle(req('/owner/books/garden/pages/0?edition=e2', 'tok-owner', { method: 'PUT', body: '<svg/>', headers: { 'Content-Type': 'image/svg+xml' } }), env, fakeGoogle().fetchImpl);
    expect(res.status).toBe(415);
  });

  test('trash moves files to the bin', async () => {
    const env = makeEnv();
    await connected(env);
    const g = fakeGoogle();
    const res = await handle(req('/owner/trash', 'tok-owner', { method: 'POST', body: JSON.stringify({ files: ['fileGardenCover01'] }) }), env, g.fetchImpl);
    expect(await res.json()).toEqual({ trashed: 1 });
    const patch = g.calls.find((c) => c.init?.method === 'PATCH')!;
    expect(String(patch.init!.body)).toBe('{"trashed":true}');
  });
});

describe('art editions', () => {
  test('a reader gets a page of a named art edition', async () => {
    const env = makeEnv();
    await connected(env);
    const g = fakeGoogle();
    const res = await handle(req('/books/garden/pages/0?e=chalk', 'tok-owner'), env, g.fetchImpl);
    expect(res.status).toBe(200);
    expect(g.calls.some((c) => c.url.includes('fileGardenChalk01'))).toBe(true);
  });

  test('an unknown art edition is 404, and a refused book is 404 whatever the edition', async () => {
    const env = makeEnv();
    await connected(env);
    expect((await handle(req('/books/garden/pages/0?e=nope', 'tok-owner'), env, fakeGoogle().fetchImpl)).status).toBe(404);
    const g = fakeGoogle();
    expect((await handle(req('/books/garden/pages/0?e=chalk', 'tok-reader'), env, g.fetchImpl)).status).toBe(404);
    expect(g.calls.some((c) => c.url.includes('googleapis.com/drive'))).toBe(false);
  });
});

describe('publish routes', () => {
  const withKey = async () => {
    const env = makeEnv();
    env.PUBLISH_KEY_SHA256 = await sha256(PUBLISH_KEY);
    await connected(env);
    return env;
  };
  const put = (token: string, edition = 'p0123456789abcdef') => req(`/publish/books/garden/pages/0?edition=${edition}`, token, { method: 'PUT', body: new Uint8Array([7]), headers: { 'Content-Type': 'image/webp' } });

  test('the publish key uploads a page and trashes files', async () => {
    const env = await withKey();
    const g = fakeGoogle();
    const res = await handle(put(PUBLISH_KEY), env, g.fetchImpl);
    expect(await res.json()).toEqual({ id: 'newPageFile0001' });
    const trash = await handle(req('/publish/trash', PUBLISH_KEY, { method: 'POST', body: JSON.stringify({ files: ['filePublished01'] }) }), env, g.fetchImpl);
    expect(await trash.json()).toEqual({ trashed: 1 });
    // Firestore is never asked: the key is not a reader.
    expect(g.calls.some((c) => c.url.includes('documents/'))).toBe(false);
  });

  test('the key uploads only under a published version, and trashes only pages so named', async () => {
    const env = await withKey();
    expect((await handle(put(PUBLISH_KEY, 'e1'), env, fakeGoogle().fetchImpl)).status).toBe(400);
    const g = fakeGoogle();
    const res = await handle(req('/publish/trash', PUBLISH_KEY, { method: 'POST', body: JSON.stringify({ files: ['filePublished01', 'fileGardenCover01'] }) }), env, g.fetchImpl);
    expect(res.status).toBe(403);
    expect(g.calls.some((c) => c.init?.method === 'PATCH')).toBe(false);
  });

  test('the key skips pages already deleted, and takes at most 20 a request', async () => {
    const env = await withKey();
    const res = await handle(req('/publish/trash', PUBLISH_KEY, { method: 'POST', body: JSON.stringify({ files: ['fileGone000001', 'filePublished01'] }) }), env, fakeGoogle().fetchImpl);
    expect(await res.json()).toEqual({ trashed: 1 });
    const many = Array.from({ length: 21 }, (_, i) => `filePublished${String(i).padStart(2, '0')}`);
    expect((await handle(req('/publish/trash', PUBLISH_KEY, { method: 'POST', body: JSON.stringify({ files: many }) }), env, fakeGoogle().fetchImpl)).status).toBe(400);
  });

  test('a wrong key is refused before Drive is asked', async () => {
    const env = await withKey();
    const g = fakeGoogle();
    expect((await handle(put('not-the-key'), env, g.fetchImpl)).status).toBe(403);
    expect((await handle(put('tok-owner'), env, g.fetchImpl)).status).toBe(403);
    expect(g.calls.length).toBe(0);
  });

  test('without a publish key set, the routes do not exist', async () => {
    const env = makeEnv();
    await connected(env);
    expect((await handle(put(PUBLISH_KEY), env, fakeGoogle().fetchImpl)).status).toBe(404);
    expect((await handle(put(''), env, fakeGoogle().fetchImpl)).status).toBe(404);
  });

  test('the publish key reads no page', async () => {
    const env = await withKey();
    expect((await handle(req('/books/garden/pages/0', PUBLISH_KEY), env, fakeGoogle().fetchImpl)).status).toBe(401);
  });
});

describe('cors', () => {
  test('only listed origins are allowed', async () => {
    const env = makeEnv();
    const ok = await handle(new Request('https://pages.example.test/books/a/pages/0', { method: 'OPTIONS', headers: { Origin: ORIGIN } }), env);
    expect(ok.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
    const no = await handle(new Request('https://pages.example.test/books/a/pages/0', { method: 'OPTIONS', headers: { Origin: 'https://elsewhere.example' } }), env);
    expect(no.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });
});

describe('a TV', () => {
  const NOW = 1_800_000_000_000;
  const ask = (book: string, token?: string, body: unknown = {}) => req(`/books/${book}/tv`, token, { method: 'POST', body: JSON.stringify(body) });
  const drive = (g: ReturnType<typeof fakeGoogle>) => g.calls.filter((c) => c.url.includes('/drive/v3/files/')).map((c) => c.url);

  async function ticketFor(env: Env, g: ReturnType<typeof fakeGoogle>, book: string, token: string, body: unknown = {}, now = NOW) {
    const res = await handle(ask(book, token, body), env, g.fetchImpl, now);
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    return (await res.json()) as { ticket: string; lastsMs: number };
  }

  test('a reader gets a ticket for their book, and it opens that book\'s pages without a sign-in', async () => {
    const env = makeEnv();
    await connected(env);
    const g = fakeGoogle();
    const { ticket, lastsMs } = await ticketFor(env, g, 'harbour', 'tok-reader');
    expect(lastsMs).toBe(TICKET_MS);
    const res = await handle(req('/tv/pages/1', ticket), env, g.fetchImpl, NOW + 1000);
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('image/webp');
    // Nothing of the book stays on the TV.
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
    expect(drive(g)).toHaveLength(1);
    expect(drive(g)[0]).toContain('fileHarbourPage02');
    expect((await handle(req('/tv/pages/2', ticket), env, g.fetchImpl, NOW)).status).toBe(404);
  });

  test('nobody gets a ticket for a book the rules do not give them', async () => {
    const env = makeEnv();
    await connected(env);
    const g = fakeGoogle();
    for (const [book, token, status] of [
      ['garden', 'tok-reader', 404],
      ['harbour', 'tok-stranger', 404],
      ['missing', 'tok-owner', 404],
      ['harbour', 'tok-forged', 401],
      ['harbour', undefined, 401],
      ['Not_A_Book', 'tok-owner', 404],
    ] as const) {
      const res = await handle(ask(book, token), env, g.fetchImpl, NOW);
      expect(res.status).toBe(status);
      expect(await res.text()).not.toContain('v1.');
    }
    expect(drive(g)).toEqual([]);
  });

  test('a ticket is only for its art edition', async () => {
    const env = makeEnv();
    await connected(env);
    const g = fakeGoogle();
    const { ticket } = await ticketFor(env, g, 'garden', 'tok-owner', { art: 'chalk' });
    expect((await handle(req('/tv/pages/0', ticket), env, g.fetchImpl, NOW)).status).toBe(200);
    expect(drive(g).join()).toContain('fileGardenChalk01');
    expect((await handle(req('/tv/pages/1', ticket), env, g.fetchImpl, NOW)).status).toBe(404);
    expect((await handle(ask('garden', 'tok-owner', { art: 'oil' }), env, g.fetchImpl, NOW)).status).toBe(404);
    expect((await handle(ask('garden', 'tok-owner', { art: 7 }), env, g.fetchImpl, NOW)).status).toBe(400);
  });

  test('a ticket runs out, and a reader removed meanwhile gets no other', async () => {
    const env = makeEnv();
    await connected(env);
    const g = fakeGoogle();
    // Reading first fills the two-minute memory of the rules' answer, which a ticket never uses.
    await handle(req('/books/harbour/pages/0', 'tok-reader'), env, g.fetchImpl, NOW);
    const { ticket, lastsMs } = await ticketFor(env, g, 'harbour', 'tok-reader');
    const until = NOW + lastsMs;
    expect((await handle(req('/tv/pages/0', ticket), env, g.fetchImpl, until - 1)).status).toBe(200);
    const before = drive(g).length;
    expect((await handle(req('/tv/pages/0', ticket), env, g.fetchImpl, until)).status).toBe(401);
    expect(drive(g)).toHaveLength(before);
    const books = TOKENS['tok-reader']!.books;
    TOKENS['tok-reader']!.books = [];
    try {
      expect((await handle(ask('harbour', 'tok-reader'), env, g.fetchImpl, NOW + 1000)).status).toBe(404);
    } finally {
      TOKENS['tok-reader']!.books = books;
    }
  });

  test('nothing else opens the TV route, with one answer that names nothing', async () => {
    const env = makeEnv();
    await connected(env);
    const g = fakeGoogle();
    const { ticket } = await ticketFor(env, g, 'harbour', 'tok-reader');
    const files = ['fileGardenCover01'];
    const changed = `${ticket.slice(0, -4)}${ticket.endsWith('AAAA') ? 'BBBB' : 'AAAA'}`;
    const other = { ...makeEnv(), SEAL_KEY: btoa('another worker-test seal key, invented') };
    const tries = [
      undefined,
      'tok-owner',
      PUBLISH_KEY,
      changed,
      // Sealed by this Worker for something else, and for a TV by another Worker.
      await seal(SEAL_KEY, 'drive', { files, until: NOW + 1000 }),
      await seal(other.SEAL_KEY, 'tv-ticket', { files, until: NOW + 1000 }),
      // A ticket with no end is no ticket.
      await seal(SEAL_KEY, 'tv-ticket', { files }),
    ];
    for (const t of tries) {
      const res = await handle(req('/tv/pages/0', t), env, g.fetchImpl, NOW);
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: 'ticket' });
    }
    expect((await handle(req(`/tv/pages/0?ticket=${ticket}`), env, g.fetchImpl, NOW)).status).toBe(401);
    const malformed = await handle(req('/tv/pages/0', undefined, { headers: { Authorization: ticket } }), env, g.fetchImpl, NOW);
    expect(malformed.status).toBe(401);
    expect(await malformed.json()).toEqual({ error: 'ticket' });
    expect(drive(g)).toEqual([]);
  });

  test('a ticket opens no other route', async () => {
    const env = makeEnv();
    await connected(env);
    const g = fakeGoogle();
    const { ticket } = await ticketFor(env, g, 'harbour', 'tok-reader');
    for (const [path, init] of [
      ['/books/harbour/pages/0', {}],
      ['/books/harbour/tv', { method: 'POST', body: '{}' }],
      ['/owner/drive', {}],
      ['/owner/trash', { method: 'POST', body: JSON.stringify({ files: ['fileHarbourCover1'] }) }],
    ] as [string, RequestInit][]) {
      expect((await handle(req(path, ticket, init), env, g.fetchImpl, NOW)).status).toBe(401);
    }
    expect((await handle(req('/tv/pages/0', ticket, { method: 'PUT', body: 'x' }), env, g.fetchImpl, NOW)).status).toBe(405);
    expect(drive(g)).toEqual([]);
  });

  test('the ticket shows nothing of what it holds', async () => {
    const env = makeEnv();
    await connected(env);
    const { ticket } = await ticketFor(env, fakeGoogle(), 'harbour', 'tok-reader');
    const open = ticket.split('.').map((p) => atob(p.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(p.length / 4) * 4, '='))).join();
    for (const secret of ['harbour', 'fileHarbour', 'files', 'until']) expect(open + ticket).not.toContain(secret);
  });
});
