// One match room: who sits where, and the only copy of the game that counts. It knows nothing about Cloudflare, so tests can run it anywhere.
import { Game, NAMES, RULES, STANDARD, type Setup } from '../shared/rules.ts';
import { BYE, pack, packEvents, parse, type Daily, type FromRoom, type ToRoom } from '../shared/net.ts';

export interface Wire { send(text: string): void; close(code: number, reason: string): void }
interface Seat { id: string; name: string; order: number; wire: Wire | null; lag: number; ping: number; asked: number; heard: number; count: number; acted: number; away: boolean; solves: number[] }   // times in ms. ping: the one still unanswered

const SECOND = 1000;
export const LIMITS = { join: 5 * SECOND, ping: 2 * SECOND, silent: 8 * SECOND, idle: 600 * SECOND, empty: 30 * SECOND, messages: 40,
  gather: 12 * SECOND, late: 45, away: 30 * SECOND, human: 1 };   // quick play. gather: how long to wait for people. late: seconds into a match when newcomers stop. away: no taps for this long. human: solving 5 in a row faster than this on average, in seconds, isn't

export class Room {
  game: Game | null = null;
  quick = false;                               // quick play: strangers, no host, starts by itself
  daily?: { next(): Daily & { seed: number }; done(day: number, score: number): void };   // the daily board: a quick room for one person. It runs to the end even with nobody there, so a phone call doesn't cost you the day. next: which match to play. done: how the scored try went
  private today?: Daily;
  setup = STANDARD;                            // a friends' room: what the host chose
  seats: (Seat | null)[] = [null, null, null, null];   // as many as there are players
  private guests = new Map<Wire, number>();    // connected, but hasn't said "join" yet
  private began = 0; private order = 0; private opens = 0;   // opens: when a quick match starts
  private seen = ''; private sent = 0;         // the last state sent, and when
  private active: number; private counted: number; private peopled: number;
  private now: () => number;

  constructor(now: () => number) { this.now = now; this.active = this.counted = this.peopled = now(); }

  get playing() { return !!this.game && !this.game.over; }
  /** May the matchmaker send someone here? */
  get free() { return this.seats.filter(s => !s).length > this.guests.size && (!this.game || this.playing && this.game.t < LIMITS.late); }
  private get host() { return this.quick ? -1 : this.seats.reduce((h, s, i) => s?.wire && (h < 0 || s.order < this.seats[h]!.order) ? i : h, -1); }   // whoever has been here longest

  /* ---------- coming and going ---------- */
  open(wire: Wire) { this.guests.set(wire, this.now()); }

  private join(wire: Wire, { id, back, name, setup }: ToRoom & { type: 'join' }) {
    const now = this.now(), first = !this.playing && !this.seats.some(s => s?.wire);
    this.guests.delete(wire);
    if (setup && first && !this.quick) this.choose(setup);
    const { seats } = this;
    if (this.daily) { id = 'me'; if (!this.playing && !back) { this.game = null; this.today = undefined; } }   // the address already says who it is
    let i = seats.findIndex(s => s?.id === id);                 // your own seat, or an empty one, or one whose owner dropped out
    if (i < 0 && (back || this.daily && this.playing)) return wire.close(BYE.asleep, 'gone');
    if (i < 0 && !(this.quick && this.game && !this.playing)) { if (!first) i = seats.findIndex((s, i) => !s && !this.setup.bots[i]); if (i < 0) i = seats.indexOf(null); }   // a seat kept free for a friend, before one a computer would play
    if (i < 0 && !this.quick) i = seats.findIndex(s => !s!.wire);
    if (i < 0) return wire.close(BYE.full, 'full');
    if (this.quick && !seats.some(s => s?.wire)) this.opens = now + (this.daily ? 0 : LIMITS.gather);
    const old = seats[i], mine = old?.id === id ? old : null;
    mine?.wire?.close(BYE.moved, 'moved');
    seats[i] = { id, name: name || mine?.name || '', order: mine?.order ?? ++this.order, wire, lag: 0, ping: 0, asked: 0, heard: now, count: 0, acted: now, away: false, solves: mine?.solves ?? [] };
    this.active = now;
    if (seats.every(s => s?.wire)) this.opens = Math.min(this.opens, now + 1.5 * SECOND);   // all here: just long enough to see it
    if (this.playing) { this.advance(); this.game!.seat(i, true); }
    this.lobby();
    if (this.playing) this.state(true);
  }

  drop(wire: Wire) {
    this.guests.delete(wire);
    const i = this.seatOf(wire); if (i < 0) return;
    if (this.playing) { this.advance(); this.seats[i]!.wire = null; this.game!.seat(i, false); this.state(); }   // a bot plays on, and the seat stays theirs
    else this.seats[i] = null;
    this.lobby();
  }

  private choose(setup: Setup) {               // never fewer seats than people. Anyone whose seat goes moves to a free one
    const people = this.seats.filter(s => s?.wire), players = Math.max(setup.players, people.length), seats = Array.from({ length: players }, (_, i) => this.seats[i] ?? null);
    for (const s of this.seats.slice(players)) if (s?.wire) seats[seats.indexOf(null)] = s;
    this.seats = seats; this.setup = { ...setup, players };
  }

  private seatOf(wire: Wire) { return this.seats.findIndex(s => s?.wire === wire); }

