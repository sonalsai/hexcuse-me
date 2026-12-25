// The drawn board: shown while the 3D one loads, and on devices that can't show 3D. It moves every frame, so it works on the SVG directly instead of going through React.
import { PUZZLES, RULES, type Contest, type Game, type Tile } from '../shared/rules.ts';
import { calm } from './browser.ts';
import { ICONS } from './icons.tsx';
import type { Match } from './match.ts';

const S = 40, W = S * Math.sqrt(3), K = 0.78, DEEP = 9;   // hex size, its width, the tilt, and how thick a hex is
const corner = (n: number, k = 0.955) => [[0, -S], [W / 2, -S / 2], [W / 2, S / 2], [0, S], [-W / 2, S / 2], [-W / 2, -S / 2]][n].map((v, i) => +(v * k * (i ? K : 1)).toFixed(1));
const hexPath = (k: number) => 'M' + [0, 1, 2, 3, 4, 5].map(n => corner(n, k).join(' ')).join('L') + 'Z';
const side = (a: number, b: number, h: number) => { const [x, y] = corner(a), [u, v] = corner(b); return `M${x} ${y - h}L${u} ${v - h}V${v + DEEP}L${x} ${y + DEEP}Z`; };
const STAR = 'M0-17L5-6 17-5 8 3 11 15 0 9-11 15-8 3-17-5-5-6Z', GEM = 'M0-29L9-20 0-9-9-20Z';
const place = (x: Tile) => [W * (x.q + x.r / 2), 1.5 * S * x.r * K];
const PLATE = 'M-240 0L-124-146H124L240 0 124 146H-124Z';
const CHIPS = [[-236, -160, 1], [-206, -176, 0], [206, -176, 3], [236, -160, 2], [-240, 138, 3], [-214, 160, 2], [214, 160, 1], [240, 138, 0]];

const table = `<g aria-hidden="true">${CHIPS.map(([x, y, p]) => `<g class="p${p}" transform="translate(${x} ${y}) scale(.3)"><path d="${side(4, 3, 0)}" fill="var(--l)"/><path d="${side(3, 2, 0)}" fill="var(--r)"/><path d="${hexPath(0.955)}" fill="var(--c)"/></g>`).join('')}
  <path d="${PLATE}" transform="translate(0 16)" fill="#0f0615" stroke="#0f0615" stroke-width="26" stroke-linejoin="round"/>
  <path d="${PLATE}" transform="translate(0 4)" fill="#1d0e27" stroke="#1d0e27" stroke-width="26" stroke-linejoin="round"/></g>`;
const hex = (x: Tile) => `<g class="tile" data-k="${x.key}" role="button" transform="translate(${place(x).map(v => v.toFixed(1)).join(' ')})">
  <path class="l"/><path class="r"/><g class="lift"><path class="top" d="${hexPath(0.955)}"/><path class="crackline" d="M15-24L23-14 18-5 27 3 21 11 25 17"/>
  ${x.base ? `<path d="${STAR}" transform="scale(1 .82)" fill="#1d0e27"/>` : `<g class="kind"><path class="ico" transform="${x.diamond ? 'translate(0 9) scale(1 .85)' : 'scale(1.35 1.12)'} translate(-12 -12)" d="${ICONS[x.type]}"/></g>`}
  ${x.diamond ? `<path d="${GEM}" transform="translate(0 -1) scale(.8)" fill="#fff" stroke="#1d0e27" stroke-width="2"/>` : ''}
  <text y="12"></text><path class="edge" d="${hexPath(0.88)}"/><g class="dots"></g></g></g>`;

export interface Board { draw(m: Match, dt: number): void; ripple(x: Tile): void; destroy(): void }

