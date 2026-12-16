import { expect, test } from 'bun:test';
import { DEMO_FORMAT, manifestRefusal, placeOf, placeRefusal, type DemoManifest } from './demo-format';

const manifest: DemoManifest = { format: DEMO_FORMAT, book: 'a-made-up-book', title: 'A Made-up Book', cloth: '#6f8a5a', order: 1, edition: 'paint', label: 'Paint', pages: ['p000.webp', 'p001.webp'], size: 1600, bytes: 2 };

test('a manifest as the bundler writes it may be published, with or without a rank', () => {
  expect(manifestRefusal(manifest)).toBeNull();
  expect(manifestRefusal({ ...manifest, rank: 2 })).toBeNull();
});

test('a preview never ships, whatever it lists', () => {
  expect(manifestRefusal({ ...manifest, preview: { unsigned: [3], words_not_set: [] } })).toContain('preview');
  expect(manifestRefusal({ ...manifest, preview: {} })).toContain('preview');
});

test('a key the format does not define is refused, by name', () => {
  expect(manifestRefusal({ ...manifest, notes: 'x', draft: true })).toBe('keys this format does not define: notes, draft');
});

test("a book's place on a large shelf: the keys it has, within the library's limits", () => {
  const place = { series: 'The Lantern Fox', seriesOrder: 2, kind: 'Adventure', ages: '4-7' };
  expect(manifestRefusal({ ...manifest, ...place })).toBeNull();
  expect(placeOf({ ...manifest, ...place })).toEqual(place);
  expect(placeOf(manifest)).toEqual({});
  expect(placeRefusal(place)).toBeNull();
  expect(placeRefusal({})).toBeNull();
  expect(placeRefusal({ series: 'x'.repeat(61) })).toContain('series is 1 to 60');
  expect(placeRefusal({ kind: '' })).toContain('kind is 1 to 40');
  expect(placeRefusal({ ages: ' 4-7' })).toContain('ages is 1 to 10');
  expect(placeRefusal({ series: 'A', seriesOrder: Number.NaN })).toBe('seriesOrder is a number');
  expect(placeRefusal({ seriesOrder: 1 })).toBe('seriesOrder needs a series');
});
