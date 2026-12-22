// Little pixel creatures that wander about the screen. They leave whenever there's a puzzle to solve, and run from the mouse.
import { calm } from './browser.ts';
import type { Match } from './match.ts';

// X body, L shine, S shade, W and O eyes. Two frames each: standing and mid-step.
export const SPRITES: [colour: string, shade: string, frames: string[]][] = [
  ['#ffcf33', '#c08a10', [`
............
....XXXX....
..XXXXXXXX..
.XXLXXXXXXX.
.XXXXXXXXXX.
XXXWOXXWOXXX
XXXWOXXWOXXX
XXXXXXXXXXXX
SXXXXXXXXXXS
.SSSSSSSSSS.`, `
....XXXX....
...XXXXXX...
..XXLXXXXX..
..XXXXXXXX..
.XXWOXXWOXX.
.XXWOXXWOXX.
.XXXXXXXXXX.
.XXXXXXXXXX.
.SXXXXXXXXS.
..SSSSSSSS..`]],
  ['#f0443e', '#a3202a', [`
XX........XX
X.X.W..W.X.X
XXX.O..O.XXX
.X..X..X..X.
.XXXXXXXXXX.
..XXXXXXXX..
.XXLXXXXXXX.
..SXXXXXXS..
.S.S.SS.S.S.
S..S....S..S`, `
............
XX..W..W..XX
X.X.O..O.X.X
XXX.X..X.XXX
.XXXXXXXXXX.
..XXXXXXXX..
.XXLXXXXXXX.
..SXXXXXXS..
..S.S..S.S..
.S..S..S..S.`]],
  ['#5b9dff', '#2a66c9', [`
...XXXXXX...
..XXXXXXXX..
.XXLXXXXXXX.
.XXWOXXWOXX.
.XXWOXXWOXX.
.XXXXXXXXXX.
.XXXXOOXXXX.
.XXXXXXXXXX.
.XXSXXSXXSX.
.X..XX..XX..`, `
...XXXXXX...
..XXXXXXXX..
.XXLXXXXXXX.
.XXWOXXWOXX.
.XXWOXXWOXX.
.XXXXXXXXXX.
.XXXXOOXXXX.
.XXXXXXXXXX.
.XSXXSXXSXX.
..XX..XX..X.`]],
  ['#35c79a', '#1b8061', [`
....SS.SS...
.....SSS....
......S.....
...XXXXXX...
..XLXXXXXX..
..XWOXXWOX..
..XWOXXWOX..
..XXXXXXXX..
..SXXXXXXS..
...SS..SS...`, `
...SS.SS....
....SSS.....
......S.....
...XXXXXX...
..XLXXXXXX..
..XWOXXWOX..
..XWOXXWOX..
..XXXXXXXX..
..SXXXXXXS..
..SS....SS..`]],
  ['#c39bea', '#7d5a97', [`
.....XX.....
...XXXXXX...
.XXXXXXXXXX.
.XXLXXXXXXX.
.XXWOXXWOXX.
.XXWOXXWOXX.
.SXXXXXXXXS.
...SXXXXS...
...S....S...
..SS....SS..`, `
.....XX.....
...XXXXXX...
.XXXXXXXXXX.
.XXLXXXXXXX.
.XXWOXXWOXX.
.XXWOXXWOXX.
.SXXXXXXXXS.
...SXXXXS...
....S..S....
...SS..SS...`]],
];

// What each one shouts when it's chased, in the order above. Keep them short: they're read on the run.
export const LINES = [
  ['Hexcuse me?!', "Stop poking, I'm jelly!", "I'm slow! Be nice!", 'Boing! Boing! Help!', "Ew, you're touching goo!"],
  ['Back off, I pinch!', "You're making me crabby!", "I'm not on the menu!", 'Not the butter! NOT THE BUTTER!', 'Sideways! Sideways!'],
  ["BOO! ...why aren't you scared?", "You can't click a ghost!", "I'm the one who haunts here!", "I'm ghosting you. Literally.", "Relax, I'm already dead!"],
  ['Leaf me alone!', "I'm not a salad!", 'Go touch OTHER grass!', "I'm just a baby tree!", 'Help! A lawnmower!'],
  ["I'm a fun guy, not a fast guy!", "There's not mushroom here!", 'My legs are 2 pixels long!', 'Not on a pizza! Please!', 'Personal SPORE-ace!'],
];
export const ANYONE = ['Quick play is THAT way!', 'Go claim a hex, not me!', 'I pay rent here!', 'Is that thing sharp?!', 'Pick on someone your own pixels!'];
export const SAFE = ['Phew.', 'Too slow!', 'And stay out!', "I'm telling the dev.", 'I need a nap.'];

/** Both frames side by side, each 14 by 12 with a dark outline so they show up on any colour. */
function sheet([colour, shade, frames]: typeof SPRITES[number]) {
  const c = document.createElement('canvas'); c.width = 28; c.height = 12; const g = c.getContext('2d')!;
  const ink: Record<string, string> = { X: colour, L: '#fff', S: shade, W: '#fff', O: '#1d0e27' };
  for (const outline of [true, false]) frames.forEach((f, n) => f.trim().split('\n').forEach((row, y) => [...row].forEach((p, x) => {
    if (p === '.') return;
    g.fillStyle = outline ? '#1d0e27' : ink[p];
    if (outline) { g.fillRect(n * 14 + x, y + 1, 3, 1); g.fillRect(n * 14 + x + 1, y, 1, 3); } else g.fillRect(n * 14 + x + 1, y + 1, 1, 1);
  })));
  return `url(${c.toDataURL()})`;
}

