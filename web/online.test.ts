// The website's own match code, playing through a real room. Only the network between them is faked.
import { afterEach, expect, test, vi } from 'vitest';
import { RULES } from '../shared/rules.ts';
import { Room, type Wire } from '../server/room.ts';
import { Match } from './match.ts';

let room: Room, sockets: FakeSocket[] = [];
class FakeSocket {
  readyState = 0; onopen?: () => void; onmessage?: ((e: { data: string }) => void) | null; onclose?: ((e: { code: number }) => void) | null;
  wire: Wire = { send: data => { setTimeout(() => this.onmessage?.({ data }), 20); }, close: code => this.end(code) };
  constructor() { sockets.push(this); setTimeout(() => { if (this.readyState) return; this.readyState = 1; room.open(this.wire); this.onopen?.(); }, 20); }
  send(text: string) { setTimeout(() => room.message(this.wire, text), 20); }
  close() { this.end(1000); }
  end(code: number) { if (this.readyState === 3) return; this.readyState = 3; room.drop(this.wire); setTimeout(() => this.onclose?.({ code }), 0); }
}
const run = (ms: number, ...all: Match[]) => { for (let t = 0; t < ms; t += 20) { vi.advanceTimersByTime(20); if (t % 60 === 0) room.tick(); all.forEach(m => m.step(0.02)); } };
const tab = () => { const kept = new Map<string, string>(); vi.stubGlobal('sessionStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v) }); };
async function friends() {
  vi.useFakeTimers(); vi.stubGlobal('WebSocket', FakeSocket); vi.stubGlobal('location', { protocol: 'http:', host: 'test' }); sockets = []; room = new Room(() => performance.now());
  tab(); const a = new Match(); a.join('abcdef'); run(100, a);
  vi.resetModules(); tab(); const b: Match = new (await import('./match.ts')).Match(); b.join('abcdef'); run(100, a, b);   // a fresh copy of the page: another person
  return { a, b };
}
const playing = async () => { const { a, b } = await friends(); a.start(); run(100, a, b); room.game!.players.forEach(p => { p.wake = Infinity; }); return { a, b, g: room.game! }; };
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

test('two people meet in the lobby, and the host starts the match for both', async () => {
  const { a, b } = await friends();
  expect([a.mode, b.mode, a.seat, b.seat]).toEqual(['lobby', 'lobby', 0, 1]); expect(b.online).toMatchObject({ link: 'on', host: 0, seats: [true, true, false, false] });
  b.start(); run(100, a, b); expect(b.mode).toBe('lobby'); a.start(); run(100, a, b); expect([a.mode, b.mode]).toEqual(['play', 'play']);
  expect([...a.game.tiles.values()].map(x => x.type)).toEqual([...b.game.tiles.values()].map(x => x.type)); expect(b.who(1)).toBe('You'); expect(b.who(0)).toBe('Yellow');
});

test('solving a hex shows on both screens, and a wrong answer freezes only you', async () => {
  const { a, b, g } = await playing(); g.tiles.get('-2,2')!.type = 0; a.act('-2,2'); run(100, a, b);
  const { id, puzzle } = a.me.in!; run(500, a, b);
  expect(a.submit(id, (puzzle.odd + 1) % 12)).toBe('no'); expect(a.frozen).toBe(true); expect(b.frozen).toBe(false); expect(a.submit(id, puzzle.odd)).toBe('wait');
  run(RULES.freeze * 1000 + 60, a, b); expect(a.frozen).toBe(false);
  expect(a.submit(id, puzzle.odd)).toBe('ok'); expect(a.submit(id, puzzle.odd)).toBe('wait'); run(100, a, b);
  for (const m of [a, b]) expect(m.game.tiles.get('-2,2')!.owner).toBe(0); expect(a.me.score).toBe(2); expect(a.last).toMatch(/^Got it in 2\.\ds\.$/); expect(a.times[0]).toHaveLength(1);
});

test('attack and defend between two people', async () => {
  const { a, b, g } = await playing(); for (const [k, i] of [['-2,2', 0], ['-2,1', 1], ['-2,0', 1]] as const) g.tiles.get(k)!.owner = i; g.remap(); run(100, a, b);
  b.act('-2,2'); run(100, a, b); expect(a.call).toBeTruthy(); expect(a.said).toContain('Ruby is after your'); expect(b.waiting).toBe(true);
  a.defend(); run(100, a, b); expect(a.me.in?.duel && b.me.in?.duel).toBe(true); expect(a.rivals).toEqual([{ i: 1, done: 0 }]);
});

test('losing a race: you hear who won, and finishing within 3 seconds earns the bonus', async () => {
  const { a, b, g } = await playing(); for (const k of ['-2,0', '-2,1']) g.tiles.get(k)!.owner = 1; g.remap(); g.tiles.get('-2,2')!.type = 0; run(100, a, b);
  a.act('-2,2'); b.act('-2,2'); run(1000, a, b); const { id, puzzle } = b.me.in!; expect(b.rivals).toEqual([{ i: 0, done: 0 }]);
  a.submit(id, puzzle.odd); run(400, a, b); expect(b.last).toBe('Yellow got there first.'); expect(b.me.late?.by).toBe(0); expect(b.left).toBeGreaterThan(0.8);
  expect(b.submit(id, puzzle.odd)).toBe('ok'); run(100, a, b); expect(g.players[1].bonus).toBe(true); expect(b.last).toBe('Bonus: 1.5 extra seconds on your next steal.');
});

test('losing by a whisker: the bonus comes at once, and the message says why', async () => {
  const { a, b, g } = await playing(); for (const k of ['-2,0', '-2,1']) g.tiles.get(k)!.owner = 1; g.remap(); g.tiles.get('-2,2')!.type = 0; run(100, a, b);
  a.act('-2,2'); b.act('-2,2'); run(1000, a, b); const { id, puzzle } = b.me.in!;
  a.submit(id, puzzle.odd); run(20, a, b); b.submit(id, puzzle.odd); run(400, a, b); expect(g.tiles.get('-2,2')!.owner).toBe(0); expect(b.last).toBe('Yellow was just ahead. You get 1.5 extra seconds on your next steal.');
});

test('a dropped connection comes back to the same seat and the same match', async () => {
  const { a, b, g } = await playing(); sockets[1].end(1006); run(60, a, b); expect(b.online!.link).toBe('lost'); expect(a.last).toBe('Ruby dropped out. A computer plays on.');
  run(1000, a, b); expect(b.online!.link).toBe('on'); expect([b.mode, b.seat]).toEqual(['play', 1]); expect(g.humans.has(1)).toBe(true); expect(b.game.t).toBeCloseTo(g.t, 0);
});

test('asking to leave does not stop the match, and leaving hands the seat to a bot', async () => {
  const { a, b, g } = await playing(); b.setPause(true); const { t } = g; run(1000, a, b); expect(g.t).toBeGreaterThan(t + 0.8); b.setPause(false); expect(b.mode).toBe('play');
  b.menu(); run(100, a, b); expect(b.online).toBe(null); expect([b.mode, b.seat]).toEqual(['menu', 0]); expect(g.humans.has(1)).toBe(false); expect(a.mode).toBe('play');
});

test('both see the result, and the host can start another', async () => {
  const { a, b } = await playing(); run(RULES.seconds * 1000, a, b); expect([a.mode, b.mode]).toEqual(['end', 'end']); expect(a.result().rank.map(p => p.i)).toEqual(b.result().rank.map(p => p.i));
  a.start(); run(100, a, b); expect([a.mode, b.mode]).toEqual(['play', 'play']); expect(b.game.t).toBeLessThan(1);
});
