import type { Box, Panels } from './shape';

/**
 * Reading a comic one view at a time (panel by panel): which views a page has, the way through
 * them, and where a page lies on the screen to show one. Kept apart from the screen so it can be
 * tested, and so any screen can use it.
 */

const WHOLE: Box = [0, 0, 1, 1];
/** How much larger than the whole page a small view may be shown: past this the picture turns soft. */
const MAX_ZOOM = 4;

/** A place in the book: a page, and one of its views. */
export interface Place {
  page: number;
  view: number;
}

/** The views of page `n`, in reading order: the whole page when it has none of its own. */
export function viewsOf(panels: Panels | undefined, n: number): Box[] {
  const flat = panels?.[n];
  if (!Array.isArray(flat) || flat.length < 4) return [WHOLE];
  return Array.from({ length: Math.floor(flat.length / 4) }, (_, i) => flat.slice(4 * i, 4 * i + 4) as Box);
}

/** The last view of page `n`. */
export const lastView = (panels: Panels | undefined, n: number): Place => ({ page: n, view: viewsOf(panels, n).length - 1 });

/**
 * The next view, or the one before: on to the next page after a page's last, back to the last of
 * the page before. The story runs from page 1 to page `story`; past either end lies a cover.
 */
export function step(panels: Panels | undefined, { page, view }: Place, by: 1 | -1, story: number): Place | 'cover' | 'back cover' {
  if (by === 1) {
    if (view + 1 < viewsOf(panels, page).length) return { page, view: view + 1 };
    return page < story ? { page: page + 1, view: 0 } : 'back cover';
  }
  if (view > 0) return { page, view: view - 1 };
  return page > 1 ? lastView(panels, page - 1) : 'cover';
}

/** "Panel 2 of 5"; nothing for a page shown whole. */
export function panelLabel(panels: Panels | undefined, { page, view }: Place): string | null {
  const views = viewsOf(panels, page).length;
  return views > 1 ? `Panel ${view + 1} of ${views}` : null;
}

/** The whole page's place on a screen of this size, in pixels, that shows `box` as large as fits, in the middle. */
export function placePage([x, y, w, h]: Box, aspect: number, width: number, height: number): { x: number; y: number; width: number; height: number } {
  const whole = Math.min(width, height * aspect);
  const pageW = Math.min(width / w, (height * aspect) / h, whole * MAX_ZOOM);
  const pageH = pageW / aspect;
  return { x: width / 2 - (x + w / 2) * pageW, y: height / 2 - (y + h / 2) * pageH, width: pageW, height: pageH };
}
