import { readingOrder } from './boxes';
import type { Book, Volume } from './library';

/**
 * The comics corner's arithmetic, kept apart from the screen so it can be tested: which books are
 * comics, how the wire rack is laid out for any number of them, and where it comes to rest.
 *
 * A comic is a book whose `kind` is "Comic". Comics stand on the rack instead of the shelf.
 *
 * The rack turns in columns: `position` 0 has column 0 in front, 1 has column 1. It may run past
 * the last column or below zero; the columns repeat, so the rack is full all the way round with one
 * comic as with a hundred. Only the columns facing the reader are drawn: a pocket is filled again
 * out of sight.
 */

export const isComic = (b: Pick<Book, 'kind'>): boolean => /^comics?$/i.test(b.kind?.trim() ?? '');

/** Comics that stand together: a series, or the comics without one, in its volumes. */
export interface ComicSeries {
  /** Undefined for the comics that belong to no series. */
  name?: string;
  volumes: { volume?: Volume; books: Book[] }[];
}

/**
 * The library's comics that can be read, by series and volume. A series stands where its earliest
 * comic does on the shelf, and so do the comics without one; inside it the volumes go by number,
 * and a volume's comics by their number in the series.
 */
export function comicSeries(books: Book[]): ComicSeries[] {
  const shelfOrder = books.filter((b) => isComic(b) && !!b.edition?.files.length).sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));
  const names = [...new Set(shelfOrder.map((b) => b.series))];
  return names.map((name) => {
    const own = shelfOrder.filter((b) => b.series === name);
    if (name === undefined) return { volumes: [{ books: own }] };
    const numbers = [...new Set(own.map((b) => b.volume?.number))].sort((a, b) => (a ?? Infinity) - (b ?? Infinity));
    return {
      name,
      volumes: numbers.map((n) => {
        const inIt = own.filter((b) => b.volume?.number === n).sort(readingOrder);
        const volume = inIt[0]!.volume;
        return { ...(volume ? { volume } : {}), books: inIt };
      }),
    };
  });
}

/** The same comics in one row, as they stand on the rack. Anything else stays on the shelf. */
export const comicsOf = (books: Book[]): Book[] => comicSeries(books).flatMap((s) => s.volumes.flatMap((v) => v.books));

/**
 * The same story told the other way, among the books this reader can read: a storybook's comic, or a
 * comic's storybook. It is enough that one of the two names the other (`alsoAs`).
 */
export function counterpart(book: Book, books: Book[]): Book | undefined {
  const pairs = books.filter((b) => b.id !== book.id && isComic(b) !== isComic(book) && !!b.edition?.files.length);
  return pairs.find((b) => b.id === book.alsoAs) ?? pairs.find((b) => b.alsoAs === book.id);
}

/** Where a whole series is told the other way: the first counterpart one of its books has. */
export function otherSide(series: Book[], books: Book[]): Book | undefined {
  for (const b of series) {
    const other = counterpart(b, books);
    if (other) return other;
  }
  return undefined;
}

/** The rack's foot, and the space under each pocket, in pixels. */
export const FOOT = 46;
const GAP = 22;

export interface Rack {
  tiers: number;
  /** Columns of comics before they repeat. */
  columns: number;
  /** Degrees from one column to the next. */
  step: number;
  /** One pocket, the space under it, how far it stands from the pole, and the rings' reach, in pixels. */
  w: number;
  h: number;
  gap: number;
  r: number;
  ring: number;
}

/**
 * Sides of the rack: as many as let its comics repeat without one showing twice at rest. Four for a
 * single comic, so that nothing but its cover shows; on a wide screen more, once there are comics
 * enough.
 */
const sidesFor = (columns: number, wide: boolean) => (columns === 1 ? 4 : columns <= 3 ? 6 : columns >= 5 && wide ? 9 : 7);

/** The rack's shape around pockets this wide. */
export function around(columns: number, wide: boolean, w: number): Pick<Rack, 'step' | 'r' | 'ring'> {
  const sides = sidesFor(columns, wide);
  const r = (0.53 * w) / Math.tan(Math.PI / sides);
  return { step: 360 / sides, r, ring: Math.hypot(r, w / 2) * 1.04 };
}

/** A rack for `n` comics in a space this large: one tier for a few, up to three. */
export function rackFor(n: number, width: number, height: number): Rack {
  const wide = width > height * 1.2;
  const tiers = height < 420 || n <= 4 ? 1 : n <= 10 || wide || height < 560 ? 2 : 3;
  const columns = Math.max(1, Math.ceil(n / tiers));
  const unit = around(columns, wide, 1);
  const h = Math.min((height - FOOT) / tiers - GAP, ((width - 16) / (2 * unit.ring)) * 1.5, 600);
  const w = h / 1.5;
  return { tiers, columns, w, h, gap: GAP, ...around(columns, wide, w) };
}

