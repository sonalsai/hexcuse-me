import { afterEach, expect, test, vi } from 'vitest';
import { BOTS, Game, RULES } from '../shared/rules.ts';
import { Match } from './match.ts';

afterEach(() => { vi.unstubAllGlobals(); });
const storage = (level: string) => vi.stubGlobal('localStorage', { getItem: () => level, setItem() {} });
const begin = () => { const m = new Match(); m.start(); m.game.players.forEach(p => { p.wake = Infinity; }); return m; };   // bots asleep
const solveOdd = (m: Match) => { m.game.tiles.get('-2,2')!.type = 0; m.act('-2,2'); const { id, puzzle } = m.me.in!; m.step(0.1); return { id, odd: puzzle.odd as number }; };

test('a saved difficulty is used, and one that makes no sense falls back to easy', () => {
  storage('hard'); expect(new Match().level).toBe('hard');
  storage('impossible'); const m = begin(); expect(m.level).toBe('easy'); expect(m.game.players[1].slow).toBe(BOTS.slow.easy);
});

test('the game still starts when the browser blocks storage', () => {
  const no = () => { throw new Error('blocked'); }; vi.stubGlobal('localStorage', { getItem: no, setItem: no });
  const m = new Match(); m.setLevel('normal'); m.start(); m.step(0.1); expect(m.mode).toBe('play'); expect(m.game.t).toBeCloseTo(0.1);
});

test('pausing stops the clock and hands back the puzzle', () => {
  const m = begin(); m.act('-2,2'); m.step(1); m.setPause(true); m.step(5);
  expect(m.game.t).toBe(1); expect(m.me.in).toBe(null); expect(m.call).toBe(undefined);
  m.act('-2,2'); expect(m.me.in).toBe(null); m.setPause(false); m.act('-2,2'); expect(m.me.in).not.toBe(null);
});

test('solving takes the hex, and a second tap counts for nothing', () => {
  const m = begin(), { id, odd } = solveOdd(m);
  expect(m.submit(id, odd)).toBe('ok'); expect(m.submit(id, odd)).toBe('wait'); m.step(0.1);
  expect(m.times[0]).toHaveLength(1); expect(m.me.score).toBe(2); expect(m.last).toBe('Got it in 0.1s.');
});

test('a wrong answer freezes the puzzle, then lets you try again', () => {
  const m = begin(), { id, odd } = solveOdd(m);
  expect(m.submit(id, (odd + 1) % 12)).toBe('no'); expect(m.frozen).toBe(true); m.step(RULES.freeze + 0.01); expect(m.frozen).toBe(false); expect(m.submit(id, odd)).toBe('ok');
});

test('pressing another hex swaps puzzles, but a duel cannot be dropped that way', () => {
  const m = begin(); m.act('-2,2'); m.act('-3,2'); expect(m.me.in!.tile.key).toBe('-3,2');
  m.leave(); const g = m.game; g.tiles.get('-2,2')!.owner = m.seat; g.tiles.get('-2,1')!.owner = 1; g.tiles.get('-2,0')!.owner = 1; g.remap();
  g.pick(1, '-2,2'); expect(m.call).toBeTruthy(); m.act('-2,2'); expect(m.me.in!.duel).toBe(true); m.act('-3,2'); expect(m.me.in!.tile.key).toBe('-2,2');
});

test('React hears about changes, and only about changes', () => {
  const m = begin(); m.step(0.01); const heard = vi.fn(); m.subscribe(heard);
  m.step(0.01); m.step(0.01); expect(heard).not.toHaveBeenCalled(); m.act('-2,2'); expect(heard).toHaveBeenCalledOnce();
});

test('the result says who won, including ties', () => {
  const end = (...scores: number[]) => { const m = begin(); m.game.players.forEach((p, i) => { p.score = scores[i]; }); m.game.over = true; m.step(0); expect(m.mode).toBe('end'); return m.said; };
  expect(end(9, 5, 5, 5)).toBe('You win!'); expect(end(9, 9, 5, 5)).toBe('A tie for first place');
  expect(end(5, 9, 9, 3)).toBe('Ruby and Cobalt tie for first. You came third.'); expect(end(1, 9, 9, 9)).toBe('Ruby, Cobalt and Jade tie for first. You came fourth.');
  expect(end(5, 9, 5, 4)).toBe('Ruby wins. You came second.'); expect(end(4, 9, 8, 7)).toBe('Ruby wins. You came fourth.');
  const five = begin(); five.game = new Game({ players: 5 }); five.game.players.forEach((p, i) => { p.score = 1 + i; }); expect(five.result().title).toBe('Rose wins. You came fifth.');
});
