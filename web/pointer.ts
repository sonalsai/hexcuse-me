// The hexagon that follows the mouse. The arrow itself is a CSS cursor, so it never lags behind the hand.
import { calm } from './browser.ts';
import type { Match } from './match.ts';

const SHAPE = 'd="M0-15 13-7.5V7.5L0 15-13 7.5V-7.5Z"', HEX = `<svg viewBox="-20 -20 40 40"><path class="edge" ${SHAPE}/><path ${SHAPE}/></svg>`;   // the dark edge shows it up on yellow buttons

export function followMouse(m: Match) {
  const add = () => { const el = document.createElement('div'); el.className = 'ring'; el.innerHTML = HEX; el.ariaHidden = 'true'; el.hidden = true; document.body.append(el); return el; };
  const ring = add(), burst = add();
  let to = { x: 0, y: 0 }, x = 0, y = 0, turn = 0, size = 1, still = 0, over = false;
  const colour = () => `var(--p${m.mode === 'play' ? m.seat : 0})`;   // yours, during a match

  addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' || calm?.matches) { ring.hidden = true; return; }
    to = { x: e.clientX, y: e.clientY }; still = 0;
    if (ring.hidden) { ({ x, y } = to); ring.hidden = false; }
  });
  addEventListener('pointerover', e => { over = getComputedStyle(e.target as Element).cursor.includes('pointer'); });
  addEventListener('pointerdown', () => {
    if (ring.hidden) return;
    size = 0.5; still = 0; burst.hidden = false; burst.style.color = colour();
    const at = `translate(${to.x}px,${to.y}px)`;
    burst.animate([{ transform: `${at} scale(.5)`, opacity: 1 }, { transform: `${at} rotate(60deg) scale(2.4)`, opacity: 0 }], { duration: 380, easing: 'ease-out' }).onfinish = () => { burst.hidden = true; };
  });
  document.documentElement.addEventListener('pointerleave', () => { ring.hidden = true; });

  m.onFrame(dt => {
    if (ring.hidden) return;
    const near = 1 - Math.exp(-dt * 16);       // the same feel at any frame rate
    x += (to.x - x) * near; y += (to.y - y) * near; size += ((over ? 1.4 : 1) - size) * near; turn += dt * (over ? 150 : 40); still += dt;
    ring.style.opacity = still > 1.5 ? '0' : '1';   // out of the way while you think
    ring.style.color = colour(); ring.style.transform = `translate(${x}px,${y}px) rotate(${turn}deg) scale(${size})`;
  });
}
