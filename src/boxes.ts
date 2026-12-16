import type { Book } from './library';

/**
 * How the shelf arranges a library (README "Reading"). Up to BOX_THRESHOLD readable books stand
 * on a plain shelf, a series between two bookends. Above it, each series goes into its own box set,
 * a book without a series into a box for its kind, and a book with neither into "More books".
 */

/** More readable books than this, and the shelf turns into box sets. */
export const BOX_THRESHOLD = 12;

/** The limits on a book's shelf fields; firestore.rules, scripts/publish.ts and the demo's bundles check the same. */
export const FIELD_MAX = { series: 60, kind: 40, ages: 10 } as const;

/** A shelf field's text, trimmed, or undefined when it is empty, too long or not text. */
export function cleanText(v: unknown, max: number): string | undefined {
  if (typeof v !== 'string') return undefined;
  const t = v.trim();
  return t && t.length <= max ? t : undefined;
}

/** A book's series, number in it, kind and ages, only those set and valid. */
export function shelfFields(d: Record<string, unknown>): Pick<Book, 'series' | 'seriesOrder' | 'kind' | 'ages'> {
  const series = cleanText(d.series, FIELD_MAX.series);
  const kind = cleanText(d.kind, FIELD_MAX.kind);
  const ages = cleanText(d.ages, FIELD_MAX.ages);
  const seriesOrder = typeof d.seriesOrder === 'number' && Number.isFinite(d.seriesOrder) ? d.seriesOrder : undefined;
  return {
    ...(series ? { series } : {}),
    ...(seriesOrder !== undefined ? { seriesOrder } : {}),
    ...(kind ? { kind } : {}),
    ...(ages ? { ages } : {}),
  };
}

export const MORE_BOOKS = 'More books';
export const FAVOURITES = 'Favourites';

/** The cloth of a box that holds a kind of book, or the favourites. */
const KIND_CLOTH = '#8a6a4a';
const FAVOURITES_CLOTH = '#a64b42';

export interface BoxSet {
  /** Stable across renders: `series:<name>`, `kind:<name>`, `more` or `favourites`. */
  id: string;
  type: 'series' | 'kind' | 'more' | 'favourites';
  name: string;
  /** In reading order (series and kinds), or the order they were chosen in (favourites). */
  books: Book[];
  cloth: string;
}

/** Whether a library this size stands in boxes. */
export function boxed(books: Book[]): boolean {
  return readable(books).length > BOX_THRESHOLD;
}

export function readable(books: Book[]): Book[] {
  return books.filter((b) => !!b.edition?.files.length);
}

/** Reading order inside a box: number in the series, then shelf order, then title. */
export function readingOrder(a: Book, b: Book): number {
  const sa = a.seriesOrder ?? Infinity;
  const sb = b.seriesOrder ?? Infinity;
  if (sa !== sb) return sa < sb ? -1 : 1;
  return a.order - b.order || a.title.localeCompare(b.title);
}

const firstOrder = (books: Book[]) => Math.min(...books.map((b) => b.order));

/**
 * The library's boxes: one per series, then one per kind for books without a series, then "More
 * books" for books with neither. Series and kinds stand in the order of their earliest book on
 * the shelf, then by name.
 */
export function boxesFor(books: Book[]): BoxSet[] {
  const series = new Map<string, Book[]>();
  const kinds = new Map<string, Book[]>();
  const more: Book[] = [];
  for (const b of books) {
    if (b.series) series.set(b.series, [...(series.get(b.series) ?? []), b]);
    else if (b.kind) kinds.set(b.kind, [...(kinds.get(b.kind) ?? []), b]);
    else more.push(b);
  }
  const ordered = (groups: Map<string, Book[]>) => [...groups].map(([name, bs]) => [name, [...bs].sort(readingOrder)] as const).sort(([na, a], [nb, b]) => firstOrder(a) - firstOrder(b) || na.localeCompare(nb));
  return [
    ...ordered(series).map(([name, bs]): BoxSet => ({ id: `series:${name}`, type: 'series', name, books: bs, cloth: bs[0]!.cloth })),
    ...ordered(kinds).map(([name, bs]): BoxSet => ({ id: `kind:${name}`, type: 'kind', name, books: bs, cloth: KIND_CLOTH })),
    ...(more.length ? [{ id: 'more', type: 'more' as const, name: MORE_BOOKS, books: [...more].sort(readingOrder), cloth: KIND_CLOTH }] : []),
  ];
}

/** The favourites box: the chosen books still on the shelf, in the order they were chosen. */
export function favouritesBox(books: Book[], ids: string[]): BoxSet {
  const byId = new Map(books.map((b) => [b.id, b]));
  return { id: 'favourites', type: 'favourites', name: FAVOURITES, books: ids.flatMap((id) => byId.get(id) ?? []), cloth: FAVOURITES_CLOTH };
}

/** "0-3" before "2-5" before "4-7" before "10+": by the first number, then the text. */
function byAge(a: string, b: string): number {
  const n = (s: string) => Number(/\d+/.exec(s)?.[0] ?? Infinity);
  return n(a) - n(b) || a.localeCompare(b);
}

/** The ages the books are for, each once, youngest first. */
export function agesOf(books: Book[]): string[] {
  return [...new Set(books.flatMap((b) => (b.ages ? [b.ages] : [])))].sort(byAge);
}

/** Whether the shelf offers age chips: boxes, and at least two ages to choose between. */
export function showsAges(books: Book[]): boolean {
  return boxed(books) && agesOf(readable(books)).length >= 2;
}

/** The boxes with only the books for `age` (null: every book); a box left empty goes. */
export function filterByAge(boxes: BoxSet[], age: string | null): BoxSet[] {
  if (!age) return boxes;
  return boxes.flatMap((box) => {
    const books = box.books.filter((b) => b.ages === age);
    return books.length ? [{ ...box, books }] : [];
  });
}

/** One item on a plain shelf: a book, or a bookend at the start or end of a series. */
export type PlainItem = { book: Book } | { bookend: 'start' | 'end'; series: string };

/**
 * A plain shelf's books in shelf order, except that a series stands together, in reading order,
 * where its earliest book would, between two bookends. A series of one book needs no bookends.
 */
export function plainItems(books: Book[]): PlainItem[] {
  const sorted = [...books].sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));
  const placed = new Set<string>();
  const items: PlainItem[] = [];
  for (const b of sorted) {
    if (!b.series) {
      items.push({ book: b });
      continue;
    }
    if (placed.has(b.series)) continue;
    placed.add(b.series);
    const run = sorted.filter((x) => x.series === b.series).sort(readingOrder);
    if (run.length < 2) {
      items.push({ book: b });
      continue;
    }
    items.push({ bookend: 'start', series: b.series }, ...run.map((book) => ({ book })), { bookend: 'end', series: b.series });
  }
  return items;
}
