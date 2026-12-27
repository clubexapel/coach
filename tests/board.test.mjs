import { expect, test } from 'bun:test';
import { crop, validRegion } from '../lib/board.ts';

const rect = { left: 110, top: 52, width: 480, height: 480, viewWidth: 1200, viewHeight: 720 };

test('do not scan a clipped, non-square or invalid board', () => {
  expect(validRegion(rect)).toBe(true);
  for (const change of [{ left: -1 }, { left: 900 }, { top: 500 }, { width: 220 },
    { top: NaN }, { width: Infinity }, { viewHeight: 0 }]) {
    expect(validRegion({ ...rect, ...change })).toBe(false);
  }
});

test('derive crop scale from actual screenshot dimensions and round outwards', () => {
  expect(crop(rect, 2400, 1440)).toEqual({ left: 220, top: 104, width: 960, height: 960 });
  expect(crop(rect, 1500, 900)).toEqual({ left: 137, top: 65, width: 601, height: 600 });
});
