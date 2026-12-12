#!/usr/bin/env bun
/**
 * Publishes books to a deployment's private shelf from page images, with no browser:
 *
 *   bun scripts/publish.ts --config <file> [--dry-run] [--key-file <path>] <book folder> [more]
 *
 * A book folder holds one folder per art edition, each in the sample bundles' layout
 * (src/demo-format.ts): manifest.json and its pages in reading order, cover first and back cover
 * last, square, WebP, PNG or JPEG. Every edition of one book names the same `book`, `title` and
 * `cloth`; `rank` picks the edition that leads (lowest first). A manifest marked `preview` is refused.
 * Optional `series` (1 to 60 characters), `seriesOrder` (a number), `kind` (1 to 40) and `ages`
 * (1 to 10, such as "4-7") place the book on a large shelf (src/boxes.ts); its editions agree on them.
 *
 * For each book it uploads the pages of every edition that is new or changed (an edition's version
 * is a hash of its pages, so an unchanged one is skipped) through the page Worker's publish route,
 * into the owner's Drive, then writes books/{id} with its art editions, and moves the pages of a
 * replaced edition to Drive's bin. A new book stands after the shelf's last; an existing book keeps
 * its place, its special days, any edition this run does not name, and any of series, seriesOrder,
 * kind and ages its manifest does not give. Owners see every book; no
 * reader is given one: an owner does that in Manage.
 *
 * Exit codes: 0 done; 1 a remote failure, or the book changed during the run (run again); 2 the
 * command or a folder is wrong. A failed run moves the pages it uploaded to the bin.
 *
 * Two credentials, neither printed: the publish key (worker-secrets.ts publish-key) for the Worker,
 * and your gcloud sign-in for Firestore, as with admin.ts (it needs Firestore access on the project
 * and bypasses the rules, so this script checks the book's shape itself).
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { configArg, loadConfig, workerName } from './deploy-config';
import { publishKeyPath } from './publish-key';
import { DEMO_FORMAT } from '../src/demo-format';

const BOOK_ID = /^[a-z0-9-]{1,40}$/;
const EDITION_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const CLOTH = /^#[0-9a-fA-F]{6}$/;
const TYPES: Record<string, string> = { webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg' };
const MAX_PAGE_BYTES = 8 * 1024 * 1024;
const MAX_EDITIONS = 8;
const UPLOADS_AT_ONCE = 3;
/** Manifest keys this script reads or allows; `version` and `size`/`bytes` are informational. */
const KEYS = new Set(['format', 'book', 'title', 'cloth', 'order', 'edition', 'label', 'rank', 'pages', 'size', 'bytes', 'version', 'series', 'seriesOrder', 'kind', 'ages']);
/** The book's optional shelf fields (src/library.ts) and the longest text each may be; firestore.rules checks the same. */
const SHELF_TEXT = { series: 60, kind: 40, ages: 10 } as const;
const SHELF_KEYS = ['series', 'seriesOrder', 'kind', 'ages'] as const;

/** Exit 2: the command or a book folder is wrong; nothing was changed. */
function fail(msg: string): never {
  console.error(`publish: ${msg}`);
  process.exit(2);
}

/** Exit 1: Firestore, the Worker or Drive failed, or the book changed meanwhile; running again may work. */
function failRun(msg: string): never {
  console.error(`publish: ${msg}`);
  process.exit(1);
}

interface Manifest {
  book: string;
  title: string;
  cloth: string;
  order?: number;
  edition: string;
  label: string;
  rank?: number;
  pages: string[];
  series?: string;
  seriesOrder?: number;
  kind?: string;
  ages?: string;
}

/** Where a book stands on a large shelf: its series and number in it, its kind, its ages. */
export interface ShelfFields {
  series?: string;
  seriesOrder?: number;
  kind?: string;
  ages?: string;
}

export interface LocalEdition {
  id: string;
  label: string;
  rank: number;
  /** `p` and 16 hex digits of a SHA-256 over every page's bytes in order. */
  version: string;
  pages: { path: string; type: string }[];
}

