// Today's try at the daily board, kept in this browser: the score, the streak, and the text to share.
import { DAY, dayOf } from '../shared/net.ts';
import type { Game } from '../shared/rules.ts';
import { read, save } from './browser.ts';

export interface Try { day: number; streak: number; score: number | null; place: number; art: string }   // score: null until it's finished. streak: finished days in a row, up to and including this one
const ok = (t: Try) => !!t && [t.day, t.streak, t.place].every(Number.isInteger) && (t.score === null || Number.isInteger(t.score)) && typeof t.art === 'string';

export function lastTry(): Try | null { try { const t = JSON.parse(read('daily') ?? 'null'); return ok(t) ? t : null; } catch { return null; } }
const keep = (t: Try) => { save('daily', JSON.stringify(t)); return t; };
export const forgetTry = () => save('daily', '');

/** Finished days in a row. Still alive if yesterday was played and today hasn't been yet. */
export const streak = (t: Try | null, day: number) => t && (t.day === day || t.day === day - 1 && t.score !== null) ? t.streak : 0;
export const begin = (day: number) => { const t = lastTry(); return t?.day === day ? t : keep({ day, streak: streak(t, day), score: null, place: 0, art: '' }); };
export const finish = (t: Try, score: number, place: number, g: Game) => keep({ ...t, streak: t.streak + 1, score, place, art: art(g) });

/** The board as coloured dots, row by row. */
export function art(g: Game) {
  const rows = [-3, -2, -1, 0, 1, 2, 3].map(r => [...g.tiles.values()].filter(x => x.r === r));
  return rows.map(row => '\u2002'.repeat(7 - row.length) + row.map(x => x.owner === null ? '🟣' : ['🟡', '🔴', '🔵', '🟢'][x.owner]).join('')).join('\n');
}
export const PLACES = ['1st', '2nd', '3rd', '4th', '5th'];
export const points = (n: number) => `${n} ${n === 1 ? 'point' : 'points'}`;
export const share = (t: Try) => `Hexcuse Me daily board ${t.day}\n${PLACES[t.place - 1]} with ${points(t.score!)}${t.streak > 1 ? `, ${t.streak} days in a row` : ''}\n${t.art}\n${location.origin}/#daily`;

/** `players` includes you. */
export function compared({ players, beat }: { players: number; beat: number }) {
  const others = players - 1;
  return others < 1 ? 'You are the first to finish today.' : others < 10 ? `You beat ${beat} of ${others} other ${others === 1 ? 'player' : 'players'} so far.` : `You beat ${Math.round(beat / others * 100)}% of ${others} other players so far.`;
}
export function untilNext(now = Date.now()) { const m = Math.ceil((DAY - now % DAY) / 60_000), h = Math.floor(m / 60); return h ? `${h}h ${m % 60}m` : `${m}m`; }
export const today = () => dayOf(Date.now());
