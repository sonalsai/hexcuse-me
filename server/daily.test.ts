// The daily board: the same match for everyone, and one scored try.
import { expect, test } from 'vitest';
import { BYE, DAY, dayOf, type FromRoom } from '../shared/net.ts';
import { Game, PUZZLES } from '../shared/rules.ts';
import { add, seedOf, standing } from './daily.ts';
import { Room } from './room.ts';

const board = (day: number) => new Game({ seed: seedOf(day), level: 'normal' });
const puzzle = (g: Game, key: string) => { g.pick(0, key); const p = JSON.stringify(g.players[0].in!.puzzle); g.leave(0); return p; };

test('everyone gets the same layout, computers and puzzles, whatever order they play in', () => {
  const a = board(7), b = board(7), near = [...a.tiles.values()].filter(x => a.canPick(0, x)).map(x => x.key); expect(near.length).toBeGreaterThan(1);
  expect([...a.tiles.values()].map(x => x.type)).toEqual([...b.tiles.values()].map(x => x.type)); expect(a.players.map(p => p.wake)).toEqual(b.players.map(p => p.wake));
  const forwards = near.map(k => puzzle(a, k)), backwards = near.toReversed().map(k => puzzle(b, k)).toReversed(); expect(forwards).toEqual(backwards);
  expect(puzzle(a, near[0])).toBe(puzzle(b, near[0]));   // the second puzzle on a hex is the same for everyone too
});
test('another day is another board, and one hex does not repeat itself', () => {
  const types = (day: number) => [...board(day).tiles.values()].map(x => x.type).join(''); expect(new Set(Array.from({ length: 60 }, (_, i) => types(i + 1))).size).toBe(60);
  const g = board(3), key = [...g.tiles.values()].find(x => g.canPick(0, x) && PUZZLES[x.type].name !== 'Odd Hex')!.key; expect(new Set(Array.from({ length: 8 }, () => puzzle(g, key))).size).toBeGreaterThan(5);
});
test('the day changes at midnight UTC', () => {
  const noon = Date.UTC(2026, 11, 22, 12); expect(dayOf(noon)).toBe(1); expect(dayOf(Date.UTC(2026, 11, 22, 23, 59, 59, 999))).toBe(1); expect(dayOf(Date.UTC(2026, 11, 23))).toBe(2); expect(dayOf(noon + 40 * DAY)).toBe(41);
});
test('scores are counted, and a tie beats nobody', () => {
  let c: number[] = []; for (const s of [12, 5, 12, 20]) c = add(c, s);
  expect(standing(c, 12)).toEqual({ players: 4, beat: 1 }); expect(standing(c, 39)).toEqual({ players: 4, beat: 4 }); expect(standing(c, 0)).toEqual({ players: 4, beat: 0 }); expect(standing([], 3)).toEqual({ players: 0, beat: 0 });
});

function daily() {
  let now = 1e6, played = 0; const day = 7, scores: number[] = [], room = new Room(() => now); room.quick = true;
  room.daily = { next: () => { const counts = played !== day; played = day; return { day, counts, seed: seedOf(day) }; }, done: (d, s) => { expect(d).toBe(day); scores.push(s); } };
  const wait = (ms: number) => { for (const end = now + ms; now < end;) { now += 50; room.tick(); } };
  const open = (back = false) => {
    const me = { closed: 0, lobby: null as Extract<FromRoom, { type: 'lobby' }> | null, say: (m: object) => room.message(wire, JSON.stringify(m)), leave: () => room.drop(wire) };
    const wire = { send: (t: string) => { const m = JSON.parse(t) as FromRoom; if (m.type === 'lobby') me.lobby = m; if (m.type === 'ping') me.say({ type: 'pong', n: m.n }); }, close: (why: number) => { me.closed = why; room.drop(wire); } };
    room.open(wire); me.say({ type: 'join', id: 'whatever-the-browser-says', back }); return me;
  };
  const play = (me: ReturnType<typeof open>, seconds: number) => { for (let s = 0; s < seconds; s += 10) { me.say({ type: 'back' }); wait(10_000); } };
  return { room, scores, wait, open, play };
}

test('it starts at once with three computers, and only the first try is scored', () => {
  const { room, scores, wait, open, play } = daily(), a = open(); wait(100);
  expect(room.playing).toBe(true); expect([...room.game!.humans]).toEqual([0]); expect(a.lobby).toMatchObject({ you: 0, playing: true, daily: { day: 7, counts: true } });
  play(a, 190); expect(room.game!.over).toBe(true); expect(scores).toEqual([room.game!.players[0].score]);
  const again = open(); expect(again.lobby!.daily).toBeUndefined(); wait(100); expect(again.lobby!.daily).toEqual({ day: 7, counts: false }); expect(room.playing).toBe(true); play(again, 190); expect(room.game!.over).toBe(true); expect(scores).toHaveLength(1);
});
test('a reload returns to the same match, and a second tab takes it over instead of getting a second seat', () => {
  const { room, wait, open } = daily(), a = open(); wait(5000); const g = room.game; a.leave(); wait(1000);
  const b = open(true); wait(100); expect(b.closed).toBe(0); expect(room.game).toBe(g); expect(b.lobby!.daily!.counts).toBe(true);
  const c = open(); expect(b.closed).toBe(BYE.moved); expect(c.lobby!.you).toBe(0); expect(g!.humans.size).toBe(1);
  room.seats[0]!.id = ''; c.leave(); expect(open().closed).toBe(BYE.asleep);   // removed for cheating: no way back in through another seat
});
test('a try left to a computer is not scored, and it is spent', () => {
  const { room, scores, wait, open } = daily(), a = open(); wait(182_000); expect(room.game!.over).toBe(true); expect(a.closed).toBe(0); expect(scores).toEqual([]);   // never tapped
  a.leave(); wait(100); expect(open(true).closed).toBe(BYE.asleep);   // a reload after the end doesn't start another match by itself
  const b = open(); wait(100); expect(b.lobby!.daily!.counts).toBe(false); b.leave(); wait(100_000); expect(room.playing).toBe(true); expect(open(true).closed).toBe(0); expect(room.game!.humans.has(0)).toBe(true);   // a long phone call, and still the same match
});
