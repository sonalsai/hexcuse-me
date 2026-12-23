import { expect, test } from 'vitest';
import { BOTS, ECHO, FLY, Game, LEVELS, ODD, ORDER, PIPE, PLAYERS, PUZZLES, RULES, SIZES, SUM, WINGS, blocker, flow, hexes, rngFrom, type Answer, type Contest } from './rules.ts';

const triples = [0, 1, 2, 3, 4, 5].flatMap(a => [0, 1, 2, 3, 4, 5].flatMap(b => [0, 1, 2, 3, 4, 5].map(c => [a, b, c]))).filter(([a, b, c]) => a < b && b < c);
const run = (g: Game, s: number) => { for (let t = 0; t < s - 1e-9; t += 0.05) g.tick(0.05); };
const quiet = (humans = [0]) => { const g = new Game({ seed: 5, humans }); g.players.forEach(p => { p.wake = Infinity; }); return g; };   // bots asleep
const give = (g: Game, i: number, ...keys: string[]) => { keys.forEach(k => { g.tiles.get(k)!.owner = i; }); g.remap(); };
const tile = (g: Game, key: string) => g.tiles.get(key)!;
const solve = (c: Contest): Answer => [c.puzzle.odd, triples.find(a => c.type === 1 && SUM.judge(c.puzzle, a) === 'ok'), c.puzzle.want, c.puzzle.seq, c.puzzle.cells?.map((x: { right: number }) => x.right), c.puzzle.arrows?.map((x: { at: number }) => x.at), c.puzzle.spots][c.type];

test('every generated puzzle can be solved, and none arrives already solved', () => {
  const r = rngFrom(1), bad: unknown[] = [], ok = (yes: boolean, what: unknown) => { if (!yes) bad.push(what); };
  for (let n = 0; n < 3000; n++) {
    const odd = ODD.gen(r); ok(ODD.judge(odd, odd.odd) === 'ok' && ODD.judge(odd, (odd.odd + 1) % 12) === 'no', odd);
    const sum = SUM.gen(r), ways = triples.filter(a => SUM.judge(sum, a) === 'ok').length;
    ok(ways >= 1 && ways <= 4 && SUM.judge(sum, [0, 0, 0]) === 'no' && SUM.judge(sum, [0, 1]) === 'part', sum);
    const order = ORDER.gen(r); ok(new Set(order.dots).size === 6 && ORDER.judge(order, order.want) === 'ok' && ORDER.judge(order, order.want.slice(0, 3)) === 'part' && ORDER.judge(order, [order.want[1]]) === 'no', order);
    const echo = ECHO.gen(r); ok(echo.seq.length === 4 && ECHO.judge(echo, echo.seq) === 'ok', echo);
    const pipe = PIPE.gen(r), right = pipe.cells.map(c => c.right); ok(PIPE.judge(pipe, pipe.cells.map(c => c.turn)) === 'part' && PIPE.judge(pipe, right) === 'ok' && flow(pipe, right).lit.length === 5, pipe);
  }
  expect(bad).toEqual([]);
});

test('easy and hard puzzles can be solved too, and none arrives already solved', () => {
  const r = rngFrom(2), bad: unknown[] = [], ok = (yes: boolean, what: unknown) => { if (!yes) bad.push(what); };
  for (const level of LEVELS) for (let n = 0; n < 1500; n++) {
    const [length, cells] = { easy: [3, 4], normal: [4, 5], hard: [5, 7] }[level];
    const odd = ODD.gen(r, level); ok(odd.tilt.length === 12 && ODD.judge(odd, odd.odd) === 'ok', odd);
    const sum = SUM.gen(r, level), ways = triples.filter(a => SUM.judge(sum, a) === 'ok').length; ok(level === 'easy' ? ways >= 4 : level === 'hard' ? ways === 1 || ways === 2 : ways >= 1, sum);
    const order = ORDER.gen(r, level); ok(ORDER.judge(order, order.want) === 'ok' && order.want.length === 6 && (level === 'hard' ? order.spots!.every((s, i) => new Set(s).size === order.dots[i]) : !order.spots), order);
    const echo = ECHO.gen(r, level); ok(echo.seq.length === length && ECHO.judge(echo, echo.seq) === 'ok', echo);
    const pipe = PIPE.gen(r, level), right = pipe.cells.map(c => c.right); ok(pipe.cells.length === cells && PIPE.judge(pipe, pipe.cells.map(c => c.turn)) === 'part' && PIPE.judge(pipe, right) === 'ok' && flow(pipe, right).lit.length === cells, pipe);
  }
  expect(bad).toEqual([]);
});

