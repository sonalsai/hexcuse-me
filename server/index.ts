// Cloudflare's side: finds the room named in the link and connects the browser to it. The page itself is served without running this.
import { DurableObject } from 'cloudflare:workers';
import { PLAYER, ROOM_CODE, dayOf } from '../shared/net.ts';
import { add, seedOf, standing } from './daily.ts';
import { Queue } from './queue.ts';
import { Room } from './room.ts';

declare global { namespace Cloudflare { interface GlobalProps { mainModule: typeof import('./index.ts'); durableNamespaces: 'MatchRoom' | 'Matchmaker' | 'DayScores' } } }

export class MatchRoom extends DurableObject {
  private room = new Room(Date.now);
  private timer?: ReturnType<typeof setInterval>;

  free() { return this.room.free; }
  fetch(request: Request) {
    const [, where] = new URL(request.url).pathname.split('/'), { kv } = this.ctx.storage;
    this.room.quick = where !== 'room';
    if (where === 'daily') this.room.daily ??= {
      next: () => { const day = dayOf(Date.now()), counts = kv.get('played') !== day; if (counts) kv.put('played', day); return { day, counts, seed: seedOf(day) }; },   // spent at the start, so leaving a bad match doesn't buy another go
      done: (day, score) => this.ctx.waitUntil(this.ctx.exports.DayScores.getByName(`day-${day}`).add(score)),
    };
    const { 0: theirs, 1: ours } = new WebSocketPair(), { room } = this;
    ours.accept(); room.open(ours);
    ours.addEventListener('message', e => room.message(ours, e.data));
    ours.addEventListener('close', () => room.drop(ours));
    ours.addEventListener('error', () => room.drop(ours));
    this.timer ??= setInterval(() => { if (!room.tick()) { clearInterval(this.timer!); this.timer = undefined; } }, 50);
    return new Response(null, { status: 101, webSocket: theirs });
  }
}

/** One for the whole world. */                 // ponytail: far-apart players can meet. One per continent (request.cf.continent) once enough people play
export class Matchmaker extends DurableObject {
  private queue = new Queue(async code => this.ctx.exports.MatchRoom.getByName(`quick-${code}`).free(), this.ctx.storage.kv.get<string>('code'), code => this.ctx.storage.kv.put('code', code));
  next() { return this.queue.next(); }
}

/** One for each day. */
export class DayScores extends DurableObject {
  private get counts() { return this.ctx.storage.kv.get<number[]>('counts') ?? []; }
  add(score: number) { this.ctx.storage.kv.put('counts', add(this.counts, score)); }
  look(score: number) { return standing(this.counts, score); }
}

export default {
  async fetch(request, _env, ctx) {
    const [, where, code, score] = new URL(request.url).pathname.split('/');
    if (where === 'quick' && !code) return new Response(await ctx.exports.Matchmaker.getByName('world').next(), { headers: { 'Cache-Control': 'no-store' } });
    if (where === 'daily' && /^\d{1,5}$/.test(code) && /^\d\d?$/.test(score) && +code >= 1 && +code <= dayOf(Date.now()))
      return Response.json(await ctx.exports.DayScores.getByName(`day-${+code}`).look(+score), { headers: { 'Cache-Control': 'no-store' } });
    if (where === 'daily' ? !PLAYER.test(code) : where !== 'room' && where !== 'quick' || !ROOM_CODE.test(code)) return new Response('Not found', { status: 404 });
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('This address is for the game itself', { status: 426 });
    return ctx.exports.MatchRoom.getByName(where === 'room' ? code : `${where}-${code}`).fetch(request);
  },
} satisfies ExportedHandler;
