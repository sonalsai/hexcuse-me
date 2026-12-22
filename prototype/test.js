// Run with: node test.js
const A = require('node:assert/strict'), { RULES, BOTS, PUZZLES, Game, flow, rngFrom } = require('./rules.js');
const r = rngFrom(1), [ODD, SUM, ORDER, ECHO, PIPE] = PUZZLES;

for (let n = 0; n < 3000; n++) {         // every generated puzzle can be solved, and none arrives already solved
  let p = ODD.gen(r); A.equal(ODD.judge(p, p.odd), 'ok'); A.equal(ODD.judge(p, (p.odd + 1) % 12), 'no');
  p = SUM.gen(r); let ok = 0;
  for (let a = 0; a < 6; a++) for (let b = a + 1; b < 6; b++) for (let c = b + 1; c < 6; c++) ok += SUM.judge(p, [a, b, c]) === 'ok';
  A.ok(ok >= 1 && ok <= 4); A.equal(SUM.judge(p, [0, 0, 0]), 'no'); A.equal(SUM.judge(p, [0, 1]), 'part');
  p = ORDER.gen(r); A.equal(new Set(p.dots).size, 6); A.equal(ORDER.judge(p, p.want), 'ok'); A.equal(ORDER.judge(p, p.want.slice(0, 3)), 'part'); A.equal(ORDER.judge(p, [p.want[1]]), 'no');
  p = ECHO.gen(r); A.equal(p.seq.length, 4); A.equal(ECHO.judge(p, p.seq), 'ok');
  p = PIPE.gen(r); A.equal(PIPE.judge(p, p.cells.map(c => c.turn)), 'part'); A.equal(PIPE.judge(p, p.cells.map(c => c.right)), 'ok'); A.equal(flow(p, p.cells.map(c => c.right)).lit.length, 5);
}

const run = (g, s) => { for (let t = 0; t < s - 1e-9; t += 0.05) g.tick(0.05); };
const quiet = () => { const g = new Game({ seed: 5 }); g.players.forEach(p => { p.wake = Infinity; }); return g; };   // bots asleep
const give = (g, i, ...keys) => { keys.forEach(k => { g.tiles.get(k).owner = i; }); g.remap(); };
const solve = c => [c.puzzle.odd, null, c.puzzle.want, c.puzzle.seq, c.puzzle.cells?.map(x => x.right)][c.type] ??
  (() => { for (let a = 0; a < 6; a++) for (let b = a + 1; b < 6; b++) for (let d = b + 1; d < 6; d++) if (SUM.judge(c.puzzle, [a, b, d]) === 'ok') return [a, b, d]; })();

