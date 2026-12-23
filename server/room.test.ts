import { expect, test, vi } from 'vitest';
import { Game, RULES, STANDARD, SUM, type Answer, type Setup } from '../shared/rules.ts';
import { BYE, nameOf, parse, unpack, type FromRoom, type ToRoom } from '../shared/net.ts';
import { LIMITS, Room } from './room.ts';

type Msg<T extends FromRoom['type']> = Extract<FromRoom, { type: T }>;
const triples = [0, 1, 2, 3].flatMap(a => [1, 2, 3, 4].flatMap(b => [2, 3, 4, 5].map(c => [a, b, c]))).filter(([a, b, c]) => a < b && b < c);
const solve = (c: { type: number; puzzle?: any }): Answer => [c.puzzle.odd, triples.find(a => c.type === 1 && SUM.judge(c.puzzle, a) === 'ok'), c.puzzle.want, c.puzzle.seq, c.puzzle.cells?.map((x: { right: number }) => x.right), c.puzzle.arrows?.map((x: { at: number }) => x.at), c.puzzle.spots][c.type];

vi.spyOn(crypto, 'getRandomValues').mockImplementation(a => a);   // the same board every time. On a random one, a computer has bad luck in about 1 run in 25, and that stops a deploy

/** A room, a clock we control, and players whose messages take `lag` ms for the round trip. */
function setup() {
  let now = 1e6; const post: { at: number; go: () => void }[] = [], room = new Room(() => now);
  const later = (ms: number, go: () => void) => { if (ms) post.push({ at: now + ms, go }); else go(); };
  const wait = (ms: number) => { for (const end = now + ms; now < end;) { now += 10; for (const p of post.filter(p => p.at <= now)) { post.splice(post.indexOf(p), 1); p.go(); } if (now % 50 === 0) room.tick(); } };
  const player = (id: string, lag = 0) => {
    const got: FromRoom[] = [], me = {
      got, setup: undefined as Setup | undefined, closed: 0, quiet: false, game: new Game({ humans: [] }), id: id.padEnd(20, '-'),
      wire: { send: (t: string) => later(lag / 2, () => { const m = JSON.parse(t) as FromRoom; got.push(m); if (m.type === 'state') { if (m.tiles.length !== me.game.tiles.size) me.game = new Game({ ...me.last('lobby').setup, humans: [] }); unpack(me.game, m, me.last('lobby').you); } if (m.type === 'ping' && !me.quiet) me.say({ type: 'pong', n: m.n }); }), close: (code: number) => { me.closed = code; room.drop(me.wire); } },
      say: (m: ToRoom) => later(lag / 2, () => room.message(me.wire, JSON.stringify(m))),
      last: <T extends FromRoom['type']>(type: T) => got.findLast(m => m.type === type) as Msg<T>,
      join() { room.open(me.wire); me.say({ type: 'join', id: me.id, name: id, setup: me.setup }); wait(lag); return me; },
    };
    return me;
  };
  const calm = () => { room.game!.players.forEach(p => { p.wake = Infinity; }); };   // bots asleep
  const give = (i: number, ...keys: string[]) => { keys.forEach(k => { room.game!.tiles.get(k)!.owner = i; }); room.game!.remap(); };
  return { room, wait, player, calm, give };
}
const started = (lagA = 0, lagB = 0) => {
  const s = setup(), a = s.player('ann', lagA).join(), b = s.player('bob', lagB).join();
  s.wait(6000); a.say({ type: 'start' }); s.wait(lagA + 50); s.calm();
  return { ...s, a, b, g: s.room.game! };
};

test('the first in is the host, and only the host can start', () => {
  const { room, player } = setup(), a = player('ann').join(), b = player('bob').join();
  expect(a.last('lobby')).toEqual({ type: 'lobby', seats: [true, true, false, false], names: ['ann', 'bob', 'Cobalt', 'Jade'], you: 0, host: 0, playing: false, setup: STANDARD }); expect(b.last('lobby').you).toBe(1);
  b.say({ type: 'start' }); expect(room.playing).toBe(false);
  a.say({ type: 'start' }); expect(room.playing).toBe(true); expect([...room.game!.humans]).toEqual([0, 1]);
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
  b.wire.close(1000); a.say({ type: 'start' }); wait(100); expect(a.last('state').over).toBe(false); expect(a.last('state').match).not.toBe(match); expect([...room.game!.humans]).toEqual([0]);
});