export interface LocalBook extends ShelfFields {
  id: string;
  title: string;
  cloth: string;
  order: number;
  editions: LocalEdition[];
}

/** A manifest's shelf fields, checked and trimmed; throws with what is wrong. */
function shelfFieldsOf(m: Record<string, unknown>, mpath: string): ShelfFields {
  const out: ShelfFields = {};
  for (const [key, max] of Object.entries(SHELF_TEXT) as [keyof typeof SHELF_TEXT, number][]) {
    if (!(key in m)) continue;
    const v = m[key];
    if (typeof v !== 'string' || !v.trim() || v.trim().length > max) throw new Error(`${mpath}: ${key} must be 1 to ${max} characters`);
    out[key] = v.trim();
  }
  if ('seriesOrder' in m) {
    if (typeof m.seriesOrder !== 'number' || !Number.isFinite(m.seriesOrder)) throw new Error(`${mpath}: seriesOrder must be a number`);
    out.seriesOrder = m.seriesOrder;
  }
  return out;
}

/** A book folder read and checked; throws with the reason it may not be published. */
export function readBook(dir: string): LocalBook {
  if (!existsSync(dir) || !statSync(dir).isDirectory()) throw new Error(`${dir} is not a folder`);
  const editions: LocalEdition[] = [];
  let head: Manifest | null = null;
  const fields: ShelfFields = {};
  for (const name of readdirSync(dir).sort()) {
    const edir = join(dir, name);
    if (!statSync(edir).isDirectory()) continue;
    const mpath = join(edir, 'manifest.json');
    if (!existsSync(mpath)) throw new Error(`${edir} has no manifest.json`);
    const m = JSON.parse(readFileSync(mpath, 'utf8')) as Manifest & Record<string, unknown>;
    if ('preview' in m) throw new Error(`${mpath} is a preview, and a preview never ships`);
    const extra = Object.keys(m).filter((k) => !KEYS.has(k));
    if (extra.length) throw new Error(`${mpath}: keys this format does not define: ${extra.join(', ')}`);
    if (m.format !== DEMO_FORMAT) throw new Error(`${mpath}: format is not ${DEMO_FORMAT}`);
    if (typeof m.book !== 'string' || !BOOK_ID.test(m.book)) throw new Error(`${mpath}: book must match ${BOOK_ID}`);
    if (typeof m.title !== 'string' || !m.title.trim() || m.title.length > 120) throw new Error(`${mpath}: title must be 1 to 120 characters`);
    if (typeof m.cloth !== 'string' || !CLOTH.test(m.cloth)) throw new Error(`${mpath}: cloth must be #rrggbb`);
    if (typeof m.edition !== 'string' || !EDITION_ID.test(m.edition) || m.edition.length > 40) throw new Error(`${mpath}: edition must be lowercase words joined by hyphens`);
    if (typeof m.label !== 'string' || !m.label.trim() || m.label.length > 60) throw new Error(`${mpath}: label must be 1 to 60 characters`);
    if (!Array.isArray(m.pages) || m.pages.length < 2 || m.pages.length > 999) throw new Error(`${mpath}: pages must list 2 to 999 files`);
    if (head && (m.book !== head.book || m.title !== head.title || m.cloth !== head.cloth)) throw new Error(`${mpath}: book, title and cloth differ from ${head.edition}'s`);
    const shelf = shelfFieldsOf(m, mpath);
    if (SHELF_KEYS.some((k) => k in shelf && k in fields && shelf[k] !== fields[k])) throw new Error(`${mpath}: series, seriesOrder, kind and ages differ from another edition's`);
    Object.assign(fields, shelf);
    if (editions.some((e) => e.id === m.edition)) throw new Error(`${mpath}: edition ${m.edition} appears twice`);
    head ??= m;
    const hash = createHash('sha256');
    const pages = m.pages.map((p) => {
      if (typeof p !== 'string' || p.includes('/') || p.startsWith('.')) throw new Error(`${mpath}: page ${String(p)} is not a file name`);
      const type = TYPES[p.split('.').pop()!.toLowerCase()];
      if (!type) throw new Error(`${mpath}: ${p} is not WebP, PNG or JPEG`);
      const path = join(edir, p);
      if (!existsSync(path)) throw new Error(`${mpath}: ${p} is missing`);
      const bytes = readFileSync(path);
      if (bytes.length === 0 || bytes.length > MAX_PAGE_BYTES) throw new Error(`${path}: a page is 1 byte to 8 MB`);
      hash.update(bytes);
      return { path, type };
    });
    editions.push({ id: m.edition, label: m.label.trim(), rank: typeof m.rank === 'number' ? m.rank : Infinity, version: `p${hash.digest('hex').slice(0, 16)}`, pages });
  }
  if (!head) throw new Error(`${dir} has no edition folders`);
  if (editions.length > MAX_EDITIONS) throw new Error(`${dir}: at most ${MAX_EDITIONS} editions`);
  editions.sort((a, b) => a.rank - b.rank || a.id.localeCompare(b.id));
  return { id: head.book, title: head.title.trim(), cloth: head.cloth.toLowerCase(), order: typeof head.order === 'number' ? head.order : 0, ...fields, editions };
}

