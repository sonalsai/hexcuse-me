// The optional tutorial: a small board with no clock, where Ruby only moves when the lesson needs it. It never counts as a match.
import { Game, RULES, type GameEvent, type Tile } from '../shared/rules.ts';

/** What to do at each step, and what to say while its puzzle is open. */
export const LESSONS = [
  { title: 'Take a hex', text: 'The star is your home. Tap a hex with a white edge.', tip: 'Solve it in time and the hex is yours.' },
  { title: 'Take one more', text: 'Your land grew. The picture on a hex shows which puzzle you get.', tip: `Wrong answers freeze you for ${RULES.freeze} seconds.` },
  { title: 'Steal from Ruby', text: 'Red land is Ruby\'s, but you can take it. Tap the red hex next to yours.', tip: 'Solve it and Ruby\'s hex is yours.' },
  { title: 'Defend your land', text: 'Ruby wants a hex back. Press the white Defend button, then solve the puzzle first.', tip: '' },
];
const TIME = 30, REST = 1.5;                   // seconds: to solve a puzzle here, instead of 10 or less, and before Ruby attacks

export class Guide {
  step = 0;
  game = new Game({ seed: 41, players: 2, radius: 2, seconds: Infinity, kinds: [0, 1, 2, 6], puzzles: 'easy', humans: [0, 1] });   // Ruby counts as a person, so no computer plays that seat. This board starts with three different, gentle puzzles
  private rest = REST; private beat = 0;

  get lesson(): typeof LESSONS[number] | undefined { return LESSONS[this.step]; }   // none: finished

  /** Before the game's own clock. Returns how far that clock may move. */
  tick(dt: number) {
    const g = this.game, [me, ruby] = g.players, mine = me.in?.who.get(0), theirs = ruby.in?.who.get(1);
    if (mine) mine.end = mine.start + TIME;
    if (theirs) { theirs.end = Infinity; theirs.done = ruby.in!.duel ? Math.max(0, Math.min(4, Math.floor((g.t - theirs.start) / 5))) : 0; }   // Ruby gets close, but never wins
    const calling = g.calls(0).length > 0;
    if (theirs && !(ruby.in!.duel ? me.in : calling)) g.leave(1);   // I ran out of time, or left: Ruby tries again
    if (this.step === 3 && !me.in && !ruby.in && (this.rest -= dt) <= 0) this.attack();
    return calling && !me.in ? 0 : dt;         // Defend waits until it's pressed
  }

  /** Something happened on the board. True if that finished the step. */
  hear(e: GameEvent) {
    const took = e.type === 'take' && e.by === 0;
    if (!(this.step < 2 ? took : this.step === 2 ? took && e.from === 1 : this.step === 3 && e.type === 'held' && e.by === 0)) return false;
    if (++this.step === 2) this.moveIn();
    return true;
  }

  /** The hex to point at, every now and then while there's one to tap. */
  hint(dt: number) {
    const g = this.game; if (this.step > 2 || g.players[0].in) { this.beat = 0; return; }
    if ((this.beat -= dt) > 0) return;
    this.beat = 1.4;
    const far = (x: Tile) => Math.abs(x.q) + Math.abs(x.r) + Math.abs(x.q + x.r);
    return [...g.tiles.values()].filter(x => g.canPick(0, x) && (this.step < 2 || x.owner === 1)).sort((a, b) => far(a) - far(b))[0];
  }

  private moveIn() {                           // Ruby's land grows the shortest way until it touches mine, wherever that is
    const g = this.game, [{ land }, { base }] = g.players, from = new Map<Tile, Tile | undefined>([[base, undefined]]);
    for (const [x] of from) {
      if (x !== base && x.near.some(n => land.has(n))) {
        for (let y: Tile | undefined = x; y && y !== base; y = from.get(y)) { y.owner = 1; y.since = -RULES.loosen; }
        return g.remap();
      }
      for (const n of x.near) if (n.owner === null && !from.has(n)) from.set(n, x);
    }
  }
  private attack() {                           // even the hex just taken: its shield would only make the lesson longer
    const g = this.game, x = [...g.tiles.values()].find(x => x.owner === 0 && !x.base && x.near.some(n => g.players[1].land.has(n)));
    if (x) { x.shield = 0; this.rest = REST; g.pick(1, x.key); }
  }
}
