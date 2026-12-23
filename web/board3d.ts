// The 3D board. It loads after the page is already usable, because Three.js is big. board.ts stands in until then, and where 3D isn't available.
import {
  BufferGeometry, CanvasTexture, Color, DirectionalLight, ExtrudeGeometry, Group, HemisphereLight, InstancedMesh, LatheGeometry, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  OctahedronGeometry, PerspectiveCamera, PlaneGeometry, Quaternion, RingGeometry, Scene, ShadowMaterial, Shape, SRGBColorSpace, Vector2, Vector3, WebGLRenderer,
} from 'three';
import { SIZES, hexes as count, type Game, type Tile } from '../shared/rules.ts';
import { callsOn, fits, look, type Board } from './board.ts';
import { calm } from './browser.ts';
import { ICONS } from './icons.tsx';
import type { Match } from './match.ts';

const S = 40, W = S * Math.sqrt(3);                        // hex size and its width
const INK = '#1d0e27', COLORS = ['#ffcf33', '#f0443e', '#3d8bfd', '#35c79a', '#ff8fe9'], FREE = '#63487a', OPEN = '#8c69a9';   // the same colours as style.css
const CELL = 192, ICON = ICONS.map(d => new Path2D(d)), CRACK = new Path2D('M15-24L23-14 18-5 27 3 21 11 25 17');
const ground = (x: Tile) => new Vector3(W * (x.q + x.r / 2), 0, 1.5 * S * x.r);
const corners = (r: number) => [0, 1, 2, 3, 4, 5].map(n => new Vector2(r * Math.sin(n * Math.PI / 3), r * Math.cos(n * Math.PI / 3)));
const HEX = (() => { const p = new Path2D(); corners(S * 0.86).forEach((c, i) => { if (i) p.lineTo(c.x, c.y); else p.moveTo(c.x, c.y); }); p.closePath(); return p; })();

/** A flat shape with a thickness and rounded edges, lying down with its top at y = 0. */
const slab = (points: Vector2[], depth: number, bevel: number) => {
  const g = new ExtrudeGeometry(new Shape(points), { depth, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 6 });
  return g.rotateX(-Math.PI / 2).translate(0, -depth - bevel, 0);
};

