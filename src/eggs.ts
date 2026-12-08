import { STORAGE_PREFIX } from './config';
import type { Book } from './library';

/**
 * Curiosities: small hidden delights for a reader who pokes around. Each one is found by something
 * a curious reader might try, and none stands in the way of reading. Which ones a reader has found
 * is kept on their device only. EASTER-EGGS.md says where each one hides.
 *
 * The code holds only generic ones. Anything personal (a birthday, on a family's own book) is that
 * book's data, `Book.days`, which an owner sets in Manage and which reaches only the people the
 * book is shared with, under the same Firestore rules as the book.
 */

export type EggId = 'plant' | 'evening' | 'hop' | 'loupe' | 'bookworm' | 'fireflies' | 'bookplate' | 'special-day';

export const EGGS: readonly { id: EggId; name: string; hint: string }[] = [
  { id: 'plant', name: 'The plant blooms', hint: 'Something on the shelf likes a little attention.' },
  { id: 'evening', name: 'Evening on the shelf', hint: 'Knock three times on the name of the library.' },
  { id: 'hop', name: 'The books hop', hint: 'Drum on a shelf board, or try an old code on a keyboard.' },
  { id: 'loupe', name: 'A closer look', hint: 'Press and hold a picture.' },
  { id: 'bookworm', name: 'Past the end', hint: 'Keep turning after the back cover.' },
  { id: 'fireflies', name: 'Fireflies', hint: 'Linger on a page where it is night.' },
  { id: 'bookplate', name: 'The bookplate', hint: 'Knock three times on a book’s title while reading it.' },
  { id: 'special-day', name: 'A special day', hint: 'Some books know what day it is.' },
];

const FOUND_KEY = `${STORAGE_PREFIX}eggs`;
/** Sent on `window` the first time an egg is found; `detail` is its id. */
export const EGG_EVENT = 'storyshelf:egg';

/** A place to keep things: localStorage, or a stand-in in tests. */
export type Store = Pick<Storage, 'getItem' | 'setItem'>;

export function foundEggs(store: Store = localStorage): EggId[] {
  try {
    const raw = JSON.parse(store.getItem(FOUND_KEY) ?? '[]') as unknown;
    return Array.isArray(raw) ? EGGS.map((e) => e.id).filter((id) => raw.includes(id)) : [];
  } catch {
    return [];
  }
}

/** Marks an egg found, and announces it the first time only. */
export function findEgg(id: EggId, store: Store = localStorage): void {
  const found = foundEggs(store);
  if (found.includes(id)) return;
  try {
    store.setItem(FOUND_KEY, JSON.stringify([...found, id]));
  } catch {
    // Storage full or refused: the egg still shows, it just is not counted.
  }
  window.dispatchEvent(new CustomEvent<EggId>(EGG_EVENT, { detail: id }));
}

/** Counts quick taps: the returned function is true on the `n`th tap within `ms` of the first. */
export function tapCounter(n: number, ms = 1200, now: () => number = Date.now): () => boolean {
  let taps: number[] = [];
  return () => {
    const t = now();
    taps = [...taps.filter((at) => t - at < ms), t];
    if (taps.length < n) return false;
    taps = [];
    return true;
  };
}

/** The old code: up, up, down, down, left, right, left, right, B, A. */
export const OLD_CODE = ['arrowup', 'arrowup', 'arrowdown', 'arrowdown', 'arrowleft', 'arrowright', 'arrowleft', 'arrowright', 'b', 'a'] as const;

/** Watches keys for a sequence: the returned function is true on the key that completes it. */
export function keySequence(keys: readonly string[]): (key: string) => boolean {
  let recent: string[] = [];
  return (key) => {
    recent = [...recent, key.toLowerCase()].slice(-keys.length);
    if (recent.length < keys.length || recent.some((k, i) => k !== keys[i])) return false;
    recent = [];
    return true;
  };
}

// Special days.

/** A day a book marks every year, set by an owner: `on` is "MM-DD". */
export interface SpecialDay {
  on: string;
  note: string;
}

export const MAX_DAYS = 6;
export const NOTE_MAX = 80;
const MONTH_DAY = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/** A book's special days as stored, with anything malformed left out. */
export function cleanDays(raw: unknown): SpecialDay[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .flatMap((d: unknown) => {
      const { on, note } = (d ?? {}) as { on?: unknown; note?: unknown };
      return typeof on === 'string' && MONTH_DAY.test(on) && typeof note === 'string' && note.trim() ? [{ on, note: note.trim().slice(0, NOTE_MAX) }] : [];
    })
    .slice(0, MAX_DAYS);
}

