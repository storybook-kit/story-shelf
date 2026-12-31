#!/usr/bin/env bun
/**
 * Moves a deployment's page files to the Google Drive an owner connected in place of the one
 * before, with no browser:
 *
 *   bun scripts/move-drive.ts --config <file> [--dry-run] [--finish] [--key-file <path>] [--ledger <path>]
 *
 * When an owner connects a different Google account in Manage, the page Worker keeps the grant it
 * replaces and reads pages not yet moved from there, so readers see no change. This script then,
 * book by book: asks the Worker to copy each page file the book's editions name into the connected
 * Drive (`/publish/move`: Drive's MD5 of the copy must be the original's), writes the book's new file
 * ids to books/{id} (only if nobody changed the book meanwhile), and reads every file the shelf names
 * back from the connected Drive alone (`/publish/check`), comparing its SHA-256 with the original's.
 * With `--finish`, once every file reads back and matches, it tells the Worker to forget the grant
 * kept from before (`/publish/move/done`); the old Drive's folder can then go to Drive's bin by hand.
 *
 * Every run sends every file the shelf names to the Worker, which answers a file already in the
 * connected Drive, or already copied there, as it is: a run cut short copies nothing twice. The
 * originals' SHA-256 are kept in a ledger (default ~/.local/state/story-shelf/<worker>.move.json),
 * by the id of their copy, for the read-back. `--dry-run` only counts. Exit codes:
 * 0 done (with --finish: finished); 1 a remote failure, a book changed during the run, or a file
 * that did not read back (run again); 2 the command is wrong, or a credential or the ledger is missing
 * or unreadable.
 *
 * Two credentials, neither printed: the publish key (as for publish.ts) and your gcloud sign-in for
 * Firestore.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { configArg, loadConfig, workerName } from './deploy-config';
import { publishKeyPath } from './publish-key';

/** Kept equal to the Worker's PUBLISH_MOVE_MAX and PUBLISH_CHECK_MAX. */
const MOVE_AT_ONCE = 8;
const CHECK_AT_ONCE = 20;
const REQUESTS_AT_ONCE = 3;

type Value = Record<string, unknown>;
export type Fields = Record<string, Value>;

/**
 * What a move has copied: the originals' SHA-256 (base64url) by the id of their copy, for the
 * read-back, and each original id's copy, given to the Worker at --finish. Neither decides what is
 * copied: every run asks the Worker about every file.
 */
export interface Ledger {
  version: 2;
  hashes: Record<string, string>;
  moved: Record<string, string>;
}

export function readLedger(text: string | null): Ledger {
  if (text === null) return { version: 2, hashes: {}, moved: {} };
  const l = JSON.parse(text) as Partial<Ledger>;
  const isMap = (v: unknown) => typeof v === 'object' && v !== null && !Array.isArray(v);
  if (l.version !== 2 || !isMap(l.hashes) || !isMap(l.moved)) throw new Error('the ledger is not one this script writes');
  return { version: 2, hashes: l.hashes!, moved: l.moved! };
}

/** The `files` arrays of a book's default edition and of each art edition, in the REST form. */
function fileArrays(fields: Fields): { stringValue?: unknown }[][] {
  const out: { stringValue?: unknown }[][] = [];
  const filesOf = (edition: unknown) => {
    const values = (edition as { mapValue?: { fields?: { files?: { arrayValue?: { values?: unknown } } } } } | undefined)?.mapValue?.fields?.files?.arrayValue?.values;
    if (Array.isArray(values)) out.push(values as { stringValue?: unknown }[]);
  };
  filesOf(fields.edition);
  const editions = (fields.editions as { arrayValue?: { values?: unknown } } | undefined)?.arrayValue?.values;
  if (Array.isArray(editions)) for (const e of editions) filesOf(e);
  return out;
}

/** Every page file id a book names, once each, in order. */
export function pageIds(fields: Fields): string[] {
  const ids = new Set<string>();
  for (const files of fileArrays(fields)) for (const f of files) if (typeof f.stringValue === 'string') ids.add(f.stringValue);
  return [...ids];
}

