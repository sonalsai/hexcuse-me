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
  tab(); const a = new Match(); a.setName('Ann'); a.join('abcdef'); run(100, a);
  vi.resetModules(); tab(); const b: Match = new (await import('./match.ts')).Match(); b.join('abcdef'); expect([b.mode, sockets.length]).toEqual(['menu', 1]); b.setName('Bob'); run(100, a, b);   // a fresh copy of the page: another person
  return { a, b };
}
const playing = async () => { const { a, b } = await friends(); a.start(); run(100, a, b); room.game!.players.forEach(p => { p.wake = Infinity; }); return { a, b, g: room.game! }; };
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

test('two people meet in the lobby, and the host starts the match for both', async () => {
  const { a, b } = await friends();
  expect([a.mode, b.mode, a.seat, b.seat]).toEqual(['lobby', 'lobby', 0, 1]); expect(b.online).toMatchObject({ link: 'on', host: 0, seats: [true, true, false, false] });
  b.start(); run(100, a, b); expect(b.mode).toBe('lobby'); a.start(); run(100, a, b); expect([a.mode, b.mode]).toEqual(['play', 'play']);
  expect([...a.game.tiles.values()].map(x => x.type)).toEqual([...b.game.tiles.values()].map(x => x.type)); expect(b.who(1)).toBe('You'); expect(b.who(0)).toBe('Ann');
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
  b.act('-2,2'); run(100, a, b); expect(a.call).toBeTruthy(); expect(a.said).toContain('Bob is after your'); expect(b.waiting).toBe(true);
  a.defend(); run(100, a, b); expect(a.me.in?.duel && b.me.in?.duel).toBe(true); expect(a.rivals).toEqual([{ i: 1, done: 0 }]);
});

test('losing a race: you hear who won, and finishing within 3 seconds earns the bonus', async () => {
  const { a, b, g } = await playing(); for (const k of ['-2,0', '-2,1']) g.tiles.get(k)!.owner = 1; g.remap(); g.tiles.get('-2,2')!.type = 0; run(100, a, b);
  a.act('-2,2'); b.act('-2,2'); run(1000, a, b); const { id, puzzle } = b.me.in!; expect(b.rivals).toEqual([{ i: 0, done: 0 }]);
  a.submit(id, puzzle.odd); run(400, a, b); expect(b.last).toBe('Ann got there first.'); expect(b.me.late?.by).toBe(0); expect(b.left).toBeGreaterThan(0.8);
  expect(b.submit(id, puzzle.odd)).toBe('ok'); run(100, a, b); expect(g.players[1].bonus).toBe(true); expect(b.last).toBe('Bonus: 1.5 extra seconds on your next steal.');
});

test('losing by a whisker: the bonus comes at once, and the message says why', async () => {
  const { a, b, g } = await playing(); for (const k of ['-2,0', '-2,1']) g.tiles.get(k)!.owner = 1; g.remap(); g.tiles.get('-2,2')!.type = 0; run(100, a, b);
  a.act('-2,2'); b.act('-2,2'); run(1000, a, b); const { id, puzzle } = b.me.in!;
  a.submit(id, puzzle.odd); run(20, a, b); b.submit(id, puzzle.odd); run(400, a, b); expect(g.tiles.get('-2,2')!.owner).toBe(0); expect(b.last).toBe('Ann was just ahead. You get 1.5 extra seconds on your next steal.');
});

