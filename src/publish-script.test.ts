import { describe, expect, test } from 'bun:test';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bookFields, keptFields, otherShape, readBook, readEditions, type StoredEdition } from '../scripts/publish';

// The browser tests' invented fixture book (scripts/demo-fixture.ts): the same layout a private book folder has.
const SNAIL = 'e2e/fixtures/demo/the-slowest-snail';
const THIMBLE = 'e2e/fixtures/demo/captain-thimble';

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
      writeFileSync(join(dir, 'pencil', m.pages[3]!), readFileSync(join(dir, 'pencil', m.pages[4]!)));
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
    const f = bookFields(book, 7, [ed('pencil'), ed('paint')], { days }, 'new');
    expect(f.days).toBe(days);
    expect(f.order).toEqual({ integerValue: '7' });
    expect(JSON.stringify(f.edition)).toContain('v-pencil');
    expect(JSON.stringify(f.edition)).not.toContain('"id"');
    expect((f.editions as { arrayValue: { values: unknown[] } }).arrayValue.values).toHaveLength(2);
  });

  test('reads series, seriesOrder, kind and ages, trimmed, from every edition alike', () => {
    const dir = withManifests(SNAIL, (m) => Object.assign(m, { series: ' Orchard Tales ', seriesOrder: 2, kind: 'Bedtime verse', ages: '4-7', alsoAs: 'snail-comic' }));
    try {
      const book = readBook(dir);
      expect(book).toMatchObject({ series: 'Orchard Tales', seriesOrder: 2, kind: 'Bedtime verse', ages: '4-7', alsoAs: 'snail-comic' });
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
    const none = withManifests(SNAIL, (m) => Object.assign(m, { alsoAs: null }));
    try {
      expect(readBook(none).alsoAs).toBeNull();
    } finally {
      rmSync(none, { recursive: true });
    }
    // None given: none read.
    const plain = readBook(SNAIL);
    for (const k of ['series', 'seriesOrder', 'kind', 'ages', 'alsoAs']) expect(k in plain).toBe(false);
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
      ["alsoAs must be another book's id", { alsoAs: 'Snail Comic' }],
      ['status must be "draft" or "final"', { status: 'Draft' }],
      ['status must be "draft" or "final"', { status: true }],
      ["alsoAs must be another book's id", { alsoAs: readBook(SNAIL).id }],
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
        alsoAs: { stringValue: 'snail-comic' },
        editions: { arrayValue: { values: [] } },
      };
      const keep = keptFields(existing);
      // Only what the run does not write itself is kept from before.
      expect(Object.keys(keep).sort()).toEqual(['ages', 'alsoAs', 'days', 'kind', 'series']);
      // A kept edition (here `ink`, already on the shelf) is written after this run's.
      const f = bookFields(book, 3, [ed('pencil'), ed('paint'), ed('ink')], keep, 'new');
      expect(f.days).toBe(days);
      expect(f.series).toEqual({ stringValue: 'Orchard Tales' });
      expect(f.seriesOrder).toEqual({ doubleValue: 1.5 });
      expect(f.kind).toEqual({ stringValue: 'Counting' });
      expect(f.ages).toEqual({ stringValue: '0-3' });
      expect(f.alsoAs).toEqual({ stringValue: 'snail-comic' });
      expect(bookFields({ ...book, alsoAs: 'snail-two' }, 3, [ed('pencil')], keep, 'new').alsoAs).toEqual({ stringValue: 'snail-two' });
      // null takes the link away.
      expect('alsoAs' in bookFields({ ...book, alsoAs: null }, 3, [ed('pencil')], keep, 'new')).toBe(false);
      expect(f.title).toEqual({ stringValue: book.title });
      expect(JSON.stringify(f.editions)).toContain('v-ink');
      expect(bookFields({ ...book, seriesOrder: 4 }, 3, [ed('pencil')], {}, 'new').seriesOrder).toEqual({ integerValue: '4' });
    } finally {
      rmSync(dir, { recursive: true });
    }
    // A new book has nothing to keep, and a book without shelf fields writes none.
    expect(keptFields(null)).toEqual({});
    const f = bookFields(readBook(SNAIL), 1, [ed('pencil')], {}, 'new');
    for (const k of ['series', 'seriesOrder', 'kind', 'ages', 'alsoAs']) expect(k in f).toBe(false);
  });

  test('a series’ short name, volume and box picture: read, checked, and kept when left out', () => {
    const volume = { number: 2, name: 'Windfall', colour: '#3d7f6a' };
    const page = JSON.parse(readFileSync(join(SNAIL, 'pencil', 'manifest.json'), 'utf8')).pages[3] as string;
    const boxArt = { page, view: [0, 0.4, 1, 0.6] };
    const dir = withManifests(SNAIL, (m) => Object.assign(m, { series: 'Orchard Tales', seriesShort: 'Orchard', volume, boxArt }));
    try {
      const book = readBook(dir);
      // The page file becomes its index.
      expect(book).toMatchObject({ seriesShort: 'Orchard', volume, boxArt: { page: 3, view: boxArt.view } });
      const f = bookFields(book, 1, [ed('pencil')], {}, 'new');
      expect(f.seriesShort).toEqual({ stringValue: 'Orchard' });
      expect(f.volume).toEqual({ mapValue: { fields: { number: { integerValue: '2' }, name: { stringValue: 'Windfall' }, colour: { stringValue: '#3d7f6a' } } } });
      expect(f.boxArt).toEqual({ mapValue: { fields: { page: { integerValue: '3' }, view: { arrayValue: { values: [{ integerValue: '0' }, { doubleValue: 0.4 }, { integerValue: '1' }, { doubleValue: 0.6 }] } } } } });
      const again = bookFields(readBook(SNAIL), 1, [ed('pencil')], keptFields(f), 'new');
      expect(again).toMatchObject({ seriesShort: f.seriesShort!, volume: f.volume!, boxArt: f.boxArt! });
      // Another number of pages may put another page in the picture's place, so a kept one goes; one given stays.
      const renumbered = bookFields(readBook(SNAIL), 1, [ed('pencil')], keptFields(f), 'renumbered');
      expect('boxArt' in renumbered).toBe(false);
      expect(renumbered.volume).toEqual(f.volume!);
      expect(bookFields(book, 1, [ed('pencil')], keptFields(f), 'renumbered').boxArt).toEqual(f.boxArt!);
      const cleared = withManifests(SNAIL, (m) => Object.assign(m, { seriesShort: null, volume: null, boxArt: null }));
      try {
        const none = bookFields(readBook(cleared), 1, [ed('pencil')], keptFields(f), 'same');
        for (const k of ['seriesShort', 'volume', 'boxArt']) expect(k in none).toBe(false);
        expect(none.series).toEqual(f.series!);
      } finally {
        rmSync(cleared, { recursive: true });
      }
    } finally {
      rmSync(dir, { recursive: true });
    }
    for (const [why, extra] of [
      ['seriesShort must be 1 to 24', { seriesShort: 's'.repeat(25) }],
      ['volume is', { volume: { number: 2, name: 'Windfall' } }],
      ['volume is', { volume: { ...volume, colour: 'teal' } }],
      ['boxArt is', { boxArt: { page: 'p999.webp', view: boxArt.view } }],
      ['boxArt is', { boxArt: { page, view: [0.5, 0, 1, 1] } }],
    ] as [string, Record<string, unknown>][]) {
      const bad = withManifests(SNAIL, (m) => Object.assign(m, extra));
      try {
        expect(() => readBook(bad)).toThrow(why);
      } finally {
        rmSync(bad, { recursive: true });
      }
    }
  });

  test('status: read from a manifest, kept with the same pages, and draft again with new ones', () => {
    const plain = readBook(SNAIL);
    expect('status' in plain).toBe(false);
    for (const status of ['draft', 'final', null] as const) {
      const dir = withManifests(SNAIL, (m) => Object.assign(m, { status }));
      try {
        expect(readBook(dir).status).toBe(status);
      } finally {
        rmSync(dir, { recursive: true });
      }
    }
    const final = { stringValue: 'final' };
    const draft = { stringValue: 'draft' };
    const keep = keptFields({ status: final });
    const eds = [ed('pencil')];
    expect(bookFields(plain, 1, eds, keep, 'same').status).toEqual(final);
    expect(bookFields(plain, 1, eds, keep, 'new').status).toEqual(draft);
    expect(bookFields({ ...plain, status: 'final' }, 1, eds, { status: draft }, 'new').status).toEqual(final);
    expect('status' in bookFields({ ...plain, status: null }, 1, eds, keep, 'new')).toBe(false);
    // A book that never had one gets none from new pages.
    expect('status' in bookFields(plain, 1, eds, {}, 'new')).toBe(false);
  });

  test('a tall book: its shape and its views, by page index', () => {
    const [comic] = readBook(THIMBLE).editions;
    expect(comic!.aspect).toBeCloseTo(2 / 3);
    expect(comic!.panels).toEqual({ 1: [0, 0, 1, 0.4, 0, 0.3, 1, 0.4, 0, 0.6, 1, 0.4], 2: [0.04, 0.03, 0.92, 0.45, 0.04, 0.52, 0.92, 0.45] });
    // A square book says nothing of its shape.
    expect(readBook(SNAIL).editions[0]).not.toHaveProperty('aspect');
    expect(readBook(SNAIL).editions[0]).not.toHaveProperty('panels');
  });

  test('refuses pages that are not the shape the manifest gives, and editions of two shapes', () => {
    const cases: [string, string, (m: Record<string, unknown>, edition: string) => void][] = [
      ['is not the book', SNAIL, (m) => (m.trim = [6, 9])],
      ['width over height', SNAIL, (m) => (m.trim = [9, 6])],
      ["trim differs from", SNAIL, (m, edition) => edition === 'pencil' && (m.trim = [6, 9])],
      ['which is not a page', SNAIL, (m) => (m.panels = { 'p999.webp': [[0, 0, 1, 1]] })],
    ];
    for (const [why, from, change] of cases) {
      const dir = withManifests(from, change);
      try {
        expect(() => readBook(dir)).toThrow(why);
      } finally {
        rmSync(dir, { recursive: true });
      }
    }
    const dir = copyOf(THIMBLE);
    try {
      const path = join(dir, 'comic', 'manifest.json');
      const { trim: _trim, ...square } = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
      writeFileSync(path, JSON.stringify(square));
      expect(() => readBook(dir)).toThrow('the manifest has no trim');
    } finally {
      rmSync(dir, { recursive: true });
    }
  });

  test('an edition kept from before keeps its shape and views through Firestore', () => {
    const tall: StoredEdition = { ...ed('comic'), aspect: 2 / 3, panels: { 1: [0, 0, 1, 0.5, 0, 0.5, 1, 0.5] } };
    const fields = bookFields(readBook(THIMBLE), 1, [tall, ed('plain')], {}, 'new');
    expect(readEditions(fields.editions)).toEqual([tall, ed('plain')]);
    // The leading edition carries them too: it is the one the app shows.
    expect(JSON.stringify(fields.edition)).toContain('"aspect"');
    expect(JSON.stringify(fields.edition)).toContain('"panels"');
  });

  test('an edition on the shelf of another shape is named, so the run stops before it uploads', () => {
    const tall: StoredEdition = { ...ed('tall'), aspect: 2 / 3 };
    expect(otherShape(readBook(THIMBLE), [tall])).toEqual([]);
    expect(otherShape(readBook(THIMBLE), [tall, ed('square')])).toEqual(['square']);
    expect(otherShape(readBook(SNAIL), [tall, ed('square')])).toEqual(['tall']);
  });
});
