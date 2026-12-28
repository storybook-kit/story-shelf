/**
 * A book's page shape and its comic panels, shared by the app and by both bundlers
 * (scripts/publish.ts, scripts/demo-bundle.ts). Pages are square unless the book says otherwise.
 *
 * A manifest gives them as `trim`, the page's width and height in any unit ([6, 9]), and `panels`,
 * keyed by page file, each box [x, y, width, height] as fractions of the whole page, in reading
 * order. Boxes may overlap and need not be drawn panels: each is one view of the page. A book keeps them as `aspect` (width over height) and `panels` keyed by page index, each
 * page's boxes end to end in one list, since Firestore holds no list inside a list.
 */

/** Width over height of the narrowest page a book may have; the widest is square. */
export const MIN_ASPECT = 0.5;
export const MAX_PANELS = 24;
/** How far a page image may be from the book's shape, as a part of it. */
const TOLERANCE = 0.01;

export type Box = [number, number, number, number];
export type Panels = Record<string, number[]>;

/** The aspect a book lays its pages out by: its own, or square when it has none (or one no page may have). */
export const pageAspect = (e: { aspect?: unknown } | null | undefined): number =>
  typeof e?.aspect === 'number' && e.aspect >= MIN_ASPECT && e.aspect <= 1 ? e.aspect : 1;

/** Whether a page image of this size has the book's shape. */
export const fits = (w: number, h: number, aspect: number): boolean => Math.abs(w / h / aspect - 1) <= TOLERANCE;

/** A manifest's `trim` as an aspect; square when left out. Throws with what is wrong. */
export function aspectOfTrim(trim: unknown): number {
  if (trim === undefined) return 1;
  if (!Array.isArray(trim) || trim.length !== 2 || !trim.every((n) => typeof n === 'number' && Number.isFinite(n) && n > 0)) throw new Error('trim is [width, height], both above 0');
  const aspect = (trim[0] as number) / (trim[1] as number);
  if (aspect < MIN_ASPECT || aspect > 1) throw new Error(`trim is square or tall: width over height from ${MIN_ASPECT} to 1`);
  return aspect;
}

export function isBox(b: unknown): b is Box {
  if (!Array.isArray(b) || b.length !== 4 || !b.every((n) => typeof n === 'number' && Number.isFinite(n))) return false;
  const [x, y, w, h] = b as Box;
  // A little over 1 is a rounded fraction, not a box off the page.
  return x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= 1.001 && y + h <= 1.001;
}

/** A manifest's `panels` as a book keeps them; undefined when there are none. Throws with what is wrong. */
export function panelsByIndex(panels: unknown, pages: string[]): Panels | undefined {
  if (panels === undefined) return undefined;
  if (!panels || typeof panels !== 'object' || Array.isArray(panels)) throw new Error('panels is keyed by page file');
  const out: Panels = {};
  for (const [file, boxes] of Object.entries(panels)) {
    const n = pages.indexOf(file);
    if (n === -1) throw new Error(`panels names ${file}, which is not a page`);
    if (!Array.isArray(boxes) || boxes.length < 1 || boxes.length > MAX_PANELS) throw new Error(`panels: ${file} has 1 to ${MAX_PANELS} boxes`);
    boxes.forEach((b, i) => {
      if (!isBox(b)) throw new Error(`panels: ${file} box ${i + 1} is [x, y, width, height], fractions of the page and inside it`);
    });
    out[n] = (boxes as Box[]).flat();
  }
  return Object.keys(out).length ? out : undefined;
}

/** A command line's trim, `6x9`, as a manifest gives it. */
export function parseTrim(text: string): [number, number] {
  const m = /^\s*(\d+(?:\.\d+)?)\s*[x×,]\s*(\d+(?:\.\d+)?)\s*$/i.exec(text);
  if (!m) throw new Error('give <width>x<height>, such as 6x9');
  return [Number(m[1]), Number(m[2])];
}

/** What a book keeps of its shape: nothing for a square book without panels. */
export function shapeFields(aspect: number, panels: Panels | undefined): { aspect?: number; panels?: Panels } {
  return { ...(aspect === 1 ? {} : { aspect }), ...(panels ? { panels } : {}) };
}