test('Fly Away: any order that keeps finding a clear way out works, and guessing rarely does', () => {
  const r = rngFrom(3), n = 1000;
  for (const [i, level] of LEVELS.entries()) {
    let lucky = 0; const count = [5, 7, 8][i];
    for (let k = 0; k < n; k++) {
      const p = FLY.gen(r, level), free = p.arrows.filter(a => !blocker(p.arrows, a)), stuck = p.arrows.find(a => blocker(p.arrows, a))!;
      expect([p.arrows.length, new Set(p.arrows.map(a => a.at)).size, FLY.judge(p, p.arrows.map(a => a.at))]).toEqual([count, count, 'ok']); expect(free.length).toBeLessThanOrEqual(2);
      expect([[], [free[0].at], [stuck.at], [free[0].at, free[0].at]].map(a => FLY.judge(p, a))).toEqual(['part', 'part', 'no', 'no']);
      const mine: number[] = []; for (let left = p.arrows; left.length;) { const open = left.filter(a => !blocker(left, a)), a = open[Math.floor(r() * open.length)]; mine.push(a.at); left = left.filter(x => x !== a); } expect(FLY.judge(p, mine)).toBe('ok');   // no dead ends
      const blind = p.arrows.map(a => [r(), a.at]).sort((a, b) => a[0] - b[0]).map(a => a[1]); if (FLY.judge(p, blind) === 'ok') lucky++;
    }
    expect(lucky / n).toBeLessThan(0.12);
  }
  const p = { arrows: [{ at: 0, way: 1 }, { at: 3, way: 2 }, { at: 11, way: 3 }] };   // the right one waits for the down one, which waits for the left one
  expect([[11, 3, 0], [3], [0], [11, 0]].map(a => FLY.judge(p, a))).toEqual(['ok', 'no', 'no', 'no']);
});

test('Butterfly: spots in any order, turned over and not copied, and nothing is given away before the last one', () => {
  const r = rngFrom(4);
  for (const [i, level] of LEVELS.entries()) for (let k = 0; k < 1000; k++) {
    const p = WINGS.gen(r, level), all = [p.given, ...p.spots], free = Array.from({ length: p.rows * 3 }, (_, x) => x).filter(x => !all.includes(x)), turned = (x: number) => x + 2 - x % 3 * 2;
    expect([p.spots.length, new Set(all).size, p.rows]).toEqual([3 + i, 4 + i, i === 2 ? 4 : 3]); expect(Math.max(...all)).toBeLessThan(p.rows * 3); expect(p.given % 3).not.toBe(1);
    expect(all.map(turned).sort().join()).not.toBe([...all].sort().join());   // copying it the same way round is never right
    expect([p.spots, p.spots.toReversed(), [free[0]], [...p.spots.slice(1), free[0]], [...p.spots.slice(1), p.given], [...p.spots.slice(1), p.spots[1]], [...p.spots, free[0]]].map(a => WINGS.judge(p, a))).toEqual(['ok', 'ok', 'part', 'no', 'no', 'no', 'no']);
  }
});

test('37 hexes, every seat equally far from its rivals, neighbours never share a puzzle', () => {
  const g = quiet(); expect(g.tiles.size).toBe(37);
  const far = g.players.map(({ base }) => { const d = new Map([[base, 0]]); for (const [x, n] of d) for (const y of x.near) if (!d.has(y)) d.set(y, n + 1); return g.players.map(p => d.get(p.base)).sort().join(); });
  expect(new Set(far).size).toBe(1);
  for (let seed = 0; seed < 200; seed++) expect([...new Game({ seed }).tiles.values()].every(x => x.near.every(y => y.type !== x.type))).toBe(true);
});