{ // board and seats
  const g = quiet(); A.equal(g.tiles.size, 37);
  const far = b => { const d = new Map([[b, 0]]); for (const [x, n] of d) for (const y of x.near) if (!d.has(y)) d.set(y, n + 1); return g.players.map(p => d.get(p.base)).sort().join(); };
  A.equal(new Set(g.players.map(p => far(p.base))).size, 1, 'every seat is the same distance from its rivals');
  for (let n = 0; n < 200; n++) for (const x of new Game({ seed: n }).tiles.values()) A.ok(x.near.every(y => y.type !== x.type), 'neighbours never share a puzzle');
}
{ // claim: only next to your land, solving owns it, the hex is then shielded
  const g = quiet(); A.equal(g.pick(0, '0,0'), false); A.equal(g.pick(0, '-3,0'), false, 'bases are safe');
  A.ok(g.pick(0, '-2,2')); const c = g.players[0].in; A.equal(g.answer(0, solve(c)), 'ok');
  A.equal(g.tiles.get('-2,2').owner, 0); A.equal(g.players[0].score, 2);
  give(g, 1, '-2,0', '-2,1'); A.equal(g.canPick(1, g.tiles.get('-2,2')), false); run(g, 8.1); A.equal(g.canPick(1, g.tiles.get('-2,2')), true);
}
{ // running out of time
  const g = quiet(); g.pick(0, '-2,2'); run(g, 10.2); A.equal(g.players[0].in, null); A.equal(g.tiles.get('-2,2').owner, null); A.equal(g.contests.size, 0);
}
{ // two players, one empty hex: same puzzle, first wins, a close loser earns the bonus
  const g = quiet(); give(g, 1, '-2,0', '-2,1'); g.pick(0, '-2,2'); A.ok(g.pick(1, '-2,2')); const c = g.players[0].in; A.equal(g.players[1].in, c);
  c.who.get(1).doneAt = g.t + 1; run(g, 1.1); A.equal(g.tiles.get('-2,2').owner, 1);
  A.ok(g.players[0].late); A.equal(g.answer(0, solve(c)), 'ok'); A.equal(g.players[0].bonus, true);
}
{ // undefended steal: 1.5s call, then a countdown that starts at 6s and loosens to 10s
  const g = quiet(); give(g, 1, '-2,0', '-2,1'); BOTS.defend = 0; g.tiles.get('-2,1').since = 0; A.equal(g.lock(g.tiles.get('-2,1')), 6);
  give(g, 0, '-2,2'); g.pick(0, '-2,1'); const c = g.players[0].in; A.equal(g.answer(0, solve(c)), 'wait'); run(g, 1.6);
  A.equal(g.answer(0, solve(c)), 'ok'); A.equal(g.tiles.get('-2,1').owner, 0); g.t = 60; A.equal(g.lock(g.tiles.get('-2,1')), 10); BOTS.defend = 0.35;
}
{ // defending: the owner drops what they were doing, both start together, the owner's win keeps and shields the hex
  const g = quiet(); give(g, 0, '-2,2'); give(g, 1, '-2,0', '-2,1'); g.pick(0, '-1,2'); g.pick(1, '-2,2'); const [c] = g.calls(0); A.ok(c); A.ok(g.defend(0, c));
  A.equal(g.contests.has('-1,2'), false); A.equal(c.who.get(0).start, c.who.get(1).start); c.who.get(1).doneAt = 99; run(g, 0.8);
  A.equal(g.answer(0, solve(c)), 'ok'); A.equal(g.tiles.get('-2,2').owner, 0); A.ok(g.tiles.get('-2,2').shield > g.t); A.deepEqual(g.players[0].duels, [1, 0]); A.deepEqual(g.players[1].duels, [0, 1]);
}
{ // a duel nobody finishes leaves the hex with its owner and frees everyone
  const g = quiet(); give(g, 0, '-2,2'); give(g, 1, '-2,0', '-2,1'); g.pick(1, '-2,2'); const [c] = g.calls(0); g.defend(0, c); c.who.get(1).doneAt = 99; run(g, 11);
  A.equal(g.tiles.get('-2,2').owner, 0); A.equal(g.contests.size, 0); A.ok(g.players.every(p => !p.in));
}
{ // cut-off land goes dark and scores nothing, then counts again once rejoined
  const g = quiet(); give(g, 0, '-2,2', '-1,1', '0,1', '1,0', '1,1'); A.equal(g.players[0].score, 6); A.ok(g.tiles.get('-1,1').bridge);
  g.tiles.get('-1,1').owner = 1; g.remap(); A.equal(g.tiles.get('1,0').live, false); A.equal(g.players[0].score, 2); A.equal(g.canPick(0, g.tiles.get('2,0')), false);
  g.tiles.get('-1,1').owner = 0; g.remap(); A.equal(g.players[0].score, 6);
}
{ // a wrong answer freezes you for 2 seconds
  const g = quiet(); g.tiles.get('-2,2').type = 0; g.pick(0, '-2,2'); const c = g.players[0].in; A.equal(g.answer(0, (c.puzzle.odd + 1) % 12), 'no'); A.equal(g.answer(0, c.puzzle.odd), 'wait'); run(g, 2.1); A.equal(g.answer(0, c.puzzle.odd), 'ok');
}

// whole matches, bots only: nothing gets stuck, and the pace is what the plan expects
const all = { full: 0, races: 0, duels: 0, n: 300 };
for (let n = 0; n < all.n; n++) {
  const g = new Game({ seed: n, level: 'normal', human: -1 }); let full = 0;
  while (!g.over) {
    g.tick(0.1);
    for (const p of g.players) { A.equal(p.base.owner, p.i); if (p.in) A.ok(g.contests.get(p.in.tile.key) === p.in && p.in.who.has(p.i)); }
    for (const c of g.contests.values()) A.ok(c.who.size);
    if (!full && [...g.tiles.values()].every(x => x.owner !== null)) full = g.t;
  }
  A.ok(g.players.reduce((s, p) => s + p.score, 0) <= 39);
  all.full += full || RULES.seconds; all.duels += g.events.filter(e => e.type === 'duel').length; all.races += g.events.filter(e => e.type === 'take' && e.race && !e.duel).length;
}
console.log(`all checks passed. ${all.n} bot matches: board full at ${(all.full / all.n).toFixed(0)}s, ${(all.duels / all.n).toFixed(1)} duels, ${(all.races / all.n).toFixed(1)} other races per match`);
