// The honeycomb behind everything. Patches of it rise in the players' colours and sink back; so does the hex under the mouse.
// Only the browser's own animations run here, nothing is drawn per frame. The tiles and the drifting light are in style.css (#back).
import { calm } from './browser.ts';
import type { Match } from './match.ts';

const WIDE = 70, ROW = 60, FIRST = 40;         // the same sizes as the pattern in style.css
const BRIGHT = [0.18, 0.28, 0.28, 0.23];         // per colour, as strong as it gets with text on top still easy to read (4.5 to 1)
const NEXT = [[WIDE, 0], [-WIDE, 0], [35, ROW], [-35, ROW], [35, -ROW], [-35, -ROW]];

/** The middle of the hex at this point of the screen. */
export function hexAt(x: number, y: number) {
  const row = Math.round((y - FIRST) / ROW), far = ([a, b]: number[]) => Math.hypot(a - x, b - y);
  return [row - 1, row, row + 1].map(r => { const from = r % 2 ? 0 : 35; return [from + WIDE * Math.round((x - from) / WIDE), FIRST + ROW * r]; }).sort((a, b) => far(a) - far(b))[0];
}

export function growBackground(m: Match) {
  const back = document.createElement('div'); back.id = 'back'; back.ariaHidden = 'true'; document.body.append(back);
  const quiet = () => m.mode === 'play' || m.mode === 'practice' || !!calm?.matches;   // a lit hex could pass for land in a match
  const lit = new Set<string>();               // one colour per tile at a time
  const light = ([x, y]: number[], seat: number, duration: number, delay = 0) => {
    const key = `${x},${y}`; if (lit.has(key)) return; lit.add(key);
    const peak = BRIGHT[seat], el = document.createElement('i'); el.style.cssText = `left:${x}px;top:${y}px;--c:var(--p${seat})`; back.append(el);
    el.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: peak, transform: 'none', offset: 0.15 }, { opacity: peak, transform: 'none', offset: 0.5 }, { opacity: 0, transform: 'translateY(6px)' }], { duration, delay, fill: 'both', easing: 'ease-out' }).onfinish = () => { el.remove(); lit.delete(key); };
  };

  let wait = 0, under = '';
  m.onFrame(dt => {
    if (quiet() || (wait -= dt) > 0) return;
    wait = 1.1;
    let at = hexAt(Math.random() * innerWidth, Math.random() * innerHeight); const seat = Math.floor(Math.random() * 4);
    for (let n = 0; n < 6; n++) {              // spreads from hex to hex, like a player taking land
      light(at, seat, 5000, n * 260);
      const [dx, dy] = NEXT[Math.floor(Math.random() * 6)]; at = [at[0] + dx, at[1] + dy];
    }
  });
  addEventListener('pointermove', e => {
    const at = hexAt(e.clientX, e.clientY); if (`${at}` === under || quiet()) return;
    under = `${at}`; light(at, 0, 1100);
  });
}