const pad = (n: number) => String(n).padStart(2, '0');
export const monthDay = (d: Date) => `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const leapYear = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

/** Whether `on` ("MM-DD") is `now`'s date; 29 February falls on the 28th in other years. */
export function isDay(on: string, now: Date): boolean {
  const today = monthDay(now);
  return on === today || (on === '02-29' && today === '02-28' && !leapYear(now.getFullYear()));
}

export interface Occasion {
  kind: 'day' | 'shelf-day';
  note: string;
}

/** What today is for this book: one of its special days, or the day its pages came to the shelf, a year or more ago. */
export function occasionFor(book: Book, now: Date): Occasion | null {
  const day = book.days?.find((d) => isDay(d.on, now));
  if (day) return { kind: 'day', note: day.note };
  const e = book.edition;
  // Sample books and books drawn in the tab have no real publishing date.
  if (!e || e.direct) return null;
  const published = 'toDate' in e.published ? e.published.toDate() : e.published;
  const years = now.getFullYear() - published.getFullYear();
  if (years < 1 || !isDay(monthDay(published), now)) return null;
  return { kind: 'shelf-day', note: years === 1 ? 'These pages came to the shelf a year ago today.' : `These pages came to the shelf ${years} years ago today.` };
}

// Night-time pages.

/** Whether a page is a night-time scene: dark overall. `rgba` is a small sample of its pixels. */
export function isNightScene(rgba: ArrayLike<number>): boolean {
  let sum = 0;
  let n = 0;
  for (let i = 0; i + 2 < rgba.length; i += 4) {
    sum += (0.2126 * rgba[i]! + 0.7152 * rgba[i + 1]! + 0.0722 * rgba[i + 2]!) / 255;
    n++;
  }
  return n > 0 && sum / n < 0.3;
}

// The bookplate: a reader's own record of a book, on their device only.

export interface ReadingRecord {
  /** The edition the page times belong to; another edition starts them again. */
  v: string;
  opens: number;
  /** The first day this device opened the book, "YYYY-MM-DD". */
  since: string;
  /** Milliseconds spent on each page, by page index. */
  dwell: Record<string, number>;
}

/** A record per reader and book: people who share a device each have their own bookplate. */
const recordKey = (who: string, id: string) => `${STORAGE_PREFIX}record:${who}:${id}`;
const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** One look at a page counts for at most this long, so a book left open overnight is no favourite. */
export const DWELL_CAP_MS = 5 * 60_000;
/** A favourite page has held a reader at least this long. */
export const FAVOURITE_MS = 8_000;

export function readRecord(book: Book, who: string, store: Store = localStorage): ReadingRecord | null {
  try {
    const raw = JSON.parse(store.getItem(recordKey(who, book.id)) ?? 'null') as ReadingRecord | null;
    if (!raw || typeof raw.opens !== 'number' || typeof raw.since !== 'string') return null;
    const v = book.edition?.version ?? '';
    return { v, opens: raw.opens, since: raw.since, dwell: raw.v === v && raw.dwell && typeof raw.dwell === 'object' ? raw.dwell : {} };
  } catch {
    return null;
  }
}

function writeRecord(book: Book, who: string, rec: ReadingRecord, store: Store) {
  try {
    store.setItem(recordKey(who, book.id), JSON.stringify(rec));
  } catch {
    // Storage full or refused: the bookplate just knows less.
  }
}

/** Counts one opening of the book. */
export function countOpening(book: Book, who: string, now: Date, store: Store = localStorage): ReadingRecord {
  const rec = readRecord(book, who, store) ?? { v: book.edition?.version ?? '', opens: 0, since: isoDay(now), dwell: {} };
  const next = { ...rec, opens: rec.opens + 1 };
  writeRecord(book, who, next, store);
  return next;
}

/** Adds time spent looking at `pages` (story pages only; the caller leaves out the covers). */
export function addDwell(book: Book, who: string, pages: number[], ms: number, store: Store = localStorage): void {
  const rec = readRecord(book, who, store);
  if (!rec || pages.length === 0 || ms <= 0) return;
  const add = Math.min(ms, DWELL_CAP_MS);
  const dwell = { ...rec.dwell };
  for (const p of pages) dwell[p] = (dwell[p] ?? 0) + add;
  writeRecord(book, who, { ...rec, dwell }, store);
}

/** The page a reader has spent longest on, once it has held them a while; the lower page on a tie. */
export function favouritePage(rec: ReadingRecord): number | null {
  let best: number | null = null;
  for (const [page, ms] of Object.entries(rec.dwell)) {
    const p = Number(page);
    if (ms < FAVOURITE_MS) continue;
    if (best === null || ms > rec.dwell[best]! || (ms === rec.dwell[best] && p < best)) best = p;
  }
  return best;
}