const EDGE = 40, some = (a: number, b: number) => a + Math.random() * (b - a);
export function releaseCreatures(m: Match) {
  const home = document.createElement('div'); home.ariaHidden = 'true'; document.body.append(home);
  const spot = () => ({ tx: some(EDGE, innerWidth - EDGE), ty: some(EDGE, innerHeight - EDGE) });
  const sheets = SPRITES.map(sheet), all = [...sheets, ...sheets].map((s, n) => {   // two of each, and one of each on a small screen (style.css)
    const el = document.createElement('i'); el.className = 'creature'; el.style.backgroundImage = s; home.append(el);
    const { tx: x, ty: y } = spot(), own = LINES[n % LINES.length]; return { el, x, y, ...spot(), rest: some(0, 3), steps: 0, left: false, scared: 0, lines: [...own, ...own, ...ANYONE] };   // its own twice, so they come up more
  });
  // One bubble for everybody, so two of them never talk over each other.
  const bubble = document.createElement('b'); bubble.className = 'says'; bubble.hidden = true; home.append(bubble);
  let speaker: typeof all[number] | undefined, talk = 0, wide = 0, high = 0;
  const say = (c: typeof all[number], lines: string[]) => {
    if (!c.el.getClientRects().length) return;                       // not on this size of screen
    const fresh = lines.filter(l => l !== bubble.textContent);
    bubble.textContent = fresh[Math.floor(Math.random() * fresh.length)]; bubble.hidden = false; speaker = c; talk = 2;
    wide = bubble.offsetWidth; high = bubble.offsetHeight;
    bubble.animate([{ scale: 0.5, opacity: 0 }, { scale: 1.08, opacity: 1 }, { scale: 1 }], 180);
  };
  let mouse = { x: -999, y: -999 }, still = 0;
  addEventListener('pointermove', e => { mouse = { x: e.clientX, y: e.clientY }; still = 0; });
  document.documentElement.addEventListener('pointerleave', () => { mouse = { x: -999, y: -999 }; });

  m.onFrame(dt => {
    home.hidden = !m.creatures || !!calm?.matches; if (home.hidden) return;
    const busy = m.mode === 'play' || m.mode === 'practice';
    still += dt; talk -= dt; if (busy || talk <= 0) { bubble.hidden = true; speaker = undefined; }
    for (const c of all) {
      const out = c.x < -EDGE || c.x > innerWidth + EDGE; c.el.hidden = busy && out; if (c.el.hidden) continue;
      const dx = c.x - mouse.x, dy = c.y - mouse.y, near = Math.hypot(dx, dy);
      if (busy) { c.tx = c.x < innerWidth / 2 ? -2 * EDGE : innerWidth + 2 * EDGE; c.ty = c.y; c.rest = 0; }
      else if (near < 80) {                    // away from the mouse, or anywhere else if that's into a wall
        const x = c.x + dx / (near || 1) * 160, y = c.y + dy / (near || 1) * 160, free = x > EDGE && x < innerWidth - EDGE && y > EDGE && y < innerHeight - EDGE;
        if (free) { c.tx = x; c.ty = y; } else if (c.scared <= 0) Object.assign(c, spot());
        c.rest = 0; c.scared = 0.8;
        if (still < 0.3 && (!speaker || (speaker !== c && speaker.scared <= 0 && talk < 1.2))) say(c, c.lines);   // a mouse left lying about scares them quietly
      }
      if (c.scared > 0 && (c.scared -= dt) <= 0 && c === speaker) say(c, SAFE);
      const X = c.tx - c.x, Y = c.ty - c.y, far = Math.hypot(X, Y), go = Math.min(far, dt * (busy ? 420 : c.scared > 0 ? 190 : 38));
      if (c.rest > 0) { c.rest -= dt; c.steps += dt * 12; }   // a slow little dance on the spot
      else if (far < 1) { Object.assign(c, spot()); c.rest = some(1, 4); }
      else { c.x += X / far * go; c.y += Y / far * go; c.steps += go; if (Math.abs(X) > 1) c.left = X < 0; }
      const frame = Math.floor(c.steps / 9) % 2;
      c.el.style.transform = `translate(${Math.round(c.x)}px,${Math.round(c.y)}px)${c.left ? ' scaleX(-1)' : ''}`; c.el.style.backgroundPositionX = frame ? '100%' : '0';
    }
    if (speaker) {                             // over its head, or under its feet at the top of the screen, and always on the screen
      const x = Math.max(12, Math.min(innerWidth - wide - 12, speaker.x - wide / 2)), under = speaker.y < 110;
      bubble.classList.toggle('under', under); bubble.style.translate = `${Math.round(x)}px ${Math.round(under ? speaker.y + 34 : speaker.y - high - 34)}px`;
      bubble.style.setProperty('--tip', `${Math.max(4, Math.min(wide - 13, speaker.x - x - 4))}px`);
    }
  });
}
