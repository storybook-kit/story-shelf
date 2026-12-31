import { b64url, sha256 } from './b64';
import { bookFolder, downloadPage, fileInfo, folderFiles, fileName, forgetFolders, trashFile, uploadFile, uploadPage } from './drive';
import { HttpError, type Env, type Fetch } from './env';
import { readDoc } from './firestore';
import { accessToken, exchangeCode, type DriveGrant } from './google';
import { seal, unseal } from './seal';

/**
 * The library's page server. Book pages live in the owner's Drive and are never shared; this
 * Worker serves one page to one signed-in reader after Firestore, under the project's rules, has
 * returned the book to that reader's own ID token.
 *
 *   GET  /books/:book/pages/:n[?e=]  a page image, for a reader of the book (or an owner); `e`
 *                                    names one of the book's art editions, else its default edition
 *   POST /books/:book/tv {art?}      a ticket for a TV to show that edition, for a reader of the book;
 *                                    `art` names one of its art editions. Answers {ticket, lastsMs}
 *   GET  /tv/pages/:n                a page image for the TV, with that ticket instead of a sign-in
 *   GET  /owner/drive                whether the owner's Drive is connected, and as whom
 *   POST /owner/drive {code}         connect it: the one-time code from Google's code client
 *   PUT  /owner/books/:book/pages/:n upload a page image to the book's Drive folder; answers {id}
 *   POST /owner/trash {files}        move page files of a replaced edition to Drive's bin
 *   PUT  /publish/books/:book/pages/:n, POST /publish/trash
 *                                    the same two for the deployment's publish script, with the
 *                                    publish key (PUBLISH_KEY_SHA256) instead of an owner's ID token;
 *                                    narrower: uploads only under a published version, and bins at
 *                                    most PUBLISH_TRASH_MAX files a request, each only if so named
 *   POST /publish/move {book, files} while the owner moves to another Drive: copies page files from
 *                                    the Drive connected before into the connected one's book folder,
 *                                    checked by Drive's MD5; answers each file's new id and SHA-256
 *   POST /publish/check {files}      each file read from the connected Drive alone: its SHA-256
 *   POST /publish/move/done {moved}  forget the Drive connected before (the move is finished), and
 *                                    remember each original id's copy for books that still name it
 *
 * Connecting a different Google account keeps the grant it replaces (PREVIOUS_KEY), so pages already
 * published stay readable from there until scripts/move-drive.ts has moved them.
 */

const BOOK_ID = /^[a-z0-9-]{1,40}$/;
const PAGE_TYPES = new Set(['image/webp', 'image/jpeg', 'image/png']);
const MAX_PAGE_BYTES = 8 * 1024 * 1024;
const GRANT_KEY = 'drive';
/** The grant of the Drive connected before this one, kept until its pages are moved. */
const PREVIOUS_KEY = 'drive:previous';
/**
 * After a move: each moved file's original id and the id of its copy, so a book written back from a
 * copy loaded before the move (Manage saves the whole book) still opens its pages.
 */
const MOVED_KEY = 'drive:moved';
/** The most moved files one library may record; one KV value holds them all (KV allows 25 MiB). */
export const MOVED_MAX = 50_000;
/** How long one reader's access to one book is trusted before Firestore is asked again. */
const DECISION_MS = 2 * 60_000;

/**
 * How long a TV's ticket lasts. The reader's app asks for a new one while the book is on the TV, and
 * each asks the rules again, so a removed reader's TV loses the book within this time.
 */
export const TICKET_MS = 10 * 60_000;
/** What tickets are sealed for: a ticket is no other sealed record, and no other record is a ticket. */
const TICKET = 'tv-ticket';

interface Edition {
  version: string;
  files: string[];
}

/** What a reader may open of one book: its default edition and its art editions by id. */
interface Readable {
  edition: Edition | null;
  editions: Map<string, Edition>;
}

const decisions = new Map<string, { readable: Readable; until: number }>();
export const forgetDecisions = () => decisions.clear();

function bearer(request: Request): string {
  const token = /^Bearer (\S+)$/.exec(request.headers.get('Authorization') ?? '')?.[1];
  if (!token) throw new HttpError(401, 'sign-in');
  return token;
}

function editionOf(raw: unknown): Edition | null {
  const e = raw as { version?: unknown; files?: unknown } | null | undefined;
  if (!e || typeof e.version !== 'string' || !Array.isArray(e.files)) return null;
  return { version: e.version, files: e.files.filter((f): f is string => typeof f === 'string') };
}