// Firestore's REST values.
type Value =
  | { stringValue: string }
  | { integerValue: string }
  | { doubleValue: number }
  | { timestampValue: string }
  | { nullValue: null }
  | { arrayValue: { values?: Value[] } }
  | { mapValue: { fields?: Record<string, Value> } };

const str = (s: string): Value => ({ stringValue: s });
const list = (vs: Value[]): Value => ({ arrayValue: { values: vs } });
const map = (fields: Record<string, Value>): Value => ({ mapValue: { fields } });

export interface StoredEdition {
  id: string;
  label: string;
  version: string;
  files: string[];
  published: string;
  source: string;
}

function readEditions(v: Value | undefined): StoredEdition[] {
  if (!v || !('arrayValue' in v)) return [];
  return (v.arrayValue.values ?? []).flatMap((x) => {
    if (!('mapValue' in x)) return [];
    const f = x.mapValue.fields ?? {};
    const s = (k: string) => (f[k] && 'stringValue' in f[k]! ? (f[k] as { stringValue: string }).stringValue : '');
    const files = f.files && 'arrayValue' in f.files ? (f.files.arrayValue.values ?? []).flatMap((y) => ('stringValue' in y ? [y.stringValue] : [])) : [];
    const published = f.published && 'timestampValue' in f.published ? f.published.timestampValue : new Date(0).toISOString();
    return s('id') && s('version') ? [{ id: s('id'), label: s('label') || s('id'), version: s('version'), files, published, source: s('source') }] : [];
  });
}

const editionValue = (e: StoredEdition, withId: boolean): Value =>
  map({
    ...(withId ? { id: str(e.id), label: str(e.label) } : {}),
    version: str(e.version),
    files: list(e.files.map(str)),
    published: { timestampValue: e.published },
    source: str(e.source),
  });

const num = (n: number): Value => (Number.isInteger(n) ? { integerValue: String(n) } : { doubleValue: n });

/** What an existing book keeps that this run does not write: its special days, and any shelf field its manifest leaves out. */
export function keptFields(existing: Record<string, Value> | null): Record<string, Value> {
  if (!existing) return {};
  return Object.fromEntries((['days', ...SHELF_KEYS] as const).flatMap((k) => (existing[k] ? [[k, existing[k]!]] : [])));
}

/**
 * The book's fields to write: this run's editions, then any kept from before, the lead first; the
 * manifest's series, seriesOrder, kind and ages over those the book had.
 */
export function bookFields(book: LocalBook, order: number, editions: StoredEdition[], keep: Record<string, Value>): Record<string, Value> {
  return {
    ...keep,
    title: str(book.title),
    cloth: str(book.cloth),
    order: { integerValue: String(order) },
    edition: editionValue(editions[0]!, false),
    editions: list(editions.map((e) => editionValue(e, true))),
    ...(book.series !== undefined ? { series: str(book.series) } : {}),
    ...(book.seriesOrder !== undefined ? { seriesOrder: num(book.seriesOrder) } : {}),
    ...(book.kind !== undefined ? { kind: str(book.kind) } : {}),
    ...(book.ages !== undefined ? { ages: str(book.ages) } : {}),
  };
}

