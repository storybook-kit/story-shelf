import { describe, expect, test } from 'bun:test';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bookFields, readBook, type StoredEdition } from '../scripts/publish';

// The browser tests' invented fixture book (scripts/demo-fixture.ts): the same layout a private book folder has.
const SNAIL = 'e2e/fixtures/demo/the-slowest-snail';

function copyOf(dir: string): string {
  const out = mkdtempSync(join(tmpdir(), 'publish-test-'));
  cpSync(dir, out, { recursive: true });
  return out;
}

describe('scripts/publish.ts', () => {
  test('reads a book folder: every edition, the lead first, each with a version of its pages', () => {
    const book = readBook(SNAIL);
    expect(book.id).toBe('the-slowest-snail');
    expect(book.editions.map((e) => e.id)).toEqual(['pencil', 'paint']);
    expect(book.editions[0]!.pages).toHaveLength(10);
    expect(book.editions[0]!.version).toMatch(/^p[0-9a-f]{16}$/);
    expect(readBook(SNAIL).editions[0]!.version).toBe(book.editions[0]!.version);
  });

  test('a changed page changes the version', () => {
    const dir = copyOf(SNAIL);
    try {
      const before = readBook(dir).editions[0]!.version;
      const m = JSON.parse(readFileSync(join(dir, 'pencil', 'manifest.json'), 'utf8')) as { pages: string[] };
      writeFileSync(join(dir, 'pencil', m.pages[3]!), 'changed');
      expect(readBook(dir).editions[0]!.version).not.toBe(before);
    } finally {
      rmSync(dir, { recursive: true });
    }
  });

  test('refuses a preview, a missing page, an unknown key and editions that disagree', () => {
    const cases: [string, (m: Record<string, unknown>) => void][] = [
      ['preview', (m) => (m.preview = true)],
      ['missing', (m) => ((m.pages as string[])[0] = 'p999.webp')],
      ['does not define', (m) => (m.reader = 'someone')],
      ['differ', (m) => (m.title = 'Another Title')],
      ['not a file name', (m) => ((m.pages as string[])[0] = '../p000.webp')],
    ];
    for (const [why, change] of cases) {
      const dir = copyOf(SNAIL);
      try {
        const path = join(dir, 'pencil', 'manifest.json');
        const m = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
        change(m);
        writeFileSync(path, JSON.stringify(m));
        expect(() => readBook(dir)).toThrow(why);
      } finally {
        rmSync(dir, { recursive: true });
      }
    }
  });

  test('the written book leads with the first edition and keeps its special days', () => {
    const book = readBook(SNAIL);
    const ed = (id: string): StoredEdition => ({ id, label: id, version: `v-${id}`, files: [`file-${id}`], published: '2026-01-01T00:00:00.000Z', source: `publish:${id}` });
    const days = { arrayValue: { values: [] } };
    const f = bookFields(book, 7, [ed('pencil'), ed('paint')], { days });
    expect(f.days).toBe(days);
    expect(f.order).toEqual({ integerValue: '7' });
    expect(JSON.stringify(f.edition)).toContain('v-pencil');
    expect(JSON.stringify(f.edition)).not.toContain('"id"');
    expect((f.editions as { arrayValue: { values: unknown[] } }).arrayValue.values).toHaveLength(2);
  });
});
