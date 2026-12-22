// The browser's end of a match room: connects, answers pings, and reconnects after a drop.
import { BYE, type FromRoom, type ToRoom } from '../shared/net.ts';

export type Link = 'joining' | 'on' | 'lost' | keyof typeof BYE;
export interface Online { send(m: ToRoom): void; close(): void }

const random = (n: number, letters: string) => [...crypto.getRandomValues(new Uint8Array(n))].map(b => letters[b % letters.length]).join('');
export const newCode = () => random(6, 'abcdefghjkmnpqrstuvwxyz23456789');   // no i, l, o, 0 or 1, which look alike

// Kept per tab, so a reload gets your seat back and two tabs are two players.
let id = ''; const seatId = () => {
  try { id = sessionStorage.getItem('hexcuse-seat') ?? id; } catch { /* blocked: this page load only */ }
  id ||= random(24, 'abcdefghijklmnopqrstuvwxyz0123456789');
  try { sessionStorage.setItem('hexcuse-seat', id); } catch { /* same */ }
  return id;
};

export function connect(code: string, hear: (m: FromRoom) => void, changed: (link: Link) => void): Online {
  let ws: WebSocket, tries = 0, heard = 0, over = false, retry: ReturnType<typeof setTimeout>;
  const send = (m: ToRoom) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); };
  const stop = () => { over = true; clearTimeout(retry); clearInterval(watch); ws.onclose = ws.onmessage = null; ws.close(); };
  const lost = () => { ws.onclose = ws.onmessage = null; ws.close(); changed('lost'); retry = setTimeout(open, Math.min(4000, 300 * 2 ** tries++)); };
  const open = () => {
    if (over) return;
    heard = performance.now();
    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/room/${code}`);
    ws.onopen = () => send({ type: 'join', id: seatId() });
    ws.onmessage = e => {
      const m = JSON.parse(e.data) as FromRoom; heard = performance.now();
      if (m.type === 'ping') return send({ type: 'pong', n: m.n });
      tries = 0; changed('on'); hear(m);
    };
    ws.onclose = e => {
      const why = (Object.keys(BYE) as (keyof typeof BYE)[]).find(k => BYE[k] === e.code);
      if (why) { stop(); changed(why); } else lost();
    };
  };
  const watch = setInterval(() => { if (ws.onclose && performance.now() - heard > 6000) lost(); }, 1000);   // the room speaks every 2 seconds, so silence means the line is dead
  open();
  return { send, close: stop };
}
