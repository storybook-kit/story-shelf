import { describe, expect, test } from 'bun:test';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bookFields, readBook, type StoredEdition } from '../scripts/publish';

// The demo's invented sample books are the fixtures: the same layout a private book folder has.
const KETTLE = 'demo/the-moon-kettle';

function copyOf(dir: string): string {
  const out = mkdtempSync(join(tmpdir(), 'publish-test-'));
  cpSync(dir, out, { recursive: true });
  return out;
}

describe('scripts/publish.ts', () => {
  test('reads a book folder: every edition, the lead first, each with a version of its pages', () => {
    const book = readBook(KETTLE);
    expect(book.id).toBe('the-moon-kettle');
    expect(book.editions.map((e) => e.id)).toEqual(['risograph', 'codex-ink-wash']);
    expect(book.editions[0]!.pages).toHaveLength(26);
    expect(book.editions[0]!.version).toMatch(/^p[0-9a-f]{16}$/);
    expect(readBook(KETTLE).editions[0]!.version).toBe(book.editions[0]!.version);
  });

  test('a changed page changes the version', () => {
    const dir = copyOf(KETTLE);
    try {
      const before = readBook(dir).editions[0]!.version;
      const m = JSON.parse(readFileSync(join(dir, 'risograph', 'manifest.json'), 'utf8')) as { pages: string[] };
      writeFileSync(join(dir, 'risograph', m.pages[3]!), 'changed');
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
      const dir = copyOf(KETTLE);
      try {
        const path = join(dir, 'risograph', 'manifest.json');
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
    const book = readBook(KETTLE);
    const ed = (id: string): StoredEdition => ({ id, label: id, version: `v-${id}`, files: [`file-${id}`], published: '2026-01-01T00:00:00.000Z', source: `publish:${id}` });
    const days = { arrayValue: { values: [] } };
    const f = bookFields(book, 7, [ed('risograph'), ed('codex-ink-wash')], { days });
    expect(f.days).toBe(days);
    expect(f.order).toEqual({ integerValue: '7' });
    expect(JSON.stringify(f.edition)).toContain('v-risograph');
    expect(JSON.stringify(f.edition)).not.toContain('"id"');
    expect((f.editions as { arrayValue: { values: unknown[] } }).arrayValue.values).toHaveLength(2);
  });
});
