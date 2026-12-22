import { expect, test } from 'vitest';
import { hexAt } from './background.ts';

test('finds the hex under a point, on both kinds of row and past the edges', () => {
  for (const [x, y] of [[35, 40], [0, 100], [105, 160], [-35, 40], [70, -20]]) for (const [dx, dy] of [[0, 0], [30, 0], [-30, 0], [0, 34], [0, -34], [25, 20]]) expect(hexAt(x + dx, y + dy)).toEqual([x, y]);
});
