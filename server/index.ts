// Cloudflare's side: finds the room named in the link and connects the browser to it. The page itself is served without running this.
import { DurableObject } from 'cloudflare:workers';
import { ROOM_CODE } from '../shared/net.ts';
import { Room } from './room.ts';

declare global { namespace Cloudflare { interface GlobalProps { mainModule: typeof import('./index.ts'); durableNamespaces: 'MatchRoom' } } }

export class MatchRoom extends DurableObject {
  private room = new Room(Date.now);
  private timer?: ReturnType<typeof setInterval>;

  fetch() {
    const { 0: theirs, 1: ours } = new WebSocketPair(), { room } = this;
    ours.accept(); room.open(ours);
    ours.addEventListener('message', e => room.message(ours, e.data));
    ours.addEventListener('close', () => room.drop(ours));
    ours.addEventListener('error', () => room.drop(ours));
    this.timer ??= setInterval(() => { if (!room.tick()) { clearInterval(this.timer!); this.timer = undefined; } }, 50);
    return new Response(null, { status: 101, webSocket: theirs });
  }
}

export default {
  fetch(request, _env, ctx) {
    const [, where, code] = new URL(request.url).pathname.split('/');
    if (where !== 'room' || !ROOM_CODE.test(code)) return new Response('Not found', { status: 404 });
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('This address is for the game itself', { status: 426 });
    return ctx.exports.MatchRoom.getByName(code).fetch(request);
  },
} satisfies ExportedHandler;
