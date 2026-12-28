import { fits, MIN_ASPECT } from './shape';

/**
 * How a book's PDF pages become reading pages, shared by publishing in the browser and by the
 * sample-book bundler (scripts/demo-bundle.ts).
 */

/** Pixels across each page. A square page is as tall; a taller one keeps its shape. */
export const PAGE_PX = 1600;
/** A PDF page at least this many times as wide as one reading page is a two-page spread. */
export const SPREAD_RATIO = 1.8;

export const pageHeight = (aspect: number) => Math.round(PAGE_PX / aspect);

/** The reading pages' shape, from the cover's size: square unless the cover is a tall page. */
export function coverAspect(width: number, height: number): number {
  const a = width / height;
  return a >= MIN_ASPECT && a < 0.99 ? a : 1;
}

/** Why a PDF cannot be published, from its pages' sizes, or null: every page, or half of a spread, has the cover's shape. */
export function pagesRefusal(sizes: { w: number; h: number }[]): string | null {
  const cover = sizes[0];
  if (!cover) return 'The PDF has no pages';
  const aspect = coverAspect(cover.w, cover.h);
  const odd = sizes.findIndex(({ w, h }) => splitPlan(w, h, aspect).some((part) => !fits(part.w, h, aspect)));
  return odd === -1 ? null : `Page ${odd + 1} of the PDF is not the same shape as its cover`;
}

/** Cuts the drawn PDF page into reading-order pages: two for a spread, one otherwise. */
export function splitPlan(width: number, height: number, aspect = 1): { x: number; w: number }[] {
  if (width / height >= SPREAD_RATIO * aspect) return [{ x: 0, w: width / 2 }, { x: width / 2, w: width / 2 }];
  return [{ x: 0, w: width }];
}
