import { describe, expect, test } from 'bun:test';
import { agesOf, BOX_THRESHOLD, boxed, boxesFor, favouritesBox, filterByAge, MORE_BOOKS, plainItems, readingOrder, shelfFields, showsAges } from './boxes';
import type { Book } from './library';

// Invented books: only the fields the shelf arranges by.
let n = 0;
function book(title: string, extra: Partial<Book> = {}): Book {
  n++;
  return { id: `b${n}`, title, cloth: '#557799', order: n, edition: { version: 'v1', files: ['f0', 'f1'], published: new Date(0), source: 'test' }, ...extra };
}
const titles = (bs: Book[]) => bs.map((b) => b.title);
const many = (count: number, extra: Partial<Book> = {}) => Array.from({ length: count }, (_, i) => book(`Book ${i + 1}`, extra));

describe('the threshold', () => {
  test('up to 12 readable books stand on a plain shelf; the 13th turns it into boxes', () => {
    expect(BOX_THRESHOLD).toBe(12);
    expect(boxed(many(12))).toBe(false);
    expect(boxed(many(13))).toBe(true);
  });

  test('only readable books count', () => {
    const unready = many(5).map((b) => ({ ...b, edition: null }));
    expect(boxed([...many(12), ...unready])).toBe(false);
  });
});

describe('boxes', () => {
  test('each series is a box, in reading order, with its first book’s cloth', () => {
    const fox3 = book('Fox Crosses the River', { series: 'The Lantern Fox', seriesOrder: 3, cloth: '#aa3333' });
    const fox1 = book('The Lantern Fox', { series: 'The Lantern Fox', seriesOrder: 1, cloth: '#bb4444' });
    const fox2 = book('Fox and the Fog', { series: 'The Lantern Fox', seriesOrder: 2 });
    const boxes = boxesFor([fox3, fox1, fox2]);
    expect(boxes).toHaveLength(1);
    expect(boxes[0]).toMatchObject({ id: 'series:The Lantern Fox', type: 'series', name: 'The Lantern Fox', cloth: '#bb4444' });
    expect(titles(boxes[0]!.books)).toEqual(['The Lantern Fox', 'Fox and the Fog', 'Fox Crosses the River']);
  });

  test('a series’ box takes its short name and its picture from the first book that gives one', () => {
    const boxArt = { page: 1, view: [0, 0.4, 1, 0.6] as [number, number, number, number] };
    const plain = book('The Lantern Fox', { series: 'The Lantern Fox', seriesOrder: 1 });
    // A page the book no longer has gives no picture.
    const gone = book('Fox and the Fog', { series: 'The Lantern Fox', seriesOrder: 2, seriesShort: 'Fox', boxArt: { ...boxArt, page: 2 } });
    const pictured = book('Fox Crosses the River', { series: 'The Lantern Fox', seriesOrder: 3, seriesShort: 'Lantern Fox', boxArt });
    expect(boxesFor([pictured, gone, plain])[0]).toMatchObject({ short: 'Fox', art: { ...boxArt, book: { id: pictured.id } } });
    expect(boxesFor([plain, gone])[0]!.art).toBeUndefined();
  });

  test('a volume and a box picture count only when they are whole', () => {
    const volume = { number: 2, name: 'The First Frost', colour: '#3d7f6a' };
    const boxArt = { page: 3, view: [0, 0.4, 1, 0.6] };
    expect(shelfFields({ volume, boxArt, seriesShort: ' Fox ' })).toEqual({ volume, boxArt, seriesShort: 'Fox' } as ReturnType<typeof shelfFields>);
    for (const bad of [{ volume: 2 }, { volume: { ...volume, name: '' } }, { volume: { ...volume, colour: 'teal' } }, { boxArt: null }, { boxArt: { ...boxArt, page: -1 } }, { boxArt: { ...boxArt, view: [0.5, 0, 1, 1] } }, { seriesShort: 's'.repeat(25) }]) expect(shelfFields(bad)).toEqual({});
  });

  test('a book without a series goes into its kind’s box; with neither, into "More books", which comes last', () => {
    const loose = book('A Loose Book');
    const verse = book('Moon Song', { kind: 'Bedtime verse' });
    const series = book('Tugboat Day', { series: 'Tilly Tugboat', kind: 'Bedtime verse' });
    const facts = book('All About Snails', { kind: 'Non-fiction' });
    const boxes = boxesFor([loose, verse, series, facts]);
    expect(boxes.map((b) => b.name)).toEqual(['Tilly Tugboat', 'Bedtime verse', 'Non-fiction', MORE_BOOKS]);
    expect(boxes.map((b) => b.type)).toEqual(['series', 'kind', 'kind', 'more']);
    // A series book is in its series' box only, never also in its kind's.
    expect(titles(boxes[1]!.books)).toEqual(['Moon Song']);
    expect(boxesFor([verse]).some((b) => b.type === 'more')).toBe(false);
  });

  test('series and kinds stand in the order of their earliest book on the shelf', () => {
    const late = book('Late', { series: 'Zebra Tales', order: 1 });
    const early = book('Early', { series: 'Apple Tales', order: 5 });
    const kindLate = book('K1', { kind: 'Adventure', order: 9 });
    const kindEarly = book('K2', { kind: 'Counting', order: 2 });
    expect(boxesFor([early, late, kindLate, kindEarly]).map((b) => b.name)).toEqual(['Zebra Tales', 'Apple Tales', 'Counting', 'Adventure']);
  });

  test('reading order: number in the series, then shelf order, then title; unnumbered books last', () => {
    const a = book('Banana', { seriesOrder: 2, order: 1 });
    const b = book('Apple', { seriesOrder: 2, order: 1 });
    const c = book('Cherry', { seriesOrder: 1, order: 50 });
    const d = book('Date', { order: 0 });
    const e = book('Elder', { seriesOrder: 2, order: 0 });
    expect(titles([a, b, c, d, e].sort(readingOrder))).toEqual(['Cherry', 'Elder', 'Apple', 'Banana', 'Date']);
  });

  test('favourites: the chosen books still on the shelf, in the order chosen', () => {
    const [x, y, z] = many(3);
    const fav = favouritesBox([x!, y!, z!], [z!.id, 'gone-from-the-shelf', x!.id]);
    expect(fav.type).toBe('favourites');
    expect(titles(fav.books)).toEqual([z!.title, x!.title]);
    expect(favouritesBox([x!], []).books).toEqual([]);
  });
});

