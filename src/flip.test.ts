import { describe, expect, test } from 'bun:test';
import { bookShift, faces, finishedAt, isNear, lastTurn, leafCount, pageLabel, showing, stackOrder } from './flip';

// A digital edition: a cover, 3 spreads cut into 6 pages, a back cover = 8 pages.
const PAGES = 8;

describe('spread', () => {
  test('leaves carry pages front and back', () => {
    expect(leafCount(PAGES, 'spread')).toBe(4);
    expect(faces(0, PAGES, 'spread')).toEqual({ front: 0, back: 1 });
    expect(faces(3, PAGES, 'spread')).toEqual({ front: 6, back: 7 });
  });

  test('what shows at each turn', () => {
    expect(showing(0, PAGES, 'spread')).toEqual({ left: null, right: 0 });
    expect(showing(1, PAGES, 'spread')).toEqual({ left: 1, right: 2 });
    expect(showing(4, PAGES, 'spread')).toEqual({ left: 7, right: null });
  });

  test('a lone cover and back cover are centred', () => {
    expect([bookShift(0, 4, 'spread'), bookShift(2, 4, 'spread'), bookShift(4, 4, 'spread')]).toEqual([-0.5, 0, 0.5]);
  });

  test('labels count the story pages, not the covers', () => {
    expect(pageLabel(0, PAGES, 'spread')).toBe('Cover');
    expect(pageLabel(1, PAGES, 'spread')).toBe('Pages 1–2 of 6');
    expect(pageLabel(3, PAGES, 'spread')).toBe('Pages 5–6 of 6');
    expect(pageLabel(4, PAGES, 'spread')).toBe('Back cover');
  });

  test('stacking keeps the next leaf on top of each side', () => {
    const order = (turned: number) => [0, 1, 2, 3].map((l) => stackOrder(l, turned, 4));
    expect(order(0)).toEqual([4, 3, 2, 1]);
    expect(order(2)).toEqual([1, 2, 2, 1]);
  });

  test('pages near the open spread load', () => {
    expect(isNear(0, 0, 'spread')).toBe(true);
    expect(isNear(7, 0, 'spread')).toBe(false);
    expect(isNear(7, 3, 'spread')).toBe(true);
  });
});

describe('single', () => {
  test('one page per leaf', () => {
    expect(leafCount(PAGES, 'single')).toBe(8);
    expect(faces(2, PAGES, 'single')).toEqual({ front: 2, back: null });
    expect(showing(2, PAGES, 'single')).toEqual({ left: null, right: 2 });
    expect(pageLabel(2, PAGES, 'single')).toBe('Page 2 of 6');
    expect(pageLabel(7, PAGES, 'single')).toBe('Back cover');
  });

  test('the back cover is the last place, in both modes', () => {
    expect(lastTurn(PAGES, 'single')).toBe(7);
    expect(pageLabel(lastTurn(PAGES, 'single'), PAGES, 'single')).toBe('Back cover');
    expect(lastTurn(PAGES, 'spread')).toBe(4);
    expect(pageLabel(lastTurn(PAGES, 'spread'), PAGES, 'spread')).toBe('Back cover');
  });
});

describe('finished', () => {
  test('the last story page or the back cover finishes a book; any earlier page does not', () => {
    // One page at a time: page 6 is the last story page, 7 the back cover.
    expect(finishedAt(5, PAGES)).toBe(false);
    expect(finishedAt(6, PAGES)).toBe(true);
    expect(finishedAt(7, PAGES)).toBe(true);
    // Spreads save the right-hand page: pages 5–6 save 6, pages 3–4 save 4.
    expect(finishedAt(2 * 3, PAGES)).toBe(true);
    expect(finishedAt(2 * 2, PAGES)).toBe(false);
    // An odd count: 7 pages, story pages 1–5; the spread 5–6 saves 6.
    expect(finishedAt(4, 7)).toBe(false);
    expect(finishedAt(6, 7)).toBe(true);
  });
});
