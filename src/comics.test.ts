import { describe, expect, test } from 'bun:test';
import { comicSeries, comicsOf, counterpart, facing, firstRest, FOOT, GUTTER, isComic, isFirstCopy, modulo, otherSide, pageFor, pocket, rackFor, rest, ROW_GUTTER, standFor, swing, thrown } from './comics';
import type { Book } from './library';

const book = (id: string, order: number, kind?: string, files = ['c', 'b']): Book => ({ id, title: id, cloth: '#336699', order, ...(kind ? { kind } : {}), edition: { version: 'v', files, published: new Date(0), source: '' } });

describe('comics', () => {
  test('a book of the kind Comic, once it can be read', () => {
    for (const kind of ['Comic', 'comic', 'Comics', ' COMIC ']) expect(isComic({ kind })).toBe(true);
    for (const kind of [undefined, '', 'Comical', 'Bedtime verse']) expect(isComic({ kind })).toBe(false);
    expect(comicsOf([book('b', 2, 'Comic'), book('verse', 0), book('a', 1, 'Comic'), book('soon', 0, 'Comic', [])]).map((b) => b.id)).toEqual(['a', 'b']);
  });
});

describe('comics that stand together', () => {
  const vol = (number: number) => ({ number, name: `Part ${number}`, colour: '#3d7f6a' });
  const fox = (id: string, order: number, volume: number | undefined, seriesOrder: number): Book => ({ ...book(id, order, 'Comic'), series: 'Fox Comics', seriesOrder, ...(volume ? { volume: vol(volume) } : {}) });
  const late = fox('late', 2, 2, 11);
  const loose = book('loose', 3, 'Comic');
  const early = fox('early', 8, 1, 4);
  const middle = fox('middle', 9, 2, 10.5);
  const unnumbered = fox('extra', 4, undefined, 1);
  test('a series where its earliest comic stands, by volume, then by number; the others together', () => {
    const series = comicSeries([early, loose, unnumbered, middle, late]);
    expect(series.map((s) => s.name)).toEqual(['Fox Comics', undefined]);
    expect(series[0]!.volumes.map((v) => [v.volume?.number, v.books.map((b) => b.id)])).toEqual([[1, ['early']], [2, ['middle', 'late']], [undefined, ['extra']]]);
    expect(comicsOf([early, loose, unnumbered, middle, late]).map((b) => b.id)).toEqual(['early', 'middle', 'late', 'extra', 'loose']);
  });
  test('a series is told the other way by the first counterpart one of its books has', () => {
    const tales = [book('one', 20), book('two', 21)];
    const all = [...tales, { ...late, alsoAs: 'two' }];
    expect(otherSide(tales, all)?.id).toBe('late');
    expect(otherSide([late], all)?.id).toBeUndefined();
    expect(otherSide([all[2]!], all)?.id).toBe('two');
    expect(otherSide([tales[0]!], all)).toBeUndefined();
  });
});

describe('the same story, told the other way', () => {
  const tale = book('tale', 1);
  const comic = { ...book('tale-comic', 2, 'Comic'), alsoAs: 'tale' };
  test('both ways, though only one of the two names the other', () => {
    expect(counterpart(tale, [tale, comic])?.id).toBe('tale-comic');
    expect(counterpart(comic, [tale, comic])?.id).toBe('tale');
  });
  test('nothing for a reader without the other, or when it cannot be read yet, or is no comic', () => {
    expect(counterpart(comic, [comic])).toBeUndefined();
    expect(counterpart(comic, [{ ...tale, edition: null }, comic])).toBeUndefined();
    expect(counterpart(tale, [tale, { ...book('second', 3), alsoAs: 'tale' }])).toBeUndefined();
    expect(counterpart(tale, [tale])).toBeUndefined();
  });
});

