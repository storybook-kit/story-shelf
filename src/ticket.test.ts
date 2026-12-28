import { describe, expect, test } from 'bun:test';
import { renewIn, retryIn, ticketOf } from './ticket';

describe('a TV ticket on the reader’s side', () => {
  test('an answer that is not a ticket is refused', () => {
    expect(ticketOf({ ticket: 'abc', lastsMs: 600_000, more: 1 })).toEqual({ ticket: 'abc', lastsMs: 600_000 });
    for (const bad of [null, 'abc', {}, { ticket: 'abc' }, { ticket: 'abc', until: 1 }, { ticket: '', lastsMs: 5 }, { ticket: 'abc', lastsMs: 0 }, { ticket: 'abc', lastsMs: Number.NaN }, { ticket: 'abc', lastsMs: '600000' }]) expect(ticketOf(bad)).toBeNull();
  });

  test('a new one is asked for before the old one runs out, never in a tight loop', () => {
    expect(renewIn(600_000)).toBe(420_000);
    expect(renewIn(1)).toBe(5_000);
  });

  test('a failed renewal is tried again, further apart, until the ticket has run out', () => {
    expect([1, 2, 3, 4, 9].map((n) => retryIn(n, 60_000))).toEqual([5_000, 15_000, 30_000, 30_000, 30_000]);
    expect([1, 2, 3, 4].map((n) => retryIn(n, 0))).toEqual([5_000, 15_000, 30_000, null]);
  });
});
