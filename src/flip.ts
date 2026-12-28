/**
 * The flip-book's arithmetic, kept apart from the screen so it can be tested.
 *
 * A book is a stack of leaves. In a spread (two pages side by side) leaf i carries page 2i on its
 * front and page 2i+1 on its back, so the cover stands alone on the right when closed and the back
 * cover alone on the left at the end. On a narrow screen each leaf carries one page.
 *
 * `turned` is how many leaves lie on the left: 0 is closed, `leafCount` is the back cover.
 */

export type Mode = 'spread' | 'single';

export const leafCount = (pages: number, mode: Mode) => (mode === 'spread' ? Math.ceil(pages / 2) : pages);

export function faces(leaf: number, pages: number, mode: Mode): { front: number | null; back: number | null } {
  if (mode === 'single') return { front: leaf < pages ? leaf : null, back: null };
  const front = 2 * leaf;
  const back = 2 * leaf + 1;
  return { front: front < pages ? front : null, back: back < pages ? back : null };
}

/** Leaves on the right stack with the next one on top; leaves on the left with the last turned on top. */
export function stackOrder(leaf: number, turned: number, count: number): number {
  return leaf < turned ? leaf + 1 : count - leaf;
}

/** The pages showing at `turned`, as page indexes (null for no page on that side). */
export function showing(turned: number, pages: number, mode: Mode): { left: number | null; right: number | null } {
  if (mode === 'single') return { left: null, right: turned < pages ? turned : null };
  const left = turned > 0 ? 2 * turned - 1 : null;
  const right = 2 * turned < pages ? 2 * turned : null;
  return { left: left !== null && left < pages ? left : null, right };
}

/** Where a spread book sits: shifted so a lone cover or back cover is centred. In page widths. */
export function bookShift(turned: number, count: number, mode: Mode): number {
  if (mode === 'single') return 0;
  if (turned === 0) return -0.5;
  if (turned >= count) return 0.5;
  return 0;
}

/** Whether a page is near enough to the open spread to load its image. */
export function isNear(page: number | null, turned: number, mode: Mode, reach = 3): boolean {
  if (page === null) return false;
  const at = mode === 'spread' ? 2 * turned : turned;
  return page >= at - reach - 1 && page <= at + reach;
}

/** A reader-facing label: "Cover", "Pages 4–5 of 126", "Back cover". */
export function pageLabel(turned: number, pages: number, mode: Mode): string {
  const { left, right } = showing(turned, pages, mode);
  if (turned === 0) return 'Cover';
  if (mode === 'spread' && right === null && left === pages - 1) return 'Back cover';
  if (mode === 'single' && right === pages - 1) return 'Back cover';
  const shown = [left, right].filter((p): p is number => p !== null).map((p) => p);
  if (shown.length === 2) return `Pages ${shown[0]}–${shown[1]} of ${pages - 2}`;
  return `Page ${shown[0]} of ${pages - 2}`;
}

/**
 * Whether a saved page reaches the end of the book: the last story page or the back cover. A place
 * is saved as the page itself, or a spread's right-hand page. A finished book opens at the start.
 */
export const finishedAt = (page: number, pages: number) => page >= pages - 2;

export const clampTurned = (n: number, count: number) => Math.max(0, Math.min(count, Math.round(n)));

/**
 * The last place a reader can turn to: the back cover. A spread shows it once every leaf is
 * turned; one page at a time it is the last leaf itself, still unturned.
 */
export const lastTurn = (pages: number, mode: Mode) => (mode === 'spread' ? leafCount(pages, mode) : Math.max(0, pages - 1));

/** How far the book is turned with this page showing. */
export const turnedForPage = (page: number, mode: Mode) => (mode === 'spread' ? Math.ceil(page / 2) : page);