  /* ---------- messages ---------- */
  message(wire: Wire, raw: unknown) {
    const m = parse(raw); if (!m) return;
    if (m.type === 'join') { if (this.guests.has(wire)) this.join(wire, m); return; }
    const i = this.seatOf(wire), s = this.seats[i], now = this.now();
    if (!s || ++s.count > LIMITS.messages) return;
    s.heard = now;
    if (m.type === 'pong') { if (m.n === s.ping) { const rtt = now - s.ping; s.lag = s.lag ? s.lag * 0.7 + rtt * 0.3 : rtt; s.ping = 0; } return; }
    this.active = s.acted = now;
    if (s.away) { s.away = false; if (this.playing) { this.advance(); this.game!.seat(i, true); } this.lobby(); }
    if (m.type === 'setup') { if (i === this.host && !this.playing) { this.choose(m.setup); this.lobby(); } return; }
    if (m.type === 'start') { if (i === this.host && !this.playing && this.seats.filter((s, i) => s?.wire || this.setup.bots[i]).length > 1) this.start(this.setup); return; }
    if (!this.playing) return;
    this.advance();
    const g = this.game!, p = g.players[i];
    if (m.type === 'pick') g.go(i, m.tile);
    if (m.type === 'leave') g.leave(i);
    if (m.type === 'defend') { const c = g.calls(i).find(c => c.id === m.contest); if (c) g.defend(i, c); }
    if (m.type === 'answer') {
      const on = p.late ?? p.in;
      if (on?.id === m.contest && Array.isArray(m.answer) === on.type > 0 && (on.type !== 4 || (m.answer as number[]).length === on.puzzle.cells.length)) {
        const e = p.late ? undefined : p.in?.who.get(i);
        if (g.answer(i, m.answer, s.lag / SECOND) === 'ok' && e && this.quick) s.solves = [...s.solves.slice(-4), g.t - e.start];
        if (s.solves.length === 5 && s.solves.reduce((a, b) => a + b) < 5 * LIMITS.human) { s.id = ''; this.drop(wire); wire.close(BYE.fast, 'too fast'); return; }   // a program is playing. Lag only makes people look slower, so it can't get anyone removed
      }
    }
    this.state();
  }

  private start(setup: Partial<Setup>) {
    const next = this.daily?.next(); this.today = next && { day: next.day, counts: next.counts };
    this.game = new Game({ seed: next?.seed ?? crypto.getRandomValues(new Uint32Array(1))[0], ...setup, humans: this.seats.flatMap((s, i) => s?.wire ? [i] : []), hold: RULES.lag });
    this.began = this.now(); for (const s of this.seats) if (s) s.acted = this.began;
    this.lobby(); this.state(true);
  }

  /* ---------- the clock ---------- */
  /** Call this often. False means nobody is here and the room can stop. */
  tick() {
    const now = this.now(), { seats } = this;
    for (const [w, at] of this.guests) if (now - at > LIMITS.join) { this.guests.delete(w); w.close(BYE.asleep, 'never joined'); }
    const reset = now - this.counted >= SECOND; if (reset) this.counted = now;
    for (const s of seats) if (s?.wire) {
      if (reset) s.count = 0;
      if (now - s.heard > LIMITS.silent) { const { wire } = s; this.drop(wire); wire.close(1001, 'silent'); }   // phones often vanish without saying goodbye
      else if (!s.ping && now - s.asked >= LIMITS.ping) { s.ping = s.asked = now; this.tell(s, { type: 'ping', n: now }); }
    }
    if (this.quick && !this.game && now >= this.opens && seats.some(s => s?.wire)) this.start({ level: 'normal' });
    if (this.quick && this.playing) seats.forEach((s, i) => { if (s?.wire && !s.away && now - s.acted > LIMITS.away) { s.away = true; this.advance(); this.game!.seat(i, false); this.lobby(); } });   // a computer plays until they're back
    if (this.playing) { this.advance(); this.state(); this.active = now; }
    else if (now - this.active > LIMITS.idle) for (const s of seats) if (s?.wire) { const { wire } = s; this.drop(wire); wire.close(BYE.asleep, 'asleep'); }
    if (seats.some(s => s?.wire) || this.guests.size) this.peopled = now;
    else if (!this.playing || now - this.peopled > (this.daily ? RULES.seconds * SECOND : LIMITS.empty)) { this.game = null; this.setup = STANDARD; this.seats = [null, null, null, null]; return false; }
    return true;
  }
  private advance() { const g = this.game!; g.tick(Math.max(0, (this.now() - this.began) / SECOND - g.t)); }

  /* ---------- telling everyone ---------- */
  private tell(s: Seat, m: FromRoom) { try { s.wire?.send(JSON.stringify(m)); } catch { /* it's closing, and drop() follows */ } }
  private lobby() {
    const seats = this.seats.map(s => !!s?.wire && !s.away), names = this.seats.map((s, i) => s?.name || NAMES[i]), setup = this.quick ? undefined : this.setup, { host, playing } = this, wait = this.quick && !this.game ? Math.max(0, this.opens - this.now()) : undefined;
    this.seats.forEach((s, you) => { if (s) this.tell(s, { type: 'lobby', seats, names, you, host, playing, setup, wait, daily: this.today }); });
  }
  private state(force = false) {               // when something changed, and once a second to keep the clocks together
    const g = this.game!, seen = JSON.stringify(pack(g, -1, RULES.lag)), now = this.now();
    if (!force && seen === this.seen && !g.events.length && now - this.sent < SECOND) return;
    this.seen = seen; this.sent = now;
    const events = packEvents(g.events.splice(0));
    this.seats.forEach((s, i) => { if (s?.wire) this.tell(s, { type: 'state', match: this.began, t: g.t, events, ...pack(g, i, RULES.lag) }); });
    if (g.over && this.today?.counts && this.seats[0]?.wire && !this.seats[0].away) this.daily!.done(this.today.day, g.players[0].score);   // not if a computer finished it for them
    if (g.over) { this.active = now; this.seats = this.seats.map(s => s?.wire ? s : null); this.lobby(); }
  }
}