function readableOf(doc: Record<string, unknown>): Readable {
  const editions = new Map<string, Edition>();
  for (const raw of Array.isArray(doc.editions) ? doc.editions : []) {
    const id = (raw as { id?: unknown } | null)?.id;
    const e = editionOf(raw);
    if (typeof id === 'string' && e) editions.set(id, e);
  }
  return { edition: editionOf(doc.edition), editions };
}

/** What the caller may read of the book; 404 when they may not (missing and refused look alike). */
async function readableBook(env: Env, token: string, bookId: string, fetchImpl: Fetch, now: number): Promise<Readable> {
  const key = `${await sha256(token)}:${bookId}`;
  const hit = decisions.get(key);
  if (hit && hit.until > now) return hit.readable;
  const doc = await readDoc(env, token, `books/${bookId}`, fetchImpl);
  if (!doc) throw new HttpError(404, 'not-found');
  const readable = readableOf(doc);
  if (decisions.size > 2000) decisions.clear();
  decisions.set(key, { readable, until: now + DECISION_MS });
  return readable;
}

/**
 * The publish script's key. The Worker keeps only its SHA-256 (base64url) as a secret; without
 * that secret the publish routes answer 404. The key uploads page files named for a published
 * edition's version (`p` and 16 hex digits, PUBLISHED) and moves only files so named to the bin:
 * never a page an owner published from a PDF, nor any other file. It is given no page's bytes, only
 * ids and hashes (the move routes), and changes no book or owner (the script writes the book with its
 * own sign-in); of the grants it can only drop the one kept from before a move (/publish/move/done).
 */
const PUBLISHED_VERSION = /^p[0-9a-f]{16}$/;
const PUBLISHED = /^p[0-9a-f]{16}-\d{3}\.(webp|png|jpg)$/;
/** Two Drive calls per file (its name, then the bin) stay under the free plan's 50 subrequests. */
export const PUBLISH_TRASH_MAX = 20;
/**
 * Up to four Drive calls per file moved (two looks, the download, the upload): 32, with two token
 * refreshes, up to four for the folders and one listing of the book's folder, under the free plan's 50.
 */
export const PUBLISH_MOVE_MAX = 8;
/** One download per file checked. */
export const PUBLISH_CHECK_MAX = 20;
/** The names this app gives page files (receivePage): the only files a move copies. */
const PAGE_FILE = /^[A-Za-z0-9-]{1,40}-\d{3}\.(webp|png|jpg)$/;
const FILE_ID = /^[A-Za-z0-9_-]{10,100}$/;

async function requirePublisher(env: Env, request: Request): Promise<void> {
  if (!env.PUBLISH_KEY_SHA256) throw new HttpError(404, 'not-found');
  const given = await sha256(bearer(request));
  const want = env.PUBLISH_KEY_SHA256;
  let diff = given.length ^ want.length;
  for (let i = 0; i < Math.min(given.length, want.length); i++) diff |= given.charCodeAt(i) ^ want.charCodeAt(i);
  if (diff !== 0) throw new HttpError(403, 'publish-key');
}

async function requireOwner(env: Env, token: string, fetchImpl: Fetch): Promise<void> {
  // meta/access is readable by owners only, so a returned document is the rules' yes.
  const access = await readDoc(env, token, 'meta/access', fetchImpl);
  if (!access) throw new HttpError(403, 'owners-only');
}

async function driveGrant(env: Env): Promise<DriveGrant> {
  const grant = await unseal<DriveGrant>(env.SEAL_KEY, GRANT_KEY, await env.STORE.get(GRANT_KEY));
  if (!grant) throw new HttpError(409, 'drive-not-connected');
  return grant;
}

async function driveToken(env: Env, fetchImpl: Fetch): Promise<string> {
  return accessToken(env, (await driveGrant(env)).refreshToken, fetchImpl);
}

const previousGrant = async (env: Env) => unseal<DriveGrant>(env.SEAL_KEY, PREVIOUS_KEY, await env.STORE.get(PREVIOUS_KEY));

const movedFiles = async (env: Env): Promise<Record<string, string>> => JSON.parse((await env.STORE.get(MOVED_KEY)) ?? '{}') as Record<string, string>;

