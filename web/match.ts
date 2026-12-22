// One player's match: the clock, input, messages and sounds. No drawing and no React.
import { Game, LEVELS, PUZZLES, RULES, type Answer, type Contest, type GameEvent, type Level, type Tile } from '../shared/rules.ts';
import { calm, read, save } from './browser.ts';
import { beep, toggleSound } from './sound.ts';

export const ME = 0;
const demo = () => new Game({ humans: [], level: 'normal' });   // the bots playing behind the menu

export class Match {
  game = demo();
  mode: 'menu' | 'practice' | 'play' | 'end' = 'menu';
  kind = 0;                                    // the puzzle being practised
  paused = false;
  level: Level = LEVELS.find(l => l === read('level')) ?? 'easy';
  last = ''; said = '';                        // the line on screen, and the line for screen readers
  times: number[][] = [];                      // my solve times, by puzzle
  ripple?: (x: Tile) => void;                  // set by the board
  view = '';                                   // changes whenever React has something new to show
  private began = 0;
  private views = new Set<() => void>(); private frames = new Set<(dt: number) => void>();

  subscribe = (f: () => void) => { this.views.add(f); return () => { this.views.delete(f); }; };
  onFrame(f: (dt: number) => void) { this.frames.add(f); return () => { this.frames.delete(f); }; }

  /* ---------- what the screens read ---------- */
  get me() { return this.game.players[ME]; }
  get seconds() { return Math.ceil(RULES.seconds - this.game.t); }
  get frozen() { return this.game.t < this.me.frozen; }
  get waiting() { const e = this.me.in?.who.get(ME); return !!e && this.game.t < e.start; }
  get call(): Contest | undefined { return this.mode === 'play' && !this.paused ? this.game.calls(ME)[0] : undefined; }
  get left() {                                 // how much of my countdown is left, from 1 to 0
    const { t } = this.game, { in: c, late } = this.me, e = c?.who.get(ME);
    return Math.max(0, e ? (t < e.start ? 1 : (e.end - t) / (e.end - e.start)) : late ? (late.until - t) / RULES.late : 0);
  }
  get rivals() {                               // the others on my hex, with progress in fifths
    return [...this.me.in?.who ?? []].filter(([i]) => i !== ME).map(([i, e]) => ({ i, done: Math.max(0, Math.min(5, Math.floor((this.game.t - e.start) / (e.doneAt! - e.start) * 5))) || 0 }));
  }
  who(i: number) { return i === ME && (this.mode === 'play' || this.mode === 'end') ? 'You' : this.game.players[i].name; }
  result() {
    const rank = this.game.ranking(), above = rank.filter(p => p.score > this.me.score).length, tie = rank.filter(p => p.score === this.me.score).length > 1;
    return { rank, won: !above, title: above ? `${rank[0].name} wins. You came ${['', 'second', 'third', 'fourth'][above]}.` : tie ? 'A tie for first place' : 'You win!' };
  }

  /* ---------- what the screens do ---------- */
  menu() { this.mode = 'menu'; this.paused = false; this.game = demo(); this.refresh(); }
  practice(kind: number) { this.mode = 'practice'; this.kind = kind; this.refresh(); }
  start() {
    this.mode = 'play'; this.paused = false; this.last = 'Pick a hex with a white edge.'; this.times = PUZZLES.map(() => []);
    this.game = new Game({ level: this.level }); beep(440, 660); this.refresh();
  }
  setLevel(l: Level) { this.level = l; save('level', l); this.refresh(); }
  sound() { toggleSound(); this.refresh(true); }
  setPause(on: boolean) {
    if (this.mode !== 'play' || this.paused === on) return;
    this.paused = on;
    if (on && this.me.in) { this.game.leave(ME); this.last = 'Pick a hex to carry on.'; }
    this.refresh();
  }
  act(key: string) {                           // a hex was pressed
    if (this.mode !== 'play' || this.paused) return;
    const g = this.game, c = g.contests.get(key), x = g.tiles.get(key);
    if (c && g.calls(ME).includes(c)) return this.defend(c);
    if (!x || this.me.in?.tile === x || this.me.in?.duel || !g.canPick(ME, x)) return;
    g.leave(ME); if (g.pick(ME, key)) beep(380);
    this.refresh();
  }
  defend(c = this.call) { if (c && this.game.defend(ME, c)) beep(440, 550); this.refresh(); }
  leave() { if (this.mode === 'play' && this.me.in) { this.game.leave(ME); this.last = 'Pick another hex.'; this.refresh(); } }
  submit(id: number, a: Answer) {
    const { game: g, me } = this, on = me.in ?? me.late;
    if (this.paused || on?.id !== id) return 'wait';
    const v = g.answer(ME, a), took = g.t - this.began;
    if (v === 'ok') { this.times[on.type].push(took); this.last = `Got it in ${took.toFixed(1)}s.`; }
    if (v === 'no') beep(160);
    this.refresh();
    return v;
  }

  /* ---------- the loop ---------- */
  step(dt: number) {
    if (!this.paused && !(this.mode === 'menu' && calm?.matches)) this.game.tick(dt);
    const e = this.me.in?.who.get(ME); if (e) this.began = e.start;
    for (const e of this.game.events.splice(0)) if (this.mode === 'play') this.hear(e);
    if (this.game.over && this.mode === 'play') this.finish();
    else if (this.game.over && this.mode !== 'end') this.game = demo();
    this.refresh();
    for (const f of this.frames) f(dt);
  }
  private finish() {
    this.mode = 'end'; const { title, won } = this.result();
    this.said = title; beep(...(won ? [523, 659, 784] : [330, 262]));
  }
  private hear(e: GameEvent) {
    const { late } = this.me;
    if (e.type === 'take') {
      this.ripple?.(e.tile);
      if (e.by === ME) { beep(520, 780); if (e.cut) this.last += ` That cut off ${e.cut} more.`; if (e.duel) this.last = 'Duel won. ' + this.last; this.said = this.last; }
      else if (e.from === ME) { this.said = this.last = `${this.who(e.by)} took your hex` + (e.cut ? ` and cut off ${e.cut} more.` : '.'); beep(300, 200); }
      else if (late?.by === e.by && late.until === e.t + RULES.late) { this.last = `${this.who(e.by)} got there first.`; beep(260); }
    }
    if (e.type === 'held') {
      this.ripple?.(e.tile);
      if (e.by === ME) { this.said = this.last = 'Defended. ' + this.last; beep(520, 660, 880); }
      else if (late?.by === e.by) { this.last = `${this.who(e.by)} defended it.`; beep(260); }
    }
    if (e.type === 'attack' && e.on === ME && this.game.calls(ME).length) { beep(700, 700); this.said = `${this.who(e.by)} is after your ${PUZZLES[e.tile.type].name} hex. Press D to defend.`; }
    if (e.type === 'bonus' && e.by === ME) { this.last = `Bonus: ${RULES.bonus} extra seconds on your next steal.`; beep(520, 620); }
    if (e.type === 'slow' && e.by === ME) { this.last = 'Out of time.'; beep(200); }
  }
  private refresh(force = false) {             // the countdown bars move every frame and use onFrame instead
    const { in: c, late } = this.me;
    const view = JSON.stringify([this.mode, this.paused, this.kind, this.level, this.last, this.said, this.seconds, this.game.players.map(p => p.score), c?.id, c?.duel, this.waiting, this.rivals, late?.id, this.frozen, this.call?.id]) + (force ? performance.now() : '');
    if (view === this.view) return;
    this.view = view; for (const f of this.views) f();
  }
}