test('an empty room stops, and a forgotten lobby closes', () => {
  const { room, a, b, wait } = started(); a.wire.close(1000); b.wire.close(1000); expect(room.tick()).toBe(true); wait(LIMITS.empty + 100); expect(room.tick()).toBe(false); expect(room.game).toBe(null);
  const s = setup(), c = s.player('cat').join(); s.wait(LIMITS.idle + 100); expect(c.closed).toBe(BYE.asleep); expect(s.room.tick()).toBe(false);
});

test('broken and hostile messages are ignored', () => {
  const bad = ['', 'hello', 'null', '[]', '7', '{"type":"pick"}', '{"type":"pick","tile":{}}', '{"type":"join","id":"short"}', '{"type":"join","id":"<script>alert(1)</script>"}', '{"type":"setup"}', '{"type":"setup","setup":{"players":9,"puzzles":"easy","radius":3,"seconds":180,"kinds":[0],"bots":[true,true,true,true],"level":"easy"}}', '{"type":"setup","setup":{"players":4,"puzzles":"god","radius":3,"seconds":180,"kinds":[0],"bots":[true,true,true,true],"level":"easy"}}', '{"type":"setup","setup":{"players":4,"puzzles":"easy","radius":3,"seconds":180,"kinds":[0],"bots":true,"level":"easy"}}', '{"type":"setup","setup":{"players":4,"puzzles":"easy","radius":3,"seconds":180,"kinds":[0],"bots":[true],"level":"easy"}}', '{"type":"setup","setup":{"players":4,"puzzles":"easy","radius":9,"seconds":180,"kinds":[0],"bots":[true,true,true,true],"level":"easy"}}', '{"type":"setup","setup":{"players":4,"puzzles":"easy","radius":3,"seconds":180,"kinds":[],"bots":[true,true,true,true],"level":"easy"}}', '{"type":"setup","setup":{"players":4,"puzzles":"easy","radius":3,"seconds":180,"kinds":[0],"bots":[true,true,true,true],"level":"god"}}',
    '{"type":"answer","contest":1,"answer":"x"}', '{"type":"answer","contest":1,"answer":[1,2,3,4,5,6,7,8,9,10]}', '{"type":"answer","contest":1,"answer":[-1]}', '{"type":"answer","contest":1.5,"answer":1}', '{"type":"defend"}', 'x'.repeat(5000), new ArrayBuffer(8), undefined];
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

const TINY: Setup = { players: 4, radius: 2, seconds: 60, kinds: [1, 3], puzzles: 'easy', bots: [false, false, false, false, false], level: 'easy' };
test('the host chooses the size, time and puzzles, everyone sees it at once, and nobody else can change it', () => {
  const { room, player, wait } = setup(), a = player('ann').join(), b = player('bob').join();
  b.say({ type: 'setup', setup: TINY }); expect(room.setup).toEqual(STANDARD);
  a.say({ type: 'setup', setup: { ...TINY, bots: STANDARD.bots } }); expect(b.last('lobby').setup).toEqual({ ...TINY, bots: STANDARD.bots });
  a.say({ type: 'start' }); expect(b.last('state').tiles).toHaveLength(19); expect(b.last('state').tiles.every(([type]) => type === 1 || type === 3)).toBe(true);
  a.say({ type: 'setup', setup: STANDARD }); expect(room.setup.radius).toBe(2);   // not in the middle of a match
  wait(60_100); expect(a.last('state').over).toBe(true); expect(a.last('state').t).toBe(60);
});

test('the first one in brings the settings they chose last time, and later ones don\'t', () => {
  const { room, player } = setup(), a = player('ann'), b = player('bob'); a.setup = TINY; b.setup = STANDARD; a.join(); b.join(); expect(room.setup).toEqual(TINY);
});

test('without computers: it takes two to start, empty corners stay free, and a late friend gets one', () => {
  const { room, player, wait } = setup(), a = player('ann'); a.setup = TINY; a.join(); a.say({ type: 'start' }); expect(room.playing).toBe(false);
  const b = player('bob').join(); a.say({ type: 'start' }); const g = room.game!; expect(g.present.map(p => p.i)).toEqual([0, 1]); expect(a.game.players.map(p => p.score)).toEqual([1, 1, 0, 0]);
  wait(20_000); expect(g.tiles.get('2,-2')).toMatchObject({ base: true, owner: null }); expect(g.players.map(p => p.score)).toEqual([1, 1, 0, 0]);
  const c = player('cat').join(); expect(c.last('lobby').you).toBe(2); expect(a.game.present.map(p => p.i)).toEqual([0, 1, 2]);
  b.wire.close(1001); wait(20_000); expect(g.players[1]).toMatchObject({ in: null, score: 1 }); expect(a.game.ranking()).toHaveLength(3);   // whoever drops out keeps their land, and stands still
  const back = player('bob').join(); expect(back.last('lobby')).toMatchObject({ you: 1, names: ['ann', 'bob', 'cat', 'Jade'] });
});

test('each seat has its own computer or none: a friend gets a free seat first, and only the seats with a computer play on alone', () => {
  const { room, player, wait } = setup(), a = player('ann'); a.setup = { ...STANDARD, bots: [true, true, false, true, true] }; a.join(); a.say({ type: 'start' }); const g = room.game!;
  expect(g.present.map(p => p.i)).toEqual([0, 1, 3]); wait(30_000); expect(g.players[1].took + g.players[3].took).toBeGreaterThan(0); expect(g.players[2]).toMatchObject({ took: 0, score: 0 });
  const b = player('bob').join(), c = player('cat').join(); expect([b, c].map(x => x.last('lobby').you)).toEqual([2, 1]);
  b.wire.close(1001); c.wire.close(1001); const took = g.players.map(p => p.took); wait(40_000); expect(g.players[2].took).toBe(took[2]); expect(g.players[1].took).toBeGreaterThan(took[1]);
});

test('five friends in one room: everyone gets a seat and a colour, and a sixth is turned away', () => {
  const { room, player } = setup(), a = player('ann').join(); a.say({ type: 'setup', setup: { ...STANDARD, players: 5 } }); expect(a.last('lobby').names).toEqual(['ann', 'Ruby', 'Cobalt', 'Jade', 'Rose']);
  const rest = ['bob', 'cat', 'dan', 'eve'].map(n => player(n).join()); expect(rest.map(p => p.last('lobby').you)).toEqual([1, 2, 3, 4]); expect(player('fay').join().closed).toBe(BYE.full);
  a.say({ type: 'start' }); expect([...room.game!.humans]).toEqual([0, 1, 2, 3, 4]); rest[3].say({ type: 'pick', tile: '2,0' }); expect(room.game!.players[4].in?.tile.key).toBe('2,0');
});

test('the host chooses how many can play: the rest are turned away, and nobody loses their place when it gets smaller', () => {
  const { room, player } = setup(), [a, b, c, d] = ['ann', 'bob', 'cat', 'dan'].map(n => player(n)); a.join(); b.join(); c.join(); d.join();
  b.wire.close(1001); a.say({ type: 'setup', setup: { ...STANDARD, players: 2 } });   // three people are here, so three it is
  expect(a.last('lobby')).toMatchObject({ seats: [true, true, true], names: ['ann', 'dan', 'cat'], you: 0, host: 0, setup: { players: 3 } }); expect(d.last('lobby').you).toBe(1);
  const e = player('eve').join(); expect(e.closed).toBe(BYE.full);
  a.say({ type: 'start' }); expect(room.game!.players).toHaveLength(3); expect(d.last('state').players).toHaveLength(3); d.say({ type: 'pick', tile: '1,-3' }); expect(room.game!.players[1].in?.tile.key).toBe('1,-3');
});

test('every answer to every puzzle fits through the message check, whatever the difficulty', () => {
  for (const puzzles of ['easy', 'normal', 'hard'] as const) for (const kind of [0, 1, 2, 3, 4, 5, 6]) {
    const { room, player, wait, calm } = setup(), a = player('ann'); a.setup = { ...STANDARD, kinds: [kind], puzzles }; a.join(); a.say({ type: 'start' }); calm(); a.say({ type: 'pick', tile: '-2,2' });
    const c = a.game.players[0].in!, triple = [0, 1, 2, 3, 4, 5].flatMap(x => [0, 1, 2, 3, 4, 5].flatMap(y => [0, 1, 2, 3, 4, 5].map(z => [x, y, z]))).find(t => kind === 1 && SUM.judge(c.puzzle, t) === 'ok');
    a.say({ type: 'answer', contest: c.id, answer: kind === 1 ? triple! : solve(c) }); wait(300); expect(room.game!.players[0].took).toBe(1);
  }
});

test('names are cleaned before anyone sees them', () => {
  expect(['  Zoë  K. ', 'José-Luis', '<b>Max</b>', 'a'.repeat(50), '李小龙', '...', '', 7, 'x\u202Eevil'].map(nameOf)).toEqual(['Zoë K.', 'José-Luis', 'bMaxb', 'a'.repeat(12), '李小龙', '', '', '', 'xevil']);
});
