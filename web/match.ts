// One player's match, against bots or through a room: the clock, input, messages and sounds. No drawing and no React.
import { Game, LEVELS, PUZZLES, RULES, STANDARD, setupOf, type Answer, type Contest, type GameEvent, type Level, type Setup, type Tile } from '../shared/rules.ts';
import { nameOf, unpack, type Daily, type FromRoom } from '../shared/net.ts';
import { calm, read, save } from './browser.ts';
import { begin as beginTry, finish as finishTry, forgetTry, lastTry, today, type Try } from './daily.ts';
import { forget, past, remember, type Played } from './history.ts';
import { connect, midDaily, playDaily, quickPlay, type Link, type Online } from './online.ts';
import { beep, toggleSound } from './sound.ts';
import { Guide } from './tutorial.ts';

const demo = (room?: Match['online']) => new Game({ ...room?.setup, humans: [], bots: room?.setup?.bots.map((b, i) => b || room.seats[i]), level: 'normal' });   // the bots playing behind the menu, and behind a room, on the board and in the seats that will be used
const lastSetup = () => { try { return setupOf(JSON.parse(read('setup') ?? 'null')); } catch { return null; } };

export const PAGES = ['home', 'daily', 'practice', 'how', 'settings'] as const;
export type Page = typeof PAGES[number];

export class Match {
  game = demo();
  mode: 'menu' | 'practice' | 'lobby' | 'play' | 'end' = 'menu';
  seat = 0;                                    // which player I am
  online: { code: string; link: Link; seats: boolean[]; names: string[]; host: number; setup?: Setup; starts?: number; daily?: Daily } | null = null;   // the room I'm in, if any. No code: quick play. 'daily': the daily board
  guide: Guide | null = null;                  // the tutorial, while I'm in it
  page: Page = 'home';                         // which menu screen
  name = nameOf(read('name'));                 // mine. Empty until I've been asked
  past: Played[] = past();                     // finished matches, newest first
  try: Try | null = lastTry();                 // my last scored daily board
  standing: { players: number; beat: number } | null = null;   // how today's score compares
  record = false;                              // was the last match my best score?
  kind = 0;                                    // the puzzle being practised
  paused = false;
  level: Level = LEVELS.find(l => l === read('level')) ?? 'easy';
  solid = read('board') !== 'flat';            // 3D, or the drawn board
  creatures = read('creatures') !== 'off';
  last = ''; said = '';                        // the line on screen, and the line for screen readers
  times: number[][] = [];                      // my solve times, by puzzle
  ripple?: (x: Tile) => void;                  // set by the board
  view = '';                                   // changes whenever React has something new to show
  private began = 0; private after?: string;   // after: the room to join once I have a name, or the tutorial
  private net?: Online; private round = 0;     // the connection, and which of the room's matches this is
  private sent = 0; private ice = { id: 0, until: 0 };   // online I see my own verdict at once: the puzzle I solved, and the one I'm frozen on
  private views = new Set<() => void>(); private frames = new Set<(dt: number) => void>();

  subscribe = (f: () => void) => { this.views.add(f); return () => { this.views.delete(f); }; };
  onFrame(f: (dt: number) => void) { this.frames.add(f); return () => { this.frames.delete(f); }; }

