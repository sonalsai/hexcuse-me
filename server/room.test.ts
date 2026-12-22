import { expect, test } from 'vitest';
import { Game, RULES, SUM, type Answer } from '../shared/rules.ts';
import { BYE, parse, unpack, type FromRoom, type ToRoom } from '../shared/net.ts';
import { LIMITS, Room } from './room.ts';

type Msg<T extends FromRoom['type']> = Extract<FromRoom, { type: T }>;
const triples = [0, 1, 2, 3].flatMap(a => [1, 2, 3, 4].flatMap(b => [2, 3, 4, 5].map(c => [a, b, c]))).filter(([a, b, c]) => a < b && b < c);
const solve = (c: { type: number; puzzle?: any }): Answer => [c.puzzle.odd, triples.find(a => c.type === 1 && SUM.judge(c.puzzle, a) === 'ok'), c.puzzle.want, c.puzzle.seq, c.puzzle.cells?.map((x: { right: number }) => x.right)][c.type];

/** A room, a clock we control, and players whose messages take `lag` ms for the round trip. */
function setup() {
  let now = 1e6; const post: { at: number; go: () => void }[] = [], room = new Room(() => now);
  const later = (ms: number, go: () => void) => { if (ms) post.push({ at: now + ms, go }); else go(); };
  const wait = (ms: number) => { for (const end = now + ms; now < end;) { now += 10; for (const p of post.filter(p => p.at <= now)) { post.splice(post.indexOf(p), 1); p.go(); } if (now % 50 === 0) room.tick(); } };
  const player = (id: string, lag = 0) => {
    const got: FromRoom[] = [], me = {
      got, closed: 0, quiet: false, game: new Game({ humans: [] }), id: id.padEnd(20, '-'),
      wire: { send: (t: string) => later(lag / 2, () => { const m = JSON.parse(t) as FromRoom; got.push(m); if (m.type === 'state') unpack(me.game, m, me.last('lobby').you); if (m.type === 'ping' && !me.quiet) me.say({ type: 'pong', n: m.n }); }), close: (code: number) => { me.closed = code; room.drop(me.wire); } },
      say: (m: ToRoom) => later(lag / 2, () => room.message(me.wire, JSON.stringify(m))),
      last: <T extends FromRoom['type']>(type: T) => got.findLast(m => m.type === type) as Msg<T>,
      join() { room.open(me.wire); me.say({ type: 'join', id: me.id }); wait(lag); return me; },
    };
    return me;
  };
  const calm = () => { room.game!.players.forEach(p => { p.wake = Infinity; }); };   // bots asleep
  const give = (i: number, ...keys: string[]) => { keys.forEach(k => { room.game!.tiles.get(k)!.owner = i; }); room.game!.remap(); };
  return { room, wait, player, calm, give };
}
const started = (lagA = 0, lagB = 0) => {
  const s = setup(), a = s.player('ann', lagA).join(), b = s.player('bob', lagB).join();
  s.wait(6000); a.say({ type: 'start', level: 'easy' }); s.wait(lagA + 50); s.calm();
  return { ...s, a, b, g: s.room.game! };
};

test('the first in is the host, and only the host can start', () => {
  const { room, player } = setup(), a = player('ann').join(), b = player('bob').join();
  expect(a.last('lobby')).toEqual({ type: 'lobby', seats: [true, true, false, false], you: 0, host: 0, playing: false }); expect(b.last('lobby').you).toBe(1);
  b.say({ type: 'start', level: 'easy' }); expect(room.playing).toBe(false);
  a.say({ type: 'start', level: 'hard' }); expect(room.playing).toBe(true); expect([...room.game!.humans]).toEqual([0, 1]);
  expect(b.last('state').tiles).toHaveLength(37);
});

test('if the host leaves before the start, the next person can start, even after a newcomer takes the first seat', () => {
  const { player } = setup(), a = player('ann').join(), b = player('bob').join(); a.wire.close(1000); const c = player('cat').join();
  expect(c.last('lobby').you).toBe(0); expect(b.last('lobby').host).toBe(1);
});

test('a fifth person is turned away', () => {
  const { player } = setup(); for (const id of ['ann', 'bob', 'cat', 'dan']) player(id).join();
  expect(player('eve').join().closed).toBe(BYE.full);
});

test('everyone sees the same board, but only the people on a hex get its puzzle', () => {
  const { a, b, g, wait } = started(); a.say({ type: 'pick', tile: '-2,2' }); wait(50);
  expect(g.players[0].in?.tile.key).toBe('-2,2');
  expect(a.last('state').contests[0].puzzle).toBeTruthy(); expect(b.last('state').contests[0]).not.toHaveProperty('puzzle');
  a.say({ type: 'answer', contest: g.players[0].in!.id, answer: solve(g.players[0].in!) }); wait(50);
  for (const p of [a, b]) { expect(p.game.tiles.get('-2,2')!.owner).toBe(0); expect(p.game.players.map(q => q.score)).toEqual([2, 1, 1, 1]); }
});