/**
 * A page from the connected Drive; while its pages are being moved, from the one connected before;
 * after a move, a file named by its id from before the move is read as its copy.
 */
async function downloadAny(env: Env, fileId: string, fetchImpl: Fetch): Promise<Response> {
  const token = await driveToken(env, fetchImpl);
  try {
    return await downloadPage(env, token, fileId, fetchImpl);
  } catch (e) {
    if (!(e instanceof HttpError && e.status === 404)) throw e;
    const previous = await previousGrant(env);
    if (previous) return downloadPage(env, await accessToken(env, previous.refreshToken, fetchImpl), fileId, fetchImpl);
    const copy = (await movedFiles(env))[fileId];
    if (!copy) throw e;
    return downloadPage(env, token, copy, fetchImpl);
  }
}

function corsHeaders(env: Env, request: Request): Record<string, string> {
  const origin = request.headers.get('Origin');
  const allowed = env.APP_ORIGINS.split(/\s+/).filter(Boolean);
  if (!origin || !allowed.includes(origin)) return { Vary: 'Origin' };
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

async function servePage(env: Env, request: Request, bookId: string, n: number, fetchImpl: Fetch, now: number): Promise<Response> {
  const readable = await readableBook(env, bearer(request), bookId, fetchImpl, now);
  const fileId = editionFor(readable, new URL(request.url).searchParams.get('e'))?.files[n];
  if (!fileId) throw new HttpError(404, 'not-found');
  // Kept by this reader's browser only; a page file never changes (a new edition has new files).
  return pageFile(env, fileId, 'private, max-age=604800, immutable', fetchImpl);
}

const editionFor = (readable: Readable, art: string | null | undefined): Edition | null => (art ? (readable.editions.get(art) ?? null) : readable.edition);

/** A page's image. Call it only once the caller's access to this very file is confirmed. */
async function pageFile(env: Env, fileId: string, cacheControl: string, fetchImpl: Fetch): Promise<Response> {
  const cache = typeof caches !== 'undefined' ? (caches as unknown as { default?: Cache }).default : undefined;
  // Keyed by Drive file id.
  const cacheKey = new Request(`https://pages.cache/${fileId}`);
  let body = cache ? await cache.match(cacheKey) : undefined;
  if (!body) {
    const drive = await downloadAny(env, fileId, fetchImpl);
    const type = drive.headers.get('Content-Type') ?? 'image/webp';
    body = new Response(drive.body, { headers: { 'Content-Type': PAGE_TYPES.has(type) ? type : 'application/octet-stream', 'Cache-Control': 'public, max-age=2592000' } });
    if (cache) await cache.put(cacheKey, body.clone());
  }
  return new Response(body.body, {
    headers: {
      'Content-Type': body.headers.get('Content-Type') ?? 'image/webp',
      'Cache-Control': cacheControl,
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

/** What a ticket holds: the files of the one edition it opens, and when it stops. */
interface Ticket {
  files: string[];
  until: number;
}

/**
 * A ticket for a TV, which is not signed in. It is sealed (AES-GCM, the Worker's key), so the TV can
 * neither read nor change it, and it opens the pages of one edition of one book until it runs out:
 * no other book, no other route. The rules are asked every time, never the two-minute memory.
 */
async function giveTicket(env: Env, request: Request, bookId: string, fetchImpl: Fetch, now: number): Promise<Response> {
  const token = bearer(request);
  const { art } = ((await request.json().catch(() => null)) ?? {}) as { art?: unknown };
  if (art !== undefined && typeof art !== 'string') throw new HttpError(400, 'art');
  const doc = await readDoc(env, token, `books/${bookId}`, fetchImpl);
  const edition = doc && editionFor(readableOf(doc), art);
  if (!edition || edition.files.length === 0) throw new HttpError(404, 'not-found');
  const ticket: Ticket = { files: edition.files, until: now + TICKET_MS };
  const res = json({ ticket: await seal(env.SEAL_KEY, TICKET, ticket), lastsMs: TICKET_MS });
  res.headers.set('Cache-Control', 'no-store');
  return res;
}

async function serveTvPage(env: Env, request: Request, n: number, fetchImpl: Fetch, now: number): Promise<Response> {
  const sent = /^Bearer (\S+)$/.exec(request.headers.get('Authorization') ?? '')?.[1] ?? null;
  const ticket = await unseal<Ticket>(env.SEAL_KEY, TICKET, sent);
  // Not sent, forged, for something else, or run out: one answer for all.
  if (!ticket || !(ticket.until > now)) throw new HttpError(401, 'ticket');
  const fileId = ticket.files[n];
  if (!fileId) throw new HttpError(404, 'not-found');
  // A TV is anyone's in the room: it keeps no page once the book is put away.
  return pageFile(env, fileId, 'no-store', fetchImpl);
}

async function connectDrive(env: Env, request: Request, fetchImpl: Fetch): Promise<Response> {
  await requireOwner(env, bearer(request), fetchImpl);
  const { code } = (await request.json().catch(() => ({}))) as { code?: unknown };
  if (typeof code !== 'string' || !code || code.length > 2048) throw new HttpError(400, 'code');
  const previous = await unseal<DriveGrant>(env.SEAL_KEY, GRANT_KEY, await env.STORE.get(GRANT_KEY));
  const grant = await exchangeCode(env, code, fetchImpl);
  if (previous && previous.account !== grant.account) {
    const older = await previousGrant(env);
    // A third Drive while pages still wait in the first would leave them unreadable: finish the move first.
    if (older && older.account !== grant.account) throw new HttpError(409, 'drive-moving');
    await forgetFolders(env);
    // The pages published so far stay there and are read from there until they are moved.
    await env.STORE.put(PREVIOUS_KEY, await seal(env.SEAL_KEY, PREVIOUS_KEY, previous));
  }
  await env.STORE.put(GRANT_KEY, await seal(env.SEAL_KEY, GRANT_KEY, grant));
  const older = await previousGrant(env);
  return json({ connected: true, account: grant.account, ...(older ? { movingFrom: older.account } : {}) });
}

async function driveStatus(env: Env, request: Request, fetchImpl: Fetch): Promise<Response> {
  await requireOwner(env, bearer(request), fetchImpl);
  const grant = await unseal<DriveGrant>(env.SEAL_KEY, GRANT_KEY, await env.STORE.get(GRANT_KEY));
  const older = await previousGrant(env);
  return json(grant ? { connected: true, account: grant.account, ...(older ? { movingFrom: older.account } : {}) } : { connected: false });
}

async function fileList(request: Request, max: number): Promise<{ book: unknown; files: string[] }> {
  const { book, files } = (await request.json().catch(() => ({}))) as { book?: unknown; files?: unknown };
  if (!Array.isArray(files) || files.length === 0 || files.length > max || !files.every((f) => typeof f === 'string' && FILE_ID.test(f))) throw new HttpError(400, 'files');
  return { book, files: files as string[] };
}

const digest = async (body: ArrayBuffer) => b64url(await crypto.subtle.digest('SHA-256', body));

/**
 * Copies a book's page files from the Drive connected before into the connected one. A file the
 * connected Drive already holds is answered as it is, and so is a copy already in the book's folder
 * (same name, same MD5) from a request whose answer was lost, so nothing is copied twice. Only files
 * named as this app names pages are copied, and a copy whose MD5 is not the original's goes to the
 * bin. The bytes never leave the Worker: the answer is ids and hashes.
 */
async function movePages(env: Env, request: Request, fetchImpl: Fetch): Promise<Response> {
  const { book, files } = await fileList(request, PUBLISH_MOVE_MAX);
  if (typeof book !== 'string' || !BOOK_ID.test(book)) throw new HttpError(400, 'book');
  const previous = await previousGrant(env);
  if (!previous) throw new HttpError(409, 'not-moving');
  const token = await driveToken(env, fetchImpl);
  const old = await accessToken(env, previous.refreshToken, fetchImpl);
  let folder: { id: string; files: { id: string; name: string; md5: string }[] } | null = null;
  const moved: { from: string; id: string; md5: string; sha256?: string }[] = [];
  for (const from of files) {
    const here = await fileInfo(env, token, from, fetchImpl).catch((e: unknown) => {
      if (e instanceof HttpError && e.status === 404) return null;
      throw e;
    });
    if (here) {
      moved.push({ from, id: from, md5: here.md5 });
      continue;
    }
    const info = await fileInfo(env, old, from, fetchImpl);
    if (!PAGE_FILE.test(info.name) || !info.md5) throw new HttpError(403, 'not-a-page');
    if (!folder) {
      const id = await bookFolder(env, token, book, fetchImpl);
      folder = { id, files: await folderFiles(env, token, id, fetchImpl) };
    }
    const copied = folder.files.find((f) => f.name === info.name && f.md5 === info.md5);
    if (copied) {
      moved.push({ from, id: copied.id, md5: copied.md5 });
      continue;
    }
    const body = await (await downloadPage(env, old, from, fetchImpl)).arrayBuffer();
    const ext = info.name.slice(info.name.lastIndexOf('.') + 1);
    const made = await uploadFile(env, token, folder.id, info.name, ext === 'webp' ? 'image/webp' : ext === 'png' ? 'image/png' : 'image/jpeg', body, fetchImpl);
    if (made.md5 !== info.md5) {
      await trashFile(env, token, made.id, fetchImpl);
      throw new HttpError(502, 'move-mismatch');
    }
    folder.files.push({ id: made.id, name: info.name, md5: made.md5 });
    moved.push({ from, id: made.id, md5: made.md5, sha256: await digest(body) });
  }
  return json({ moved });
}

/** Reads each file from the connected Drive only, as a reader's page would be once the move is done. */
async function checkPages(env: Env, request: Request, fetchImpl: Fetch): Promise<Response> {
  const { files } = await fileList(request, PUBLISH_CHECK_MAX);
  const token = await driveToken(env, fetchImpl);
  const checked: { id: string; sha256: string | null; bytes: number }[] = [];
  for (const id of files) {
    const res = await downloadPage(env, token, id, fetchImpl).catch((e: unknown) => {
      if (e instanceof HttpError && e.status === 404) return null;
      throw e;
    });
    const body = res ? await res.arrayBuffer() : null;
    checked.push({ id, sha256: body ? await digest(body) : null, bytes: body?.byteLength ?? 0 });
  }
  return json({ checked });
}

/**
 * Forgets the grant kept from before; `moved` ({original id: copy's id}) is added to what the Worker
 * follows when a book still names an original. Both come from scripts/move-drive.ts after its read-back.
 */
async function finishMove(env: Env, request: Request): Promise<Response> {
  const { moved } = (await request.json().catch(() => ({}))) as { moved?: unknown };
  // Required, even when empty: a bare call is not the script's.
  if (typeof moved !== 'object' || moved === null || Array.isArray(moved)) throw new HttpError(400, 'moved');
  const pairs = Object.entries(moved as Record<string, unknown>);
  if (!pairs.every(([from, to]) => FILE_ID.test(from) && typeof to === 'string' && FILE_ID.test(to))) throw new HttpError(400, 'moved');
  const incoming = Object.fromEntries(pairs) as Record<string, string>;
  const known = await movedFiles(env);
  // An original from an earlier move whose copy has moved again now leads to the newest copy.
  for (const [from, to] of Object.entries(known)) if (incoming[to]) known[from] = incoming[to]!;
  Object.assign(known, incoming);
  for (const [from, to] of Object.entries(known)) if (from === to) delete known[from];
  if (Object.keys(known).length > MOVED_MAX) throw new HttpError(400, 'moved');
  await env.STORE.put(MOVED_KEY, JSON.stringify(known));
  const previous = await previousGrant(env);
  await env.STORE.delete(PREVIOUS_KEY);
  return json({ done: true, followed: Object.keys(known).length, ...(previous ? { from: previous.account } : {}) });
}

async function receivePage(env: Env, request: Request, bookId: string, n: number, fetchImpl: Fetch, published = false): Promise<Response> {
  const type = (request.headers.get('Content-Type') ?? '').split(';')[0]!.trim();
  if (!PAGE_TYPES.has(type)) throw new HttpError(415, 'page-type');
  const edition = new URL(request.url).searchParams.get('edition') ?? '';
  if (!/^[A-Za-z0-9-]{1,40}$/.test(edition) || (published && !PUBLISHED_VERSION.test(edition))) throw new HttpError(400, 'edition');
  const body = await request.arrayBuffer();
  if (body.byteLength === 0 || body.byteLength > MAX_PAGE_BYTES) throw new HttpError(413, 'page-size');
  const token = await driveToken(env, fetchImpl);
  const folder = await bookFolder(env, token, bookId, fetchImpl);
  const ext = type === 'image/webp' ? 'webp' : type === 'image/png' ? 'png' : 'jpg';
  const id = await uploadPage(env, token, folder, `${edition}-${String(n).padStart(3, '0')}.${ext}`, type, body, fetchImpl);
  return json({ id });
}

async function trashPages(env: Env, request: Request, fetchImpl: Fetch, published = false): Promise<Response> {
  const { files } = (await request.json().catch(() => ({}))) as { files?: unknown };
  if (!Array.isArray(files) || files.length > 400 || !files.every((f) => typeof f === 'string' && /^[A-Za-z0-9_-]{10,100}$/.test(f))) throw new HttpError(400, 'files');
  if (published && files.length > PUBLISH_TRASH_MAX) throw new HttpError(400, 'files');
  const token = await driveToken(env, fetchImpl);
  let ids = files as string[];
  if (published) {
    const present: string[] = [];
    for (const f of ids) {
      const name = await fileName(env, token, f, fetchImpl).catch((e: unknown) => {
        // Already deleted for good: nothing to bin.
        if (e instanceof HttpError && e.status === 404) return null;
        throw e;
      });
      if (name === null) continue;
      if (!PUBLISHED.test(name)) throw new HttpError(403, 'not-published');
      present.push(f);
    }
    ids = present;
  }
  for (const f of ids) await trashFile(env, token, f, fetchImpl);
  return json({ trashed: ids.length });
}

export async function handle(request: Request, env: Env, fetchImpl: Fetch = (u, i) => fetch(u, i), now = Date.now()): Promise<Response> {
  const cors = corsHeaders(env, request);
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  let res: Response;
  try {
    const { pathname } = new URL(request.url);
    const page = /^\/(?:(owner|publish)\/)?books\/([^/]+)\/pages\/(\d{1,3})$/.exec(pathname);
    const tvPage = /^\/tv\/pages\/(\d{1,3})$/.exec(pathname);
    const tvBook = /^\/books\/([^/]+)\/tv$/.exec(pathname);
    if (tvPage) {
      if (request.method !== 'GET') throw new HttpError(405, 'method');
      res = await serveTvPage(env, request, Number(tvPage[1]), fetchImpl, now);
    } else if (tvBook) {
      if (!BOOK_ID.test(tvBook[1]!)) throw new HttpError(404, 'not-found');
      if (request.method !== 'POST') throw new HttpError(405, 'method');
      res = await giveTicket(env, request, tvBook[1]!, fetchImpl, now);
    } else if (page) {
      const [, writer, bookId, n] = page;
      if (!BOOK_ID.test(bookId!)) throw new HttpError(404, 'not-found');
      if (!writer && request.method === 'GET') res = await servePage(env, request, bookId!, Number(n), fetchImpl, now);
      else if (writer && request.method === 'PUT') {
        if (writer === 'owner') await requireOwner(env, bearer(request), fetchImpl);
        else await requirePublisher(env, request);
        res = await receivePage(env, request, bookId!, Number(n), fetchImpl, writer === 'publish');
      } else throw new HttpError(405, 'method');
    } else if (pathname === '/owner/drive' && request.method === 'GET') res = await driveStatus(env, request, fetchImpl);
    else if (pathname === '/owner/drive' && request.method === 'POST') res = await connectDrive(env, request, fetchImpl);
    else if (pathname === '/owner/trash' && request.method === 'POST') {
      await requireOwner(env, bearer(request), fetchImpl);
      res = await trashPages(env, request, fetchImpl);
    } else if (pathname === '/publish/trash' && request.method === 'POST') {
      await requirePublisher(env, request);
      res = await trashPages(env, request, fetchImpl, true);
    } else if (pathname === '/publish/move' && request.method === 'POST') {
      await requirePublisher(env, request);
      res = await movePages(env, request, fetchImpl);
    } else if (pathname === '/publish/check' && request.method === 'POST') {
      await requirePublisher(env, request);
      res = await checkPages(env, request, fetchImpl);
    } else if (pathname === '/publish/move/done' && request.method === 'POST') {
      await requirePublisher(env, request);
      res = await finishMove(env, request);
    }
    else throw new HttpError(404, 'not-found');
  } catch (e) {
    if (!(e instanceof HttpError)) console.error('unexpected', e instanceof Error ? e.message : String(e));
    res = e instanceof HttpError ? json({ error: e.code }, e.status) : json({ error: 'internal' }, 500);
  }
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(cors)) headers.set(k, v);
  return new Response(res.body, { status: res.status, headers });
}

export default {
  fetch: (request: Request, env: Env) => handle(request, env),
};