  /* ---------- what the screens read ---------- */
  get me() { return this.game.players[this.seat]; }
  get seconds() { return Math.ceil(this.game.seconds - this.game.t); }
  get frozen() { const { t } = this.game, on = this.me.in ?? this.me.late; return t < this.me.frozen || (on?.id === this.ice.id && t < this.ice.until); }
  get waiting() { const e = this.me.in?.who.get(this.seat); return !!e && this.game.t < e.start; }
  get fresh() { return !this.past.length && read('learned') === null; }   // never finished a match or the tutorial, so it's worth offering
  get quick() { return this.online?.code === ''; }
  get daily() { return this.online?.code === 'daily'; }
  covered(i = this.seat) { return this.online?.setup?.bots[i] !== false; }   // does a computer play on if this player drops out?
  get alone() { const o = this.online; return !!o?.setup && o.seats.filter((here, i) => here || this.covered(i)).length < 2; }   // nobody to play against, so the match can't start
  get auto() { return this.quick || this.daily; }   // no host: it starts by itself, and it's over when it's over
  get away() { return this.mode === 'play' && this.auto && !this.online!.seats[this.seat]; }   // I stopped tapping, and a computer is playing for me
  get startsIn() { return Math.max(0, Math.ceil(((this.online?.starts ?? 0) - performance.now()) / 1000)); }
  get call(): Contest | undefined { return this.mode === 'play' && !this.paused && !this.away ? this.game.calls(this.seat)[0] : undefined; }
  get left() {                                 // how much of my countdown is left, from 1 to 0
    const { t } = this.game, { in: c, late } = this.me, e = c?.who.get(this.seat);
    return Math.max(0, e ? (t < e.start ? 1 : (e.end - t) / (e.end - e.start)) : late ? (late.until - t) / RULES.late : 0);
  }
  get rivals() {                               // the others on my hex, with progress in fifths
    return [...this.me.in?.who ?? []].filter(([i]) => i !== this.seat).map(([i, e]) => ({ i, done: e.done ?? (Math.max(0, Math.min(5, Math.floor((this.game.t - e.start) / (e.doneAt! - e.start) * 5))) || 0) }));
  }
  who(i: number) { return i === this.seat && (this.mode === 'play' || this.mode === 'end') ? 'You' : this.game.players[i].name; }
  result() {
    const rank = this.game.ranking(), top = rank.filter(p => p.score === rank[0].score).map(p => p.name), above = rank.filter(p => p.score > this.me.score).length, tie = rank.filter(p => p.score === this.me.score).length > 1;
    return { rank, won: !above, title: above ? `${new Intl.ListFormat('en-GB').format(top)} ${top[1] ? 'tie for first' : 'wins'}. You came ${['', 'second', 'third', 'fourth', 'fifth'][above]}.` : tie ? 'A tie for first place' : 'You win!' };
  }

