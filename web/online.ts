// The browser's end of a match room: connects, answers pings, and reconnects after a drop.
import { BYE, PLAYER, ROOM_CODE, random, type FromRoom, type ToRoom } from '../shared/net.ts';
import type { Setup } from '../shared/rules.ts';
import { read, save } from './browser.ts';

export type Link = 'joining' | 'on' | 'lost' | keyof typeof BYE;
export interface Online { send(m: ToRoom): void; close(): void }

// Kept per tab, so a reload gets your seat back and two tabs are two players.
const tab = (key: string) => { try { return sessionStorage.getItem('hexcuse-' + key) ?? ''; } catch { return ''; } };
const keep = (key: string, value: string) => { try { sessionStorage.setItem('hexcuse-' + key, value); } catch { /* blocked: this page load only */ } };
let id = ''; const seatId = () => { id = tab('seat') || id || random(24, 'abcdefghijklmnopqrstuvwxyz0123456789'); keep('seat', id); return id; };

/** `where`: a friend's room, one with strangers, or my own daily board. `back`: only to return to a seat that's still mine. `who`: what to say about me on the way in. */
export function connect(code: string, hear: (m: FromRoom) => void, changed: (link: Link) => void, where: 'room' | 'quick' | 'daily' = 'room', back = false, who: () => { name?: string; setup?: Setup } = () => ({})): Online {
  let ws: WebSocket, tries = 0, heard = 0, over = false, retry: ReturnType<typeof setTimeout>;
  const send = (m: ToRoom) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); };
  const stop = () => { over = true; clearTimeout(retry); clearInterval(watch); ws.onclose = ws.onmessage = null; ws.close(); };
  const lost = () => { ws.onclose = ws.onmessage = null; ws.close(); changed('lost'); retry = setTimeout(open, Math.min(4000, 300 * 2 ** tries++)); };
  const open = () => {
    if (over) return;
    heard = performance.now();
    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/${where}/${code}`);
    ws.onopen = () => send({ type: 'join', id: seatId(), ...back && { back }, ...who() });
    ws.onmessage = e => {
      const m = JSON.parse(e.data) as FromRoom; heard = performance.now();
      if (m.type === 'ping') return send({ type: 'pong', n: m.n });
      tries = 0; back = where !== 'room'; changed('on'); hear(m);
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

/** Quick play: asks the matchmaker for a room, and asks again if that room filled up on the way there. */
export function quickPlay(hear: (m: FromRoom) => void, changed: (link: Link) => void, name: string): Online {
  let net: Online | undefined, over = false, tries = 0, retry: ReturnType<typeof setTimeout>;
  const again = () => { retry = setTimeout(find, Math.min(4000, (200 + Math.random() * 300) * 2 ** tries++)); };   // at different moments, so a crowd doesn't all come back at once
  const enter = (code: string, back = false) => {
    let playing = false;
    net = connect(code, m => { if (m.type === 'lobby') { tries = 0; keep('quick', code); } playing ||= m.type === 'state'; hear(m); }, link => {   // remembered, so a reload brings you back to the same match
      if (link === 'full' || link === 'asleep' && !playing) { keep('quick', ''); again(); } else changed(link);   // before the match, a lost seat costs nothing: just find another
    }, 'quick', back, () => ({ name }));
  };
  const find = () => fetch('/quick').then(r => r.text()).then(code => { if (over) return; if (ROOM_CODE.test(code)) enter(code); else throw Error('no room'); }).catch(() => { if (!over) { changed('lost'); again(); } });
  const code = tab('quick'); if (ROOM_CODE.test(code)) enter(code, true); else find();
  return { send: m => net?.send(m), close() { over = true; clearTimeout(retry); keep('quick', ''); net?.close(); } };
}

/** The daily board. The address says who I am, because the first try each day is the one that counts. */
let me = ''; const playerId = () => { me = [read('player'), me].find(id => id && PLAYER.test(id)) || random(24, 'abcdefghijklmnopqrstuvwxyz0123456789'); save('player', me); return me; };
export const midDaily = () => tab('daily') === '1';   // this tab was playing when it was closed or reloaded
export function playDaily(hear: (m: FromRoom) => void, changed: (link: Link) => void): Online {
  const net = connect(playerId(), m => { if (m.type === 'lobby') keep('daily', '1'); hear(m); }, changed, 'daily', midDaily());
  return { ...net, close() { keep('daily', ''); net.close(); } };
}
