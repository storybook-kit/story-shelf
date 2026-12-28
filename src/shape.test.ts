import { describe, expect, test } from 'bun:test';
import { aspectOfTrim, fits, pageAspect, panelsByIndex, parseTrim } from './shape';
import { coverAspect, pageHeight, pagesRefusal, splitPlan } from './spread';
import { readerGeometry } from './ui/geometry';

describe('shape', () => {
  test('trim is square when left out, or tall down to twice as high as wide', () => {
    expect(aspectOfTrim(undefined)).toBe(1);
    expect(aspectOfTrim([6, 9])).toBeCloseTo(2 / 3);
    expect(aspectOfTrim([1, 2])).toBe(0.5);
    for (const bad of [[9, 6], [1, 3], [6], [0, 9], ['6', '9'], [Number.NaN, 9], null, '6x9']) expect(() => aspectOfTrim(bad)).toThrow();
  });

  test('a trim on the command line', () => {
    for (const text of ['6x9', '6X9', ' 6 x 9 ', '6,9', '6×9']) expect(parseTrim(text)).toEqual([6, 9]);
    expect(parseTrim('6.5x9')).toEqual([6.5, 9]);
    for (const bad of ['6', '6x', 'tall', '6x9x3', '']) expect(() => parseTrim(bad)).toThrow('such as 6x9');
  });

  test('a book whose aspect cannot be used is laid out square', () => {
    expect(pageAspect({ aspect: 2 / 3 })).toBeCloseTo(2 / 3);
    for (const e of [null, undefined, {}, { aspect: 0 }, { aspect: 3 }, { aspect: '0.6' }]) expect(pageAspect(e)).toBe(1);
  });

  test('a page image fits its book within one percent', () => {
    expect(fits(1600, 2400, 2 / 3)).toBe(true);
    expect(fits(1600, 2390, 2 / 3)).toBe(true);
    expect(fits(1600, 2300, 2 / 3)).toBe(false);
    expect(fits(1600, 1600, 2 / 3)).toBe(false);
  });

  test('views may overlap, and are kept by page index', () => {
    const pages = ['a.webp', 'b.webp'];
    expect(panelsByIndex({ 'b.webp': [[0, 0, 1, 0.6], [0, 0.4, 1, 0.6]] }, pages)).toEqual({ 1: [0, 0, 1, 0.6, 0, 0.4, 1, 0.6] });
    expect(panelsByIndex(undefined, pages)).toBeUndefined();
    expect(panelsByIndex({}, pages)).toBeUndefined();
    const box = [0, 0, 1, 1];
    for (const bad of [[], { 'c.webp': [box] }, { 'a.webp': [] }, { 'a.webp': [[0, 0, 1]] }, { 'a.webp': [[0.5, 0, 0.6, 1]] }, { 'a.webp': [[0, 0, 0, 1]] }, { 'a.webp': [[-0.1, 0, 1, 1]] }, { 'a.webp': Array(25).fill(box) }]) {
      expect(() => panelsByIndex(bad, pages)).toThrow();
    }
  });
});

describe('PDF pages', () => {
  test('a page of another shape than the cover refuses the PDF; halves of a spread count as pages', () => {
    const tall = { w: 432, h: 648 };
    expect(pagesRefusal([tall, { w: 864, h: 648 }, tall])).toBeNull();
    expect(pagesRefusal([{ w: 864, h: 864 }, { w: 1728, h: 864 }, { w: 864, h: 864 }])).toBeNull();
    expect(pagesRefusal([tall, tall, { w: 648, h: 648 }])).toContain('Page 3');
    expect(pagesRefusal([])).not.toBeNull();
  });

  test("the cover's shape is every page's; a spread is two of them side by side", () => {
    expect(coverAspect(432, 648)).toBeCloseTo(2 / 3);
    expect(coverAspect(864, 864)).toBe(1);
    expect(coverAspect(1728, 864)).toBe(1);
    expect(pageHeight(1)).toBe(1600);
    expect(pageHeight(2 / 3)).toBe(2400);
    expect(splitPlan(3200, 1600)).toHaveLength(2);
    expect(splitPlan(3200, 2400)).toHaveLength(1);
    expect(splitPlan(3200, 2400, 2 / 3)).toEqual([{ x: 0, w: 1600 }, { x: 1600, w: 1600 }]);
    expect(splitPlan(1600, 2400, 2 / 3)).toEqual([{ x: 0, w: 1600 }]);
  });
});

describe('the reading room', () => {
  const tall = 2 / 3;
  test('square books are laid out as before', () => {
    expect(readerGeometry(390, 844)).toMatchObject({ mode: 'single', page: 358, height: 358 });
    expect(readerGeometry(1280, 800)).toMatchObject({ mode: 'spread', page: 592, height: 592 });
  });
  test('a tall page fills the width of a phone, and pairs up only where both pages are large', () => {
    expect(readerGeometry(390, 844, tall)).toMatchObject({ mode: 'single', page: 358, height: 537 });
    expect(readerGeometry(768, 1024, tall).mode).toBe('single');
    expect(readerGeometry(1024, 768, tall).mode).toBe('spread');
    expect(readerGeometry(1280, 800, tall)).toMatchObject({ mode: 'spread', page: 421 });
  });
  test('a tall page never runs off the stage', () => {
    for (const [w, h] of [[320, 568], [360, 640], [390, 844], [768, 1024], [1024, 768], [1920, 1080]] as const) {
      const g = readerGeometry(w, h, tall);
      expect(g.height).toBeLessThanOrEqual(h - 128);
      expect(g.page * (g.mode === 'spread' ? 2 : 1)).toBeLessThanOrEqual(w);
    }
  });
});