/** The book's `edition` and `editions` with each moved file's new id; null when nothing changes. */
export function rewritten(fields: Fields, moves: Map<string, string>): Fields | null {
  const copy = structuredClone({ edition: fields.edition, editions: fields.editions }) as Fields;
  let changed = false;
  for (const files of fileArrays(copy))
    for (const f of files) {
      const to = typeof f.stringValue === 'string' ? moves.get(f.stringValue) : undefined;
      if (to && to !== f.stringValue) {
        f.stringValue = to;
        changed = true;
      }
    }
  if (!changed) return null;
  const out: Fields = {};
  if (fields.edition !== undefined) out.edition = copy.edition!;
  if (fields.editions !== undefined) out.editions = copy.editions!;
  return out;
}

function fail(msg: string): never {
  console.error(`move-drive: ${msg}`);
  process.exit(2);
  throw new Error(msg);
}

function failRun(msg: string): never {
  console.error(`move-drive: ${msg}`);
  process.exit(1);
  throw new Error(msg);
}

/**
 * Runs the batches a few at a time. With `firstAlone`, the first runs by itself: a book's first move
 * makes its folder in the new Drive, and requests running together would each make one.
 */
async function inBatches<T>(items: T[], size: number, run: (batch: T[]) => Promise<void>, firstAlone = false): Promise<void> {
  const batches: T[][] = [];
  for (let i = 0; i < items.length; i += size) batches.push(items.slice(i, i + size));
  let next = 0;
  if (firstAlone && batches.length) await run(batches[next++]!);
  await Promise.all(
    Array.from({ length: Math.min(REQUESTS_AT_ONCE, batches.length) }, async () => {
      while (next < batches.length) await run(batches[next++]!);
    }),
  );
}

