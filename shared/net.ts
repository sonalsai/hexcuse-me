// What the browser and a match room say to each other: short JSON messages over one WebSocket.
import { setupOf, type Answer, type Contest, type Entry, type Game, type GameEvent, type Player, type Setup, type Tile } from './rules.ts';

export type ToRoom =
  | { type: 'join'; id: string; back?: boolean; name?: string; setup?: Setup }   // id: random and kept by the browser, so you get your own seat back. back: only if that seat is still there (quick play). setup: what I chose last time, used if I'm the first one here
  | { type: 'setup'; setup: Setup }            // only from the host, before a match
  | { type: 'start' }                          // only from the host
  | { type: 'pick'; tile: string }
  | { type: 'answer'; contest: number; answer: Answer }
  | { type: 'defend'; contest: number }
  | { type: 'leave' }                          // give up on this puzzle
  | { type: 'back' }                           // I'm still here (quick play)
  | { type: 'pong'; n: number };

export type Lobby = { seats: boolean[]; names: string[]; you: number; host: number; playing: boolean; setup?: Setup; wait?: number; daily?: Daily };   // seats: true where a person is playing. setup: only in a friends' room. wait: ms until a quick match starts by itself, and then nobody is host
export type Daily = { day: number; counts: boolean };   // counts: this is today's first try, so it's the one that is scored
type WireTile = [type: number, owner: number | null, since: number, shield: number];
type WireContest = Omit<Contest, 'tile' | 'who' | 'answers' | 'puzzle'> & { tile: string; who: [number, Entry][]; puzzle?: unknown };   // no puzzle unless you're on it
type WireEvent = GameEvent extends infer E ? E extends { tile: Tile } ? Omit<E, 'tile'> & { tile: string } : E : never;
export interface State {
  match: number;                               // a new number for each match
  t: number; over: boolean; tiles: WireTile[]; contests: WireContest[]; events: WireEvent[];
  players: Pick<Player, 'frozen' | 'bonus' | 'duels' | 'took'>[]; late: Player['late'];
}
export type FromRoom = ({ type: 'lobby' } & Lobby) | ({ type: 'state' } & State) | { type: 'ping'; n: number };

/** Why a room hangs up. Anything else is a lost connection, and the browser tries again. */
export const BYE = { asleep: 4000, moved: 4001, full: 4002, fast: 4003 };
export const DAY = 86_400_000, dayOf = (now: number) => Math.floor((now - Date.UTC(2026, 11, 22)) / DAY) + 1;   // the daily board changes at midnight UTC, at the same moment everywhere
export const PLAYER = /^[a-z0-9]{24}$/;
export const ROOM_CODE = /^[a-z2-9]{6}$/;
export const random = (n: number, letters: string) => [...crypto.getRandomValues(new Uint8Array(n))].map(b => letters[b % letters.length]).join('');
export const newCode = () => random(6, 'abcdefghjkmnpqrstuvwxyz23456789');   // no i, l, o, 0 or 1, which look alike

/* ---------- browser to room: trust nothing ---------- */
export const NAME = 12;                        // the longest name
/** A name as others will see it: letters and numbers from any language, and a few signs. Empty if nothing is left. */
export const nameOf = (v: unknown) => {
  const name = typeof v === 'string' ? [...v.slice(0, 100).normalize('NFC').replace(/[^\p{L}\p{M}\p{N} ._'-]/gu, '').replace(/ +/g, ' ').trim()].slice(0, NAME).join('').trim() : '';
  return /[\p{L}\p{N}]/u.test(name) ? name : '';
};
const whole = (v: unknown, max: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max;
export function parse(raw: unknown): ToRoom | null {
  if (typeof raw !== 'string' || raw.length > 300) return null;
  let m; try { m = JSON.parse(raw); } catch { return null; }
  switch (m?.type) {
    case 'join': return typeof m.id === 'string' && /^[\w-]{16,40}$/.test(m.id) ? { type: 'join', id: m.id, ...m.back === true && { back: true }, name: nameOf(m.name), setup: setupOf(m.setup) ?? undefined } : null;
    case 'setup': { const setup = setupOf(m.setup); return setup && { type: 'setup', setup }; }
    case 'pick': return typeof m.tile === 'string' ? { type: 'pick', tile: m.tile } : null;
    case 'answer': return whole(m.contest, 1e6) && (whole(m.answer, 11) || Array.isArray(m.answer) && m.answer.length <= 9 && m.answer.every((v: unknown) => whole(v, 11))) ? { type: 'answer', contest: m.contest, answer: m.answer } : null;
    case 'defend': return whole(m.contest, 1e6) ? { type: 'defend', contest: m.contest } : null;
    case 'start': case 'leave': case 'back': return { type: m.type };
    case 'pong': return Number.isFinite(m.n) ? { type: 'pong', n: m.n } : null;
    default: return null;
  }
}

/* ---------- room to browser: the whole board, as one seat may see it ---------- */
export const pack = (g: Game, seat: number, hold: number): Omit<State, 'match' | 't' | 'events'> => ({
  over: g.over, late: g.players[seat]?.late ?? null,
  tiles: [...g.tiles.values()].map(x => [x.type, x.owner, x.since, x.shield]),
  players: g.players.map(({ frozen, bonus, duels, took }) => ({ frozen, bonus, duels, took })),
  contests: [...g.contests.values()].map(({ tile, who, answers: _, puzzle, callEnd, ...c }) => ({ ...c, tile: tile.key, callEnd: callEnd - hold, who: [...who], ...who.has(seat) && { puzzle } })),
});
export const packEvents = (events: GameEvent[]) => events.map(e => 'tile' in e ? { ...e, tile: e.tile.key } : e) as WireEvent[];

/** Puts what the room sent into a Game, so the screens read it exactly as they read a match against bots. */
export function unpack(g: Game, s: State, seat: number): GameEvent[] {
  const tiles = [...g.tiles.values()];
  g.t = Math.max(g.t, s.t); g.over = s.over;   // the browser's clock runs behind the room's by its lag, so the later of the two is the closer one
  s.tiles.forEach(([type, owner, since, shield], i) => { Object.assign(tiles[i], { type, owner, since, shield }); });
  g.contests = new Map(s.contests.map(c => [c.tile, { ...c, puzzle: c.puzzle, tile: g.tiles.get(c.tile)!, who: new Map(c.who) }]));
  g.players.forEach((p, i) => { Object.assign(p, s.players[i], { late: i === seat ? s.late : null, in: [...g.contests.values()].find(c => c.who.has(i)) ?? null }); });
  g.remap();
  return s.events.map(e => 'tile' in e ? { ...e, tile: g.tiles.get(e.tile)! } : e) as GameEvent[];
}