/** The small rack beside the shelf: the first few comics, on two tiers where there is room and there are enough. */
export function standFor(n: number, small: boolean): Rack {
  const w = small ? 62 : 84;
  const tiers = !small && n >= 6 ? 2 : 1;
  const columns = Math.max(1, Math.min(3, Math.ceil(n / tiers)));
  return { tiers, columns, w, h: w * 1.5, gap: 14, ...around(columns, false, w) };
}

export const modulo = (a: number, n: number) => ((a % n) + n) % n;

/** The comic in a pocket, as an index into the comics, or null for an empty pocket. */
export function pocket(rack: Rack, tier: number, column: number, n: number): number | null {
  const i = tier * rack.columns + modulo(column, rack.columns);
  return i < n ? i : null;
}

/** Whether a column is the one to open its comics from, with the rack resting at `at`: a comic that repeats has one. */
export const isFirstCopy = (rack: Rack, column: number, at: number): boolean => column >= at - rack.columns / 2 && column < at + rack.columns / 2;

/** The columns facing the reader at `position`. */
export function facing(rack: Rack, position: number): number[] {
  const reach = Math.ceil(90 / rack.step);
  const mid = Math.round(position);
  return Array.from({ length: 2 * reach + 1 }, (_, i) => mid - reach + i);
}

/** Whether two comics rest side by side, with the edge between them in front. */
const paired = (rack: Rack) => rack.tiers === 1 && rack.columns === 2;

/** The resting place nearest to `position`; with `by`, the next one that way from it. */
export function rest(rack: Rack, position: number, by: -1 | 0 | 1 = 0): number {
  // Columns between two rests, and the first of them.
  const [every, first] = paired(rack) ? [2, 0.5] : [1, 0];
  const at = (position - first) / every;
  const stop = by === 0 ? Math.round(at) : by === 1 ? Math.floor(at + 0.01) + 1 : Math.ceil(at - 0.01) - 1;
  return stop * every + first;
}

/** Where the rack stands when the corner opens. */
export const firstRest = (rack: Rack): number => rest(rack, 0);

/** A swipe's speed carries the rack on: where it would come to rest, let go at `position` moving at `speed` columns a second. */
export const thrown = (rack: Rack, position: number, speed: number): number => rest(rack, position + speed * 0.28);

/** One moment of the rack turning towards `target`: a spring that overshoots a little. */
export function swing(position: number, speed: number, target: number, seconds: number): { position: number; speed: number } {
  // Small steps, so a slow frame cannot throw it off.
  const steps = Math.max(1, Math.ceil(seconds / 0.008));
  const dt = Math.min(seconds, 0.1) / steps;
  for (let i = 0; i < steps; i++) {
    speed += (80 * (target - position) - 14 * speed) * dt;
    position += speed * dt;
  }
  return { position, speed };
}

/** The laid-out page: between two covers in a row, and between two rows (so that two by two covers have a cover's shape). */
export const GUTTER = 14;
export const ROW_GUTTER = GUTTER * 1.5;
/** The narrowest a cover is laid out, unless the screen is too narrow for three. */
const LEAST = 104;

export interface PagePlan {
  columns: number;
  /** Width of one cover; the first is two by two. */
  cell: number;
  /** Panels left over on the last row, filled with colour. */
  spare: number;
}

/** The laid-out page for three comics or more: the largest covers that show all at once, or else a page that scrolls. */
export function pageFor(n: number, width: number, height: number): PagePlan {
  const plan = (columns: number, within: number): PagePlan => {
    const rows = Math.max(2, Math.ceil((n + 3) / columns));
    const across = (width - (columns - 1) * GUTTER) / columns;
    const down = (within - (rows - 1) * ROW_GUTTER) / rows / 1.5;
    return { columns, cell: Math.floor(Math.min(across, down)), spare: rows * columns - (n + 3) };
  };
  const most = Math.max(3, Math.floor((width + GUTTER) / (LEAST + GUTTER)));
  const all = Array.from({ length: most - 2 }, (_, i) => plan(i + 3, height));
  const best = all.reduce((a, b) => (b.cell > a.cell ? b : a));
  return best.cell >= Math.min(LEAST, plan(3, Infinity).cell) ? best : plan(Math.max(3, Math.floor((width + GUTTER) / (LEAST * 1.3 + GUTTER))), Infinity);
}
