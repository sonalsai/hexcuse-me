import { expect, test } from 'vitest';
import { ANYONE, LINES, SAFE, SPRITES } from './creatures.ts';

test('every creature has two different frames of 12 by 10, using only known colours', () => {
  for (const [, , frames] of SPRITES) {
    expect(new Set(frames).size).toBe(2);
    for (const f of frames) { const rows = f.trim().split('\n'); expect(rows.map(r => r.length)).toEqual(Array(10).fill(12)); expect(f).toMatch(/^[.XLSWO\n]+$/); }
  }
});

test('every creature has something to say, short enough for a phone', () => {
  expect(LINES).toHaveLength(SPRITES.length);
  for (const l of [...LINES.flat(), ...ANYONE, ...SAFE]) expect(l.length).toBeLessThanOrEqual(32);
});