async function main() {
  const { path: configPath, rest } = configArg(process.argv.slice(2));
  const config = loadConfig(configPath);
  const dryRun = rest.includes('--dry-run');
  const k = rest.indexOf('--key-file');
  const keyFile = k === -1 ? publishKeyPath(workerName(config)) : rest[k + 1];
  const dirs = rest.filter((a, i) => !a.startsWith('--') && rest[i - 1] !== '--key-file');
  if (!dirs.length || !keyFile) fail('usage: bun scripts/publish.ts --config <file> [--dry-run] [--key-file <path>] <book folder> [more]');

  const books = dirs.map((d) => {
    try {
      return readBook(d);
    } catch (e) {
      return fail(e instanceof Error ? e.message : String(e));
    }
  });
  if (new Set(books.map((b) => b.id)).size !== books.length) fail('the same book is given twice');

  const project = config.firebaseProjectId;
  const token = Bun.spawnSync(['gcloud', 'auth', 'print-access-token']).stdout.toString().trim();
  if (!token) failRun('gcloud gave no access token: run `gcloud auth login` first');
  const fsHeaders = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'x-goog-user-project': project };
  const docs = `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents`;

  const shelf = await fetch(`${docs}/books?pageSize=300&mask.fieldPaths=order`, { headers: fsHeaders });
  if (!shelf.ok) failRun(`Firestore said ${shelf.status} listing the books: ${(await shelf.text()).slice(0, 200)}`);
  const listed = ((await shelf.json()) as { documents?: { fields?: { order?: Value } }[]; nextPageToken?: string });
  if (listed.nextPageToken) fail('more than 300 books: paging is not written yet');
  let last = Math.max(0, ...(listed.documents ?? []).map((d) => {
    const o = d.fields?.order;
    return o && 'integerValue' in o ? Number(o.integerValue) : o && 'doubleValue' in o ? o.doubleValue : 0;
  }));

  const key = dryRun ? '' : readFileSync(keyFile, 'utf8').trim();
  if (!dryRun && !key) fail(`${keyFile} is empty`);
  const worker = (path: string, init: RequestInit) => fetch(`${config.pagesUrl.replace(/\/$/, '')}${path}`, { ...init, headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${key}` } });

  for (const book of books) {
    const res = await fetch(`${docs}/books/${book.id}`, { headers: fsHeaders });
    if (!res.ok && res.status !== 404) failRun(`Firestore said ${res.status} reading ${book.id}`);
    const got = res.ok ? ((await res.json()) as { fields?: Record<string, Value>; updateTime?: string }) : null;
    const fields = got ? (got.fields ?? {}) : null;
    // The write below succeeds only if nobody changed the book meanwhile (an owner in Manage).
    const precondition = got?.updateTime ? `currentDocument.updateTime=${encodeURIComponent(got.updateTime)}` : 'currentDocument.exists=false';
    const before = readEditions(fields?.editions);
    // A book published from a PDF has one edition and no `editions`; its pages are the owner's and stay.
    const fromPdf = !!(fields && !fields.editions && fields.edition && 'mapValue' in fields.edition);
    const order = fields?.order && 'integerValue' in fields.order ? Number(fields.order.integerValue) : fields?.order && 'doubleValue' in fields.order ? fields.order.doubleValue : ++last;

    const kept = before.filter((b) => !book.editions.some((e) => e.id === b.id));
    if (book.editions.length + kept.length > MAX_EDITIONS) fail(`${book.id}: ${book.editions.length} editions here and ${kept.length} more on the shelf (${kept.map((k) => k.id).join(', ')}) make more than ${MAX_EDITIONS}`);
    const published: StoredEdition[] = [];
    /** Pages this run uploaded, binned if the run fails. */
    const fresh: string[] = [];
    let uploaded = 0;
    for (const e of book.editions) {
      const had = before.find((b) => b.id === e.id);
      if (had?.version === e.version) {
        published.push({ ...had, label: e.label });
        continue;
      }
      console.log(`${book.id}/${e.id}: ${dryRun ? 'would upload' : 'uploading'} ${e.pages.length} pages`);
      if (dryRun) {
        published.push({ id: e.id, label: e.label, version: e.version, files: [], published: new Date().toISOString(), source: `publish:${e.id}` });
        continue;
      }
      const files: string[] = [];
      const queue = e.pages.map((p, n) => ({ ...p, n }));
      const failures: string[] = [];
      await Promise.all(
        Array.from({ length: UPLOADS_AT_ONCE }, async () => {
          for (let next = queue.shift(); next; next = queue.shift()) {
            const body = readFileSync(next.path);
            for (let attempt = 1; ; attempt++) {
              const r = await worker(`/publish/books/${book.id}/pages/${next.n}?edition=${e.version}`, { method: 'PUT', headers: { 'Content-Type': next.type }, body }).catch(() => null);
              if (r?.ok) {
                files[next.n] = ((await r.json()) as { id: string }).id;
                fresh.push(files[next.n]!);
                uploaded++;
                break;
              }
              if (attempt >= 3 || (r && r.status < 500 && r.status !== 429)) {
                failures.push(`page ${next.n}: ${r ? `${r.status} ${(await r.text()).slice(0, 100)}` : 'unreachable'}`);
                break;
              }
              await Bun.sleep(2000 * attempt);
            }
          }
        }),
      );
      if (failures.length) {
        await trash(worker, fresh);
        failRun(`${book.id}/${e.id}: ${failures.length} pages failed (${failures[0]}); this run's ${fresh.length} uploaded pages went to the bin`);
      }
      published.push({ id: e.id, label: e.label, version: e.version, files, published: new Date().toISOString(), source: `publish:${e.id}` });
    }
    const editions = [...published, ...kept];

    const keep = keptFields(fields);
    const doc = { fields: bookFields(book, order, editions, keep) };
    if (dryRun) {
      console.log(`${book.id}: would write "${book.title}" at order ${order}, editions ${editions.map((e) => e.id).join(', ')}${kept.length ? ` (kept: ${kept.map((e) => e.id).join(', ')})` : ''}`);
      continue;
    }
    const w = await fetch(`${docs}/books/${book.id}?${precondition}`, { method: 'PATCH', headers: fsHeaders, body: JSON.stringify(doc) });
    if (!w.ok) {
      await trash(worker, fresh);
      const meanwhile = w.status === 400 || w.status === 409 || w.status === 412;
      failRun(`${meanwhile ? `${book.id} changed during this run (or Firestore refused it): run again` : `Firestore said ${w.status} writing ${book.id}`}: ${(await w.text()).slice(0, 200)}; this run's pages went to the bin`);
    }
    const live = new Set(editions.flatMap((e) => e.files));
    const replaced = before.flatMap((b) => b.files).filter((f) => !live.has(f));
    await trash(worker, replaced);
    console.log(`${book.id}: "${book.title}", ${editions.length} editions, ${uploaded} pages uploaded, ${replaced.length} replaced pages to the bin`);
    if (fromPdf) console.log(`${book.id}: the pages it had from a PDF stay in Drive; an owner can remove them`);
  }
}

async function trash(worker: (path: string, init: RequestInit) => Promise<Response>, files: string[]) {
  // The Worker takes at most 20 a request (PUBLISH_TRASH_MAX in worker/src/index.ts).
  for (let i = 0; i < files.length; i += 20) {
    const r = await worker('/publish/trash', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ files: files.slice(i, i + 20) }) }).catch(() => null);
    if (!r?.ok) console.error(`publish: ${files.slice(i, i + 20).length} pages stay in Drive (trash said ${r?.status ?? 'unreachable'})`);
  }
}

if (import.meta.main) await main();
