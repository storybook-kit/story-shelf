#!/usr/bin/env bun
/**
 * Sample-book bundles for the demo (README "The demo"): invented books only, in demo/, which the
 * samples Worker serves to anyone, signed in or not. Never point this at a family book: `add`
 * asks you to say so with --invented.
 *
 *   bun scripts/demo-bundle.ts add --invented --book <id> --title "<title>" --edition <id> --label "<label>"
 *       [--cloth #rrggbb] [--shelf-order n] [--edition-rank n] [--series "<name>" [--series-order n]]
 *       [--kind "<kind>"] [--ages <ages>] [--replace] (--pdf proof.pdf | --images <dir>)
 *
 *   --shelf-order   where the book stands on the shelf (manifest `order`); the same for all its editions
 *   --edition-rank  which of the book's editions leads and opens by default, lowest first (manifest `rank`)
 *   --series, --series-order, --kind, --ages
 *                   the book's place on a large shelf (README "Reading"); the same for all its editions
 *   bun scripts/demo-bundle.ts remove --book <id> [--edition <id>] [--yes]
 *   bun scripts/demo-bundle.ts shelf        # check every bundle, then rebuild demo/shelf.json
 *
 * Bundles made elsewhere in the same format can be copied into demo/ as they are; `shelf`
 * refuses anything that is not exactly a story-shelf-demo/1 bundle, since everything in that
 * folder is published to anyone.
 *
 * STORY_SHELF_DEMO_DIR=<folder> works on that folder instead of demo/ (the browser tests' fixture,
 * e2e/fixtures/demo, written by scripts/demo-fixture.ts). It must exist, except for `add`.
 *
 * Pages come out as the live app's: square, 1600 px WebP, a spread cut into its two pages.
 * Needs pdftoppm (Homebrew poppler) for --pdf and cwebp (Homebrew webp).
 */
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DEMO_FORMAT, manifestRefusal, placeOf, placeRefusal, type DemoManifest, type DemoPlace, type DemoShelf } from '../src/demo-format';
import { PAGE_PX, splitPlan } from '../src/spread';
import { demoDir } from './demo-dir';

/** demo/, or the folder STORY_SHELF_DEMO_DIR names; only `add` may start a new one. */
const ROOT = demoDir({ create: process.argv[2] === 'add' });
/** Served with every file (demo/_headers); the one file in demo/ that is not a bundle or shelf.json. */
const HEADERS_FILE = '_headers';
const FLAGS = new Set(['invented', 'replace', 'yes']);
const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const QUALITY = 82;

function fail(msg: string): never {
  console.error(`demo-bundle: ${msg}`);
  process.exit(2);
}

function args(argv: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (!a.startsWith('--')) fail(`unexpected ${a}`);
    if (FLAGS.has(a.slice(2))) {
      out[a.slice(2)] = 'yes';
      continue;
    }
    const v = argv[i + 1];
    if (v === undefined || v.startsWith('--')) fail(`${a} needs a value`);
    out[a.slice(2)] = v;
    i++;
  }
  return out;
}

function run(cmd: string[]): void {
  const p = Bun.spawnSync(cmd, { stdout: 'pipe', stderr: 'pipe' });
  if (p.exitCode !== 0) fail(`${cmd[0]} failed: ${p.stderr.toString().trim().split('\n').pop()}`);
}

function need(tool: string, brew: string): void {
  if (!Bun.which(tool)) fail(`${tool} is missing: brew install ${brew}`);
}

/** Width and height of a PNG, JPEG or WebP, from its header. */
export function imageSize(buf: Uint8Array): { w: number; h: number } {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (buf[0] === 0x89 && buf[1] === 0x50) return { w: dv.getUint32(16), h: dv.getUint32(20) };
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i < buf.length) {
      if (buf[i] !== 0xff) break;
      const marker = buf[i + 1]!;
      const len = dv.getUint16(i + 2);
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return { h: dv.getUint16(i + 5), w: dv.getUint16(i + 7) };
      i += 2 + len;
    }
  }
  if (String.fromCharCode(...buf.slice(8, 12)) === 'WEBP') {
    const kind = String.fromCharCode(...buf.slice(12, 16));
    if (kind === 'VP8X') return { w: 1 + (buf[24]! | (buf[25]! << 8) | (buf[26]! << 16)), h: 1 + (buf[27]! | (buf[28]! << 8) | (buf[29]! << 16)) };
    if (kind === 'VP8 ') return { w: dv.getUint16(26, true) & 0x3fff, h: dv.getUint16(28, true) & 0x3fff };
    if (kind === 'VP8L') {
      const b = dv.getUint32(21, true);
      return { w: (b & 0x3fff) + 1, h: ((b >> 14) & 0x3fff) + 1 };
    }
  }
  fail('an image is not PNG, JPEG or WebP');
}

