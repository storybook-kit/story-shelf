/**
 * The demo's sample-book bundles (README "The demo"), as scripts/demo-bundle.ts writes them and
 * the app reads them from the samples Worker (samples/wrangler.toml), which serves demo/:
 *
 *   shelf.json                      every book and its editions
 *   <book>/<edition>/manifest.json  one edition
 *   <book>/<edition>/p000.webp …    its pages in reading order: cover, single pages, back cover
 */
export const DEMO_FORMAT = 'story-shelf-demo/1';

export interface DemoManifest {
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
  /** Pixels along each square page's side. */
  size: number;
  /** All pages together, in bytes: what one full read of the edition transfers from the samples Worker. */
  bytes: number;
}

export interface DemoShelf {
  format: typeof DEMO_FORMAT;
  books: {
    id: string;
    title: string;
    cloth: string;
    order: number;
    /** In rank order; the first is the default. `version` is a hash of the edition's files, for cache-busting URLs. */
    editions: { id: string; label: string; pages: number; bytes: number; version: string }[];
  }[];
}