describe('the rack', () => {
  const SPACES: [number, number][] = [[390, 600], [1280, 640], [820, 1000], [412, 640], [844, 230], [320, 420]];

  test('fits its space, however many comics', () => {
    for (const [w, h] of SPACES)
      for (const n of [1, 2, 3, 4, 5, 10, 11, 20, 60]) {
        const rack = rackFor(n, w, h);
        expect(rack.tiers * (rack.h + rack.gap) + FOOT).toBeLessThanOrEqual(h);
        expect(2 * rack.ring).toBeLessThanOrEqual(w);
        expect(rack.w).toBeGreaterThan(40);
        expect(rack.h / rack.w).toBeCloseTo(1.5, 5);
      }
  });

  test('every comic is on it, and at rest none is in view twice', () => {
    for (const [w, h] of SPACES)
      for (const n of [1, 2, 3, 4, 5, 7, 11, 20, 23, 60]) {
        const rack = rackFor(n, w, h);
        const all: number[] = [];
        for (let t = 0; t < rack.tiers; t++) for (let c = 0; c < rack.columns; c++) all.push(pocket(rack, t, c, n) ?? -1);
        expect(all.filter((i) => i >= 0).sort((a, b) => a - b)).toEqual(Array.from({ length: n }, (_, i) => i));
        for (let at = firstRest(rack), k = 0; k < 9; k++, at = rest(rack, at, 1)) {
          const columns = facing(rack, at);
          const seen = columns.filter((c) => Math.abs(c - at) * rack.step < 89).map((c) => modulo(c, rack.columns));
          expect(new Set(seen).size).toBe(seen.length);
          // Each comic on it is opened from one pocket: the one in view.
          const first = columns.filter((c) => isFirstCopy(rack, c, at)).map((c) => modulo(c, rack.columns));
          expect(new Set(first).size).toBe(first.length);
          expect(seen.every((c) => first.includes(c))).toBe(true);
        }
      }
  });

  test('comes to rest with a comic in front, one way or the other', () => {
    for (const n of [1, 2, 3, 5, 20, 60]) {
      const rack = rackFor(n, 390, 600);
      for (let at = -20; at < 20; at += 0.37) {
        const to = rest(rack, at);
        expect(pocket(rack, 0, Math.floor(to), n)).not.toBeNull();
        expect(rest(rack, at, 1)).toBeGreaterThan(at);
        expect(rest(rack, at, -1)).toBeLessThan(at);
        expect(rest(rack, rest(rack, to, 1), -1)).toBeCloseTo(to, 9);
      }
    }
  });

  test('two comics rest side by side; any other number opens on the first', () => {
    const two = rackFor(2, 390, 600);
    expect([firstRest(two), rest(two, 0.5, 1), rest(two, 0.5, -1)]).toEqual([0.5, 2.5, -1.5]);
    const one = rackFor(1, 390, 600);
    expect([firstRest(one), rest(one, 0, 1), rest(one, 0, -1)]).toEqual([0, 1, -1]);
    expect(firstRest(rackFor(60, 390, 600))).toBe(0);
  });

  test('a fast swipe goes further than a slow one, and it settles', () => {
    const rack = rackFor(20, 390, 600);
    expect(thrown(rack, 0.4, 0)).toBe(0);
    expect(thrown(rack, 0.4, 2)).toBe(1);
    expect(thrown(rack, 0.4, 12)).toBeGreaterThan(2);
    let s = { position: 0, speed: 12 };
    for (let i = 0; i < 120; i++) s = swing(s.position, s.speed, 4, 1 / 60);
    expect(s.position).toBeCloseTo(4, 2);
    expect(Math.abs(s.speed)).toBeLessThan(0.05);
    // A page that slept for a while does not fling the rack.
    expect(Math.abs(swing(0, 0, 4, 30).position)).toBeLessThan(8);
  });
});

describe('the laid-out page', () => {
  test('has room for every cover, fills its last row, and never runs off the side', () => {
    for (const [w, h] of [[318, 540], [748, 900], [1208, 580]] as const)
      for (let n = 3; n <= 60; n++) {
        const { columns, cell, spare } = pageFor(n, w, h);
        expect(columns * cell + (columns - 1) * GUTTER).toBeLessThanOrEqual(w);
        expect(cell).toBeGreaterThan(90);
        expect(spare).toBeGreaterThanOrEqual(0);
        expect((n + 3 + spare) % columns).toBe(0);
      }
  });

  test('shows a few all at once, and scrolls when they would get too small', () => {
    const tall = ({ columns, cell, spare }: ReturnType<typeof pageFor>, n: number) => ((n + 3 + spare) / columns) * (cell * 1.5 + ROW_GUTTER) - ROW_GUTTER;
    for (const n of [3, 8, 20]) expect(tall(pageFor(n, 1208, 580), n)).toBeLessThanOrEqual(580);
    expect(pageFor(20, 318, 540).columns).toBe(3);
    expect(tall(pageFor(20, 318, 540), 20)).toBeGreaterThan(540);
  });
});

test('the small rack stays small, and shows no comic twice at rest', () => {
  for (const small of [true, false])
    for (let n = 1; n <= 60; n++) {
      const rack = standFor(n, small);
      expect(rack.tiers).toBe(!small && n >= 6 ? 2 : 1);
      expect(rack.columns).toBe(Math.min(3, Math.ceil(n / rack.tiers)));
      expect(2 * rack.ring).toBeLessThan(small ? 170 : 230);
      // The columns turned less than side-on, seen beside the one in front.
      const at = firstRest(rack);
      const seen = facing(rack, at).filter((c) => Math.abs(c - at) * rack.step < 60).map((c) => modulo(c, rack.columns));
      expect(new Set(seen).size).toBe(rack.columns === 1 ? 1 : seen.length);
    }
});