async function main() {
  const { path: configPath, rest } = configArg(process.argv.slice(2));
  const config = loadConfig(configPath);
  const flag = (name: string) => rest.includes(name);
  const option = (name: string) => {
    const i = rest.indexOf(name);
    return i === -1 ? undefined : rest[i + 1];
  };
  const known = new Set(['--dry-run', '--finish', '--key-file', '--ledger']);
  rest.forEach((a, i) => {
    if (!known.has(a) && !['--key-file', '--ledger'].includes(rest[i - 1] ?? '')) fail(`unknown argument ${a}`);
  });
  const dryRun = flag('--dry-run');
  const finish = flag('--finish');
  const worker = workerName(config);
  const keyFile = option('--key-file') ?? publishKeyPath(worker);
  const ledgerPath = option('--ledger') ?? join(process.env.XDG_STATE_HOME ?? join(homedir(), '.local', 'state'), 'story-shelf', `${worker}.move.json`);

  const project = config.firebaseProjectId;
  const token = Bun.spawnSync(['gcloud', 'auth', 'print-access-token']).stdout.toString().trim();
  if (!token) fail('gcloud gave no access token: run `gcloud auth login` first');
  const fsHeaders = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'x-goog-user-project': project };
  const docs = `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents`;

  const listBooks = async () => {
    const books: { id: string; fields: Fields; updateTime: string }[] = [];
    let pageToken = '';
    do {
      const res = await fetch(`${docs}/books?pageSize=300${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`, { headers: fsHeaders });
      if (!res.ok) failRun(`Firestore said ${res.status} listing the books: ${(await res.text()).slice(0, 200)}`);
      const page = (await res.json()) as { documents?: { name: string; fields?: Fields; updateTime: string }[]; nextPageToken?: string };
      for (const d of page.documents ?? []) books.push({ id: d.name.slice(d.name.lastIndexOf('/') + 1), fields: d.fields ?? {}, updateTime: d.updateTime });
      pageToken = page.nextPageToken ?? '';
    } while (pageToken);
    return books;
  };

  let ledger: Ledger;
  try {
    ledger = readLedger(existsSync(ledgerPath) ? readFileSync(ledgerPath, 'utf8') : null);
  } catch (e) {
    fail(`${ledgerPath}: ${e instanceof Error ? e.message : String(e)}`);
  }
  const saveLedger = () => {
    mkdirSync(dirname(ledgerPath), { recursive: true, mode: 0o700 });
    writeFileSync(`${ledgerPath}.new`, JSON.stringify(ledger, null, 1), { mode: 0o600 });
    renameSync(`${ledgerPath}.new`, ledgerPath);
  };

  let books = await listBooks();
  console.log(`${books.length} books name ${books.reduce((n, b) => n + pageIds(b.fields).length, 0)} page files`);
  if (dryRun) {
    for (const b of books) console.log(`  ${b.id}: ${pageIds(b.fields).length} files`);
    return;
  }

  if (!existsSync(keyFile)) fail(`no publish key at ${keyFile}: see README "Publishing from page images"`);
  const key = readFileSync(keyFile, 'utf8').trim();
  if (!key) fail(`${keyFile} is empty`);
  const call = async (path: string, body: unknown) => {
    const res = await fetch(`${config.pagesUrl.replace(/\/$/, '')}${path}`, { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!res.ok) failRun(`the Worker said ${res.status} to ${path}: ${(await res.text()).slice(0, 200)}`);
    return res.json();
  };

  let copied = 0;
  const moves = new Map<string, string>();
  for (let attempt = 0; ; attempt++) {
    let stale = 0;
    for (const book of books) {
      const ids = pageIds(book.fields).filter((f) => !moves.has(f));
      await inBatches(ids, MOVE_AT_ONCE, async (files) => {
        const answer = (await call('/publish/move', { book: book.id, files })) as { moved: { from: string; id: string; sha256?: string }[] };
        for (const m of answer.moved) {
          moves.set(m.from, m.id);
          if (m.id !== m.from) ledger.moved[m.from] = m.id;
          if (m.sha256) {
            ledger.hashes[m.id] = m.sha256;
            copied++;
          }
        }
        saveLedger();
      }, true);
      const doc = rewritten(book.fields, moves);
      if (!doc) continue;
      const mask = Object.keys(doc).map((k) => `updateMask.fieldPaths=${k}`).join('&');
      const w = await fetch(`${docs}/books/${book.id}?${mask}&currentDocument.updateTime=${encodeURIComponent(book.updateTime)}`, { method: 'PATCH', headers: fsHeaders, body: JSON.stringify({ fields: doc }) });
      if (w.status === 400 || w.status === 409 || w.status === 412) {
        stale++;
        console.log(`  ${book.id}: changed during the run, read again`);
        continue;
      }
      if (!w.ok) failRun(`Firestore said ${w.status} writing ${book.id}: ${(await w.text()).slice(0, 200)}`);
      console.log(`  ${book.id}: ${pageIds(book.fields).length} files, now in the connected Drive`);
    }
    books = await listBooks();
    if (!stale) break;
    if (attempt === 2) failRun(`${stale} books kept changing: run again`);
  }
  console.log(`copied ${copied} files this run`);

  // Read back: every file the shelf names, from the connected Drive alone.
  const want = new Map(Object.entries(ledger.hashes));
  const named = [...new Set(books.flatMap((b) => pageIds(b.fields)))];
  const unreadable: string[] = [];
  const mismatched: string[] = [];
  let compared = 0;
  await inBatches(named, CHECK_AT_ONCE, async (files) => {
    const answer = (await call('/publish/check', { files })) as { checked: { id: string; sha256: string | null }[] };
    for (const c of answer.checked) {
      if (!c.sha256) unreadable.push(c.id);
      else if (want.has(c.id)) {
        compared++;
        if (want.get(c.id) !== c.sha256) mismatched.push(c.id);
      }
    }
  });
  console.log(`read back ${named.length} files from the connected Drive: ${named.length - unreadable.length} readable, ${compared} compared with the original, ${mismatched.length} different, ${unreadable.length} unreadable`);
  if (unreadable.length || mismatched.length) failRun(`not finished: ${[...unreadable, ...mismatched].slice(0, 10).join(' ')}${unreadable.length + mismatched.length > 10 ? ' ...' : ''}`);
  if (finish) {
    const done = (await call('/publish/move/done', { moved: ledger.moved })) as { from?: string; followed?: number };
    console.log(`finished: the Worker no longer reads the Drive connected before${done.from ? ` (${done.from})` : ''}, and follows ${done.followed ?? 0} moved files for a book that still names an original. The old folder can go to that Drive's bin.`);
  } else console.log('every page reads back: run again with --finish to forget the Drive connected before');
}

if (import.meta.main) await main();
