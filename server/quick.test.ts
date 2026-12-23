// Quick play: strangers meeting through the matchmaker, with a clock we control.
import { expect, test } from 'vitest';
import { BYE, type FromRoom, type ToRoom } from '../shared/net.ts';
import { SUM } from '../shared/rules.ts';
import { Queue } from './queue.ts';
import { LIMITS, Room } from './room.ts';

type Lobby = Extract<FromRoom, { type: 'lobby' }>;
const triples = [0, 1, 2, 3].flatMap(a => [1, 2, 3, 4].flatMap(b => [2, 3, 4, 5].map(c => [a, b, c]))).filter(([a, b, c]) => a < b && b < c);
const solve = (c: { type: number; puzzle?: any }) => [c.puzzle.odd, triples.find(a => c.type === 1 && SUM.judge(c.puzzle, a) === 'ok'), c.puzzle.want, c.puzzle.seq, c.puzzle.cells?.map((x: { right: number }) => x.right), c.puzzle.arrows?.map((x: { at: number }) => x.at), c.puzzle.spots][c.type];

function world() {
  let now = 1e6; const rooms = new Map<string, Room>();
  const room = (code: string) => { if (!rooms.has(code)) { const r = new Room(() => now); r.quick = true; rooms.set(code, r); } return rooms.get(code)!; };
  let saved = '', queue: Queue; const wake = () => { queue = new Queue(async code => room(code).free, saved, code => { saved = code; }); }; wake();
  const wait = (ms: number) => { for (const end = now + ms; now < end;) { now += 50; for (const r of rooms.values()) r.tick(); } };
  const enter = (code: string, id: string, back?: boolean) => {
    const r = room(code), me = { code, room: r, closed: 0, lobby: null as Lobby | null, say: (m: ToRoom) => r.message(wire, JSON.stringify(m)), leave: () => r.drop(wire) };
    const wire = { send: (t: string) => { const m = JSON.parse(t) as FromRoom; if (m.type === 'lobby') me.lobby = m; if (m.type === 'ping') me.say({ type: 'pong', n: m.n }); }, close: (why: number) => { me.closed = why; r.drop(wire); } };
    r.open(wire); me.say({ type: 'join', id: id.padEnd(20, '-'), back }); return me;
  };
  const press = async (id: string) => { for (;;) { const me = enter(await queue.next(), id); if (me.closed !== BYE.full) return me; } };   // what the button does
  return { wait, enter, press, wake };
}

test('four strangers share a room and start almost at once, and a fifth gets a new room', async () => {
  const { press, wait } = world(), all = []; for (const id of ['ann', 'bob', 'cat', 'dan']) all.push(await press(id));
  expect(new Set(all.map(p => p.code)).size).toBe(1); expect(all[0].lobby).toMatchObject({ host: -1, wait: 1500, seats: [true, true, true, true] });
  const eve = await press('eve'); expect(eve.code).not.toBe(all[0].code);
  wait(1550); expect(all[0].room.playing).toBe(true); expect(all[0].room.game!.humans.size).toBe(4); expect(eve.room.playing).toBe(false);
});

test('nobody has to press start: after the wait, computers take the empty seats', async () => {
  const { press, wait } = world(), a = await press('ann'); a.say({ type: 'start', level: 'hard' }); expect(a.room.playing).toBe(false);
  wait(LIMITS.gather - 100); expect(a.room.playing).toBe(false); wait(150); expect(a.room.playing).toBe(true); expect([...a.room.game!.humans]).toEqual([0]);
});

test('newcomers join a match that just began, but not one well under way or over', async () => {
  const { press, wait } = world(), a = await press('ann'); wait(LIMITS.gather + 20_000);
  const b = await press('bob'); expect(b.room).toBe(a.room); expect(b.lobby).toMatchObject({ you: 1, playing: true }); expect(a.room.game!.humans.has(1)).toBe(true);
  wait(30_000); expect(a.room.free).toBe(false); const c = await press('cat'); expect(c.room).not.toBe(a.room);
  wait(150_000); expect(a.room.game!.over).toBe(true); expect(a.room.free).toBe(false); a.leave(); b.leave(); wait(50); expect(a.room.free).toBe(true);
});

test('two people arriving far apart still meet after Cloudflare has unloaded the matchmaker', async () => {
  const { press, wait, wake } = world(), a = await press('ann'); wait(11_000); wake(); expect((await press('bob')).room).toBe(a.room);
});

test('a crowd pressing at the same moment all get in, four to a room', async () => {
  const { press } = world(), all = await Promise.all(Array.from({ length: 23 }, (_, i) => press(`p${i}`)));
  const sizes = [...new Set(all.map(p => p.room))].map(r => r.seats.filter(Boolean).length); expect(sizes.reduce((a, b) => a + b)).toBe(23); expect(Math.max(...sizes)).toBe(4); expect(sizes.length).toBeLessThanOrEqual(7);
});

test('a dropped player keeps their seat for the match: strangers cannot take it, and coming back works', async () => {
  const { press, enter, wait } = world(), all = []; for (const id of ['ann', 'bob', 'cat', 'dan']) all.push(await press(id));
  wait(2000); const [a, b] = all; b.leave(); expect(a.room.free).toBe(false); expect(enter(a.code, 'eve').closed).toBe(BYE.full);
  const back = enter(a.code, 'bob', true); expect(back.closed).toBe(0); expect(back.lobby!.you).toBe(1); expect(a.room.game!.humans.has(1)).toBe(true);
  expect(enter('zzzzzz', 'bob', true).closed).toBe(BYE.asleep);   // a match that's gone: the browser then looks for a new one
});

test('someone who stops tapping is played by a computer until they are back', async () => {
  const { press, wait } = world(), a = await press('ann'), b = await press('bob'); wait(LIMITS.gather + 100); const g = a.room.game!;
  for (let i = 0; i < 4; i++) { wait(9000); a.say({ type: 'leave' }); }
  expect(g.humans.has(0)).toBe(true); expect(g.humans.has(1)).toBe(false); expect(a.lobby!.seats).toEqual([true, false, false, false]); expect(b.closed).toBe(0);
  b.say({ type: 'back' }); expect(g.humans.has(1)).toBe(true); expect(a.lobby!.seats).toEqual([true, true, false, false]);
});

const solving = async (seconds: number) => {
  const { press, wait } = world(), a = await press('ann'); await press('bob'); wait(LIMITS.gather + 50); const g = a.room.game!; g.players.forEach(p => { p.wake = Infinity; });
  for (let i = 0; i < 6 && !a.closed; i++) {
    const x = [...g.tiles.values()].find(x => x.owner === null && g.canPick(0, x))!; a.say({ type: 'pick', tile: x.key }); wait(seconds * 1000);
    const c = g.players[0].in!; a.say({ type: 'answer', contest: c.id, answer: solve(c) }); wait(300);
  }
  return { a, g };
};
test('a program that solves everything instantly is removed, and a computer plays on', async () => {
  const { a, g } = await solving(0.4); expect(a.closed).toBe(BYE.fast); expect(g.humans.has(0)).toBe(false); expect(a.room.playing).toBe(true); expect(g.players[0].took).toBe(5);
});
test('a very quick person is not removed', async () => { const { a, g } = await solving(1.5); expect(a.closed).toBe(0); expect(g.players[0].took).toBe(6); });
