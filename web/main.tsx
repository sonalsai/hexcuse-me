import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ROOM_CODE } from '../shared/net.ts';
import { App } from './App.tsx';
import { Match } from './match.ts';
import { unlockSound } from './sound.ts';
import './style.css';

const m = new Match();
if (import.meta.env.DEV) Object.assign(window, { match: m });   // for testing from the console

addEventListener('pointerdown', unlockSound, { once: true });
addEventListener('keydown', e => {
  if (e.key.toLowerCase() === 'd' && !e.metaKey && !e.ctrlKey) m.defend();
  if (e.key === 'Escape') m.leave();
});
document.addEventListener('visibilitychange', () => { if (document.hidden && !m.online) m.setPause(true); });

const route = () => {                          // the link's ending names the room: /#abc234
  const code = location.hash.slice(1).toLowerCase();
  if (!ROOM_CODE.test(code)) { if (m.online) m.menu(); } else if (m.online?.code !== code) m.join(code);
};
addEventListener('hashchange', route); route();

createRoot(document.getElementById('app')!).render(<StrictMode><App m={m} /></StrictMode>);

let before = performance.now();
const frame = (now: number) => { m.step(Math.min(0.1, (now - before) / 1000)); before = now; requestAnimationFrame(frame); };   // the cap stops a slow frame from jumping the clock
requestAnimationFrame(frame);
