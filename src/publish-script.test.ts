import { describe, expect, test } from 'bun:test';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bookFields, keptFields, readBook, type StoredEdition } from '../scripts/publish';

// The browser tests' invented fixture book (scripts/demo-fixture.ts): the same layout a private book folder has.
const SNAIL = 'e2e/fixtures/demo/the-slowest-snail';

/** A copy of `dir` whose editions' manifests are changed by `change`, for a test to read and remove. */
function withManifests(dir: string, change: (m: Record<string, unknown>, edition: string) => void): string {
  const out = copyOf(dir);
  for (const edition of ['pencil', 'paint']) {
    const path = join(out, edition, 'manifest.json');
    const m = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
    change(m, edition);
    writeFileSync(path, JSON.stringify(m));
  }
  return out;
}

const ed = (id: string): StoredEdition => ({ id, label: id, version: `v-${id}`, files: [`file-${id}`], published: '2026-01-01T00:00:00.000Z', source: `publish:${id}` });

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
    const days = { arrayValue: { values: [] } };
    const f = bookFields(book, 7, [ed('pencil'), ed('paint')], { days });
    expect(f.days).toBe(days);
    expect(f.order).toEqual({ integerValue: '7' });
    expect(JSON.stringify(f.edition)).toContain('v-pencil');
    expect(JSON.stringify(f.edition)).not.toContain('"id"');
    expect((f.editions as { arrayValue: { values: unknown[] } }).arrayValue.values).toHaveLength(2);
  });

  test('reads series, seriesOrder, kind and ages, trimmed, from every edition alike', () => {
    const dir = withManifests(SNAIL, (m) => Object.assign(m, { series: ' Orchard Tales ', seriesOrder: 2, kind: 'Bedtime verse', ages: '4-7' }));
    try {
      const book = readBook(dir);
      expect(book).toMatchObject({ series: 'Orchard Tales', seriesOrder: 2, kind: 'Bedtime verse', ages: '4-7' });
    } finally {
      rmSync(dir, { recursive: true });
    }
    // One edition may give them and the other leave them out.
    const one = withManifests(SNAIL, (m, e) => e === 'paint' && Object.assign(m, { series: 'Orchard Tales', ages: '2-5' }));
    try {
      expect(readBook(one)).toMatchObject({ series: 'Orchard Tales', ages: '2-5' });
      expect(readBook(one).kind).toBeUndefined();
    } finally {
      rmSync(one, { recursive: true });
    }
    // None given: none read.
    const plain = readBook(SNAIL);
    for (const k of ['series', 'seriesOrder', 'kind', 'ages']) expect(k in plain).toBe(false);
  });

  test('refuses a shelf field out of its limits, or editions that give different ones', () => {
    const cases: [string, Record<string, unknown>][] = [
      ['series must be 1 to 60', { series: '' }],
      ['series must be 1 to 60', { series: 's'.repeat(61) }],
      ['series must be 1 to 60', { series: 7 }],
      ['seriesOrder must be a number', { seriesOrder: '2' }],
      ['kind must be 1 to 40', { kind: 'k'.repeat(41) }],
      ['ages must be 1 to 10', { ages: '   ' }],
      ['ages must be 1 to 10', { ages: 'a'.repeat(11) }],
    ];
    for (const [why, extra] of cases) {
      const dir = withManifests(SNAIL, (m, e) => e === 'pencil' && Object.assign(m, extra));
      try {
        expect(() => readBook(dir)).toThrow(why);
      } finally {
        rmSync(dir, { recursive: true });
      }
    }
    const differ = withManifests(SNAIL, (m, e) => Object.assign(m, { series: e === 'pencil' ? 'Orchard Tales' : 'Garden Tales' }));
    try {
      expect(() => readBook(differ)).toThrow('differ from another edition');
    } finally {
      rmSync(differ, { recursive: true });
    }
  });

  test('writes the shelf fields; an existing book keeps its days, its other editions and the fields its manifest leaves out', () => {
    const dir = withManifests(SNAIL, (m) => Object.assign(m, { series: 'Orchard Tales', seriesOrder: 1.5 }));
    try {
      const book = readBook(dir);
      const days = { arrayValue: { values: [] } };
      const existing = {
        title: { stringValue: 'Old title' },
        days,
        series: { stringValue: 'Old series' },
        kind: { stringValue: 'Counting' },
        ages: { stringValue: '0-3' },
        editions: { arrayValue: { values: [] } },
      };
      const keep = keptFields(existing);
      // Only what the run does not write itself is kept from before.
      expect(Object.keys(keep).sort()).toEqual(['ages', 'days', 'kind', 'series']);
      // A kept edition (here `ink`, already on the shelf) is written after this run's.
      const f = bookFields(book, 3, [ed('pencil'), ed('paint'), ed('ink')], keep);
      expect(f.days).toBe(days);
      expect(f.series).toEqual({ stringValue: 'Orchard Tales' });
      expect(f.seriesOrder).toEqual({ doubleValue: 1.5 });
      expect(f.kind).toEqual({ stringValue: 'Counting' });
      expect(f.ages).toEqual({ stringValue: '0-3' });
      expect(f.title).toEqual({ stringValue: book.title });
      expect(JSON.stringify(f.editions)).toContain('v-ink');
      expect(bookFields({ ...book, seriesOrder: 4 }, 3, [ed('pencil')], {}).seriesOrder).toEqual({ integerValue: '4' });
    } finally {
      rmSync(dir, { recursive: true });
    }
    // A new book has nothing to keep, and a book without shelf fields writes none.
    expect(keptFields(null)).toEqual({});
    const f = bookFields(readBook(SNAIL), 1, [ed('pencil')], {});
    for (const k of ['series', 'seriesOrder', 'kind', 'ages']) expect(k in f).toBe(false);
  });
});
