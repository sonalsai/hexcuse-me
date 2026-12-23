import { afterEach, expect, test, vi } from 'vitest';
import { forget, past, remember, summary, type Played } from './history.ts';
import { Match } from './match.ts';

const storage = (start: Record<string, string> = {}) => { const kept = new Map(Object.entries(start)); vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v) }); return kept; };
const one = (p: Partial<Played> = {}): Played => ({ at: 1, place: 2, score: 9, took: 8, duels: [1, 2], friends: false, level: 'easy', times: [[2, 10], [0, 0], [0, 0], [0, 0], [1, 7]], ...p });
afterEach(() => { vi.unstubAllGlobals(); });

test('the dashboard adds matches up, and shows no speed for a puzzle never solved', () => {
  expect(summary([])).toMatchObject({ matches: 0, wins: 0, best: 0, speeds: Array(7).fill(null) });
  storage(); remember(one()); remember(one({ place: 1, score: 14, times: [[1, 2], [0, 0], [0, 0], [0, 0], [1, 3], [0, 0], [2, 8]] })); expect(summary(past())).toEqual({ matches: 2, wins: 1, best: 14, took: 16, won: 2, lost: 4, speeds: [4, null, null, null, 5, null, 4] });
});

test('matches from when there were five puzzles still count', () => {
  storage({ 'hexcuse-matches': JSON.stringify([one()]) }); expect(past()[0].times).toEqual([[2, 10], [0, 0], [0, 0], [0, 0], [1, 7], [0, 0], [0, 0]]); expect(summary(past()).speeds).toEqual([5, null, null, null, 7, null, null]);
});

test('matches are kept newest first, up to 200, and can be cleared', () => {
  storage(); for (let at = 1; at <= 205; at++) remember(one({ at })); expect(past()).toHaveLength(200); expect(past()[0].at).toBe(205); forget(); expect(past()).toEqual([]);
});

test('damaged or blocked storage never breaks the page', () => {
  for (const bad of ['{', 'null', '7', '{"a":1}', '[null,3,{},{"at":1}]', JSON.stringify([one({ place: 9 }), one({ level: 'god' as never }), one({ times: [] }), one({ score: 'x' as never })])]) { storage({ 'hexcuse-matches': bad }); expect(past()).toEqual([]); }
  storage({ 'hexcuse-matches': JSON.stringify([{ at: 1 }, one()]) }); expect(past()).toHaveLength(1);
  const no = () => { throw new Error('blocked'); }; vi.stubGlobal('localStorage', { getItem: no, setItem: no }); remember(one()); expect(past()).toEqual([]);
});

test('finishing a match saves it once, and leaving early saves nothing', () => {
  storage(); const m = new Match(); m.start(); m.step(0.1); m.menu(); expect(m.past).toEqual([]);
  m.start(); m.times[2].push(4, 6); m.game.players.forEach((p, i) => { p.score = [9, 12, 9, 5][i]; }); m.game.over = true; m.step(0); m.step(0);
  expect(past()).toHaveLength(1); expect(m.past[0]).toMatchObject({ place: 2, score: 9, friends: false, level: 'easy' }); expect(m.past[0].times[2]).toEqual([2, 10]); expect(m.record).toBe(false);
  m.start(); m.game.players[0].score = 20; m.game.over = true; m.step(0); expect(m.record).toBe(true); m.clear(); expect(m.past).toEqual([]);
});