/** The source pages as image files, one per PDF page, in order. */
function sources(a: Record<string, string>, work: string): string[] {
  if (a.pdf && a.images) fail('give --pdf or --images, not both');
  if (a.pdf) {
    need('pdftoppm', 'poppler');
    if (!existsSync(a.pdf)) fail(`no such file: ${a.pdf}`);
    run(['pdftoppm', '-png', '-scale-to-y', String(PAGE_PX), '-scale-to-x', '-1', a.pdf, join(work, 'page')]);
    return readdirSync(work).filter((f) => f.startsWith('page')).sort().map((f) => join(work, f));
  }
  if (a.images) {
    if (!existsSync(a.images) || !statSync(a.images).isDirectory()) fail(`no such folder: ${a.images}`);
    // A compiled edition's folder carries its own manifest: one marked as a preview is not added.
    const given = join(a.images, 'manifest.json');
    if (existsSync(given)) {
      let m: unknown;
      try {
        m = JSON.parse(readFileSync(given, 'utf8'));
      } catch {
        fail(`${given} is not readable JSON`);
      }
      if (m && typeof m === 'object' && 'preview' in m) fail(`${given}: it is a preview (pages not signed or lettered), and a preview never ships`);
    }
    const files = readdirSync(a.images).filter((f) => /\.(png|jpe?g|webp)$/i.test(f)).sort((x, y) => x.localeCompare(y, 'en', { numeric: true }));
    if (!files.length) fail(`no PNG, JPEG or WebP files in ${a.images}`);
    return files.map((f) => join(a.images!, f));
  }
  fail('give --pdf <file> or --images <folder>');
}

