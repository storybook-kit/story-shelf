import { expect, test } from 'bun:test';
import { BOOKS } from '../scripts/demo-art/books';
import { idOf } from '../scripts/demo-books';
import shelf from '../demo/shelf.json';
import { boxed, boxesFor } from './boxes';
import { demoBook, placeOf, type DemoShelf } from './demo-format';

const published = (shelf as DemoShelf).books;

test('demo/ holds exactly the books drawn by scripts/demo-books.ts, each in its place', () => {
  expect(published.map((b) => ({ id: b.id, title: b.title, cloth: b.cloth, ...placeOf(b) }))).toEqual(BOOKS.map((b) => ({ id: idOf(b.title), title: b.title, cloth: b.cloth, ...placeOf(b) })));
});

test('every demo book has real pages: a cover, at least three spreads and a back cover, all bundled', () => {
  for (const [i, b] of BOOKS.entries()) {
    expect(b.art.map((a) => a.w)).toEqual([1600, ...b.art.slice(1, -1).map(() => 3200 as const), 1600]);
    expect(b.art.length).toBeGreaterThanOrEqual(5);
    expect(published[i]!.editions[0]!.pages).toBe(2 + 2 * (b.art.length - 2));
  }
});

test('the demo shelf stands in box sets, series first', () => {
  const books = published.map((b) => demoBook(b, [{ id: 'one', label: 'One', edition: { version: '', files: ['p'], published: new Date(0), source: '' } }]));
  expect(books.map(placeOf)).toEqual(published.map(placeOf));
  expect(boxed(books)).toBe(true);
  expect(boxesFor(books).map((b) => `${b.name} ${b.books.length}`)).toEqual(['Moss the Badger 6', 'Juniper Hops 4', 'The Brass Kite 5', 'Captain Puddle 3', 'Bedtime verse 5', 'Counting 4', 'Non-fiction 4']);
});