test('other sizes, times and puzzles: every seat is still in the same position, and a match runs to its end', () => {
  for (const radius of SIZES) for (const kinds of [[0], [1, 4], [5, 6], [0, 2, 3], [0, 1, 2, 3, 4, 5, 6]]) {
    const g = new Game({ seed: 3, humans: [], radius, kinds, seconds: 60 }), used = [...g.tiles.values()].map(x => x.type); expect(g.tiles.size).toBe(hexes(radius)); expect([...new Set(used)].sort()).toEqual(kinds);
    const far = g.players.map(({ base }) => { const d = new Map([[base, 0]]); for (const [x, n] of d) for (const y of x.near) if (!d.has(y)) d.set(y, n + 1); return g.players.map(p => d.get(p.base)).sort().join(); });
    expect(new Set(far).size).toBe(1); run(g, 61); expect([g.over, g.t]).toEqual([true, 60]); expect(g.players.every(p => p.took > 0)).toBe(true);
  }
});

test('two to five players: fairly spread on every size, and a match on any difficulty runs to its end', () => {
  for (const players of PLAYERS) for (const radius of SIZES) {
    const g = new Game({ seed: 4, humans: [], players, radius, seconds: 60, puzzles: LEVELS[players % 3] }); expect(g.players).toHaveLength(players);
    const far = g.players.map(({ base }) => { const d = new Map([[base, 0]]); for (const [x, n] of d) for (const y of x.near) if (!d.has(y)) d.set(y, n + 1); return g.players.map(p => d.get(p.base)).sort().join(); });
    if (players < 5) expect(new Set(far).size).toBe(1); run(g, 61); expect(g.over).toBe(true); expect(g.ranking()).toHaveLength(players); expect(g.players.reduce((n, p) => n + p.took, 0)).toBeGreaterThan(players);
  }
});

test('five players: no seat is worth more than another', () => {   // in five of the six corners, two seats scored 19% more
  const sum = [0, 0, 0, 0, 0]; for (let seed = 0; seed < 200; seed++) { const g = new Game({ seed, humans: [], players: 5 }); run(g, 181); g.players.forEach((p, i) => { sum[i] += p.score; }); }
  expect(Math.max(...sum) / Math.min(...sum)).toBeLessThan(1.12);
});

test('progress is counted in fifths, whatever the length', () => {
  for (const puzzles of LEVELS) for (const type of [1, 2, 3, 4, 5, 6]) {
    const g = new Game({ seed: 6, humans: [0], kinds: [type], puzzles }); g.players.forEach(p => { p.wake = Infinity; }); g.pick(0, '-2,2'); const c = g.players[0].in!, all = solve(c) as number[];
    if (type < 4) { g.answer(0, all.slice(0, -1)); expect(c.who.get(0)!.done).toBe(Math.floor(5 * (all.length - 1) / all.length)); }
    expect(PUZZLES[type].judge(c.puzzle, all)).toBe('ok'); expect(g.answer(0, all)).toBe('ok');
  }
});

test('claiming: only next to your land, solving owns it, then it is shielded', () => {
  const g = quiet(); expect(g.pick(0, '0,0')).toBe(false); expect(g.pick(0, '-3,0')).toBe(false); expect(g.pick(0, 'nowhere')).toBe(false);
  expect(g.pick(0, '-2,2')).toBe(true); expect(g.answer(0, solve(g.players[0].in!))).toBe('ok');
  expect(tile(g, '-2,2').owner).toBe(0); expect(g.players[0].score).toBe(2);
  give(g, 1, '-2,0', '-2,1'); expect(g.canPick(1, tile(g, '-2,2'))).toBe(false); run(g, 8.1); expect(g.canPick(1, tile(g, '-2,2'))).toBe(true);
});

test('running out of time frees the hex', () => {
  const g = quiet(); g.pick(0, '-2,2'); run(g, 10.2); expect(g.players[0].in).toBe(null); expect(tile(g, '-2,2').owner).toBe(null); expect(g.contests.size).toBe(0);
});

