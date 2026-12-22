import { expect, test } from 'vitest';
import { SPRITES } from './creatures.ts';

test('every creature has two different frames of 12 by 10, using only known colours', () => {
  for (const [, , frames] of SPRITES) {
    expect(new Set(frames).size).toBe(2);
    for (const f of frames) { const rows = f.trim().split('\n'); expect(rows.map(r => r.length)).toEqual(Array(10).fill(12)); expect(f).toMatch(/^[.XLSWO\n]+$/); }
  }
});