  /* ---------- what the screens do ---------- */
  menu() { this.net?.close(); this.net = undefined; this.online = null; this.guide = null; this.seat = 0; this.page = 'home'; this.mode = 'menu'; this.paused = false; this.game = demo(); this.refresh(); }
  show(page: Page) { this.after = undefined; if (this.mode !== 'menu' && this.mode !== 'practice') this.menu(); this.page = page; if (page === 'daily') { if (midDaily()) return this.join('daily'); this.compare(); } if (page === 'practice') this.practice(this.kind); else { this.mode = 'menu'; this.refresh(); } }
  clear() { forget(); forgetTry(); this.past = []; this.try = null; this.refresh(true); }
  practice(kind: number) { this.mode = 'practice'; this.kind = kind; this.refresh(); }
  join(code: string) {                         // go into a friend's match room, or without a code, one with strangers
    if (!this.name) { this.after = code; return; }   // first things first
    this.menu(); this.mode = 'lobby'; this.round = 0; this.online = { code, link: 'joining', seats: [false, false, false, false], names: [], host: -1 };
    const hear = (m: FromRoom) => this.receive(m), changed = (link: Link) => { this.online!.link = link; if (link !== 'on') this.online!.host = -1; this.refresh(); };
    this.net = code === 'daily' ? playDaily(hear, changed) : code ? connect(code, hear, changed, 'room', false, () => ({ name: this.name, setup: lastSetup() ?? { ...STANDARD, level: this.level } })) : quickPlay(hear, changed, this.name);
    this.refresh();
  }
  learn() {                                    // the tutorial
    if (!this.name) { this.after = 'tutorial'; return; }
    this.menu(); this.guide = new Guide(); this.begin(this.guide.game); this.last = 'Learn by playing.'; this.teach();
  }
  back() { this.net?.send({ type: 'back' }); }
  start() { if (this.auto) this.join(this.online!.code); else if (this.net) this.net.send({ type: 'start' }); else this.begin(new Game({ level: this.level })); }
  setName(text: string) {                      // false: nothing in it can be used
    const name = nameOf(text), { after } = this; if (!name) return false;
    this.name = name; save('name', name); this.after = undefined;
    if (after === undefined) this.refresh(); else if (after === 'tutorial') this.learn(); else this.join(after);
    return true;
  }
  configure(part: Partial<Setup>) {            // the host changes the room's settings
    const o = this.online!; o.setup = { ...o.setup!, ...part }; save('setup', JSON.stringify(o.setup));
    this.net!.send({ type: 'setup', setup: o.setup }); this.game = demo(o); this.refresh();
  }
  setBot(i: number, on: boolean) {             // for an empty seat. The seats with people in them follow: once every computer is off, nobody who drops out gets one either
    const { seats, setup } = this.online!, bots = setup!.bots.map((b, k) => k === i ? on : b), some = seats.some((here, k) => !here && bots[k]);
    this.configure({ bots: bots.map((b, k) => seats[k] ? some : b) });
  }
  settle() { this.mode = 'lobby'; this.game = demo(this.online); this.refresh(); }   // from the results back to the room, to change its settings
  private compare() {                          // more people finish through the day, so ask each time
    const t = this.try; this.standing = null;
    if (t?.score != null && t.day === today()) fetch(`/daily/${t.day}/${t.score}`).then(r => r.json()).then(s => { this.standing = s; this.refresh(true); }).catch(() => { /* offline: the result shows without it */ });
  }
  private begin(g: Game) {
    this.game = g; this.mode = 'play'; this.paused = false; this.last = 'Pick a hex with a white edge.'; this.times = PUZZLES.map(() => []); this.sent = 0;
    beep(440, 660); this.refresh();
  }
  setLevel(l: Level) { this.level = l; save('level', l); this.refresh(); }
  setSolid(on: boolean) { this.solid = on; save('board', on ? '3d' : 'flat'); this.refresh(); }
  setCreatures(on: boolean) { this.creatures = on; save('creatures', on ? 'on' : 'off'); this.refresh(true); }
  sound() { toggleSound(); this.refresh(true); }
  setPause(on: boolean) {
    if (this.mode !== 'play' || this.paused === on || this.guide) return;   // nothing in the tutorial runs out while you're away
    if (!on && this.away) this.back();
    this.paused = on;                          // friends can't be paused, so online this only asks whether you want to go
    if (on && !this.net && this.me.in) { this.game.leave(this.seat); this.last = 'Pick a hex to carry on.'; }
    this.refresh();
  }
  act(key: string) {                           // a hex was pressed
    if (this.mode !== 'play' || this.paused) return;
    const g = this.game, c = g.contests.get(key), x = g.tiles.get(key);
    if (c && g.calls(this.seat).includes(c)) return this.defend(c);
    if (!this.net) { if (g.go(this.seat, key)) beep(380); }
    else if (x && this.me.in?.tile !== x && !this.me.in?.duel && g.canPick(this.seat, x)) { this.net.send({ type: 'pick', tile: key }); beep(380); }
    this.refresh();
  }
  defend(c = this.call) {
    if (!c) return;
    if (this.net) { this.net.send({ type: 'defend', contest: c.id }); beep(440, 550); } else if (this.game.defend(this.seat, c)) beep(440, 550);
    this.refresh();
  }
  leave() {
    if (this.mode !== 'play' || !this.me.in || this.away) return;
    if (this.net) this.net.send({ type: 'leave' }); else this.game.leave(this.seat);
    this.last = this.guide ? 'No problem. Try again.' : 'Pick another hex.'; this.refresh();
  }
  submit(id: number, a: Answer) {
    const { game: g, me } = this, on = me.in ?? me.late;
    if (this.paused || on?.id !== id) return 'wait';
    const v = this.net ? this.send(id, a) : g.answer(this.seat, a), took = g.t - this.began;
    if (v === 'ok') { this.times[on.type].push(took); this.last = `Got it in ${took.toFixed(1)}s.`; }
    if (v === 'no') beep(160);
    this.refresh();
    return v;
  }

