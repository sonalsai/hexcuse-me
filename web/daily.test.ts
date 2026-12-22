import { beforeEach, expect, test, vi } from 'vitest';
import { Game } from '../shared/rules.ts';
import { begin, compared, finish, forgetTry, lastTry, share, streak, untilNext } from './daily.ts';

let kept: Map<string, string>;
beforeEach(() => { kept = new Map(); vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v) }); vi.stubGlobal('location', { origin: 'https://test' }); });
const g = new Game({ seed: 1 }), play = (day: number, score = 9) => finish(begin(day), score, 2, g);

test('a streak grows by a day at a time, waits for today, and breaks on a missed or unfinished day', () => {
  expect(play(1).streak).toBe(1); expect(play(2).streak).toBe(2); expect(streak(lastTry(), 3)).toBe(2); expect(streak(lastTry(), 4)).toBe(0);
  expect(play(3).streak).toBe(3); expect(play(5).streak).toBe(1);
  begin(6); expect(streak(lastTry(), 6)).toBe(1); expect(streak(lastTry(), 7)).toBe(0); expect(play(7).streak).toBe(1);   // day 6 was started and never finished
});
test('starting again on the same day changes nothing', () => { play(4, 12); expect(begin(4)).toMatchObject({ day: 4, score: 12, streak: 1 }); });
test('the shared text has the day, the place, the streak and the whole board', () => {
  play(1); const text = share(play(2, 14)), rows = text.split('\n').slice(2, 9);
  expect(text.split('\n').slice(0, 2)).toEqual(['Hexcuse Me daily board 2', '2nd with 14 points, 2 days in a row']); expect(text.endsWith('\nhttps://test/#daily')).toBe(true);
  expect(rows.map(r => [...r.trim()].length)).toEqual([4, 5, 6, 7, 6, 5, 4]); expect(rows[6].trim().startsWith('🟡')).toBe(true); expect([rows[0], rows[3], rows[3]].map((r, i) => [...r.trim()].at([-1, 0, -1][i]))).toEqual(['🔵', '🔴', '🟢']);
});
test('comparing with nobody, a few people and a crowd', () => {
  expect(compared({ players: 1, beat: 0 })).toBe('You are the first to finish today.'); expect(compared({ players: 0, beat: 0 })).toBe('You are the first to finish today.');
  expect(compared({ players: 2, beat: 1 })).toBe('You beat 1 of 1 other player so far.'); expect(compared({ players: 131, beat: 94 })).toBe('You beat 72% of 130 other players so far.');
});
test('the countdown to midnight UTC', () => { expect(untilNext(Date.UTC(2027, 0, 1, 18, 48))).toBe('5h 12m'); expect(untilNext(Date.UTC(2027, 0, 1, 23, 59, 30))).toBe('1m'); });
test('damaged storage never breaks the page', () => { for (const bad of ['', '{', '{"day":1}', '[]', '7']) { kept.set('hexcuse-daily', bad); expect(lastTry()).toBe(null); } play(1); forgetTry(); expect(lastTry()).toBe(null); });
