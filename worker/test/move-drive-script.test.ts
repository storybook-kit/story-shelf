import { describe, expect, test } from 'bun:test';
import { pageIds, readLedger, rewritten, type Fields } from '../../scripts/move-drive';

/** A book as Firestore's REST API gives it: a default edition and two art editions sharing a file. */
const files = (...ids: string[]) => ({ arrayValue: { values: ids.map((stringValue) => ({ stringValue })) } });
const book: Fields = {
  title: { stringValue: 'An Invented Book' },
  edition: { mapValue: { fields: { version: { stringValue: 'v1' }, files: files('a1', 'a2') } } },
  editions: {
    arrayValue: {
      values: [
        { mapValue: { fields: { id: { stringValue: 'chalk' }, version: { stringValue: 'p0123456789abcdef' }, files: files('a1', 'a2') } } },
        { mapValue: { fields: { id: { stringValue: 'ink' }, version: { stringValue: 'p1111111111111111' }, files: files('b1') } } },
      ],
    },
  },
};

describe('move-drive', () => {
  test('names every page file once', () => {
    expect(pageIds(book)).toEqual(['a1', 'a2', 'b1']);
    expect(pageIds({ title: { stringValue: 'no pages' } })).toEqual([]);
  });

  test('rewrites the moved ids in every edition and keeps the rest as it was', () => {
    const doc = rewritten(book, new Map([['a1', 'n1'], ['b1', 'n3']]))!;
    expect(Object.keys(doc)).toEqual(['edition', 'editions']);
    expect(pageIds(doc)).toEqual(['n1', 'a2', 'n3']);
    expect(JSON.stringify(doc)).toContain('p0123456789abcdef');
    // The book given is not changed.
    expect(pageIds(book)).toEqual(['a1', 'a2', 'b1']);
  });

  test('nothing to write when no id changes', () => {
    expect(rewritten(book, new Map())).toBeNull();
    expect(rewritten(book, new Map([['a1', 'a1']]))).toBeNull();
  });

  test('a book with only a default edition is written without art editions', () => {
    const plain: Fields = { edition: book.edition! };
    expect(Object.keys(rewritten(plain, new Map([['a2', 'n2']]))!)).toEqual(['edition']);
  });

  test('reads only a ledger it wrote', () => {
    expect(readLedger(null)).toEqual({ version: 2, hashes: {}, moved: {} });
    expect(readLedger('{"version":2,"hashes":{"n1":"h1"},"moved":{"a1":"n1"}}')).toEqual({ version: 2, hashes: { n1: 'h1' }, moved: { a1: 'n1' } });
    // Any other shape is refused, not trusted.
    expect(() => readLedger('{"a1":{"id":"n1"}}')).toThrow('not one this script writes');
    expect(() => readLedger('{"version":1,"hashes":{}}')).toThrow('not one this script writes');
  });
});
