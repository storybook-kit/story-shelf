import { expect, test } from 'bun:test';
import { inkFor } from './color';

test('lettering contrasts with the cloth', () => {
  expect(inkFor('#2f3b4c')).toBe('#fbf3e2');
  expect(inkFor('#e8dcc0')).toBe('#2e2016');
  expect(inkFor('not a colour')).toBe('#fbf3e2');
});
