// Game rules and puzzles. No screen code: the same file runs in the browser and on the server.
// Everything worth tuning is in RULES and BOTS.

export const RULES = {
  seconds: 180, radius: 3,
  claim: 10,                           // seconds to solve an empty hex, or a duel
  lockMin: 6, lockMax: 10, loosen: 40, // countdown on an undefended steal: 6s when fresh, 10s after 40s
  call: 1.5,                           // how long the owner has to answer "Defend"
  duelLead: 0.7,                       // both duellists see the puzzle at the same moment
  shield: 8, freeze: 2,
  late: 3, bonus: 1.5,                 // lose a race but finish within 3s: +1.5s on your next steal
  crack: 3,                            // a hex is a "bridge" if losing it strands this many others
  diamond: 3,
  lag: 0.2,                            // online: how much of a player's lag is forgiven, and how long a room waits before naming a winner
};
export const LEVELS = ['easy', 'normal', 'hard'] as const;
export type Level = typeof LEVELS[number];
export const BOTS = { solve: 5, slow: { easy: 1.6, normal: 1.15, hard: 0.85 } as Record<Level, number>, puzzles: { easy: 0.75, normal: 1, hard: 1.2 } as Record<Level, number>, wrong: 0.12, defend: 0.35, neutralFirst: 0.8 };   // puzzles: harder ones take the computers longer too. Much more than 1.2 and the easy ones run out of time on nearly every hard puzzle
export const NAMES = ['Yellow', 'Ruby', 'Cobalt', 'Jade', 'Rose'];

/** What the host of a friends' room can choose. Every other match uses the values in RULES. */
export interface Setup { players: number; radius: number; seconds: number; kinds: number[]; puzzles: Level; bots: boolean[]; level: Level }   // kinds: which puzzles. puzzles: how hard they are. bots: for each seat, does a computer play while nobody is in it
export const PLAYERS = [2, 3, 4, 5], SIZES = [2, 3, 4], TIMES = [60, 120, 180, 300];
export const hexes = (radius: number) => 3 * radius * (radius + 1) + 1;