test('two people race: the slower connection wins if they solved it first', () => {
  const { a, b, g, wait, give } = started(180, 10); give(1, '-2,0', '-2,1');
  a.say({ type: 'pick', tile: '-2,2' }); b.say({ type: 'pick', tile: '-2,2' }); wait(1000);
  const c = g.players[0].in!, answer = solve(c); expect(g.players[1].in).toBe(c);
  a.say({ type: 'answer', contest: c.id, answer }); wait(40); b.say({ type: 'answer', contest: c.id, answer }); wait(400);   // Ann is 40 ms ahead, but her answer lands 45 ms after Bob's
  expect(g.tiles.get('-2,2')!.owner).toBe(0); expect(g.players[1].bonus).toBe(true);
});

test('defending over a slow connection works right up to the end of the bar', () => {
  const { a, b, g, wait, give } = started(180, 10); give(0, '-2,2'); give(1, '-2,0', '-2,1');
  b.say({ type: 'pick', tile: '-2,2' }); wait(100); const [c] = a.game.calls(0); expect(c).toBeTruthy();
  wait(1480); a.say({ type: 'defend', contest: c.id }); wait(100); expect(g.players[0].in?.duel).toBe(true); expect(g.players[1].in?.duel).toBe(true);
});

test('dropping out: a bot plays on, and coming back returns the same seat mid-match', () => {
  const { room, b, g, wait, player } = started(); b.wire.close(1001); expect(g.humans.has(1)).toBe(false); expect(room.playing).toBe(true);
  wait(3000); expect(g.players[1].in).toBeTruthy();
  const back = player('bob').join(); expect(back.last('lobby').you).toBe(1); expect(g.humans.has(1)).toBe(true); expect(back.game.t).toBeCloseTo(g.t, 1);
});

test('a friend who arrives late takes over a bot', () => {
  const { g, player } = started(), c = player('cat').join(); expect(c.last('lobby').you).toBe(2); expect(g.humans.has(2)).toBe(true); expect(c.last('state').t).toBeGreaterThan(0);
});

test('opening the same seat twice keeps the newer one', () => {
  const { player, room } = setup(), a = player('ann').join(), again = player('ann').join();
  expect(a.closed).toBe(BYE.moved); expect(again.last('lobby').you).toBe(0); expect(room.seats.filter(Boolean)).toHaveLength(1);
});

test('a phone that goes silent is dropped after 8 seconds', () => {
  const { b, g, wait } = started(); b.quiet = true; wait(LIMITS.silent + 2100); expect(b.closed).toBe(1001); expect(g.humans.has(1)).toBe(false);
});

test('a whole match ends, shows results, and can be played again', () => {
  const { room, a, b, wait } = started(); wait(RULES.seconds * 1000); expect(a.last('state').over).toBe(true); expect(room.playing).toBe(false);
  const { match } = a.last('state');
  b.wire.close(1000); a.say({ type: 'start', level: 'easy' }); wait(100); expect(a.last('state').over).toBe(false); expect(a.last('state').match).not.toBe(match); expect([...room.game!.humans]).toEqual([0]);
});

test('an empty room stops, and a forgotten lobby closes', () => {
  const { room, a, b, wait } = started(); a.wire.close(1000); b.wire.close(1000); expect(room.tick()).toBe(true); wait(LIMITS.empty + 100); expect(room.tick()).toBe(false); expect(room.game).toBe(null);
  const s = setup(), c = s.player('cat').join(); s.wait(LIMITS.idle + 100); expect(c.closed).toBe(BYE.asleep); expect(s.room.tick()).toBe(false);
});

test('broken and hostile messages are ignored', () => {
  const bad = ['', 'hello', 'null', '[]', '7', '{"type":"pick"}', '{"type":"pick","tile":{}}', '{"type":"join","id":"short"}', '{"type":"join","id":"<script>alert(1)</script>"}', '{"type":"start","level":"god"}',
    '{"type":"answer","contest":1,"answer":"x"}', '{"type":"answer","contest":1,"answer":[1,2,3,4,5,6,7]}', '{"type":"answer","contest":1,"answer":[-1]}', '{"type":"answer","contest":1.5,"answer":1}', '{"type":"defend"}', 'x'.repeat(5000), new ArrayBuffer(8), undefined];
  for (const m of bad) expect(parse(m)).toBe(null);
  const { room, a, g, wait } = started(); for (const m of bad) room.message(a.wire, m);
  for (const tile of ['__proto__', '9,9', '0,0', '-3,3']) a.say({ type: 'pick', tile }); expect(g.players[0].in).toBe(null);
  wait(1000);
  for (let type = 0; type < 5; type++) {       // every shape of answer against every puzzle
    Object.assign(g.tiles.get('-2,2')!, { type, owner: null, shield: 0 }); g.remap(); a.say({ type: 'pick', tile: '-2,2' }); const { id } = g.players[0].in!;
    for (const answer of [11, [], [0, 0, 0], [11, 11, 11, 11, 11], [0, 1, 2, 3, 4, 5]]) { a.say({ type: 'answer', contest: id, answer }); a.say({ type: 'answer', contest: id + 1, answer }); g.players[0].frozen = 0; }
    a.say({ type: 'leave' }); wait(1100);
  }
  expect(room.playing).toBe(true);
});

test('someone sending far too many messages is ignored for the rest of that second', () => {
  const { a, g, wait } = started(); wait(1000); for (let n = 0; n < 200; n++) a.say({ type: 'leave' }); a.say({ type: 'pick', tile: '-2,2' }); expect(g.players[0].in).toBe(null);
  wait(1100); a.say({ type: 'pick', tile: '-2,2' }); expect(g.players[0].in).toBeTruthy();
});