test('a race: same puzzle, first wins, a close loser earns the bonus', () => {
  const g = quiet(); give(g, 1, '-2,0', '-2,1'); g.pick(0, '-2,2'); expect(g.pick(1, '-2,2')).toBe(true);
  const c = g.players[0].in!; expect(g.players[1].in).toBe(c);
  c.who.get(1)!.doneAt = g.t + 1; run(g, 1.1); expect(tile(g, '-2,2').owner).toBe(1);
  expect(g.answer(0, solve(c))).toBe('ok'); expect(g.players[0].bonus).toBe(true); expect(tile(g, '-2,2').owner).toBe(1);
});

test('two people racing: the rules treat both as human', () => {
  const g = quiet([0, 1]); give(g, 1, '-2,0', '-2,1'); g.pick(0, '-2,2'); g.pick(1, '-2,2');
  const c = g.players[0].in!; run(g, 3); expect(tile(g, '-2,2').owner).toBe(null);
  expect(g.answer(1, solve(c))).toBe('ok'); expect(tile(g, '-2,2').owner).toBe(1);
  expect(g.players[0].late?.by).toBe(1); expect(g.answer(0, solve(c))).toBe('ok'); expect(g.players[0].bonus).toBe(true);
});

test('an undefended steal waits out the call, then has 6 to 10 seconds', () => {
  const g = quiet([0, 1]); give(g, 1, '-2,0', '-2,1'); give(g, 0, '-2,2'); expect(g.lock(tile(g, '-2,1'))).toBe(6);
  g.pick(0, '-2,1'); const c = g.players[0].in!; expect(g.answer(0, solve(c))).toBe('wait'); run(g, 1.6);
  expect(g.answer(0, solve(c))).toBe('ok'); expect(tile(g, '-2,1').owner).toBe(0); g.t = 60; expect(g.lock(tile(g, '-2,1'))).toBe(10);
});

test('defending: the owner drops what they were doing, both start together, winning keeps and shields the hex', () => {
  const g = quiet(); give(g, 0, '-2,2'); give(g, 1, '-2,0', '-2,1'); g.pick(0, '-1,2'); g.pick(1, '-2,2');
  const [c] = g.calls(0); expect(g.defend(0, c)).toBe(true); expect(g.contests.has('-1,2')).toBe(false);
  expect(c.who.get(0)!.start).toBe(c.who.get(1)!.start); c.who.get(1)!.doneAt = 99; run(g, 0.8);
  expect(g.answer(0, solve(c))).toBe('ok'); expect(tile(g, '-2,2').owner).toBe(0); expect(tile(g, '-2,2').shield).toBeGreaterThan(g.t);
  expect(g.players[0].duels).toEqual([1, 0]); expect(g.players[1].duels).toEqual([0, 1]);
});

test('a duel nobody finishes leaves the hex with its owner and frees everyone', () => {
  const g = quiet(); give(g, 0, '-2,2'); give(g, 1, '-2,0', '-2,1'); g.pick(1, '-2,2'); const [c] = g.calls(0); g.defend(0, c); c.who.get(1)!.doneAt = 99; run(g, 11);
  expect(tile(g, '-2,2').owner).toBe(0); expect(g.contests.size).toBe(0); expect(g.players.every(p => !p.in)).toBe(true);
});

test('cut-off land goes dark and scores nothing, then counts again once rejoined', () => {
  const g = quiet(); give(g, 0, '-2,2', '-1,1', '0,1', '1,0', '1,1'); expect(g.players[0].score).toBe(6); expect(tile(g, '-1,1').bridge).toBe(true);
  tile(g, '-1,1').owner = 1; g.remap(); expect(tile(g, '1,0').live).toBe(false); expect(g.players[0].score).toBe(2); expect(g.canPick(0, tile(g, '2,0'))).toBe(false);
  tile(g, '-1,1').owner = 0; g.remap(); expect(g.players[0].score).toBe(6);
});

test('a wrong answer freezes you for 2 seconds', () => {
  const g = quiet(); tile(g, '-2,2').type = 0; g.pick(0, '-2,2'); const { odd } = g.players[0].in!.puzzle;
  expect(g.answer(0, (odd + 1) % 12)).toBe('no'); expect(g.answer(0, odd)).toBe('wait'); run(g, 2.1); expect(g.answer(0, odd)).toBe('ok');
});