type Rng = () => number;
export const rngFrom = (a: number): Rng => () => {  // mulberry32
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const int = (r: Rng, n: number) => Math.floor(r() * n);
const pick = <T>(r: Rng, a: T[]) => a[int(r, a.length)];
const shuffle = <T>(r: Rng, a: T[]) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = int(r, i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/* ---------- puzzles ---------- */
export type Verdict = 'ok' | 'part' | 'no';   // solved, fine so far, wrong
export interface Odd { shape: number; odd: number; tilt: number[] }
export interface Sum { dice: number[]; sum: number }
export interface Order { dots: number[]; want: number[]; spots?: number[][] }   // spots: where each dot sits, if not laid out like a die
export interface Echo { seq: number[] }
export interface Pipe { cells: { y: number; x: number; bend: boolean; turn: number; right: number }[]; from: number; to: number }
export interface Arrow { at: number; way: number }   // at: its place in 3 rows of 4. way: a side, like the pipes
export interface Fly { arrows: Arrow[] }
export interface Wings { rows: number; given: number; spots: number[] }   // places on the right wing, 3 to a row, counted from the body outwards. The left wing shows them all, the right one only `given`
export type Answer = number | number[];
interface Kind<P, A extends Answer> { name: string; how: string; gen(r: Rng, level?: Level): P; judge(puzzle: P, answer: A): Verdict }

const prefix = (want: number[], got: number[]): Verdict => got.some((v, i) => v !== want[i]) ? 'no' : got.length === want.length ? 'ok' : 'part';
const triples = (d: number[]) => {
  const o: number[] = [];
  for (let a = 0; a < 6; a++) for (let b = a + 1; b < 6; b++) for (let c = b + 1; c < 6; c++) o.push(d[a] + d[b] + d[c]);
  return o;
};

// Pipes sit on a 3x3 grid. Sides: 0 N, 1 E, 2 S, 3 W. A straight opens N+S, an elbow N+E, each turned clockwise.
const STEP = [[-1, 0], [0, 1], [1, 0], [0, -1]];
const walk = (path: number[][], cells: number): number[][][] => {   // every route of this many cells that goes on from here and ends in the right column
  const [r, c] = path.at(-1)!;
  if (path.length === cells) return c === 2 ? [path] : [];
  return STEP.flatMap(([dr, dc]) => {
    const y = r + dr, x = c + dc;
    return y >= 0 && y < 3 && x >= 0 && x < 3 && !path.some(p => p[0] === y && p[1] === x) ? walk([...path, [y, x]], cells) : [];
  });
};
const routes = (cells: number) => [0, 1, 2].flatMap(r => walk([[r, 0]], cells));
const PATHS = { easy: routes(4), normal: routes(5), hard: routes(7) };
export const flow = (p: Pipe, turns: number[]) => {  // follow the water in from the left
  const lit: number[] = []; let y = p.from, x = 0, came = 3;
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

export const ODD: Kind<Odd, number> = {
  name: 'Odd Hex', how: 'Tap the mirrored shape',
  gen: (r, level = 'normal') => { const lean = { easy: 10, normal: 35, hard: 90 }[level]; return { shape: int(r, 5), odd: int(r, 12), tilt: Array.from({ length: 12 }, () => int(r, 2 * lean + 1) - lean) }; },
  judge: (p, a) => a === p.odd ? 'ok' : 'no',
};
export const SUM: Kind<Sum, number[]> = {
  name: 'Exact Sum', how: 'Pick 3 dice that make the number',
  gen: (r, level = 'normal') => {              // easy: small dice and many ways to do it. hard: up to 9 dots, one or two ways, and never just the smallest or the biggest three
    for (;;) {
      const dice = Array.from({ length: 6 }, () => 1 + int(r, { easy: 4, normal: 6, hard: 9 }[level])), all = triples(dice), sum = pick(r, all), ways = all.filter(s => s === sum).length;
      if (level === 'easy' ? ways >= 4 : level === 'hard' ? ways <= 2 && sum > Math.min(...all) && sum < Math.max(...all) : ways <= 4) return { dice, sum };
    }
  },
  judge: (p, a) => a.length < 3 ? 'part' : a.length === 3 && new Set(a).size === 3 && a.reduce((s, i) => s + p.dice[i], 0) === p.sum ? 'ok' : 'no',
};
export const ORDER: Kind<Order, number[]> = {
  name: 'Tap in Order', how: 'Tap from fewest dots to most',
  gen: (r, level = 'normal') => {              // easy: the six sides of a die. hard: the dots are scattered, so they have to be counted
    const dots = shuffle(r, level === 'easy' ? [1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5, 6, 7, 8, 9]).slice(0, 6);
    return { dots, want: dots.map((_, i) => i).sort((a, b) => dots[a] - dots[b]), ...level === 'hard' && { spots: dots.map(n => shuffle(r, [0, 1, 2, 3, 4, 5, 6, 7, 8]).slice(0, n)) } };
  },
  judge: (p, a) => prefix(p.want, a),
};
export const ECHO: Kind<Echo, number[]> = {
  name: 'Echo', how: 'Repeat the flashes',
  gen: (r, level = 'normal') => { const seq = [int(r, 6)]; while (seq.length < { easy: 3, normal: 4, hard: 5 }[level]) { const n = int(r, 6); if (n !== seq.at(-1)) seq.push(n); } return { seq }; },
  judge: (p, a) => prefix(p.seq, a),
};
export const PIPE: Kind<Pipe, number[]> = {
  name: 'Pipe Turn', how: 'Turn the pipes to join both ends',
  gen: (r, level = 'normal') => {
    for (;;) {
      const path = pick(r, PATHS[level]), last = path.length - 1;
      const cells = path.map(([y, x], i) => {
        const side = (a: number[], b: number[]) => STEP.findIndex(s => s[0] === b[0] - a[0] && s[1] === b[1] - a[1]);
        const a = i ? side(path[i], path[i - 1]) : 3, b = i < last ? side(path[i], path[i + 1]) : 1;
        const bend = (a + b) % 2 === 1;
        const right = bend ? ((a + 1) % 4 === b ? a : b) : a % 2;
        const turn = bend ? (right + 1 + int(r, 3)) % 4 : (right + 1) % 2;
        return { y, x, bend, turn, right };
      });
      const p = { cells, from: path[0][0], to: path[last][0] };
      if (!flow(p, cells.map(c => c.turn)).done) return p;
    }
  },
  judge: (p, a) => flow(p, a).done ? 'ok' : 'part',
};
/** The first arrow in this one's way, if there is one. */
export const blocker = (arrows: Arrow[], { at, way }: Arrow) => {
  let y = at >> 2, x = at % 4;
  for (;;) {
    y += STEP[way][0]; x += STEP[way][1]; if (y < 0 || y > 2 || x < 0 || x > 3) return;
    const hit = arrows.find(a => a.at === y * 4 + x); if (hit) return hit;
  }
};
export const FLY: Kind<Fly, number[]> = {
  name: 'Fly Away', how: 'Tap arrows with a clear way out',
  gen: (r, level = 'normal') => {              // laid down backwards: each new arrow can leave while the earlier ones are all still there, so the list is always one way to do it. At most two are free at the start, or tapping anything would work too often
    for (;;) {
      const arrows: Arrow[] = [], order = shuffle(r, Array.from({ length: 12 }, (_, i) => i));
      for (const at of order) { const ways = [0, 1, 2, 3].filter(way => !blocker(arrows, { at, way })); if (ways.length && arrows.length < { easy: 5, normal: 7, hard: 8 }[level]) arrows.unshift({ at, way: pick(r, ways) }); }
      if (arrows.filter(a => !blocker(arrows, a)).length <= 2) return { arrows };
    }
  },
  judge: (p, a) => {
    let left = p.arrows;
    for (const at of a) { const arrow = left.find(x => x.at === at); if (!arrow || blocker(left, arrow)) return 'no'; left = left.filter(x => x !== arrow); }
    return left.length ? 'part' : 'ok';
  },
};
export const WINGS: Kind<Wings, number[]> = {
  name: 'Butterfly', how: 'Make both wings match',
  gen: (r, level = 'normal') => {              // one spot is given, off the middle column, so it shows that the wing is turned over and not copied. A picture that looks the same both ways would hide that
    for (;;) {
      const rows = level === 'hard' ? 4 : 3, [given, ...spots] = shuffle(r, Array.from({ length: rows * 3 }, (_, i) => i)).slice(0, { easy: 4, normal: 5, hard: 6 }[level]), all = [given, ...spots];
      if (given % 3 !== 1 && all.some(i => !all.includes(i + 2 - i % 3 * 2))) return { rows, given, spots };
    }
  },
  judge: (p, a) => a.length < p.spots.length ? 'part' : a.length === p.spots.length && p.spots.every(i => a.includes(i)) ? 'ok' : 'no',   // only once they're all down, so tapping about tells you nothing
};
// A hex's `type` is its place in this list. Puzzle and answer always come from the same entry.
export const PUZZLES: Kind<any, any>[] = [ODD, SUM, ORDER, ECHO, PIPE, FLY, WINGS];
const ALL = PUZZLES.map((_, i) => i);
export const STANDARD: Setup = { players: 4, radius: RULES.radius, seconds: RULES.seconds, kinds: ALL, puzzles: 'normal', bots: NAMES.map(() => true), level: 'easy' };
/** Checks a setup from outside: a friend's message, or this browser's storage. */
export function setupOf(v: any): Setup | null {
  if (!v || !PLAYERS.includes(v.players) || !SIZES.includes(v.radius) || !TIMES.includes(v.seconds) || !LEVELS.includes(v.puzzles) || !Array.isArray(v.bots) || v.bots.length !== NAMES.length || v.bots.some((b: unknown) => typeof b !== 'boolean') || !LEVELS.includes(v.level) || !Array.isArray(v.kinds)) return null;
  const kinds = ALL.filter(k => v.kinds.includes(k));
  return kinds.length ? { players: v.players, radius: v.radius, seconds: v.seconds, kinds, puzzles: v.puzzles, bots: v.bots, level: v.level } : null;
}
const progress = (type: number, puzzle: any, a: Answer) => typeof a === 'number' ? 0 : Math.floor(5 * (type === 4 ? flow(puzzle, a).lit.length / puzzle.cells.length : a.length / (type === 1 ? 3 : (puzzle.want ?? puzzle.seq ?? puzzle.arrows ?? puzzle.spots).length)));   // in fifths

/* ---------- the match ---------- */
export interface Tile {
  key: string; q: number; r: number; type: number; near: Tile[];
  owner: number | null; base: boolean; diamond: boolean;
  since: number; shield: number;               // when it was taken, and when its shield ends
  live: boolean; bridge: boolean;              // joined to its owner's base; losing it would strand others
}
export interface Entry { start: number; end: number; extra?: boolean; doneAt?: number; solved?: number; done?: number }  // doneAt: when a bot will solve it. For people, solved: when they did, done: progress in fifths
export interface Contest {
  id: number; tile: Tile; type: number; puzzle: any; steal: boolean; owner: number | null; duel: boolean;
  start: number; limit: number; callEnd: number; who: Map<number, Entry>; answers?: number;
}
export interface Player {
  i: number; name: string; base: Tile; in: Contest | null;
  late: { id: number; type: number; puzzle: any; until: number; by: number } | null;   // lost the race, may still earn the bonus
  frozen: number; bonus: boolean; wake: number; slow: number; duels: [won: number, lost: number]; took: number;
  land: Set<Tile>; score: number;
}
export type GameEvent = { t: number } & (
  | { type: 'take' | 'held'; by: number; from: number | null; tile: Tile; cut: number; race: boolean; duel: boolean }
  | { type: 'attack'; by: number; on: number; tile: Tile }
  | { type: 'duel' | 'slow'; by: number; tile: Tile }
  | { type: 'bonus'; by: number; to?: number }                                // to: who was just ahead, if both had already solved it
  | { type: 'end' });
type NewEvent = GameEvent extends infer E ? E extends GameEvent ? Omit<E, 't'> : never : never;

// Which corners the players start in, as [q, r] in board sizes. Whoever is playing, every seat has the same surroundings: two face each other, three take every other corner, and four sit in two facing pairs.
const CORNERS: Record<number, number[][]> = { 2: [[-1, 1], [1, -1]], 3: [[-1, 1], [0, -1], [1, 0]], 4: [[-1, 1], [-1, 0], [1, -1], [1, 0]] };
// Six corners can't be shared fairly by five: the two beside the empty one scored 15% more. So five spread out round the edge, in places that differ by size. Over thousands of matches between bots, every seat scores the same to within half a point.
const FIVE: Record<number, number[][]> = { 2: [[-1, 2], [-2, 1], [0, -2], [2, -1], [1, 1]], 3: [[-2, 3], [-3, 1], [0, -3], [3, -2], [2, 1]], 4: [[-2, 4], [-4, 1], [0, -4], [4, -3], [2, 2]] };
const NEAR = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];

export class Game {
  t = 0; over = false; events: GameEvent[] = [];
  tiles = new Map<string, Tile>(); contests = new Map<string, Contest>(); players: Player[];
  humans: Set<number>;                         // the seats people play; bots play the rest
  radius: number; seconds: number;
  private puzzles: Level;
  private bots: boolean[];                     // a seat without a bot keeps its corner free until someone takes it, and stands still if they leave
  private rng: Rng; private ids = 0;
  private seed: number; private drawn = new Map<string, number>();   // how many puzzles each hex has given out
  private hold: number;                        // seconds a room waits for a slower connection; 0 when playing alone

  constructor({ seed = Date.now(), humans = [0], hold = 0, players = 4, radius, seconds, kinds, puzzles = 'normal', bots, level }: Partial<Setup> & { seed?: number; humans?: number[]; hold?: number } = {}) {
    this.seed = seed; this.rng = rngFrom(seed); this.humans = new Set(humans); this.hold = hold;
    this.radius = radius ?? RULES.radius; this.seconds = seconds ?? RULES.seconds; this.bots = bots ?? STANDARD.bots; this.puzzles = puzzles;
    const R = this.radius, types = kinds ?? ALL, slow = BOTS.slow[level ?? 'easy'] * BOTS.puzzles[puzzles];
    for (let r = -R; r <= R; r++) for (let q = -R; q <= R; q++) if (Math.abs(q + r) <= R)
      this.tiles.set(q + ',' + r, { key: q + ',' + r, q, r, type: -1, near: [], owner: null, base: false, diamond: !q && !r, since: 0, shield: 0, live: true, bridge: false });
    const used = ALL.map(() => 0);
    for (const x of this.tiles.values()) {     // no two neighbours share a puzzle (unless the host left too few), and all of them turn up about equally
      x.near = NEAR.map(([a, b]) => this.tiles.get((x.q + a) + ',' + (x.r + b))).filter(n => n !== undefined);
      const beside = types.map(k => x.near.filter(n => n.type === k).length), few = Math.min(...beside), ok = types.filter((_, i) => beside[i] === few), least = Math.min(...ok.map(k => used[k]));
      x.type = pick(this.rng, ok.filter(k => used[k] <= least + 1)); used[x.type]++;
    }
    this.players = (players === 5 ? FIVE[R] : CORNERS[players].map(([q, r]) => [q * R, r * R])).map(([q, r], i) => {
      const base = this.tiles.get(q + ',' + r)!; base.owner = this.bots[i] || this.humans.has(i) ? i : null; base.base = true;
      return { i, name: NAMES[i], base, in: null, late: null, frozen: 0, bonus: false, wake: 1 + this.rng() * 1.5, slow, duels: [0, 0], took: 0, land: new Set(), score: 0 };
    });
    this.remap();
  }

  private emit(e: NewEvent) { this.events.push({ ...e, t: this.t }); }
  private reach(i: number, without?: Tile) {   // land joined to player i's base
    const seen = new Set([this.players[i].base]);
    for (const x of seen) for (const n of x.near) if (n.owner === i && n !== without) seen.add(n);
    return seen;
  }
  remap() {                                    // ponytail: re-floods everything on each capture; fine for 61 hexes
    for (const p of this.players) {
      p.land = p.base.owner === p.i ? this.reach(p.i) : new Set();
      p.score = [...p.land].reduce((s, x) => s + (x.diamond ? RULES.diamond : 1), 0);
      for (const x of this.tiles.values()) if (x.owner === p.i) {
        x.live = p.land.has(x);
        x.bridge = x.live && !x.base && p.land.size - 1 - this.reach(p.i, x).size >= RULES.crack;
      }
    }
  }
  lock(x: Tile) { return RULES.lockMin + (RULES.lockMax - RULES.lockMin) * Math.min(1, (this.t - x.since) / RULES.loosen); }
  canPick(i: number, x: Tile) { return x.owner !== i && !x.base && x.shield <= this.t && x.near.some(n => this.players[i].land.has(n)); }

  pick(i: number, key: string) {
    const p = this.players[i], x = this.tiles.get(key);
    if (this.over || p.in || !x || !this.canPick(i, x)) return false;
    p.late = null; p.frozen = 0;
    let c = this.contests.get(key);
    if (!c) {
      const steal = x.owner !== null;
      let start = this.t;
      const n = this.drawn.get(key) ?? 0; this.drawn.set(key, n + 1);
      const puzzle = PUZZLES[x.type].gen(rngFrom(this.seed + Math.imul((x.q * 7 + x.r) * 64 + n, 0x9e3779b1)), this.puzzles);   // from the board and the hex alone, so everyone meets the same puzzles on the daily board however they play
      if (x.owner !== null && !this.players[x.owner].in?.duel) start += RULES.call + this.hold;   // an owner already duelling can't be called away
      c = { id: ++this.ids, tile: x, type: x.type, puzzle, steal, owner: x.owner, duel: false, start, limit: steal ? this.lock(x) : RULES.claim, callEnd: start, who: new Map() };
      this.contests.set(key, c);
      if (x.owner !== null) this.emit({ type: 'attack', by: i, on: x.owner, tile: x });
    }
    const e: Entry = { start: Math.max(this.t, c.start), end: 0 };
    e.end = e.start + (c.duel ? RULES.claim : c.limit);
    if (c.steal && !c.duel && p.bonus) { e.end += RULES.bonus; e.extra = true; p.bonus = false; }
    this.enter(c, i, e);
    if (c.owner !== null && !c.duel && c.callEnd > this.t && !this.humans.has(c.owner) && c.answers === undefined)
      c.answers = this.bots[c.owner!] && this.rng() < BOTS.defend ? this.t + 0.6 + this.rng() * 0.7 : Infinity;
    return true;
  }
  go(i: number, key: string) {                 // drop the current puzzle, unless it's a duel, and try this hex
    const { in: c } = this.players[i], x = this.tiles.get(key);
    if (this.over || !x || c?.tile === x || c?.duel || !this.canPick(i, x)) return false;
    this.leave(i);
    return this.pick(i, key);
  }
  seat(i: number, human: boolean) {            // a person sits down, or a bot takes over
    if (this.humans.has(i) === human) return;
    this.leave(i);
    const p = this.players[i]; p.late = null; p.frozen = 0; p.wake = this.t + 1;
    if (human) this.humans.add(i); else this.humans.delete(i);
    if (human && p.base.owner === null) { p.base.owner = i; this.remap(); }   // their corner was kept free
  }
  private enter(c: Contest, i: number, e: Entry) {
    if (!this.humans.has(i)) e.doneAt = e.start + this.botTime(this.players[i]);
    c.who.set(i, e); this.players[i].in = c;
  }
  private botTime(p: Player) {
    let s = 0;
    for (;;) {
      const g = Math.sqrt(-2 * Math.log(1 - this.rng())) * Math.cos(2 * Math.PI * this.rng());
      s += Math.max(1.5, BOTS.solve * p.slow * Math.exp(g * 0.3));
      if (this.rng() > BOTS.wrong) return s;
      s += RULES.freeze;
    }
  }
  calls(i: number) { return [...this.contests.values()].filter(c => c.steal && c.owner === i && !c.duel && this.t < c.callEnd); }
  defend(i: number, c: Contest) {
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
    this.emit({ type: 'duel', by: i, tile: c.tile });
    return true;
  }
  leave(i: number) {
    const p = this.players[i], c = p.in;
    if (!c) return;
    c.who.delete(i); p.in = null; p.wake = this.t + 1 + this.rng() * 1.5;
    if (![...c.who.keys()].some(j => j !== c.owner)) {                        // no attacker left: it's over
      for (const j of c.who.keys()) { this.players[j].in = null; this.players[j].wake = this.t + 1; }
      this.contests.delete(c.tile.key);
    }
  }
  answer(i: number, a: Answer, lag = 0): Verdict | 'wait' {                   // from a person, whose lag is taken off their time
    const p = this.players[i], c = p.in, e = c?.who.get(i), at = this.t - Math.min(lag, this.hold);
    if (this.over || at < p.frozen - this.hold) return 'wait';
    if (p.late && at <= p.late.until) {
      const v = PUZZLES[p.late.type].judge(p.late.puzzle, a);
      if (v === 'ok') this.earn(p);
      if (v === 'no') p.frozen = at + RULES.freeze;
      return v;
    }
    if (!c || !e || e.solved !== undefined || this.t < e.start || at > e.end) return 'wait';
    const v = PUZZLES[c.type].judge(c.puzzle, a);
    e.done = v === 'no' ? 0 : progress(c.type, c.puzzle, a);
    if (v === 'no') p.frozen = at + RULES.freeze;
    if (v === 'ok') { e.solved = Math.max(e.start, at); this.settle(c); }
    return v;
  }
  private earn(p: Player, to?: number) { p.bonus = true; p.late = null; this.emit({ type: 'bonus', by: p.i, to }); }
  private settle(c: Contest) {                 // has anyone won? An answer still on its way may turn out to be earlier
    const [first] = [...c.who].map(([i, e]) => ({ i, at: e.solved ?? e.doneAt ?? Infinity, end: e.end })).filter(d => d.at <= this.t && d.at <= d.end).sort((a, b) => a.at - b.at);
    if (!first || (this.t < first.at + this.hold && [...c.who].some(([i, e]) => i !== first.i && this.humans.has(i) && e.solved === undefined))) return false;
    this.win(c, first.i);
    return true;
  }
  private win(c: Contest, i: number) {
    const x = c.tile, from = x.owner;
    for (const [j, e] of c.who) {
      const p = this.players[j]; p.in = null; p.frozen = j === i ? 0 : p.frozen; p.wake = this.t + 1 + this.rng() * 1.5;
      if (c.duel) p.duels[j === i ? 0 : 1]++;
      if (j === i) continue;
      if (e.solved !== undefined) this.earn(p, i);
      else if (this.humans.has(j)) p.late = { id: c.id, type: c.type, puzzle: c.puzzle, until: this.t + RULES.late, by: i };
      else if (e.doneAt! <= this.t + RULES.late) p.bonus = true;
    }
    this.contests.delete(x.key);
    x.owner = i; x.since = this.t; x.shield = this.t + RULES.shield;
    let cut = 0;
    if (from !== i) {
      const before = from === null ? 0 : this.players[from].land.size;
      this.players[i].took++; this.remap();
      if (from !== null) cut = Math.max(0, before - 1 - this.players[from].land.size);
    }
    this.emit({ type: from === i ? 'held' : 'take', by: i, from, tile: x, cut, race: c.who.size > 1, duel: c.duel });
  }

  tick(dt: number) {
    if (this.over) return;
    this.t += dt;
    for (const c of [...this.contests.values()]) {
      if (c.owner !== null && c.answers !== undefined && c.answers <= this.t) { c.answers = Infinity; this.defend(c.owner, c); }
      if (this.settle(c)) continue;
      for (const [j, e] of [...c.who]) if (this.t > e.end + (this.humans.has(j) ? this.hold : 0) && this.players[j].in === c) { this.emit({ type: 'slow', by: j, tile: c.tile }); this.leave(j); }
    }
    for (const p of this.players) {
      if (p.late && this.t > p.late.until + this.hold) p.late = null;
      if (this.bots[p.i] && !this.humans.has(p.i) && !p.in && this.t >= p.wake) this.botMove(p);
    }
    if (this.t >= this.seconds) { this.t = this.seconds; this.over = true; this.contests.clear(); this.players.forEach(p => { p.in = p.late = null; }); this.emit({ type: 'end' }); }
  }
  private botMove(p: Player) {
    const can = [...this.tiles.values()].filter(x => this.canPick(p.i, x));
    const free = can.filter(x => x.owner === null), held = can.filter(x => x.owner !== null);
    p.wake = this.t + 0.5;
    if (!can.length) return;
    if (free.length && (!held.length || this.rng() < BOTS.neutralFirst)) { this.pick(p.i, pick(this.rng, free).key); return; }
    const top = Math.max(...this.players.map(o => o.score)), lead = held.filter(x => this.players[x.owner!].score === top);
    this.pick(p.i, pick(this.rng, lead.length && this.rng() < 0.5 ? lead : held).key);
  }
  get present() { return this.players.filter(p => p.base.owner === p.i); }     // everyone but the seats kept free
  ranking() { return this.present.sort((a, b) => b.score - a.score); }
}
