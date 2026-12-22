// One match room: who sits where, and the only copy of the game that counts. It knows nothing about Cloudflare, so tests can run it anywhere.
import { Game, RULES, type Level } from '../shared/rules.ts';
import { BYE, pack, packEvents, parse, type FromRoom } from '../shared/net.ts';

export interface Wire { send(text: string): void; close(code: number, reason: string): void }
interface Seat { id: string; order: number; wire: Wire | null; lag: number; ping: number; asked: number; heard: number; count: number }   // times in ms. ping: the one still unanswered

const SECOND = 1000;
export const LIMITS = { join: 5 * SECOND, ping: 2 * SECOND, silent: 8 * SECOND, idle: 600 * SECOND, empty: 30 * SECOND, messages: 40 };

export class Room {
  game: Game | null = null;
  seats: (Seat | null)[] = [null, null, null, null];
  private guests = new Map<Wire, number>();    // connected, but hasn't said "join" yet
  private began = 0; private order = 0;
  private seen = ''; private sent = 0;         // the last state sent, and when
  private active: number; private counted: number; private peopled: number;
  private now: () => number;

  constructor(now: () => number) { this.now = now; this.active = this.counted = this.peopled = now(); }

  get playing() { return !!this.game && !this.game.over; }
  private get host() { return this.seats.reduce((h, s, i) => s?.wire && (h < 0 || s.order < this.seats[h]!.order) ? i : h, -1); }   // whoever has been here longest

  /* ---------- coming and going ---------- */
  open(wire: Wire) { this.guests.set(wire, this.now()); }

  private join(wire: Wire, id: string) {
    const now = this.now(), { seats } = this;
    this.guests.delete(wire);
    let i = seats.findIndex(s => s?.id === id);                 // your own seat, or an empty one, or one whose owner dropped out
    if (i < 0) i = seats.indexOf(null);
    if (i < 0) i = seats.findIndex(s => !s!.wire);
    if (i < 0) return wire.close(BYE.full, 'full');
    const old = seats[i], mine = old?.id === id ? old : null;
    mine?.wire?.close(BYE.moved, 'moved');
    seats[i] = { id, order: mine?.order ?? ++this.order, wire, lag: 0, ping: 0, asked: 0, heard: now, count: 0 };
    this.active = now;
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

  private seatOf(wire: Wire) { return this.seats.findIndex(s => s?.wire === wire); }

  /* ---------- messages ---------- */
  message(wire: Wire, raw: unknown) {
    const m = parse(raw); if (!m) return;
    if (m.type === 'join') { if (this.guests.has(wire)) this.join(wire, m.id); return; }
    const i = this.seatOf(wire), s = this.seats[i], now = this.now();
    if (!s || ++s.count > LIMITS.messages) return;
    s.heard = now;
    if (m.type === 'pong') { if (m.n === s.ping) { const rtt = now - s.ping; s.lag = s.lag ? s.lag * 0.7 + rtt * 0.3 : rtt; s.ping = 0; } return; }
    this.active = now;
    if (m.type === 'start') { if (i === this.host && !this.playing) this.start(m.level); return; }
    if (!this.playing) return;
    this.advance();
    const g = this.game!, p = g.players[i];
    if (m.type === 'pick') g.go(i, m.tile);
    if (m.type === 'leave') g.leave(i);
    if (m.type === 'defend') { const c = g.calls(i).find(c => c.id === m.contest); if (c) g.defend(i, c); }
    if (m.type === 'answer') {
      const on = p.late ?? p.in;
      if (on?.id === m.contest && Array.isArray(m.answer) === on.type > 0 && (on.type !== 4 || (m.answer as number[]).length === 5)) g.answer(i, m.answer, s.lag / SECOND);
    }
    this.state();
  }

  private start(level: Level) {
    this.game = new Game({ seed: crypto.getRandomValues(new Uint32Array(1))[0], level, humans: this.seats.flatMap((s, i) => s?.wire ? [i] : []), hold: RULES.lag });
    this.began = this.now();
    this.state(true);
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
    if (this.playing) { this.advance(); this.state(); this.active = now; }
    else if (now - this.active > LIMITS.idle) for (const s of seats) if (s?.wire) { const { wire } = s; this.drop(wire); wire.close(BYE.asleep, 'asleep'); }
    if (seats.some(s => s?.wire) || this.guests.size) this.peopled = now;
    else if (!this.playing || now - this.peopled > LIMITS.empty) { this.game = null; this.seats = [null, null, null, null]; return false; }
    return true;
  }
  private advance() { const g = this.game!; g.tick(Math.max(0, (this.now() - this.began) / SECOND - g.t)); }

  /* ---------- telling everyone ---------- */
  private tell(s: Seat, m: FromRoom) { try { s.wire?.send(JSON.stringify(m)); } catch { /* it's closing, and drop() follows */ } }
  private lobby() {
    const seats = this.seats.map(s => !!s?.wire), { host, playing } = this;
    this.seats.forEach((s, you) => { if (s) this.tell(s, { type: 'lobby', seats, you, host, playing }); });
  }
  private state(force = false) {               // when something changed, and once a second to keep the clocks together
    const g = this.game!, seen = JSON.stringify(pack(g, -1, RULES.lag)), now = this.now();
    if (!force && seen === this.seen && !g.events.length && now - this.sent < SECOND) return;
    this.seen = seen; this.sent = now;
    const events = packEvents(g.events.splice(0));
    this.seats.forEach((s, i) => { if (s?.wire) this.tell(s, { type: 'state', match: this.began, t: g.t, events, ...pack(g, i, RULES.lag) }); });
    if (g.over) { this.active = now; this.seats = this.seats.map(s => s?.wire ? s : null); this.lobby(); }
  }
}
