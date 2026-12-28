import { describe, expect, test } from 'bun:test';
import type { Box } from './shape';
import { lastView, panelLabel, placePage, step, viewsOf, type Place } from './views';

const PANELS = { 1: [0, 0, 1, 0.5, 0, 0.5, 1, 0.5], 3: [0.1, 0.1, 0.3, 0.3] };

describe('the views of a page', () => {
  test('its own, or the whole page', () => {
    expect(viewsOf(PANELS, 1)).toEqual([[0, 0, 1, 0.5], [0, 0.5, 1, 0.5]]);
    expect(viewsOf(PANELS, 2)).toEqual([[0, 0, 1, 1]]);
    expect(viewsOf(undefined, 1)).toEqual([[0, 0, 1, 1]]);
    expect(viewsOf({ 1: [0.5] }, 1)).toEqual([[0, 0, 1, 1]]);
  });

  test('forward through every view and page, and back the same way', () => {
    const walk = (from: Place, by: 1 | -1) => {
      const seen: Place[] = [from];
      let next = step(PANELS, from, by, 4);
      for (; typeof next !== 'string'; next = step(PANELS, next, by, 4)) seen.push(next);
      return { seen, end: next };
    };
    const there = walk({ page: 1, view: 0 }, 1);
    expect(there.seen).toEqual([{ page: 1, view: 0 }, { page: 1, view: 1 }, { page: 2, view: 0 }, { page: 3, view: 0 }, { page: 4, view: 0 }]);
    expect(there.end).toBe('back cover');
    const back = walk(lastView(PANELS, 4), -1);
    expect(back.seen.reverse()).toEqual(there.seen);
    expect(back.end).toBe('cover');
  });

  test('a page with several views says which one shows', () => {
    expect(panelLabel(PANELS, lastView(PANELS, 1))).toBe('Panel 2 of 2');
    expect(panelLabel(PANELS, { page: 2, view: 0 })).toBeNull();
    expect(panelLabel(undefined, { page: 1, view: 0 })).toBeNull();
  });
});

describe('where the page lies', () => {
  const at = (box: Box, w: number, h: number) => {
    const p = placePage(box, 2 / 3, w, h);
    return { left: p.x + box[0] * p.width, top: p.y + box[1] * p.height, width: box[2] * p.width, height: box[3] * p.height, page: p.width };
  };

  test('a wide view fills the width, a tall one the height, both in the middle', () => {
    const wide = at([0, 0, 1, 0.4], 360, 640);
    expect(wide.width).toBeCloseTo(360);
    expect(wide.top + wide.height / 2).toBeCloseTo(320);
    const tall = at([0.6, 0, 0.4, 1], 360, 640);
    expect(tall.height).toBeCloseTo(640);
    expect(tall.left + tall.width / 2).toBeCloseTo(180);
  });

  test('the whole page fits, and a tiny view stops growing', () => {
    const whole = at([0, 0, 1, 1], 360, 480);
    expect([whole.width, whole.height, whole.left, whole.top].map(Math.round)).toEqual([320, 480, 20, 0]);
    expect(at([0.4, 0.4, 0.05, 0.05], 360, 640).page).toBeCloseTo(1440);
  });
});
