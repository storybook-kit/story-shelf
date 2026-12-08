/**
 * The page Worker for local runs and browser tests: the real handler (worker/src/index.ts) against
 * the Firestore emulator, with Google's token endpoint and Drive stood in for by an in-memory store.
 * Never points at production: the Firestore URL is the emulator's and the Drive is this process.
 *
 *   bun scripts/dev-pages.ts            (port 8787; the emulators must be running)
 */
import { handle } from '../worker/src/index';
import type { Env } from '../worker/src/env';
import { seal } from '../worker/src/seal';

const PORT = Number(process.env.PAGES_PORT ?? 8787);
const FIRESTORE = process.env.FIRESTORE_EMULATOR_HOST ? `http://${process.env.FIRESTORE_EMULATOR_HOST}` : 'http://127.0.0.1:8080';
// A fresh key per run: the stand-in KV lives only as long as this process.
const SEAL_KEY = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64');
const FAKE_GOOGLE = `http://127.0.0.1:${PORT}/__google`;

const kv = new Map<string, string>();
const files = new Map<string, { type: string; body: Uint8Array; name: string; trashed: boolean }>();

const env: Env = {
  FIREBASE_PROJECT_ID: process.env.FIREBASE_PROJECT ?? 'demo-storybooks',
  GOOGLE_CLIENT_ID: 'dev-client',
  GOOGLE_CLIENT_SECRET: 'dev-secret',
  SEAL_KEY,
  APP_ORIGINS: 'http://localhost:3010 http://127.0.0.1:3010 http://localhost:4180 http://127.0.0.1:4180',
  FIRESTORE_URL: FIRESTORE,
  GOOGLE_API_URL: FAKE_GOOGLE,
  GOOGLE_TOKEN_URL: `${FAKE_GOOGLE}/token`,
  STORE: {
    get: async (k: string) => kv.get(k) ?? null,
    put: async (k: string, v: string) => void kv.set(k, v),
    delete: async (k: string) => void kv.delete(k),
    list: async ({ prefix }: { prefix: string }) => ({ keys: [...kv.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) }),
  } as unknown as KVNamespace,
};

// Drive starts connected, as the owner would leave it.
kv.set('drive', await seal(SEAL_KEY, 'drive', { refreshToken: 'dev-refresh', account: 'owner@example.test' }));

function indexOf(hay: Uint8Array, needle: Uint8Array, from = 0): number {
  outer: for (let i = from; i <= hay.length - needle.length; i++) {
    for (let j = 0; j < needle.length; j++) if (hay[i + j] !== needle[j]) continue outer;
    return i;
  }
  return -1;
}

/** The media part of a Drive multipart upload, and the name from its metadata part. */
function parseUpload(contentType: string, body: Uint8Array): { name: string; type: string; data: Uint8Array } {
  const boundary = /boundary=(.+)$/.exec(contentType)?.[1] ?? '';
  const enc = new TextEncoder();
  const sep = enc.encode(`--${boundary}`);
  const blank = enc.encode('\r\n\r\n');
  const first = indexOf(body, sep);
  const metaStart = indexOf(body, blank, first) + 4;
  const second = indexOf(body, sep, metaStart);
  const meta = JSON.parse(new TextDecoder().decode(body.slice(metaStart, second - 2))) as { name: string };
  const headEnd = indexOf(body, blank, second);
  const head = new TextDecoder().decode(body.slice(second, headEnd));
  const type = /Content-Type: (\S+)/.exec(head)?.[1] ?? 'application/octet-stream';
  const end = indexOf(body, enc.encode(`\r\n--${boundary}--`), headEnd);
  return { name: meta.name, type, data: body.slice(headEnd + 4, end) };
}

async function fakeGoogle(req: Request, url: URL): Promise<Response> {
  const path = url.pathname.replace('/__google', '');
  if (path === '/token') return Response.json({ access_token: 'dev-access', expires_in: 3600, scope: 'https://www.googleapis.com/auth/drive.file' });
  if (req.headers.get('Authorization') !== 'Bearer dev-access') return new Response('', { status: 401 });
  if (path === '/drive/v3/files' && req.method === 'GET') return Response.json({ files: [] });
  if (path === '/drive/v3/files' && req.method === 'POST') return Response.json({ id: `folder${crypto.randomUUID().slice(0, 12)}` });
  if (path === '/upload/drive/v3/files') {
    const up = parseUpload(req.headers.get('Content-Type') ?? '', new Uint8Array(await req.arrayBuffer()));
    const id = `page${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
    files.set(id, { type: up.type, body: up.data, name: up.name, trashed: false });
    return Response.json({ id });
  }
  const file = /^\/drive\/v3\/files\/([^/]+)$/.exec(path)?.[1];
  if (file) {
    const f = files.get(file);
    if (!f) return new Response('', { status: 404 });
    if (req.method === 'PATCH') {
      f.trashed = true;
      return Response.json({});
    }
    return new Response(f.body as Uint8Array<ArrayBuffer>, { headers: { 'Content-Type': f.type } });
  }
  return new Response('not stood in for', { status: 500 });
}

Bun.serve({
  port: PORT,
  hostname: '127.0.0.1',
  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/__google')) return fakeGoogle(req, url);
    // Test-only peek: how many files the stand-in Drive holds, and how many are in its bin.
    if (url.pathname === '/__drive') return Response.json({ files: files.size, trashed: [...files.values()].filter((f) => f.trashed).length });
    return handle(req, env, (u, i) => fetch(u, i));
  },
});
console.log(`page server (stand-in Drive) on http://127.0.0.1:${PORT}, Firestore at ${FIRESTORE}`);
