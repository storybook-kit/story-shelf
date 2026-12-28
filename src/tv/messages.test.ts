import { describe, expect, test } from 'bun:test';
import { toTv, tvPage } from './messages';

const BOOK = { type: 'book', ticket: 'abc.DEF-123', lastsMs: 600_000, pages: 16, aspect: 2 / 3, comic: true, at: { page: 0 } };

describe('messages for the TV', () => {
  test('a book, a place, a ticket', () => {
    expect(toTv(BOOK)).toEqual(BOOK as never);
    expect(toTv({ type: 'at', at: { page: 3, box: [0, 0.5, 1, 0.5] } })).toEqual({ type: 'at', at: { page: 3, box: [0, 0.5, 1, 0.5] } });
    expect(toTv({ type: 'ticket', ticket: 'xyz', lastsMs: 5 })).toEqual({ type: 'ticket', ticket: 'xyz', lastsMs: 5 });
  });

  test('keeps nothing it does not know, such as a title or an address', () => {
    const sent = toTv({ ...BOOK, title: 'A Private Book', cover: 'https://example.test/x.png', at: { page: 1, title: 'x' } });
    expect(JSON.stringify(sent)).not.toMatch(/Private|example|title/);
  });

  test('ignores what does not fit', () => {
    for (const bad of [
      null,
      'book',
      42,
      {},
      { type: 'load', url: 'https://example.test' },
      { ...BOOK, ticket: undefined },
      { ...BOOK, ticket: 'two words' },
      { ...BOOK, ticket: '' },
      { ...BOOK, lastsMs: Infinity },
      { ...BOOK, lastsMs: 1e12 },
      { ...BOOK, pages: 1 },
      { ...BOOK, pages: 2.5 },
      { ...BOOK, aspect: 0 },
      { ...BOOK, aspect: 3 },
      { ...BOOK, at: { page: 16 } },
      { ...BOOK, at: undefined },
      { type: 'at', at: { page: -1 } },
      { type: 'at', at: { page: '1' } },
      { type: 'at', at: { page: 1, box: [0, 0, 0, 1] } },
      { type: 'at', at: { page: 1, box: [0, 0, 1] } },
      { type: 'at', at: { page: 1, box: [0, NaN, 1, 1] } },
      { type: 'ticket', ticket: 'x' },
    ])
      expect(toTv(bad)).toBeNull();
  });
});

test('an open book fits a TV at 720p and 1080p, square or tall', () => {
  for (const [w, h] of [[1280, 720], [1920, 1080]] as const)
    for (const aspect of [1, 2 / 3, 0.5]) {
      const p = tvPage(aspect, w, h);
      expect(2 * p.width).toBeLessThanOrEqual(w);
      expect(p.height).toBeLessThanOrEqual(h);
      expect(p.width / p.height).toBeCloseTo(aspect, 2);
    }
});
