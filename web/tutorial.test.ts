import { afterEach, expect, test, vi } from 'vitest';
import { PUZZLES, type Answer, type Contest } from '../shared/rules.ts';
import { Match } from './match.ts';
import { LESSONS } from './tutorial.ts';

afterEach(() => { vi.unstubAllGlobals(); });
const storage = (saved: Record<string, string> = { 'hexcuse-name': 'Ann' }) => { vi.stubGlobal('localStorage', { getItem: (k: string) => saved[k] ?? null, setItem(k: string, v: string) { saved[k] = v; } }); return saved; };
const learn = () => { const m = new Match(); m.learn(); return m; };
const wait = (m: Match, s: number) => { for (let t = 0; t < s; t += 0.05) m.step(0.05); };
const triples = [0, 1, 2, 3].flatMap(a => [1, 2, 3, 4].flatMap(b => [2, 3, 4, 5].map(c => [a, b, c]))).filter(([a, b, c]) => a < b && b < c);
const answer = ({ type, puzzle: p }: Contest): Answer => type === 1 ? triples.find(a => PUZZLES[1].judge(p, a) === 'ok')! : p.want ?? p.spots ?? p.odd;
const solve = (m: Match) => { while (m.waiting) m.step(0.05); expect(m.submit(m.me.in!.id, answer(m.me.in!))).toBe('ok'); m.step(0.05); };
const open = (m: Match) => [...m.game.tiles.values()].filter(x => m.game.canPick(0, x));
const red = (m: Match) => open(m).find(x => x.owner === 1)!;

test('every way of starting leads to the end, and it is never saved as a match', () => {
  const starts = (() => { storage(); return open(learn()).map(x => x.key); })(); expect(starts).toHaveLength(3); let ways = 0;
  for (const first of starts) for (let second = 0; ; second++) {
    const saved = storage(), m = learn(); expect(m.fresh).toBe(true);
    m.act(first); solve(m); expect(m.guide!.step).toBe(1);
    const next = open(m)[second]; if (!next) break;
    ways++; m.act(next.key); solve(m); expect(m.guide!.step).toBe(2);
    expect([...m.game.tiles.values()].filter(x => x.owner === 1).every(x => x.live)).toBe(true);   // Ruby's land is all joined up
    m.act(red(m).key); solve(m); expect(m.guide!.step).toBe(3);
    wait(m, 3); expect(m.call).toBeDefined(); const { t } = m.game; wait(m, 60); expect(m.game.t).toBe(t); expect(m.call).toBeDefined();   // no hurry to press Defend
    m.defend(); solve(m); expect(m.guide!.lesson).toBe(undefined); wait(m, 20); expect([m.call, m.mode, m.game.contests.size]).toEqual([undefined, 'play', 0]);
    expect(m.fresh).toBe(false); expect(m.past).toEqual([]); expect(Object.keys(saved)).toEqual(['hexcuse-name', 'hexcuse-learned']);
  }
  expect(ways).toBeGreaterThan(10);
});

test('nothing can go wrong for good: running out of time, leaving a puzzle, or doing something else first', () => {
  storage(); const m = learn(), [a, b] = open(m).map(x => x.key);
  m.act(a); wait(m, 29); expect(m.me.in).not.toBe(null); wait(m, 2); expect([m.me.in, m.last, m.guide!.step]).toEqual([null, 'Out of time.', 0]);
  m.act(a); solve(m); m.act(b); m.leave(); expect(m.guide!.step).toBe(1); m.act(b); solve(m);
  m.act(open(m).find(x => x.owner === null)!.key); solve(m); expect(m.guide!.step).toBe(2);   // more empty land is fine, but it isn't a steal
  m.act(red(m).key); solve(m); wait(m, 3); m.defend(); wait(m, 40); expect(m.guide!.step).toBe(3); expect(m.call).toBeDefined();   // out of time in the duel: Ruby takes nothing, and tries again
  m.defend(); wait(m, 1); m.leave(); wait(m, 3); expect(m.call).toBeDefined(); expect(m.game.players[1].took).toBe(0);
  const other = open(m).find(x => x.owner === null)!; m.act(other.key); solve(m); wait(m, 4); expect(m.call).toBeDefined(); m.defend(); solve(m); expect(m.guide!.lesson).toBe(undefined);
});

test('it is only ever offered: a name comes first, leaving is one step, and a real match follows as usual', () => {
  storage({}); const m = new Match(); m.learn(); expect(m.guide).toBe(null); m.setName('Ann'); expect(m.guide).not.toBe(null); expect(m.said).toContain(LESSONS[0].title);
  m.setPause(true); expect(m.paused).toBe(false); m.show('home'); expect([m.guide, m.mode]).toEqual([null, 'menu']); expect(m.fresh).toBe(true);
  m.start(); expect(m.guide).toBe(null); expect(m.game.players).toHaveLength(4); wait(m, 1); expect(m.game.t).toBeCloseTo(1);
});