/** Throws when the device has no 3D. `lost` is called if it stops working later. */
export function createBoard3d(host: HTMLElement, lost: () => void): Board {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true }), canvas = renderer.domElement, spots = document.createElement('div');
  spots.className = 'spots'; canvas.setAttribute('aria-hidden', 'true'); host.append(canvas, spots);
  let quality = Math.min(devicePixelRatio, 2), slow = 0;
  renderer.setPixelRatio(quality); renderer.shadowMap.enabled = true;

  const scene = new Scene(), world = new Group(), camera = new PerspectiveCamera(24, 1, 100, 4000), sun = new DirectionalLight('#fff4e6', 2.4);
  sun.position.set(300, 340, 70); sun.castShadow = true; sun.shadow.mapSize.setScalar(2048); sun.shadow.radius = 3; sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.6;
  Object.assign(sun.shadow.camera, { left: -330, right: 330, top: 300, bottom: -300, near: 50, far: 1000 });
  scene.add(new HemisphereLight('#ffffff', '#4a2c66', 1.2), sun, world);   // world: everything standing on the table, scaled to fit it

  const paint = (color: string, roughness = 0.6) => new MeshStandardMaterial({ color, roughness });
  const add = <T extends Mesh>(mesh: T, cast = true, receive = true, to: Scene | Group = scene) => { mesh.castShadow = cast; mesh.receiveShadow = receive; to.add(mesh); return mesh; };
  const plate = [[-258, 0], [-138, -219], [138, -219], [258, 0], [138, 219], [-138, 219]].map(([x, y]) => new Vector2(x, y)).reverse();
  add(new Mesh(slab(plate, 6, 13), paint('#341d47', 0.8)));
  const floor = add(new Mesh(new PlaneGeometry(3000, 3000).rotateX(-Math.PI / 2), new ShadowMaterial({ opacity: 0.38 })), false); floor.position.y = -19;

  const body = slab(corners(S * 0.955 - 2.4), 22, 2.4), hexes = add(new InstancedMesh(body, paint('#ffffff'), count(Math.max(...SIZES))), true, true, world), at = new Matrix4();
  const chips = [[-254, -158, 1], [-226, -192, 0], [226, -192, 3], [254, -158, 2], [-254, 146, 3], [-226, 186, 2], [226, 186, 1], [254, 146, 0]];
  const loose = add(new InstancedMesh(body, paint('#ffffff'), chips.length));   // spare pieces lying next to the table
  chips.forEach(([x, z, p], i) => { loose.setMatrixAt(i, at.compose(new Vector3(x, -11.5, z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), i), new Vector3(0.3, 0.3, 0.3))); loose.setColorAt(i, new Color(COLORS[p])); });

  const star = slab(Array.from({ length: 10 }, (_, i) => new Vector2(Math.sin(i * Math.PI / 5), Math.cos(i * Math.PI / 5)).multiplyScalar(i % 2 ? 9.5 : 21)), 2.5, 1.2).translate(0, 4.5, 0);
  const pawn = new LatheGeometry([[0, 0], [9, 0], [9.4, 2], [8, 4.5], [4.4, 8], [3.4, 15], [6, 17], [3.6, 18.5], [5.8, 21.5], [6.4, 25], [5, 28.6], [2.6, 30.4], [0, 31]].map(([x, y]) => new Vector2(x, y)), 24);
  const seats = COLORS.map(c => ({
    star: add(new Mesh(star, paint(INK, 0.5)), true, true, world), pawn: add(new Mesh(pawn, paint(c, 0.35)), true, true, world),
    on: '', from: new Vector3(), to: new Vector3(), hop: 1,
  }));
  const gem = add(new Mesh(new OctahedronGeometry(1).scale(9, 12, 9), new MeshStandardMaterial({ color: '#ffffff', emissive: '#8f7fb0', roughness: 0.15, flatShading: true })), true, false, world);
  const half = new RingGeometry(29, 34.5, 24, 1, 0, Math.PI * 0.86).rotateX(-Math.PI / 2);
  const duels = [0, 1].map(() => { const g = new Group(), arcs = [0, 1].map(n => { const a = add(new Mesh(half, new MeshBasicMaterial()), false, false, g); a.rotation.y = n * Math.PI; return a; }); world.add(g); return { g, arcs }; });   // at most two duels fit among five players
  const wave = new RingGeometry(S * 0.86, S, 6, 1, Math.PI / 6).rotateX(-Math.PI / 2);
  const waves = new Set<{ mesh: Mesh<BufferGeometry, MeshBasicMaterial>; age: number }>();

  // Each hex has its own small picture on top (puzzle, edge, seconds, cracks), and its own invisible button over it for touch, keyboard and screen readers.
  const face = new PlaneGeometry(2 * S, 2 * S).rotateX(-Math.PI / 2);
  const makeTile = (x: Tile, i: number) => {
    const c = document.createElement('canvas'); c.width = c.height = CELL;
    const map = new CanvasTexture(c); map.colorSpace = SRGBColorSpace; map.anisotropy = 4;
    const top = new Mesh(face, new MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })), spot = document.createElement('button');
    spot.type = 'button'; spot.dataset.k = x.key; spots.append(spot); world.add(top);
    return { i, ctx: c.getContext('2d')!, map, top, spot, at: ground(x), h: 0, v: 0, color: new Color(FREE), goal: new Color(), sig: '', label: '', owner: x.owner, placed: -99 };
  };
  let built: Game | undefined, tiles = new Map<string, ReturnType<typeof makeTile>>(), hot = '';
  const hover = (e: Event) => { const k = (e.target as HTMLElement).dataset.k ?? ''; hot = e.type === 'pointerout' || e.type === 'focusout' ? '' : e.type === 'focusin' && !(e.target as HTMLElement).matches(':focus-visible') ? hot : k; };
  for (const type of ['pointerover', 'pointerout', 'focusin', 'focusout']) spots.addEventListener(type, hover);
  let fonts = ''; document.fonts?.load('700 17px Rubik').then(() => { fonts = 'ready'; }, () => {});

  /* ---------- camera ---------- */
  const table = [...plate.map(p => new Vector3(p.x * 1.045, -8, p.y * 1.06)), new Vector3(104, 50, -185)], all = [...table, ...chips.map(([x, z]) => new Vector3(x + Math.sign(x) * 13, -12, z))], p = new Vector3();
  let width = 0, height = 0;
  const fit = () => {                          // as close as the whole table allows, and centred
    width = host.clientWidth; height = host.clientHeight; if (!width || !height) return;
    renderer.setSize(width, height, false); camera.aspect = width / height; camera.updateProjectionMatrix();
    let far = 1000, z = 0; const narrow = camera.aspect < 1.2, tilt = !narrow ? 0.92 : width < 620 ? 1.14 : 1.02, edges = narrow ? table : all;   // on a phone: higher up and closer, so hexes are easier to tap
    for (let n = 0; n < 24; n++) {
      camera.position.set(0, far * Math.sin(tilt), z + far * Math.cos(tilt)); camera.lookAt(0, 0, z); camera.updateMatrixWorld();
      let x = 0, lo = 9, hi = -9; for (const e of edges) { p.copy(e).project(camera); x = Math.max(x, Math.abs(p.x)); lo = Math.min(lo, p.y); hi = Math.max(hi, p.y); }
      z -= (lo + hi) / 2 * far * Math.tan(camera.fov * Math.PI / 360) / Math.sin(tilt); far *= Math.max(x, (hi - lo) / 2) / 0.96;
    }
    for (const t of tiles.values()) t.placed = -99;
  };
  const watch = new ResizeObserver(fit); watch.observe(host);
  const rim = corners(S * 0.98);
  const place = (t: ReturnType<typeof makeTile>) => {   // puts the button exactly over the hex
    t.placed = t.h;
    const at = rim.map(c => { p.set(t.at.x + c.x, t.h, t.at.z + c.y).multiplyScalar(world.scale.x).project(camera); return [(p.x + 1) / 2 * width, (1 - p.y) / 2 * height]; });
    const l = Math.min(...at.map(a => a[0])), r = Math.max(...at.map(a => a[0])), u = Math.min(...at.map(a => a[1])), d = Math.max(...at.map(a => a[1]));
    Object.assign(t.spot.style, { left: `${l}px`, top: `${u}px`, width: `${r - l}px`, height: `${d - u}px`, clipPath: `polygon(${at.map(([x, y]) => `${((x - l) / (r - l) * 100).toFixed(1)}% ${((y - u) / (d - u) * 100).toFixed(1)}%`).join()})` });
  };

  /* ---------- the picture on top of a hex ---------- */
  function picture({ ctx, map }: ReturnType<typeof makeTile>, x: Tile, s: ReturnType<typeof look>, mine: string) {
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, CELL, CELL); ctx.setTransform(CELL / (2 * S), 0, 0, CELL / (2 * S), CELL / 2, CELL / 2); ctx.lineCap = ctx.lineJoin = 'round';
    const edge = s.hit || hot === x.key && s.can ? ['#fff', 5.5] : s.mine ? [mine, 5] : s.can ? ['#fff', 3] : s.shield ? ['#fff', 3] : null;
    if (edge) { ctx.strokeStyle = edge[0] as string; ctx.lineWidth = edge[1] as number; ctx.setLineDash(s.shield && !s.hit && !s.mine && !s.can ? [2.5, 6.5] : []); ctx.stroke(HEX); ctx.setLineDash([]); }
    if (x.bridge) { ctx.strokeStyle = INK; ctx.globalAlpha = 0.8; ctx.lineWidth = 2.6; ctx.stroke(CRACK); }
    if (!x.base) {
      ctx.save(); ctx.globalAlpha = s.can ? 1 : x.owner !== null && x.live ? 0.75 : 0.62; ctx.strokeStyle = x.owner === null ? '#e9daf4' : x.live ? INK : COLORS[x.owner]; ctx.lineWidth = 2.6;
      if (s.secs) { ctx.translate(0, -11); ctx.scale(0.75, 0.75); } else if (x.diamond) ctx.translate(0, 9);
      const k = x.diamond ? 1.05 : 1.35; ctx.scale(k, k); ctx.translate(-12, -12); ctx.stroke(ICON[x.type]); ctx.restore();
    }
    if (s.secs) { ctx.globalAlpha = 1; ctx.fillStyle = x.live ? INK : '#fff'; ctx.font = '700 18px Rubik, sans-serif'; ctx.textAlign = 'center'; ctx.fillText(s.secs, 0, 20); }
    ctx.globalAlpha = 1; map.needsUpdate = true;
  }

  /* ---------- every frame ---------- */
  let clock = 0;
  function draw(m: Match, dt: number) {
    if (!width || !height) return;             // hidden on this screen
    const g = m.game, still = !!calm?.matches, calls = callsOn(m); clock += dt;
    if (g !== built) {
      if (tiles.size !== g.tiles.size) {       // the first board, or one of another size
        for (const t of tiles.values()) { world.remove(t.top); t.top.material.dispose(); t.map.dispose(); t.spot.remove(); }
        hot = ''; hexes.count = g.tiles.size; world.scale.setScalar(fits(g)); tiles = new Map([...g.tiles.values()].map((x, i) => [x.key, makeTile(x, i)]));
      }
      for (const x of g.tiles.values()) { const t = tiles.get(x.key)!; t.sig = ''; t.owner = x.owner; }
      for (const s of seats) s.on = '';
      built = g;
    }
    for (const x of g.tiles.values()) {
      const t = tiles.get(x.key)!, s = look(m, x, calls), lit = s.hit || hot === x.key && s.can;
      if (t.owner !== x.owner) { t.owner = x.owner; t.v += still ? 0 : 150; }    // a won hex jumps up
      if (still) { t.h = s.height + 3; t.v = 0; } else for (let n = 0; n < 4; n++) { t.v += ((s.height + 3 - t.h) * 130 - t.v * 13) * dt / 4; t.h += t.v * dt / 4; }
      t.goal.set(x.owner === null ? (s.can ? OPEN : FREE) : COLORS[x.owner]); if (x.owner !== null && !x.live) t.goal.lerp(new Color(INK), 0.72);
      if (lit) t.goal.lerp(new Color('#fff'), s.hit && !still ? 0.2 + 0.2 * Math.sin(clock * 8) : 0.25);
      t.color.lerp(t.goal, still ? 1 : Math.min(1, dt * 12));
      hexes.setMatrixAt(t.i, at.makeTranslation(t.at.x, t.h, t.at.z)); hexes.setColorAt(t.i, t.color); t.top.position.set(t.at.x, t.h + 0.25, t.at.z);
      const sig = [x.type, x.owner, x.live, x.bridge, s.can, s.hit, s.mine, s.shield, s.secs, hot === x.key, m.seat, fonts].join();
      if (sig !== t.sig) { t.sig = sig; picture(t, x, s, COLORS[m.seat]); }
      if (s.label !== t.label) { t.label = s.label; t.spot.setAttribute('aria-label', s.label); }
      const use = s.can || s.hit; if (t.spot.tabIndex !== (use ? 0 : -1)) { t.spot.tabIndex = use ? 0 : -1; t.spot.classList.toggle('can', use); }
      if (Math.abs(t.h - t.placed) > 0.7) place(t);
      if (x.diamond) { gem.position.set(t.at.x, t.h + 21 + (still ? 0 : Math.sin(clock * 1.8) * 1.8), t.at.z - 7); if (!still) gem.rotation.y = clock * 0.9; }
    }
    hexes.instanceMatrix.needsUpdate = true; hexes.instanceColor!.needsUpdate = true;

    for (const [i, s] of seats.entries()) {    // pawns stand on their base, and hop to the hex they're working on
      const q = g.players[i]; s.star.visible = !!q; s.pawn.visible = q?.base.owner === i; if (!q) continue; const x = q.in?.tile ?? q.base, t = tiles.get(x.key)!, who = q.in ? [...q.in.who.keys()] : [], spread = who.length > 1 ? (who.indexOf(i) - (who.length - 1) / 2) * 23 : 0;
      s.to.set(t.at.x + spread, t.h, t.at.z - (q.in ? 15 : 0)); s.star.position.copy(tiles.get(q.base.key)!.at).setY(tiles.get(q.base.key)!.h);
      if (!q.in) s.to.y += 4;
      if (s.on !== x.key + who.length) { if (!s.on || still) s.hop = 1; else { s.from.copy(s.pawn.position); s.hop = 0; } s.on = x.key + who.length; }
      s.hop = Math.min(1, s.hop + dt / 0.38);
      s.pawn.position.lerpVectors(s.from, s.to, s.hop); s.pawn.position.y += Math.sin(s.hop * Math.PI) * 45 + (q.in && !still && s.hop === 1 ? Math.abs(Math.sin(clock * 5 + i)) * 4 : 0);
    }
    const fights = [...g.contests.values()].filter(c => c.duel);
    for (const [n, d] of duels.entries()) {
      const c = fights[n]; d.g.visible = !!c; if (!c) continue;
      const t = tiles.get(c.tile.key)!; d.g.position.set(t.at.x, t.h + 1.2, t.at.z); d.g.rotation.y = still ? 0 : -clock * 3.2;
      [...c.who.keys()].slice(0, 2).forEach((w, k) => { d.arcs[k].material.color.set(w === c.tile.owner ? '#ffffff' : COLORS[w]); });   // the owner's colour would vanish on their own hex
    }
    for (const w of waves) {
      w.age += dt / 0.55; w.mesh.scale.setScalar(0.9 + w.age); w.mesh.material.opacity = 1 - w.age;
      if (w.age >= 1) { waves.delete(w); world.remove(w.mesh); w.mesh.material.dispose(); }
    }
    renderer.render(scene, camera);
    if (dt > 1 / 27 && !document.hidden) slow++; else if (slow) slow -= 0.5;     // a slow phone: first fewer pixels, then no shadows
    if (slow > 60 && (quality > 1 || sun.castShadow)) { slow = 0; if (quality > 1) { quality = 1; renderer.setPixelRatio(1); fit(); } else sun.castShadow = false; }
  }

  function ripple(x: Tile) {                   // a ring spreads from a hex that was just won
    const t = tiles.get(x.key); if (!t || calm?.matches) return;
    const mesh = new Mesh<BufferGeometry, MeshBasicMaterial>(wave, new MeshBasicMaterial({ color: '#ffffff', transparent: true, depthWrite: false })); mesh.position.set(t.at.x, 24, t.at.z);
    world.add(mesh); waves.add({ mesh, age: 0 });
  }
  const gone = (e: Event) => { e.preventDefault(); lost(); };
  canvas.addEventListener('webglcontextlost', gone);
  fit();
  return { draw, ripple, destroy() { canvas.removeEventListener('webglcontextlost', gone); watch.disconnect(); renderer.dispose(); renderer.forceContextLoss(); canvas.remove(); spots.remove(); } };
}