/** How a hex should look and what it's called right now. Both boards use this. */
export function look(m: Match, x: Tile, calls: Contest[]) {
  const g = m.game, live = m.mode === 'play', { me } = m;
  const can = live && !me.in?.duel && g.canPick(m.seat, x), hit = calls.some(k => k.tile === x), secs = can && x.owner !== null ? Math.round(g.lock(x)) + 's' : '';
  return {
    can, hit, secs, mine: live && me.in?.tile === x, shield: x.owner !== null && !x.base && x.shield > g.t, contest: g.contests.get(x.key),
    height: x.base ? 19 : x.owner === null ? 2 : !x.live ? 1 : 6 + 14 * (1 - Math.min(1, (g.t - x.since) / RULES.loosen)),   // tall means hard to steal
    label: (x.base ? 'Star base' : PUZZLES[x.type].name) + (x.diamond ? ', diamond worth 3' : '') + (x.owner === null ? ', empty' : x.owner === m.seat ? ', yours' : ', held by ' + g.players[x.owner].name) + (hit ? ', under attack, press to defend' : secs ? `, ${secs} to steal` : ''),
  };
}
/** Every board size fills the same table, so the hexes get bigger or smaller. */
export const fits = (g: Game) => 3.5 / (g.radius + 0.5);
export const callsOn = (m: Match) => m.mode === 'play' ? m.game.calls(m.seat) : [];

export function createBoard(host: HTMLElement): Board {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('viewBox', '-262 -200 524 392'); host.append(svg);
  const parts = (g: SVGElement) => {
    const $ = (s: string) => g.querySelector<SVGElement>(s)!;
    return { g, l: $('.l'), r: $('.r'), lift: $('.lift'), kind: $('.kind') as SVGElement | null, text: $('text'), dots: $('.dots'), h: 0, drawn: -1, cls: '', lab: '', tx: '', d: '' };
  };
  let built: Game | undefined, world: SVGElement, els = new Map<string, ReturnType<typeof parts>>();

  function draw(m: Match, dt: number) {
    const g = m.game, calls = callsOn(m);
    if (g !== built) {
      built = g; svg.innerHTML = `${table}<g transform="scale(${fits(g)})">${[...g.tiles.values()].map(hex).join('')}</g>`; world = svg.lastElementChild as SVGElement;
      els = new Map([...svg.querySelectorAll<SVGElement>('.tile')].map(e => [e.dataset.k!, parts(e)]));
    }
    for (const x of g.tiles.values()) {
      const e = els.get(x.key)!, { can, hit, mine, shield, contest: c, height, secs, label } = look(m, x, calls);
      e.h += (height - e.h) * (calm?.matches ? 1 : Math.min(1, dt * 9));
      if (Math.abs(e.h - e.drawn) > 0.15) {
        e.drawn = e.h; e.l.setAttribute('d', side(4, 3, e.h)); e.r.setAttribute('d', side(3, 2, e.h)); e.lift.setAttribute('transform', `translate(0 ${-e.h.toFixed(1)})`);
      }
      const cls = ['tile', x.owner === null ? 'free' : 'p' + x.owner, can && 'can', hit && 'hit', !x.live && 'dark', x.bridge && 'bridge', shield && 'shield', c && 'busy', mine && 'mine'].filter(Boolean).join(' ');
      if (cls !== e.cls) { e.cls = cls; e.g.setAttribute('class', cls); e.g.setAttribute('tabindex', can || hit ? '0' : '-1'); }
      if (secs !== e.tx) { e.tx = secs; e.text.textContent = secs; e.kind?.setAttribute('transform', secs ? 'translate(0 -13) scale(.72)' : ''); }
      const dots = c ? [...c.who.keys()].join('') : '';
      if (dots !== e.d) { e.d = dots; e.dots.innerHTML = [...dots].map((p, i) => `<circle class="dot p${p}" r="8" cx="${(i - (dots.length - 1) / 2) * 19}" cy="-25"/>`).join(''); }
      if (label !== e.lab) { e.lab = label; e.g.setAttribute('aria-label', label); }
    }
  }

  function ripple(x: Tile) {                   // a ring spreads from a hex that was just won
    if (calm?.matches || !world) return;       // nothing drawn yet
    const NS = 'http://www.w3.org/2000/svg', g = document.createElementNS(NS, 'g'), p = document.createElementNS(NS, 'path'), [a, b] = place(x);
    for (const [k, v] of Object.entries({ d: hexPath(1), fill: 'none', stroke: '#fff', 'stroke-width': '4' })) p.setAttribute(k, v);
    g.setAttribute('transform', `translate(${a} ${b - 14})`); g.style.pointerEvents = 'none'; g.append(p); world.append(g);
    p.animate([{ transform: 'scale(.9)', opacity: 1 }, { transform: 'scale(1.7)', opacity: 0 }], { duration: 480, easing: 'ease-out' }).onfinish = () => g.remove();
  }
  return { draw, ripple, destroy: () => svg.remove() };
}