  /* ---------- the room ---------- */
  private send(id: number, a: Answer) {        // both ends judge the answer: mine shows the verdict without a wait, and the room's decides who gets the hex
    const { in: c, late } = this.me, on = (c ?? late)!;
    if (this.online?.link !== 'on' || this.frozen || this.waiting || this.sent === id) return 'wait';
    this.net!.send({ type: 'answer', contest: id, answer: a });
    const v = PUZZLES[on.type].judge(on.puzzle, a);
    if (v === 'ok') this.sent = id;
    if (v === 'no') this.ice = { id, until: this.game.t + RULES.freeze };
    return v;
  }
  private receive(m: FromRoom) {
    if (m.type === 'lobby') {
      const { you, seats, names, host, playing, setup, wait, daily } = m, o = this.online!, look = () => JSON.stringify(o.setup && [o.setup, o.seats]), was = look(), ended = this.mode === 'play' && !playing;
      if (playing || host !== you || o.host !== you) o.setup = setup;   // while I'm the one choosing, mine is newer than what comes back
      else if (o.setup) o.setup = { ...o.setup, players: Math.max(o.setup.players, seats.filter(Boolean).length) };   // unless someone came in just as I left no room for them
      if (this.mode === 'end' && you !== this.seat) this.mode = 'lobby';   // my seat is gone and I got another, so these results no longer fit
      if (ended) this.mode = 'lobby';          // the match ended while I was away
      if (this.mode === 'play') this.callThem(names);
      if (this.mode === 'play') seats.forEach((here, i) => { if (i !== you && here !== o.seats[i]) this.said = this.last = this.game.players[i].name + (here ? ' joined.' : ` dropped out.${this.covered(i) ? ' A computer plays on.' : ''}`); });
      if (this.mode === 'lobby' && this.quick) { const n = seats.filter(Boolean).length; if (n !== o.seats.filter(Boolean).length) { this.said = n === 1 ? 'You are the first one here.' : `${n} of 4 players are here.`; if (n > 1) beep(440); } }
      if (daily?.counts) this.try = beginTry(daily.day);
      this.seat = you; Object.assign(o, { seats, names, host, daily, starts: wait === undefined ? undefined : performance.now() + wait });
      if (this.mode === 'lobby' && (ended || look() !== was)) this.game = demo(o);
    }
    if (m.type === 'state') {
      if (m.match !== this.round) { this.round = m.match; this.begin(new Game({ ...this.online!.setup, humans: [] })); this.callThem(this.online!.names); if (m.t > 2) this.last = `${this.covered() ? 'You took over from a computer.' : 'The match is on.'} Pick a hex with a white edge.`; }
      const events = unpack(this.game, m, this.seat), e = this.me.in?.who.get(this.seat); if (e) this.began = e.start;
      if (this.mode === 'play') { events.forEach(e => this.hear(e)); if (this.game.over) this.finish(); }
    }
    this.refresh();
  }

  private callThem(names: string[]) { this.game.players.forEach((p, i) => { p.name = names[i] ?? p.name; }); }

