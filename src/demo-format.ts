import { BOOK_ID, FIELD_MAX, shelfFields } from './boxes';
import type { ArtEdition, Book } from './library';
import type { Box } from './shape';

/**
 * The demo's sample-book bundles (README "The demo"), as scripts/demo-bundle.ts writes them and
 * the app reads them from the samples Worker (samples/wrangler.toml), which serves demo/:
 *
 *   shelf.json                      every book and its editions
 *   <book>/<edition>/manifest.json  one edition
 *   <book>/<edition>/p000.webp …    its pages in reading order: cover, single pages, back cover
 */
export const DEMO_FORMAT = 'story-shelf-demo/1';

/** Where a book stands on a large shelf (src/boxes.ts), each optional; the same in all its editions. */
export interface DemoPlace {
  series?: string;
  seriesOrder?: number;
  kind?: string;
  ages?: string;
  /** The id of the book that tells the same story another way (a storybook's comic, a comic's storybook). */
  alsoAs?: string;
}

export interface DemoManifest extends DemoPlace {
  format: typeof DEMO_FORMAT;
  book: string;
  title: string;
  cloth: string;
  /** Where the book stands on the shelf; the same in all its editions. */
  order: number;
  edition: string;
  /** How the edition is named in the reader, such as "Watercolour". */
  label: string;
  /** Optional: which edition leads. The lowest rank is the default; unranked editions follow, by id. */
  rank?: number;
  /** Page files in reading order. */
  pages: string[];
  /** Pixels across each page. */
  size: number;
  /** Optional: a page's width and height in any unit, such as [6, 9]; square when left out. The same in all the book's editions. */
  trim?: [number, number];
  /** Optional: the views of a page to show one at a time, by page file, as fractions of the page in reading order (src/shape.ts). */
  panels?: Record<string, Box[]>;
  /** All pages together, in bytes: what one full read of the edition transfers from the samples Worker. */
  bytes: number;
}

export interface DemoShelf {
  format: typeof DEMO_FORMAT;
  books: ({
    id: string;
    title: string;
    cloth: string;
    order: number;
    /** In rank order; the first is the default. `version` is a hash of the edition's files, for cache-busting URLs. */
    editions: { id: string; label: string; pages: number; bytes: number; version: string }[];
  } & DemoPlace)[];
}

/** Every key a manifest may have: what scripts/demo-bundle.ts writes. */
const MANIFEST_KEYS: ReadonlySet<string> = new Set<keyof DemoManifest>(['format', 'book', 'title', 'cloth', 'order', 'edition', 'label', 'rank', 'pages', 'size', 'trim', 'panels', 'bytes', 'series', 'seriesOrder', 'kind', 'ages', 'alsoAs']);

/**
 * Why a manifest must not be published, or null. A preview (a bundle made with pages not yet signed
 * or lettered) never ships, and a key this format does not define means the manifest was made or
 * changed by something other than the bundler.
 */
export function manifestRefusal(m: object): string | null {
  if ('preview' in m) return 'it is a preview (pages not signed or lettered), and a preview never ships';
  const extra = Object.keys(m).filter((k) => !MANIFEST_KEYS.has(k));
  return extra.length ? `keys this format does not define: ${extra.join(', ')}` : null;
}

/** A manifest's place on a large shelf: only the keys it has, always in the same order. */
export function placeOf(m: DemoPlace): DemoPlace {
  return {
    ...(m.series === undefined ? {} : { series: m.series }),
    ...(m.seriesOrder === undefined ? {} : { seriesOrder: m.seriesOrder }),
    ...(m.kind === undefined ? {} : { kind: m.kind }),
    ...(m.ages === undefined ? {} : { ages: m.ages }),
    ...(m.alsoAs === undefined ? {} : { alsoAs: m.alsoAs }),
  };
}

/** Why the place of `book` cannot be used, or null: the same limits as the family library's (firestore.rules). */
export function placeRefusal(m: DemoPlace, book: string): string | null {
  for (const [key, max] of (['series', 'kind', 'ages'] as const).map((k) => [k, FIELD_MAX[k]] as const)) {
    const v: unknown = m[key];
    if (v !== undefined && (typeof v !== 'string' || v !== v.trim() || !v || v.length > max)) return `${key} is 1 to ${max} characters, with no space at either end`;
  }
  if (m.seriesOrder !== undefined && !Number.isFinite(m.seriesOrder)) return 'seriesOrder is a number';
  if (m.seriesOrder !== undefined && m.series === undefined) return 'seriesOrder needs a series';
  if (m.alsoAs !== undefined && !(typeof m.alsoAs === 'string' && BOOK_ID.test(m.alsoAs) && m.alsoAs !== book)) return `alsoAs is another book's id: it matches ${BOOK_ID}`;
  return null;
}

/** A book on the sample shelf, from its entry in shelf.json and its editions, the leading one first. */
export function demoBook(b: DemoShelf['books'][number], editions: ArtEdition[]): Book {
  return { id: b.id, title: b.title, cloth: b.cloth, order: b.order, ...shelfFields({ ...b }), edition: editions[0]?.edition ?? null, ...(editions.length > 1 ? { editions } : {}) };
}