test('a dropped connection comes back to the same seat and the same match', async () => {
  const { a, b, g } = await playing(); sockets[1].end(1006); run(60, a, b); expect(b.online!.link).toBe('lost'); expect(a.last).toBe('Bob dropped out. A computer plays on.');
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

test('the host changes the settings: the friend sees them, both play on that board, and it is remembered', async () => {
  const { a, b } = await friends(), saved = new Map<string, string>(); vi.stubGlobal('localStorage', { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => saved.set(k, v) });
  a.configure({ radius: 4, seconds: 60 }); a.configure({ kinds: [2], puzzles: 'hard' }); a.setBot(2, false); expect(a.online!.setup!.bots).toEqual([true, true, false, true, true]); expect(a.game.present).toHaveLength(3); a.setBot(3, false); expect(a.game.tiles.size).toBe(61); run(100, a, b);
  expect(b.online!.setup).toEqual({ players: 4, radius: 4, seconds: 60, kinds: [2], puzzles: 'hard', bots: [false, false, false, false, true], level: 'easy' }); expect(b.game.tiles.size).toBe(61); expect(JSON.parse(saved.get('hexcuse-setup')!)).toEqual(b.online!.setup);
  a.start(); run(100, a, b); expect([a.mode, b.mode, b.seconds, b.game.tiles.size]).toEqual(['play', 'play', 60, 61]); expect(b.game.present).toHaveLength(2); expect(b.game.players.map(p => p.name)).toEqual(['Ann', 'Bob', 'Cobalt', 'Jade']);
  sockets[1].end(1006); run(60, a, b); expect(a.last).toBe('Bob dropped out.'); run(61_000, a, b); expect([a.mode, b.mode]).toEqual(['end', 'end']); expect(a.past[0]).toMatchObject({ friends: true, custom: true });
  a.settle(); a.configure({ radius: 2 }); a.start(); run(100, a, b); expect([a.mode, b.mode, b.game.tiles.size]).toEqual(['play', 'play', 19]);
});

test('fewer players: both sides see it, and a friend who gets another seat leaves the old results behind', async () => {
  const { a, b } = await friends(); vi.resetModules(); tab(); const c: Match = new (await import('./match.ts')).Match(); c.setName('Cat'); c.join('abcdef'); run(100, a, b, c); expect([a, b, c].map(m => m.seat)).toEqual([0, 1, 2]);
  a.configure({ seconds: 60 }); a.start(); run(61_000, a, b, c); expect([a, b, c].map(m => m.mode)).toEqual(['end', 'end', 'end']);
  b.menu(); run(100, a, c); a.settle(); a.configure({ players: 2 }); run(100, a, c); expect(a.online!.seats).toEqual([true, true]); expect([c.seat, c.mode, c.game.players.length]).toEqual([1, 'lobby', 2]);
  a.start(); run(100, a, c); expect([a.mode, c.mode, a.game.players.length, c.game.players.length]).toEqual(['play', 'play', 2, 2]); expect(c.me.base.key).toBe('3,-3');
});

test('quick play: two strangers press the button, the match starts by itself, and it is saved as quick play', async () => {
  vi.useFakeTimers(); vi.stubGlobal('WebSocket', FakeSocket); vi.stubGlobal('location', { protocol: 'http:', host: 'test' }); sockets = []; room = new Room(() => performance.now()); room.quick = true;
  const asked = vi.fn(async () => new Response('abcdef')); vi.stubGlobal('fetch', asked);
  const saved = new Map<string, string>(); vi.stubGlobal('localStorage', { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => saved.set(k, v) });
  const go = async (ms: number, ...all: Match[]) => { for (let t = 0; t < ms; t += 100) { await Promise.resolve(); run(100, ...all); } };
  tab(); const a = new Match(); a.setName('Ann'); a.join(''); await go(600, a); expect([a.mode, a.online?.link, a.startsIn]).toEqual(['lobby', 'on', 12]);
  vi.resetModules(); tab(); const b: Match = new (await import('./match.ts')).Match(); b.setName('Bob'); b.join(''); await go(600, a, b); expect(a.online?.seats).toEqual([true, true, false, false]); expect(a.said).toBe('2 of 4 players are here.');
  sockets[1].end(1006); await go(4000, a, b); expect(b.online).toMatchObject({ link: 'on', seats: [true, true, false, false] }); expect(asked).toHaveBeenCalledTimes(3);   // the line drops on the waiting screen: straight back in
  await go(8000, a, b); expect([a.mode, b.mode]).toEqual(['play', 'play']);
  for (let i = 0; i < 4; i++) { await go(9000, a, b); sockets[0].send('{"type":"back"}'); } expect([a.away, b.away]).toEqual([false, true]); b.setPause(true); b.setPause(false); await go(200, a, b); expect(b.away).toBe(false);   // "Keep playing" counts as being back
  for (let i = 0; i < 8; i++) { a.back(); await go(19_000, a, b); } expect([a.mode, b.mode]).toEqual(['end', 'end']); expect(a.past[0]).toMatchObject({ quick: true, friends: false }); expect(JSON.parse(saved.get('hexcuse-matches')!)).toHaveLength(1);   // not saved for b, who left it to a computer
  expect(sockets.every(s => s.readyState === 3)).toBe(true);
  a.start(); await go(600, a); expect([a.mode, a.online?.link]).toEqual(['lobby', 'on']); expect(asked).toHaveBeenCalledTimes(4);   // "Play again" looks for a new match
});

test('the daily board: scored once, saved with its result, and compared with everyone', async () => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 28, 9) }); vi.stubGlobal('WebSocket', FakeSocket); vi.stubGlobal('location', { protocol: 'http:', host: 'test', origin: 'http://test' }); sockets = []; room = new Room(() => performance.now()); room.quick = true;
  let tries = 0; const scores: number[] = []; room.daily = { next: () => ({ day: 7, counts: !tries++, seed: 5 }), done: (_, s) => scores.push(s) };
  const saved = new Map<string, string>(); vi.stubGlobal('localStorage', { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => saved.set(k, v) });
  const asked = vi.fn(async (_: string) => Response.json({ players: 3, beat: 1 })); vi.stubGlobal('fetch', asked);
  const go = async (ms: number, m: Match) => { for (let t = 0; t < ms; t += 100) { await Promise.resolve(); run(100, m); } };
  tab(); const m = new Match(); m.setName('Ann'); m.join('daily'); await go(300, m); expect([m.mode, m.seat, m.online?.daily]).toEqual(['play', 0, { day: 7, counts: true }]); expect(m.try).toMatchObject({ day: 7, score: null });
  for (let i = 0; i < 10; i++) { m.back(); await go(18_100, m); } await go(1500, m);
  expect(m.mode).toBe('end'); expect(m.try).toMatchObject({ day: 7, streak: 1, score: scores[0] }); expect(m.past[0]).toMatchObject({ daily: true, friends: false }); expect(asked.mock.calls).toEqual([[`/daily/7/${scores[0]}`]]); expect(m.standing).toEqual({ players: 3, beat: 1 });
  const first = m.try; m.start(); await go(300, m); expect([m.mode, m.online?.daily?.counts]).toEqual(['play', false]); for (let i = 0; i < 10; i++) { m.back(); await go(18_100, m); } expect(m.mode).toBe('end'); expect(m.try).toEqual(first); expect(scores).toHaveLength(1);
});