describe('the age filter', () => {
  const books = [
    book('Baby One', { kind: 'Board', ages: '0-3' }),
    book('Older One', { series: 'Fox', ages: '4-7' }),
    book('Older Two', { series: 'Fox', ages: '4-7' }),
    book('Middle', { series: 'Fox', ages: '2-5' }),
    book('Ageless', { kind: 'Board' }),
    book('Teen', { kind: 'Board', ages: '10+' }),
  ];

  test('lists each age once, youngest first', () => {
    expect(agesOf(books)).toEqual(['0-3', '2-5', '4-7', '10+']);
  });

  test('keeps only the books for that age, and drops boxes left empty', () => {
    const boxes = boxesFor(books);
    expect(filterByAge(boxes, null)).toBe(boxes);
    const older = filterByAge(boxes, '4-7');
    expect(older.map((b) => b.name)).toEqual(['Fox']);
    expect(titles(older[0]!.books)).toEqual(['Older One', 'Older Two']);
    expect(titles(filterByAge(boxes, '0-3').flatMap((b) => b.books))).toEqual(['Baby One']);
  });

  test('chips show only with boxes and at least two ages', () => {
    expect(showsAges(books)).toBe(false);
    expect(showsAges([...books, ...many(12)])).toBe(true);
    expect(showsAges([...many(13, { ages: '4-7' })])).toBe(false);
    expect(showsAges([...many(12, { ages: '4-7' }), book('Baby', { ages: '0-3' })])).toBe(true);
  });
});

describe('the plain shelf', () => {
  test('a series stands together between bookends, where its earliest book would', () => {
    const a = book('Alone A', { order: 1 });
    const s2 = book('Mabel Two', { series: 'Mabel', seriesOrder: 2, order: 2 });
    const b = book('Alone B', { order: 3 });
    const s1 = book('Mabel One', { series: 'Mabel', seriesOrder: 1, order: 4 });
    const solo = book('Only One', { series: 'Solo', order: 5 });
    const items = plainItems([solo, s1, b, s2, a]);
    expect(items.map((i) => ('book' in i ? i.book.title : `[${i.bookend}]`))).toEqual(['Alone A', '[start]', 'Mabel One', 'Mabel Two', '[end]', 'Alone B', 'Only One']);
  });
});
