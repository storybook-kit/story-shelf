import { describe, expect, test } from 'bun:test';
import { atATime, copySize } from './images';

test('a copy keeps the shape, and is never larger than the picture', () => {
  expect(copySize(1600, 2400, 720)).toEqual({ width: 720, height: 1080 });
  expect(copySize(300, 301, 720)).toEqual({ width: 300, height: 301 });
});

describe('atATime', () => {
  test('two at once, in order, and a failure lets the next one start', async () => {
    const queue = atATime(2);
    const started: number[] = [];
    let running = 0;
    let most = 0;
    const job = (i: number) => async () => {
      started.push(i);
      most = Math.max(most, ++running);
      await Bun.sleep(2);
      running--;
      if (i === 1) throw new Error('no picture');
      return i;
    };
    const all = await Promise.allSettled([0, 1, 2, 3, 4].map((i) => queue(job(i))));
    expect(started).toEqual([0, 1, 2, 3, 4]);
    expect(most).toBe(2);
    expect(all.map((r) => r.status === 'fulfilled' && r.value)).toEqual([0, false, 2, 3, 4]);
  });
});