test('300 whole matches between bots: nothing gets stuck, and the pace is what the plan expects', () => {
  let full = 0, duels = 0; const n = 300, bad: string[] = [];
  for (let seed = 0; seed < n; seed++) {
    const g = new Game({ seed, level: 'normal', humans: [] }); let at = 0;
    while (!g.over) {
      g.tick(0.1);
      for (const p of g.players) if (p.base.owner !== p.i || (p.in && (g.contests.get(p.in.tile.key) !== p.in || !p.in.who.has(p.i)))) bad.push(`seed ${seed} at ${g.t}: seat ${p.i}`);
      for (const c of g.contests.values()) if (!c.who.size) bad.push(`seed ${seed} at ${g.t}: empty contest`);
      if (!at && [...g.tiles.values()].every(x => x.owner !== null)) at = g.t;
    }
    if (g.players.reduce((s, p) => s + p.score, 0) > 39) bad.push(`seed ${seed}: too many points`);
    full += at || RULES.seconds; duels += g.events.filter(e => e.type === 'duel').length;
  }
  expect(bad).toEqual([]);
  expect(full / n).toBeGreaterThan(100); expect(full / n).toBeLessThan(140);
  expect(duels / n).toBeGreaterThan(5); expect(BOTS.defend).toBe(0.35);
});

/* ---------- online ---------- */
const race = () => {                           // two people on one hex, in a room that forgives lag
  const g = new Game({ seed: 5, humans: [0, 1], hold: RULES.lag }); g.players.forEach(p => { p.wake = Infinity; });
  give(g, 1, '-2,0', '-2,1'); g.pick(0, '-2,2'); g.pick(1, '-2,2'); run(g, 2);
  return { g, c: g.players[0].in! };
};

test('lag is forgiven: solving first wins, even when the answer arrives second', () => {
  const { g, c } = race(); expect(g.answer(1, solve(c), 0.02)).toBe('ok'); expect(tile(g, '-2,2').owner).toBe(null);
  run(g, 0.1); expect(g.answer(0, solve(c), 0.18)).toBe('ok'); expect(tile(g, '-2,2').owner).toBe(0);
  expect(g.players[1].bonus).toBe(true); expect(g.players[1].late).toBe(null);
});

test('a claimed lag of ten seconds counts as 0.2', () => {
  const { g, c } = race(); g.answer(1, solve(c)); run(g, 0.3); expect(tile(g, '-2,2').owner).toBe(1);
  const next = race(); next.g.answer(1, solve(next.c)); run(next.g, 0.15); next.g.answer(0, solve(next.c), 10); expect(tile(next.g, '-2,2').owner).toBe(0);
  const slow = race(); slow.c.who.get(0)!.start = slow.g.t; slow.g.answer(0, solve(slow.c), 10); expect(slow.c.who.get(0)!.solved).toBe(slow.g.t);
});

test('the room does not wait when nobody else could have been first', () => {
  const g = new Game({ seed: 5, humans: [0, 1], hold: RULES.lag }); g.pick(0, '-2,2'); run(g, 1);
  g.answer(0, solve(g.players[0].in!)); expect(tile(g, '-2,2').owner).toBe(0);
});

test('an answer sent just in time still counts, and a later one does not', () => {
  const { g, c } = race(); run(g, 8.1); expect(g.t).toBeGreaterThan(c.who.get(0)!.end);
  expect(g.answer(1, solve(c), 0)).toBe('wait'); expect(g.answer(0, solve(c), 0.15)).toBe('ok'); run(g, 0.3); expect(tile(g, '-2,2').owner).toBe(0);
});

test('rivals see progress, and a wrong answer resets it', () => {
  const { g, c } = race(); c.type = 3; c.puzzle = { seq: [1, 2, 3, 4] };
  g.answer(0, [1, 2]); expect(c.who.get(0)!.done).toBe(2); g.answer(0, [1, 2, 5]); expect(c.who.get(0)!.done).toBe(0);
});

test('a bot takes over a seat, and gives it back', () => {
  const { g } = race(); g.seat(0, false); expect(g.players[0].in).toBe(null); run(g, 1.2); expect(g.players[0].in).not.toBe(null);
  g.seat(0, true); expect(g.players[0].in).toBe(null); run(g, 20); expect(g.players[0].in).toBe(null);
});
