// Game rules and puzzles. No screen code, so the same file can run on a server later.
// Everything worth tuning is in RULES and BOTS.
(function (root) {
  const RULES = {
    seconds: 180, radius: 3,
    claim: 10,                           // seconds to solve an empty hex, or a duel
    lockMin: 6, lockMax: 10, loosen: 40, // countdown on an undefended steal: 6s when fresh, 10s after 40s
    call: 1.5,                           // how long the owner has to answer "Defend"
    duelLead: 0.7,                       // both duellists see the puzzle at the same moment
    shield: 8, freeze: 2,
    late: 3, bonus: 1.5,                 // lose a race but finish within 3s: +1.5s on your next steal
    crack: 3,                            // a hex is a "bridge" if losing it strands this many others
    diamond: 3,
  };
  const BOTS = { solve: 5, slow: { easy: 1.6, normal: 1.15, hard: 0.85 }, wrong: 0.12, defend: 0.35, neutralFirst: 0.8 };

  const rngFrom = a => () => {           // mulberry32
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (r, n) => Math.floor(r() * n);
  const pick = (r, a) => a[int(r, a.length)];
  const shuffle = (r, a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = int(r, i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  /* ---------- puzzles ----------
     gen(rng) makes one. judge(puzzle, answer) says 'ok', 'part' (fine so far) or 'no'. */
  const prefix = (want, got) => got.some((v, i) => v !== want[i]) ? 'no' : got.length === want.length ? 'ok' : 'part';
  const triples = d => {
    const o = [];
    for (let a = 0; a < 6; a++) for (let b = a + 1; b < 6; b++) for (let c = b + 1; c < 6; c++) o.push(d[a] + d[b] + d[c]);
    return o;
  };

  // Pipes sit on a 3x3 grid. Sides: 0 N, 1 E, 2 S, 3 W. A straight opens N+S, an elbow N+E, each turned clockwise.
  const STEP = [[-1, 0], [0, 1], [1, 0], [0, -1]];
  const PATHS = [];                      // every 5-cell route from the left column to the right column
  const walk = path => {
    const [r, c] = path.at(-1);
    if (path.length === 5) { if (c === 2) PATHS.push(path); return; }
    for (const [dr, dc] of STEP) {
      const y = r + dr, x = c + dc;
      if (y >= 0 && y < 3 && x >= 0 && x < 3 && !path.some(p => p[0] === y && p[1] === x)) walk([...path, [y, x]]);
    }
  };
  for (let r = 0; r < 3; r++) walk([[r, 0]]);
  const flow = (p, turns) => {           // follow the water in from the left
    const lit = []; let [y, x] = [p.from, 0], came = 3;
    for (;;) {
      const i = p.cells.findIndex(c => c.y === y && c.x === x);
      if (i < 0 || lit.includes(i)) return { lit, done: false };
      const open = (p.cells[i].bend ? [0, 1] : [0, 2]).map(s => (s + turns[i]) % 4);
      if (!open.includes(came)) return { lit, done: false };
      lit.push(i);
      const out = open[0] === came ? open[1] : open[0];
      if (x === 2 && out === 1) return { lit, done: y === p.to };
      y += STEP[out][0]; x += STEP[out][1]; came = (out + 2) % 4;
    }
  };

  const PUZZLES = [
    { name: 'Odd Hex', how: 'Tap the mirrored shape',
      gen: r => ({ shape: int(r, 5), odd: int(r, 12), tilt: Array.from({ length: 12 }, () => int(r, 71) - 35) }),
      judge: (p, a) => a === p.odd ? 'ok' : 'no' },
    { name: 'Exact Sum', how: 'Pick 3 dice that make the number',
      gen: r => {
        for (;;) {
          const dice = Array.from({ length: 6 }, () => 1 + int(r, 6)), all = triples(dice), sum = pick(r, all);
          if (all.filter(s => s === sum).length <= 4) return { dice, sum };
        }
      },
      judge: (p, a) => a.length < 3 ? 'part' : a.length === 3 && new Set(a).size === 3 && a.reduce((s, i) => s + p.dice[i], 0) === p.sum ? 'ok' : 'no' },
    { name: 'Tap in Order', how: 'Tap from fewest dots to most',
      gen: r => { const dots = shuffle(r, [1, 2, 3, 4, 5, 6, 7, 8, 9]).slice(0, 6); return { dots, want: dots.map((_, i) => i).sort((a, b) => dots[a] - dots[b]) }; },
      judge: (p, a) => prefix(p.want, a) },
    { name: 'Echo', how: 'Repeat the flashes',
      gen: r => { const seq = [int(r, 6)]; while (seq.length < 4) { const n = int(r, 6); if (n !== seq.at(-1)) seq.push(n); } return { seq }; },
      judge: (p, a) => prefix(p.seq, a) },
    { name: 'Pipe Turn', how: 'Turn the pipes to join both ends',
      gen: r => {
        for (;;) {
          const path = pick(r, PATHS);
          const cells = path.map(([y, x], i) => {
            const side = (a, b) => STEP.findIndex(s => s[0] === b[0] - a[0] && s[1] === b[1] - a[1]);
            const a = i ? side(path[i], path[i - 1]) : 3, b = i < 4 ? side(path[i], path[i + 1]) : 1;
            const bend = (a + b) % 2 === 1;
            const right = bend ? ((a + 1) % 4 === b ? a : b) : a % 2;
            const turn = bend ? (right + 1 + int(r, 3)) % 4 : (right + 1) % 2;
            return { y, x, bend, turn, right };
          });
          const p = { cells, from: path[0][0], to: path[4][0] };
          if (!flow(p, cells.map(c => c.turn)).done) return p;
        }
      },
      judge: (p, a) => flow(p, a).done ? 'ok' : 'part' },
  ];

  /* ---------- the match ---------- */
  const NEAR = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
  const NAMES = ['You', 'Ruby', 'Cobalt', 'Jade'];

  class Game {
    constructor({ seed = Date.now(), level = 'easy', human = 0 } = {}) {
      this.rng = rngFrom(seed); this.t = 0; this.over = false; this.events = []; this.contests = new Map(); this.ids = 0; this.human = human;
      const R = RULES.radius; this.tiles = new Map();
      for (let r = -R; r <= R; r++) for (let q = -R; q <= R; q++) if (Math.abs(q + r) <= R)
        this.tiles.set(q + ',' + r, { key: q + ',' + r, q, r, owner: null, base: false, since: 0, shield: 0, live: true, bridge: false });
      const used = [0, 0, 0, 0, 0];
      for (const x of this.tiles.values()) {  // no two neighbours share a puzzle, and all five turn up about equally
        x.near = NEAR.map(([a, b]) => this.tiles.get((x.q + a) + ',' + (x.r + b))).filter(Boolean);
        const ok = [0, 1, 2, 3, 4].filter(k => !x.near.some(n => n.type === k)), least = Math.min(...ok.map(k => used[k]));
        x.type = pick(this.rng, ok.filter(k => used[k] <= least + 1)); used[x.type]++;
      }
      this.tiles.get('0,0').diamond = true;
      // Four of the six corners, in two facing pairs: every seat has the same surroundings.
      this.players = [[-R, R], [-R, 0], [R, -R], [R, 0]].map(([q, r], i) => {
        const base = this.tiles.get(q + ',' + r); base.owner = i; base.base = true;
        return { i, name: NAMES[i], base, in: null, late: null, frozen: 0, bonus: false, wake: 1 + this.rng() * 1.5, slow: BOTS.slow[level], duels: [0, 0], took: 0 };
      });
      this.remap();
    }

    emit(type, data) { this.events.push({ type, t: this.t, ...data }); }
    reach(i, without) {                  // land joined to player i's base
      const seen = new Set([this.players[i].base]);
      for (const x of seen) for (const n of x.near) if (n.owner === i && n !== without) seen.add(n);
      return seen;
    }
    remap() {                            // ponytail: re-floods everything on each capture; fine for 37 hexes
      for (const p of this.players) {
        p.land = this.reach(p.i);
        p.score = [...p.land].reduce((s, x) => s + (x.diamond ? RULES.diamond : 1), 0);
        for (const x of this.tiles.values()) if (x.owner === p.i) {
          x.live = p.land.has(x);
          x.bridge = x.live && !x.base && p.land.size - 1 - this.reach(p.i, x).size >= RULES.crack;
        }
      }
    }
    lock(x) { return RULES.lockMin + (RULES.lockMax - RULES.lockMin) * Math.min(1, (this.t - x.since) / RULES.loosen); }
    canPick(i, x) { return x.owner !== i && !x.base && x.shield <= this.t && x.near.some(n => this.players[i].land.has(n)); }

    pick(i, key) {
      const p = this.players[i], x = this.tiles.get(key);
      if (this.over || p.in || !x || !this.canPick(i, x)) return false;
      p.late = null; p.frozen = 0;
      let c = this.contests.get(key);
      if (!c) {
        const steal = x.owner !== null;
        c = { id: ++this.ids, tile: x, type: x.type, puzzle: PUZZLES[x.type].gen(this.rng), steal, owner: x.owner, duel: false, start: this.t, limit: steal ? this.lock(x) : RULES.claim, who: new Map() };
        if (steal && !this.players[x.owner].in?.duel) c.start += RULES.call;   // an owner already duelling can't be called away
        c.callEnd = c.start;
        this.contests.set(key, c);
        if (steal) this.emit('attack', { by: i, on: x.owner, tile: x });
      }
      const e = { start: Math.max(this.t, c.start) };
      e.end = e.start + (c.duel ? RULES.claim : c.limit);
      if (c.steal && !c.duel && p.bonus) { e.end += RULES.bonus; e.extra = true; p.bonus = false; }
      this.enter(c, i, e);
      if (c.steal && !c.duel && c.callEnd > this.t && c.owner !== this.human && !('answers' in c))
        c.answers = this.rng() < BOTS.defend ? this.t + 0.6 + this.rng() * 0.7 : Infinity;
      return true;
    }
    enter(c, i, e) {
      if (i !== this.human) e.doneAt = e.start + this.botTime(this.players[i]);
      c.who.set(i, e); this.players[i].in = c;
    }
    botTime(p) {
      let s = 0;
      for (;;) {
        const g = Math.sqrt(-2 * Math.log(1 - this.rng())) * Math.cos(2 * Math.PI * this.rng());
        s += Math.max(1.5, BOTS.solve * p.slow * Math.exp(g * 0.3));
        if (this.rng() > BOTS.wrong) return s;
        s += RULES.freeze;
      }
    }
    calls(i) { return [...this.contests.values()].filter(c => c.steal && c.owner === i && !c.duel && this.t < c.callEnd); }
    defend(i, c) {
      const p = this.players[i];
      if (this.over || !this.calls(i).includes(c) || p.in?.duel) return false;
      this.leave(i);
      p.late = null; p.frozen = 0;
      c.duel = true; c.start = this.t + RULES.duelLead;
      for (const [j, e] of c.who) {
        if (e.extra) this.players[j].bonus = true;                              // the bonus only matters against a countdown
        this.enter(c, j, { start: c.start, end: c.start + RULES.claim });
      }
      this.enter(c, i, { start: c.start, end: c.start + RULES.claim });
      this.emit('duel', { by: i, tile: c.tile });
      return true;
    }
    leave(i) {
      const p = this.players[i], c = p.in;
      if (!c) return;
      c.who.delete(i); p.in = null; p.wake = this.t + 1 + this.rng() * 1.5;
      if (![...c.who.keys()].some(j => j !== c.owner)) {                        // no attacker left: it's over
        for (const j of c.who.keys()) { this.players[j].in = null; this.players[j].wake = this.t + 1; }
        this.contests.delete(c.tile.key);
      }
    }
    answer(i, a) {                                                              // from a human
      const p = this.players[i], c = p.in, e = c?.who.get(i);
      if (this.over || this.t < p.frozen) return 'wait';
      if (p.late && this.t <= p.late.until) {
        const v = PUZZLES[p.late.type].judge(p.late.puzzle, a);
        if (v === 'ok') { p.bonus = true; p.late = null; this.emit('bonus', { by: i }); }
        if (v === 'no') p.frozen = this.t + RULES.freeze;
        return v;
      }
      if (!e || this.t < e.start || this.t > e.end) return 'wait';
      const v = PUZZLES[c.type].judge(c.puzzle, a);
      if (v === 'no') p.frozen = this.t + RULES.freeze;
      if (v === 'ok') this.win(c, i);
      return v;
    }
    win(c, i) {
      const x = c.tile, from = x.owner;
      for (const [j, e] of c.who) {
        const p = this.players[j]; p.in = null; p.frozen = j === i ? 0 : p.frozen; p.wake = this.t + 1 + this.rng() * 1.5;
        if (c.duel) p.duels[j === i ? 0 : 1]++;
        if (j === i) continue;
        if (j === this.human) p.late = { id: c.id, type: c.type, puzzle: c.puzzle, until: this.t + RULES.late, by: i };
        else if (e.doneAt <= this.t + RULES.late) p.bonus = true;
      }
      this.contests.delete(x.key);
      x.owner = i; x.since = this.t; x.shield = this.t + RULES.shield;
      let cut = 0;
      if (from !== i) {
        const before = from === null ? 0 : this.players[from].land.size;
        this.players[i].took++; this.remap();
        if (from !== null) cut = Math.max(0, before - 1 - this.players[from].land.size);
      }
      this.emit(from === i ? 'held' : 'take', { by: i, from, tile: x, cut, race: c.who.size > 1, duel: c.duel });
    }

    tick(dt) {
      if (this.over) return;
      this.t += dt;
      for (const c of [...this.contests.values()]) {
        if (c.answers <= this.t) { c.answers = Infinity; this.defend(c.owner, c); }
        const first = [...c.who].filter(([, e]) => e.doneAt <= this.t && e.doneAt <= e.end).sort((a, b) => a[1].doneAt - b[1].doneAt)[0];
        if (first) { this.win(c, first[0]); continue; }
        for (const [j, e] of [...c.who]) if (this.t > e.end && this.players[j].in === c) { this.emit('slow', { by: j, tile: c.tile }); this.leave(j); }
      }
      for (const p of this.players) {
        if (p.late && this.t > p.late.until) p.late = null;
        if (p.i !== this.human && !p.in && this.t >= p.wake) this.botMove(p);
      }
      if (this.t >= RULES.seconds) { this.t = RULES.seconds; this.over = true; this.contests.clear(); this.players.forEach(p => { p.in = p.late = null; }); this.emit('end'); }
    }
    botMove(p) {
      const can = [...this.tiles.values()].filter(x => this.canPick(p.i, x));
      const free = can.filter(x => x.owner === null), held = can.filter(x => x.owner !== null);
      p.wake = this.t + 0.5;
      if (!can.length) return;
      if (free.length && (!held.length || this.rng() < BOTS.neutralFirst)) return this.pick(p.i, pick(this.rng, free).key);
      const top = Math.max(...this.players.map(o => o.score)), lead = held.filter(x => this.players[x.owner].score === top);
      this.pick(p.i, pick(this.rng, lead.length && this.rng() < 0.5 ? lead : held).key);
    }
    ranking() { return [...this.players].sort((a, b) => b.score - a.score); }
  }

  const api = { RULES, BOTS, PUZZLES, Game, flow, rngFrom };
  if (typeof module !== 'undefined') module.exports = api; else root.Rules = api;
})(globalThis);
