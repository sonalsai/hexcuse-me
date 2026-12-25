import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ROOM_CODE } from '../shared/net.ts';
import { App } from './App.tsx';
import { growBackground } from './background.ts';
import { releaseCreatures } from './creatures.ts';
import { Match, PAGES } from './match.ts';
import { followMouse } from './pointer.ts';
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

const route = () => {                          // the end of the address names a room (/#abc234), quick play (/#quick), the tutorial (/#tutorial) or a screen (/#how)
  const here = location.hash.slice(1).toLowerCase();
  if (here === 'quick') { if (!m.quick) m.join(''); } else if (here === 'tutorial') m.learn(); else if (!ROOM_CODE.test(here)) m.show(PAGES.find(p => p === here) ?? 'home'); else if (m.online?.code !== here) m.join(here);
  scrollTo(0, 0);
};
addEventListener('hashchange', route); route();
growBackground(m); followMouse(m); releaseCreatures(m);

createRoot(document.getElementById('root')!).render(<StrictMode><App m={m} /></StrictMode>);

let before = performance.now();
const frame = (now: number) => { m.step(Math.min(0.1, (now - before) / 1000)); before = now; requestAnimationFrame(frame); };   // the cap stops a slow frame from jumping the clock
requestAnimationFrame(frame);
