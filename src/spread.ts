/**
 * How a book's PDF pages become reading pages, shared by publishing in the browser and by the
 * sample-book bundler (scripts/demo-bundle.ts).
 */

/** Pixels along each page's side. */
export const PAGE_PX = 1600;
/** A PDF page at least this many times as wide as it is tall is a two-page spread. */
export const SPREAD_RATIO = 1.8;

/** Cuts the drawn PDF page into reading-order pages: two for a spread, one otherwise. */
export function splitPlan(width: number, height: number): { x: number; w: number }[] {
  if (width / height >= SPREAD_RATIO) return [{ x: 0, w: width / 2 }, { x: width / 2, w: width / 2 }];
  return [{ x: 0, w: width }];
}