  /* ---------- the loop ---------- */
  step(dt: number) {
    if (this.net && this.mode === 'play') {    // the room plays the match; here only the clock runs on between its messages
      const g = this.game, { late } = this.me; g.t = Math.min(g.seconds, g.t + dt); if (late && g.t > late.until) this.me.late = null;
    } else if (!this.paused && !((this.mode === 'menu' || this.mode === 'lobby') && calm?.matches)) this.game.tick(this.guide?.tick(dt) ?? dt);
    const e = this.me.in?.who.get(this.seat); if (e) this.began = e.start;
    for (const e of this.game.events.splice(0)) if (this.mode === 'play') { this.hear(e); if (this.guide?.hear(e)) this.teach(); }
    const here = this.guide?.hint(dt); if (here) this.ripple?.(here);
    if (this.game.over && this.mode === 'play') this.finish();
    else if (this.game.over && this.mode !== 'end') this.game = demo(this.online);
    this.refresh();
    for (const f of this.frames) f(dt);
  }
  private teach() {                            // the next step, for screen readers too
    const { lesson } = this.guide!; if (!lesson) save('learned', 'yes');
    this.said = `${this.last} ${lesson ? `${lesson.title}. ${lesson.text}` : 'That was the last step.'}`; this.refresh();
  }
  private finish() {
    const { away } = this; this.mode = 'end'; const { title, won, rank } = this.result(), { score, took, duels } = this.me;
    const place = 1 + rank.filter(p => p.score > score).length;
    const s = this.online?.setup, custom = !!s && !(this.game.present.length === 4 && s.radius === STANDARD.radius && s.seconds === STANDARD.seconds && s.kinds.length === PUZZLES.length && s.puzzles === STANDARD.puzzles), usual = this.past.filter(p => !p.custom);
    this.record = !away && !custom && usual.length > 0 && score > Math.max(...usual.map(p => p.score));   // a bigger board or a longer match isn't a fair comparison
    if (!away) remember({ at: Date.now(), place, score, took, duels: [...duels], friends: !!this.net && !this.auto, ...this.quick && { quick: true }, ...this.daily && { daily: true }, ...custom && { custom }, level: this.level, times: this.times.map(t => s && s.puzzles !== STANDARD.puzzles ? [0, 0] : [t.length, t.reduce((s, x) => s + x, 0)]) });   // my average speeds are for the usual puzzles
    this.past = past(); if (this.auto) { this.net!.close(); this.net = undefined; }   // strangers don't play again together
    if (this.online?.daily?.counts && !away) { this.try = finishTry(this.try!, score, place, this.game); this.standing = null; setTimeout(() => this.compare(), 1000); }   // a moment for my own score to be counted
    this.said = title; beep(...(won ? [523, 659, 784] : [330, 262]));
  }
  private hear(e: GameEvent) {
    const { late } = this.me;
    if (e.type === 'take') {
      this.ripple?.(e.tile);
      if (e.by === this.seat) { beep(520, 780); if (e.cut) this.last += ` That cut off ${e.cut} more.`; if (e.duel) this.last = 'Duel won. ' + this.last; this.said = this.last; }
      else if (e.from === this.seat) { this.said = this.last = `${this.who(e.by)} took your hex` + (e.cut ? ` and cut off ${e.cut} more.` : '.'); beep(300, 200); }
      else if (late?.by === e.by && late.until === e.t + RULES.late) { this.last = `${this.who(e.by)} got there first.`; beep(260); }
    }
    if (e.type === 'held') {
      this.ripple?.(e.tile);
      if (e.by === this.seat) { this.said = this.last = 'Defended. ' + this.last; beep(520, 660, 880); }
      else if (late?.by === e.by) { this.last = `${this.who(e.by)} defended it.`; beep(260); }
    }
    if (e.type === 'attack' && e.on === this.seat && this.game.calls(this.seat).length) { beep(700, 700); this.said = `${this.who(e.by)} is after your ${PUZZLES[e.tile.type].name} hex. Press D to defend.`; }
    if (e.type === 'bonus' && e.by === this.seat) { this.last = e.to === undefined ? `Bonus: ${RULES.bonus} extra seconds on your next steal.` : `${this.who(e.to)} was just ahead. You get ${RULES.bonus} extra seconds on your next steal.`; beep(520, 620); }
    if (e.type === 'slow' && e.by === this.seat) { this.last = 'Out of time.'; beep(200); }
  }
  private refresh(force = false) {             // the countdown bars move every frame and use onFrame instead
    const { in: c, late } = this.me;
    const view = JSON.stringify([this.mode, this.page, this.name, this.solid, this.online, this.guide?.step, this.startsIn, this.seat, this.paused, this.kind, this.level, this.last, this.said, this.seconds, this.game.players.map(p => p.score), c?.id, c?.duel, this.waiting, this.rivals, late?.id, this.frozen, this.call?.id]) + (force ? performance.now() : '');
    if (view === this.view) return;
    this.view = view; for (const f of this.views) f();
  }
}
