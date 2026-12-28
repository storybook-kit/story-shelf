import { expect, test } from 'bun:test';
import { projectNumber } from './picker';

test('the picker app id is the project number inside the Firebase app id', () => {
  expect(projectNumber('1:123456789012:web:abcdef0123')).toBe('123456789012');
  expect(() => projectNumber('')).toThrow();
  expect(() => projectNumber('1:not-a-number:web:x')).toThrow();
});
