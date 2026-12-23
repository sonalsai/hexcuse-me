// Finished matches, kept in this browser only. The dashboard is worked out from them.
import { LEVELS, PUZZLES, type Level } from '../shared/rules.ts';
import { read, save } from './browser.ts';

export interface Played {
  at: number; place: number; score: number; took: number; duels: [won: number, lost: number]; friends: boolean; quick?: boolean; daily?: boolean; custom?: boolean; level: Level;   // custom: a friends' room with its own size, time or puzzles
  times: [solved: number, seconds: number][];  // by puzzle
}
const KEEP = 200;

const n = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0, pair = (v: unknown) => Array.isArray(v) && v.length === 2 && v.every(n);
const ok = (p: Played) => !!p && [p.at, p.score, p.took].every(n) && [1, 2, 3, 4, 5].includes(p.place) && pair(p.duels) && typeof p.friends === 'boolean' && LEVELS.includes(p.level) && Array.isArray(p.times) && p.times.length >= 5 && p.times.length <= PUZZLES.length && p.times.every(pair);   // the game started with five puzzles, and older matches know nothing of the later ones

/** Newest first. Anything damaged is left out. */
export function past(): Played[] { try { const all = JSON.parse(read('matches') ?? '[]'); return Array.isArray(all) ? all.filter(ok).map(p => ({ ...p, times: PUZZLES.map((_, i) => p.times[i] ?? [0, 0]) })) : []; } catch { return []; } }
export const remember = (p: Played) => save('matches', JSON.stringify([p, ...past()].slice(0, KEEP)));   // reads again first, so two open tabs don't lose each other's matches
export const forget = () => save('matches', '[]');

export const summary = (all: Played[]) => ({
  matches: all.length, wins: all.filter(p => p.place === 1).length, best: Math.max(0, ...all.filter(p => !p.custom).map(p => p.score)),
  took: all.reduce((s, p) => s + p.took, 0), won: all.reduce((s, p) => s + p.duels[0], 0), lost: all.reduce((s, p) => s + p.duels[1], 0),
  speeds: PUZZLES.map((_, i) => { const [solved, seconds] = all.reduce(([a, b], p) => [a + p.times[i][0], b + p.times[i][1]], [0, 0]); return solved ? seconds / solved : null; }),
});
