import { describe, expect, test } from 'bun:test';
import { addDwell, cleanDays, countOpening, EGG_EVENT, EGGS, favouritePage, findEgg, foundEggs, isDay, isNightScene, keySequence, occasionFor, OLD_CODE, readRecord, tapCounter, type Store } from './eggs';
import type { Book } from './library';

function memory(): Store {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
}

const book = (over: Partial<Book> = {}): Book => ({
  id: 'the-lighthouse-cat',
  title: 'The Lighthouse Cat',
  cloth: '#56708f',
  order: 1,
  edition: { version: 'e1', files: ['a', 'b', 'c', 'd'], published: new Date(2024, 4, 9), source: 'lighthouse.pdf' },
  ...over,
});

describe('finding eggs', () => {
  test('an egg is counted once and announced once', () => {
    const store = memory();
    const heard: string[] = [];
    (globalThis as { window?: EventTarget }).window ??= new EventTarget();
    const listen = (e: Event) => heard.push((e as CustomEvent<string>).detail);
    window.addEventListener(EGG_EVENT, listen);
    findEgg('plant', store);
    findEgg('plant', store);
    findEgg('loupe', store);
    window.removeEventListener(EGG_EVENT, listen);
    expect(foundEggs(store)).toEqual(['plant', 'loupe']);
    expect(heard).toEqual(['plant', 'loupe']);
  });

  test('every egg has a name and a hint', () => {
    expect(EGGS.length).toBe(8);
    for (const e of EGGS) expect(e.name && e.hint).toBeTruthy();
  });

  test('quick taps count; slow ones start again', () => {
    let t = 0;
    const knock = tapCounter(3, 1000, () => t);
    expect([knock(), (t += 300, knock()), (t += 300, knock())]).toEqual([false, false, true]);
    expect([(t += 300, knock()), (t += 1500, knock()), (t += 200, knock())]).toEqual([false, false, false]);
    expect((t += 200, knock())).toBe(true);
  });

  test('the old code completes, even after an extra key first', () => {
    const watch = keySequence(OLD_CODE);
    const keys = ['ArrowUp', ...OLD_CODE.map((k) => (k.length === 1 ? k.toUpperCase() : k))];
    expect(keys.map(watch).at(-1)).toBe(true);
    expect(keys.map(watch).filter(Boolean)).toHaveLength(1);
  });
});

describe('special days', () => {
  test('malformed days are left out, and at most six kept', () => {
    const days = cleanDays([{ on: '05-09', note: ' A day ' }, { on: '13-01', note: 'x' }, { on: '05-10', note: '' }, 'x', null, ...Array.from({ length: 8 }, () => ({ on: '01-01', note: 'n' }))]);
    expect(days[0]).toEqual({ on: '05-09', note: 'A day' });
    expect(days).toHaveLength(6);
    expect(cleanDays('every day')).toEqual([]);
  });

  test('29 February falls on the 28th in other years', () => {
    expect(isDay('02-29', new Date(2027, 1, 28))).toBe(true);
    expect(isDay('02-29', new Date(2028, 1, 28))).toBe(false);
    expect(isDay('02-29', new Date(2028, 1, 29))).toBe(true);
  });

  test("a book's own day comes first, then the day its pages came to the shelf", () => {
    const b = book({ days: [{ on: '05-09', note: 'An invented day' }] });
    expect(occasionFor(b, new Date(2026, 4, 9))).toEqual({ kind: 'day', note: 'An invented day' });
    expect(occasionFor(book(), new Date(2026, 4, 9))).toEqual({ kind: 'shelf-day', note: 'These pages came to the shelf 2 years ago today.' });
    expect(occasionFor(book(), new Date(2025, 4, 9))?.note).toBe('These pages came to the shelf a year ago today.');
    expect(occasionFor(book(), new Date(2024, 4, 9))).toBeNull();
    expect(occasionFor(book(), new Date(2026, 4, 10))).toBeNull();
  });

  test('sample books have no shelf day', () => {
    const sample = book({ edition: { version: 'v', files: [], published: new Date(0), source: '', direct: true } });
    expect(occasionFor(sample, new Date(2026, 0, 1))).toBeNull();
  });
});

test('a dark page is a night-time scene', () => {
  const fill = (v: number) => Array.from({ length: 16 * 4 }, (_, i) => (i % 4 === 3 ? 255 : v));
  expect(isNightScene(fill(30))).toBe(true);
  expect(isNightScene(fill(200))).toBe(false);
  expect(isNightScene([])).toBe(false);
});

const WHO = 'reader-a';

describe('the bookplate', () => {
  test('counts openings from the first day, and finds the favourite page', () => {
    const store = memory();
    const b = book();
    expect(readRecord(b, WHO, store)).toBeNull();
    countOpening(b, WHO, new Date(2026, 11, 8), store);
    const rec = countOpening(b, WHO, new Date(2026, 11, 9), store);
    expect(rec).toMatchObject({ opens: 2, since: '2026-12-08' });
    addDwell(b, WHO, [1, 2], 6_000, store);
    addDwell(b, WHO, [2], 3_000, store);
    expect(favouritePage(readRecord(b, WHO, store)!)).toBe(2);
  });

  test('a moment is no favourite, and one long look is capped', () => {
    const store = memory();
    const b = book();
    countOpening(b, WHO, new Date(), store);
    addDwell(b, WHO, [1], 2_000, store);
    expect(favouritePage(readRecord(b, WHO, store)!)).toBeNull();
    addDwell(b, WHO, [3], 60 * 60_000, store);
    addDwell(b, WHO, [2], 6 * 60_000, store);
    expect(favouritePage(readRecord(b, WHO, store)!)).toBe(2);
  });

  test('another edition starts the page times again, keeping the openings', () => {
    const store = memory();
    countOpening(book(), WHO, new Date(), store);
    addDwell(book(), WHO, [1], 9_000, store);
    const next = book({ edition: { ...book().edition!, version: 'e2' } });
    expect(readRecord(next, WHO, store)).toMatchObject({ opens: 1, dwell: {} });
  });

  test('two people on one device each have their own record', () => {
    const store = memory();
    countOpening(book(), WHO, new Date(), store);
    countOpening(book(), WHO, new Date(), store);
    expect(readRecord(book(), 'reader-b', store)).toBeNull();
    expect(countOpening(book(), 'reader-b', new Date(), store).opens).toBe(1);
    expect(readRecord(book(), WHO, store)?.opens).toBe(2);
  });
});