function add(a: Record<string, string>): void {
  if (!a.invented) fail('--invented is required: say that this book was made up for the demo. A family book never goes here; everything in demo/ is public.');
  for (const k of ['book', 'title', 'edition', 'label']) if (!a[k]?.trim()) fail(`--${k} is required`);
  if (!ID.test(a.book!) || !ID.test(a.edition!)) fail('--book and --edition are lowercase words joined by hyphens');
  const cloth = a.cloth ?? '#6b4f3a';
  if (!/^#[0-9a-fA-F]{6}$/.test(cloth)) fail('--cloth is #rrggbb');
  const order = a['shelf-order'] === undefined ? 0 : Number(a['shelf-order']);
  if (!Number.isInteger(order)) fail('--shelf-order is a whole number');
  const rank = a['edition-rank'] === undefined ? undefined : Number(a['edition-rank']);
  if (rank !== undefined && !Number.isInteger(rank)) fail('--edition-rank is a whole number');
  const seriesOrder = a['series-order'] === undefined ? undefined : Number(a['series-order']);
  const place: DemoPlace = { ...(a.series ? { series: a.series } : {}), ...(seriesOrder === undefined ? {} : { seriesOrder }), ...(a.kind ? { kind: a.kind } : {}), ...(a.ages ? { ages: a.ages } : {}) };
  const badPlace = placeRefusal(place);
  if (badPlace) fail(badPlace);
  need('cwebp', 'webp');
  const out = join(ROOT, a.book!, a.edition!);
  if (existsSync(out) && !a.replace) fail(`${a.book}/${a.edition} exists; add --replace to make it again`);

  // Built aside and moved in whole, so a failure leaves the old edition as it was.
  const work = mkdtempSync(join(tmpdir(), 'demo-bundle-'));
  const staged = join(work, 'edition');
  try {
    const files = sources(a, work);
    mkdirSync(staged);
    const pages: string[] = [];
    let bytes = 0;
    for (const file of files) {
      const { w, h } = imageSize(new Uint8Array(readFileSync(file)));
      for (const part of splitPlan(w, h)) {
        const name = `p${String(pages.length).padStart(3, '0')}.webp`;
        const x = Math.floor(part.x);
        const cw = Math.min(Math.round(part.w), w - x);
        run(['cwebp', '-quiet', '-q', String(QUALITY), '-crop', String(x), '0', String(cw), String(h), '-resize', String(PAGE_PX), String(PAGE_PX), '-metadata', 'none', file, '-o', join(staged, name)]);
        bytes += statSync(join(staged, name)).size;
        pages.push(name);
      }
    }
    if (pages.length < 2) fail('a book needs at least a cover and a back cover');
    const manifest: DemoManifest = { format: DEMO_FORMAT, book: a.book!, title: a.title!.trim(), cloth, order, edition: a.edition!, label: a.label!.trim(), ...(rank === undefined ? {} : { rank }), ...place, pages, size: PAGE_PX, bytes };
    writeFileSync(join(staged, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
    checkEdition(staged, a.book!, a.edition!);
    rmSync(out, { recursive: true, force: true });
    mkdirSync(join(ROOT, a.book!), { recursive: true });
    cpSync(staged, out, { recursive: true });
    console.log(`${a.book}/${a.edition}: ${pages.length} pages, ${(bytes / 1e6).toFixed(1)} MB`);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
  shelf();
}

function remove(a: Record<string, string>): void {
  if (!a.book || !ID.test(a.book) || (a.edition && !ID.test(a.edition))) fail('--book <id> [--edition <id>] [--yes]');
  const target = a.edition ? join(ROOT, a.book, a.edition) : join(ROOT, a.book);
  if (!existsSync(target)) fail(`nothing at ${target}`);
  const editions = a.edition ? [a.edition] : readdirSync(target);
  const what = editions.map((e) => `${a.book}/${e} (${existsSync(join(ROOT, a.book!, e, 'manifest.json')) ? (JSON.parse(readFileSync(join(ROOT, a.book!, e, 'manifest.json'), 'utf8')) as DemoManifest).pages.length : '?'} pages)`);
  if (!a.yes) {
    console.log(`would remove ${what.join(', ')}; run again with --yes`);
    return;
  }
  rmSync(target, { recursive: true });
  console.log(`removed ${what.join(', ')}`);
  if (a.edition && existsSync(join(ROOT, a.book)) && readdirSync(join(ROOT, a.book)).length === 0) rmSync(join(ROOT, a.book), { recursive: true });
  shelf();
}

const isWebp = (buf: Uint8Array) => String.fromCharCode(...buf.slice(0, 4)) === 'RIFF' && String.fromCharCode(...buf.slice(8, 12)) === 'WEBP';

/** One edition's folder: exactly its manifest and its pages, each a square WebP of the stated size. */
export function checkEdition(dir: string, book: string, edition: string): DemoManifest {
  const where = `${book}/${edition}`;
  let m: DemoManifest;
  try {
    m = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')) as DemoManifest;
  } catch (e) {
    fail(`${where}: manifest.json is not readable JSON (${e instanceof Error ? e.message : String(e)})`);
  }
  if (!m || typeof m !== 'object' || Array.isArray(m)) fail(`${where}: manifest.json is not an object`);
  const refusal = manifestRefusal(m);
  if (refusal) fail(`${where}: ${refusal}`);
  if (m.format !== DEMO_FORMAT) fail(`${where}: format ${m.format}, expected ${DEMO_FORMAT}`);
  if (m.book !== book || m.edition !== edition) fail(`${where}: manifest says ${m.book}/${m.edition}`);
  if (!ID.test(book) || !ID.test(edition)) fail(`${where}: ids are lowercase words joined by hyphens`);
  if (typeof m.title !== 'string' || !m.title.trim() || typeof m.label !== 'string' || !m.label.trim()) fail(`${where}: title and label are required`);
  if (!/^#[0-9a-fA-F]{6}$/.test(String(m.cloth))) fail(`${where}: cloth is #rrggbb`);
  if (!Number.isInteger(m.order)) fail(`${where}: order is a whole number`);
  if (m.rank !== undefined && !Number.isInteger(m.rank)) fail(`${where}: rank is a whole number`);
  const badPlace = placeRefusal(m);
  if (badPlace) fail(`${where}: ${badPlace}`);
  if (m.size !== PAGE_PX) fail(`${where}: size ${m.size}, expected ${PAGE_PX}`);
  if (!Array.isArray(m.pages) || m.pages.length < 2) fail(`${where}: a book needs at least a cover and a back cover`);
  let bytes = 0;
  m.pages.forEach((p, i) => {
    if (p !== `p${String(i).padStart(3, '0')}.webp`) fail(`${where}: page ${i} is ${p}, expected p${String(i).padStart(3, '0')}.webp`);
    const file = join(dir, p);
    if (!existsSync(file)) fail(`${where}: ${p} is missing`);
    const buf = new Uint8Array(readFileSync(file));
    if (!isWebp(buf)) fail(`${where}: ${p} is not WebP`);
    const { w, h } = imageSize(buf);
    if (w !== m.size || h !== m.size) fail(`${where}: ${p} is ${w}x${h}, expected ${m.size}x${m.size}`);
    bytes += buf.length;
  });
  if (bytes !== m.bytes) fail(`${where}: bytes says ${m.bytes}, the pages add up to ${bytes}`);
  const expected = new Set(['manifest.json', ...m.pages]);
  const stray = readdirSync(dir).filter((f) => !expected.has(f));
  if (stray.length) fail(`${where}: files that are not in the manifest would be published: ${stray.join(', ')}`);
  return m;
}

/** A short hash of an edition's manifest and pages: it changes whenever any of them does. */
function editionVersion(dir: string, m: DemoManifest): string {
  const h = createHash('sha256');
  for (const f of ['manifest.json', ...m.pages]) h.update(f).update(readFileSync(join(dir, f)));
  return h.digest('hex').slice(0, 12);
}

/** Ranked editions first, lowest rank first (the default edition); then the unranked, by id. */
export function byRank(a: Pick<DemoManifest, 'rank' | 'edition'>, b: Pick<DemoManifest, 'rank' | 'edition'>): number {
  const ra = a.rank ?? Number.POSITIVE_INFINITY;
  const rb = b.rank ?? Number.POSITIVE_INFINITY;
  return ra !== rb ? ra - rb : a.edition.localeCompare(b.edition);
}

/** Checks every bundle, then rebuilds shelf.json: every edition's manifest, grouped by book. */
function shelf(): void {
  mkdirSync(ROOT, { recursive: true });
  const top = readdirSync(ROOT).filter((f) => f !== 'shelf.json' && f !== HEADERS_FILE && !statSync(join(ROOT, f)).isDirectory());
  if (top.length) fail(`files outside any bundle would be published: ${top.join(', ')}`);
  const books: DemoShelf['books'] = [];
  for (const book of readdirSync(ROOT).filter((d) => statSync(join(ROOT, d)).isDirectory()).sort()) {
    const entries = readdirSync(join(ROOT, book));
    const loose = entries.filter((e) => !statSync(join(ROOT, book, e)).isDirectory());
    if (loose.length) fail(`${book}: files outside any edition would be published: ${loose.join(', ')}`);
    const editions = entries.map((e) => checkEdition(join(ROOT, book, e), book, e)).sort(byRank);
    if (!editions.length) fail(`${book}: an empty book folder`);
    const first = editions[0]!;
    for (const m of editions) {
      if (m.title !== first.title || m.cloth !== first.cloth || m.order !== first.order) fail(`${book}: editions disagree on title, cloth or order`);
      if (JSON.stringify(placeOf(m)) !== JSON.stringify(placeOf(first))) fail(`${book}: editions disagree on series, seriesOrder, kind or ages`);
      if (m.pages.length !== first.pages.length) fail(`${book}: editions disagree on the page count (${first.edition} ${first.pages.length}, ${m.edition} ${m.pages.length})`);
    }
    books.push({
      id: book,
      title: first.title,
      cloth: first.cloth,
      order: first.order,
      ...placeOf(first),
      editions: editions.map((m) => ({ id: m.edition, label: m.label, pages: m.pages.length, bytes: m.bytes, version: editionVersion(join(ROOT, book, m.edition), m) })),
    });
  }
  books.sort((x, y) => x.order - y.order || x.title.localeCompare(y.title));
  const data: DemoShelf = { format: DEMO_FORMAT, books };
  writeFileSync(join(ROOT, 'shelf.json'), `${JSON.stringify(data, null, 2)}\n`);
  console.log(`shelf.json: ${books.length} books, ${books.reduce((n, b) => n + b.editions.length, 0)} editions`);
}

if (import.meta.main) {
  const [cmd, ...rest] = process.argv.slice(2);
  if (cmd === 'add') add(args(rest));
  else if (cmd === 'remove') remove(args(rest));
  else if (cmd === 'shelf') shelf();
  else fail('usage: add | remove | shelf (see the top of scripts/demo-bundle.ts)');
}
