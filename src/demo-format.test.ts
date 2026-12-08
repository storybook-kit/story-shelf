import { expect, test } from 'bun:test';
import { DEMO_FORMAT, manifestRefusal, type DemoManifest } from './demo-format';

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
