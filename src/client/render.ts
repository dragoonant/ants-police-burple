// World renderer: everything drawn in world metres under the camera transform, culled to the visible rect.
import { query, type GameState, type Offender, type Lot, type Zone, type Prop } from '../engine';
import type { Camera } from './camera';
import { overlaps } from './camera';
import type { Fx } from './fx';
import { P } from './palette';
import { sprites, artImage } from './sprites';

const patterns = new Map<string, CanvasPattern>();
let patVersion = -1;
function pattern(ctx: CanvasRenderingContext2D, name: string): CanvasPattern | string {
  if (patVersion !== sprites.version) { patterns.clear(); patVersion = sprites.version; }
  let p = patterns.get(name);
  if (!p) {
    const img = sprites.get(name);
    const [w] = sprites.dims(name);
    const made = ctx.createPattern(img, 'repeat');
    if (!made) return P.asphalt;
    const k = w / (img as HTMLCanvasElement).width;
    made.setTransform(new DOMMatrix().scale(k, k));
    patterns.set(name, made); p = made;
  }
  return p;
}

function sprite(ctx: CanvasRenderingContext2D, name: string, x: number, y: number, rot = 0, scale = 1, alpha = 1): void {
  const [w, h] = sprites.dims(name);
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); if (alpha !== 1) ctx.globalAlpha = alpha;
  ctx.drawImage(sprites.get(name), -w * scale / 2, -h * scale / 2, w * scale, h * scale);
  ctx.restore();
}
function shadowEll(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, rot = 0, a = 0.22): void {
  ctx.fillStyle = `rgba(40,30,20,${a})`; ctx.beginPath(); ctx.ellipse(x + 0.35, y + 0.45, rx, ry, rot, 0, Math.PI * 2); ctx.fill();
}
const dirAngle = (d: number): number => (d - 1) * Math.PI / 2;

const TALL = new Set(['palm', 'tree', 'cactus']);

const OFFENDER_SPRITE: Record<string, string> = {
  litterbug: 'offender-litterbug', speeder: 'offender-speeder', drunk: 'offender-drunk', honker: 'offender-honker', wanted: 'offender-wanted', hitchhiker: 'hitchhiker',
};

export function drawWorld(ctx: CanvasRenderingContext2D, s: GameState, cam: Camera, fx: Fx, now: number): void {
  const city = s.city;
  const vis = cam.visible(3);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = P.edge; ctx.fillRect(0, 0, cam.w, cam.h);
  cam.apply(ctx);

  // roads: the whole city is asphalt, blocks sit on top
  ctx.fillStyle = pattern(ctx, 'asphalt'); ctx.fillRect(0, 0, city.width, city.height);

  // road centre lines between intersections
  const xs = new Set<number>(), ys = new Set<number>();
  for (const b of city.blocks) { xs.add(b.x - city.roadWidth / 2); xs.add(b.x + b.w + city.roadWidth / 2); ys.add(b.y - city.roadWidth / 2); ys.add(b.y + b.h + city.roadWidth / 2); }
  const cx = [...xs].sort((a, b) => a - b), cy = [...ys].sort((a, b) => a - b);
  const rw2 = city.roadWidth / 2;
  ctx.strokeStyle = P.lane; ctx.lineWidth = 0.18; ctx.setLineDash([2.4, 2.4]); ctx.lineCap = 'butt';
  ctx.beginPath();
  for (const x of cx) {
    if (x + 1 < vis.x || x - 1 > vis.x + vis.w) continue;
    const edges = [0, ...cy.flatMap(y => [y - rw2, y + rw2]), city.height];
    for (let i = 0; i < edges.length; i += 2) { if (edges[i + 1] > vis.y && edges[i] < vis.y + vis.h) { ctx.moveTo(x, edges[i]); ctx.lineTo(x, edges[i + 1]); } }
  }
  for (const y of cy) {
    if (y + 1 < vis.y || y - 1 > vis.y + vis.h) continue;
    const edges = [0, ...cx.flatMap(x => [x - rw2, x + rw2]), city.width];
    for (let i = 0; i < edges.length; i += 2) { if (edges[i + 1] > vis.x && edges[i] < vis.x + vis.w) { ctx.moveTo(edges[i], y); ctx.lineTo(edges[i + 1], y); } }
  }
  ctx.stroke(); ctx.setLineDash([]);

  // blocks: sidewalk, lots, roofs
  const roofs: Lot[] = [];
  for (const b of city.blocks) {
    if (!overlaps(vis, b.x, b.y, b.w, b.h)) continue;
    ctx.fillStyle = pattern(ctx, 'sidewalk'); ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.strokeStyle = 'rgba(0,0,0,0.18)'; ctx.lineWidth = 0.15; ctx.strokeRect(b.x, b.y, b.w, b.h);
    for (const l of b.lots) {
      if (!overlaps(vis, l.x, l.y, l.w, l.h)) continue;
      const ground = l.kind === 'parking' ? 'sand' : l.kind === 'store' || l.kind === 'office' ? 'sidewalk' : 'grass';
      ctx.fillStyle = pattern(ctx, ground); ctx.fillRect(l.x, l.y, l.w, l.h);
      if (l.kind === 'pool') {
        const ix = Math.min(2.5, l.w * 0.2), iy = Math.min(2.5, l.h * 0.2);
        ctx.fillStyle = P.sidewalk; ctx.fillRect(l.x + ix - 0.5, l.y + iy - 0.5, l.w - 2 * ix + 1, l.h - 2 * iy + 1);
        ctx.fillStyle = pattern(ctx, 'pool'); ctx.beginPath(); ctx.roundRect(l.x + ix, l.y + iy, l.w - 2 * ix, l.h - 2 * iy, 1.2); ctx.fill();
      } else if (l.kind === 'parking') {
        ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 0.12; ctx.beginPath();
        for (let x = l.x + 2; x < l.x + l.w - 1; x += 2.6) { ctx.moveTo(x, l.y + 0.8); ctx.lineTo(x, l.y + Math.min(5, l.h - 0.8)); }
        ctx.stroke();
      } else if (l.kind !== 'park') roofs.push(l);
    }
  }
  for (const l of roofs) {     // soft drop shadow scaled by height, then the roof
    const inset = l.kind === 'house' ? 1.6 : 1.0;
    const rx = l.x + inset, ry = l.y + inset, rw = l.w - 2 * inset, rh = l.h - 2 * inset;
    if (rw <= 0 || rh <= 0) continue;
    const d = 0.7 + l.height * 0.9;
    for (let i = 3; i >= 1; i--) {
      ctx.fillStyle = 'rgba(40,30,20,0.07)';
      ctx.beginPath(); ctx.roundRect(rx + d * i / 3 - 0.2 * i, ry + d * i / 3 - 0.2 * i, rw + 0.4 * i, rh + 0.4 * i, 0.5); ctx.fill();
    }
    ctx.fillStyle = pattern(ctx, `roof-${((l.roof % 6) + 6) % 6}`);
    ctx.fillRect(rx, ry, rw, rh);
    ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 0.14; ctx.strokeRect(rx, ry, rw, rh);
    ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(rx, ry, rw, 0.25);
  }

  // zones
  for (const z of city.zones) if (overlaps(vis, z.x, z.y, z.w, z.h)) drawZone(ctx, z);

  // litter
  for (const l of s.litter) if (Math.abs(l.x - cam.x) < vis.w && Math.abs(l.y - cam.y) < vis.h) sprite(ctx, 'litter', l.x, l.y, l.id * 1.7, 1, Math.min(1, l.life * 2 + 0.3));

  // low props
  const inView = (x: number, y: number, m = 3) => x > vis.x - m && x < vis.x + vis.w + m && y > vis.y - m && y < vis.y + vis.h + m;
  const tall: Prop[] = [];
  for (const p of city.props) {
    if (!inView(p.x, p.y, 4)) continue;
    if (!p.broken && TALL.has(p.kind)) { tall.push(p); continue; }
    drawProp(ctx, p);
  }

  // pedestrians
  for (const p of s.pedestrians) if (inView(p.x, p.y)) {
    const a = dirAngle(p.dir);
    shadowEll(ctx, p.x, p.y, 0.3, 0.38, a, 0.2);
    sprite(ctx, `pedestrian-${p.colour % 4}`, p.x, p.y, a);
  }
  // vehicles
  for (const c of s.civilians) if (inView(c.x, c.y, 5)) {
    shadowEll(ctx, c.x, c.y, c.length * 0.52, c.width * 0.55, c.heading);
    sprite(ctx, c.kind === 'van' ? 'van' : c.kind === 'pickup' ? 'pickup' : `civilian-${((c.colour % 6) + 6) % 6}`, c.x, c.y, c.heading, 1, 1);
  }
  const talked = query.nearestTalkedDown(s);
  for (const o of s.offenders) if (inView(o.x, o.y, 5)) drawOffender(ctx, o, now, o === talked || (talked !== null && talked.id === o.id));
  drawPlayer(ctx, s, now);

  for (const b of s.bullets) { ctx.fillStyle = P.led; ctx.beginPath(); ctx.arc(b.x, b.y, 0.22, 0, 7); ctx.fill(); ctx.fillStyle = 'rgba(255,179,71,0.35)'; ctx.beginPath(); ctx.arc(b.x - b.vx * 0.012, b.y - b.vy * 0.012, 0.18, 0, 7); ctx.fill(); }

  // tall props above cars
  for (const p of tall) {
    const [w] = sprites.dims(p.kind);
    shadowEll(ctx, p.x, p.y, w * 0.32, w * 0.3, 0, 0.18);
    sprite(ctx, p.kind, p.x, p.y);
  }

  // particles
  for (const q of fx.parts) {
    const t = q.age / q.life;
    ctx.globalAlpha = q.alpha * (1 - t); ctx.fillStyle = q.color;
    ctx.beginPath(); ctx.arc(q.x, q.y, q.r + (q.r1 - q.r) * t, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;

  // pullover arcs
  if (talked) {
    const r = Math.max(talked.length, talked.width) * 0.75 + 0.6;
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(16,40,44,0.55)'; ctx.lineWidth = 0.55; ctx.beginPath(); ctx.arc(talked.x, talked.y, r, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = talked.pullover > 0.75 ? P.ok : P.led; ctx.lineWidth = 0.4;
    ctx.beginPath(); ctx.arc(talked.x, talked.y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, Math.max(0, talked.pullover))); ctx.stroke();
  }
  // wanted pointer: pulsing ring
  for (const o of s.offenders) if (o.kind === 'wanted' && o.status === 'loose' && inView(o.x, o.y, 5)) {
    ctx.strokeStyle = P.alert; ctx.globalAlpha = 0.4 + 0.3 * Math.sin(now * 8); ctx.lineWidth = 0.3;
    ctx.beginPath(); ctx.arc(o.x, o.y, 3.4, 0, 7); ctx.stroke(); ctx.globalAlpha = 1;
  }

  // floating texts in screen space (crisp)
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  for (const f of fx.floats) {
    const a = 1 - Math.max(0, (f.age - f.life * 0.6) / (f.life * 0.4));
    const sz = Math.round(cam.scale * 1.1 * f.size);
    ctx.font = `700 ${sz}px "Barlow Condensed", sans-serif`;
    ctx.globalAlpha = Math.max(0, a);
    ctx.lineWidth = sz * 0.22; ctx.strokeStyle = P.ink; ctx.strokeText(f.text, cam.sx(f.x), cam.sy(f.y));
    ctx.fillStyle = f.color; ctx.fillText(f.text, cam.sx(f.x), cam.sy(f.y));
  }
  ctx.globalAlpha = 1;
}

function drawProp(ctx: CanvasRenderingContext2D, p: Prop): void {
  if (p.broken) {
    const [w, h] = sprites.dims(p.kind);
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.x * 3.1 + p.y); ctx.scale(1, 0.45); ctx.globalAlpha = 0.75;
    ctx.drawImage(sprites.get(p.kind), -w / 2, -h / 2, w, h); ctx.restore();
    return;
  }
  if (p.kind !== 'bush' && p.kind !== 'hydrant') shadowEll(ctx, p.x, p.y, 0.5, 0.35, 0, 0.18);
  sprite(ctx, p.kind, p.x, p.y);
}

function drawZone(ctx: CanvasRenderingContext2D, z: Zone): void {
  ctx.fillStyle = pattern(ctx, `${z.kind}-zone`); ctx.fillRect(z.x, z.y, z.w, z.h);
  ctx.strokeStyle = z.kind === 'precinct' ? P.cruiserTrim : P.lane; ctx.lineWidth = 0.2; ctx.setLineDash([1, 0.8]);
  ctx.strokeRect(z.x + 0.3, z.y + 0.3, z.w - 0.6, z.h - 0.6); ctx.setLineDash([]);
  // entrance chevron on the facing edge
  const fx = z.facing === 1 ? z.x + z.w - 0.9 : z.facing === 3 ? z.x + 0.9 : z.x + z.w / 2;
  const fy = z.facing === 2 ? z.y + z.h - 0.9 : z.facing === 0 ? z.y + 0.9 : z.y + z.h / 2;
  ctx.save(); ctx.translate(fx, fy); ctx.rotate(dirAngle(z.facing)); ctx.fillStyle = P.cruiserTrim; ctx.globalAlpha = 0.6;
  ctx.beginPath(); ctx.moveTo(0.6, 0); ctx.lineTo(-0.4, -0.7); ctx.lineTo(-0.4, 0.7); ctx.fill(); ctx.restore(); ctx.globalAlpha = 1;
  const word = z.kind === 'gas' ? 'GAS' : z.kind === 'donut' ? 'DONUTS' : 'PRECINCT';
  ctx.font = '700 10px "Barlow Condensed", sans-serif';
  const m = ctx.measureText(word).width;
  const size = Math.min(10 * (z.w * 0.8) / m, z.h * 0.4, 4.5);
  ctx.font = `700 ${size}px "Barlow Condensed", sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  ctx.lineWidth = size * 0.2; ctx.strokeStyle = P.ink; ctx.strokeText(word, z.x + z.w / 2, z.y + z.h / 2);
  ctx.fillStyle = z.kind === 'precinct' ? P.cruiserBody : P.led; ctx.fillText(word, z.x + z.w / 2, z.y + z.h / 2);
}

function drawOffender(ctx: CanvasRenderingContext2D, o: Offender, now: number, talked: boolean): void {
  const name = o.onFoot || o.kind === 'hitchhiker' ? 'hitchhiker' : OFFENDER_SPRITE[o.kind];
  const foot = name === 'hitchhiker';
  const heading = foot ? dirAngle(o.dir) : o.heading;
  if (foot) shadowEll(ctx, o.x, o.y, 0.3, 0.4, heading, 0.2); else shadowEll(ctx, o.x, o.y, o.length * 0.52, o.width * 0.55, o.heading);
  const gone = o.status === 'arrested' || o.status === 'ticketed';
  if (o.kind === 'litterbug' && o.status === 'loose' && !foot) {  // litter trail cue: a dusty wisp behind
    ctx.fillStyle = 'rgba(233,226,207,0.28)';
    for (let i = 1; i <= 3; i++) { ctx.beginPath(); ctx.arc(o.x - Math.cos(o.heading) * (o.length * 0.5 + i * 0.7), o.y - Math.sin(o.heading) * (o.length * 0.5 + i * 0.7), 0.25 + i * 0.12, 0, 7); ctx.fill(); }
  }
  sprite(ctx, name, o.x, o.y, heading, 1, gone ? 0.85 : 1);
  if (o.status === 'disabled') { ctx.fillStyle = 'rgba(80,80,80,0.5)'; ctx.beginPath(); ctx.arc(o.x, o.y, 1.1 + Math.sin(now * 5) * 0.1, 0, 7); ctx.fill(); }
  if (talked) { ctx.strokeStyle = P.led; ctx.lineWidth = 0.18; ctx.setLineDash([0.6, 0.5]); ctx.beginPath(); ctx.arc(o.x, o.y, Math.max(o.length, o.width) * 0.62, 0, 7); ctx.stroke(); ctx.setLineDash([]); }
}

function drawPlayer(ctx: CanvasRenderingContext2D, s: GameState, now: number): void {
  const p = s.player;
  shadowEll(ctx, p.x, p.y, p.length * 0.52, p.width * 0.56, p.heading, 0.26);
  sprite(ctx, 'cruiser', p.x, p.y, p.heading);
  ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.heading);
  // light bar across the roof (perpendicular to the heading)
  const barX = p.length * 0.02;
  const on = p.siren;
  const phase = Math.floor(p.sirenTime * 6) % 2 === 0;
  const left = on ? phase : false, right = on ? !phase : false;
  ctx.fillStyle = '#20262e'; ctx.beginPath(); ctx.roundRect(barX - 0.3, -p.width * 0.36, 0.6, p.width * 0.72, 0.18); ctx.fill();
  ctx.fillStyle = left ? P.lightRed : '#6c3030'; ctx.beginPath(); ctx.roundRect(barX - 0.22, -p.width * 0.33, 0.44, p.width * 0.31, 0.12); ctx.fill();
  ctx.fillStyle = right ? P.lightBlue : '#2f4a73'; ctx.beginPath(); ctx.roundRect(barX - 0.22, p.width * 0.02, 0.44, p.width * 0.31, 0.12); ctx.fill();
  if (on) {
    for (const [lit, col, sy] of [[left, '255,77,77', -1], [right, '77,141,255', 1]] as const) {
      if (!lit) continue;
      const g = ctx.createRadialGradient(barX, sy * p.width * 0.18, 0.1, barX, sy * p.width * 0.18, 4.2);
      g.addColorStop(0, `rgba(${col},0.55)`); g.addColorStop(1, `rgba(${col},0)`);
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(barX, sy * p.width * 0.18, 4.2, 0, 7); ctx.fill();
    }
  }
  if (p.damage > 0.05) { ctx.fillStyle = `rgba(60,40,30,${Math.min(0.35, p.damage * 0.4)})`; ctx.beginPath(); ctx.roundRect(p.length * 0.28, -p.width * 0.4, p.length * 0.2, p.width * 0.8, 0.3); ctx.fill(); }
  ctx.restore();
  void now;
}

// ---------- title key art: a boulevard at golden hour ----------
export function drawTitleArt(ctx: CanvasRenderingContext2D, w: number, h: number, t: number): void {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const key = artImage(w > h * 1.15 ? 'title-key-art-wide' : 'title-key-art');
  if (key) {
    // cover-fit, anchored a little above centre so the cruiser stays clear of the buttons
    const k = Math.max(w / key.width, h / key.height);
    const dw = key.width * k, dh = key.height * k;
    ctx.drawImage(key, (w - dw) / 2, (h - dh) * 0.35, dw, dh);
    const g = ctx.createLinearGradient(0, h * 0.4, 0, h);
    g.addColorStop(0, 'rgba(16,40,44,0)'); g.addColorStop(0.45, 'rgba(16,40,44,0.55)'); g.addColorStop(1, 'rgba(16,40,44,0.9)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    return;
  }
  const hor = h * 0.46;
  const sky = ctx.createLinearGradient(0, 0, 0, hor);
  sky.addColorStop(0, '#f2b48a'); sky.addColorStop(0.55, '#f8d3a0'); sky.addColorStop(1, '#fbe6bf');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, w, hor);
  const sun = ctx.createRadialGradient(w * 0.62, hor, 0, w * 0.62, hor, Math.max(w, h) * 0.5);
  sun.addColorStop(0, 'rgba(255,236,190,0.95)'); sun.addColorStop(0.25, 'rgba(255,214,150,0.45)'); sun.addColorStop(1, 'rgba(255,200,140,0)');
  ctx.fillStyle = sun; ctx.fillRect(0, 0, w, hor + 4);
  // skyline silhouettes
  ctx.fillStyle = '#b98a78';
  let x = 0, k = 3;
  while (x < w) { k = (k * 1103515245 + 12345) & 0x7fffffff; const bw = w * (0.04 + (k % 50) / 1000), bh = h * (0.03 + ((k >> 8) % 60) / 1000); ctx.fillRect(x, hor - bh, bw, bh); x += bw + 2; }
  // ground
  ctx.fillStyle = '#c9a98a'; ctx.fillRect(0, hor, w, h - hor);
  // road in perspective
  const vx = w * 0.5, rb = w * 1.25;
  ctx.fillStyle = P.asphalt; ctx.beginPath(); ctx.moveTo(vx - 6, hor); ctx.lineTo(vx + 6, hor); ctx.lineTo(vx + rb / 2, h); ctx.lineTo(vx - rb / 2, h); ctx.closePath(); ctx.fill();
  ctx.fillStyle = P.sidewalk;
  for (const sgn of [-1, 1]) { ctx.beginPath(); ctx.moveTo(vx + sgn * 6, hor); ctx.lineTo(vx + sgn * 9, hor); ctx.lineTo(vx + sgn * (rb / 2 + w * 0.12), h); ctx.lineTo(vx + sgn * rb / 2, h); ctx.closePath(); ctx.fill(); }
  ctx.fillStyle = P.lane;
  for (let i = 0; i < 9; i++) {
    const f0 = ((i + (t * 0.6) % 1) / 9) ** 2.2, f1 = ((i + (t * 0.6) % 1 + 0.45) / 9) ** 2.2;
    const y0 = hor + (h - hor) * f0, y1 = hor + (h - hor) * f1;
    ctx.beginPath(); ctx.moveTo(vx - 1 - f0 * 14, y0); ctx.lineTo(vx + 1 + f0 * 14, y0); ctx.lineTo(vx + 1 + f1 * 14, y1); ctx.lineTo(vx - 1 - f1 * 14, y1); ctx.fill();
  }
  // palms
  for (const [fx0, side] of [[0.12, -1], [0.3, -1], [0.7, 1], [0.88, 1]] as const) {
    const px = w * fx0, base = hor + (h - hor) * (0.08 + Math.abs(fx0 - 0.5) * 0.5);
    const hgt = h * (0.2 - Math.abs(fx0 - 0.5) * 0.15);
    ctx.strokeStyle = '#4a3326'; ctx.lineWidth = Math.max(3, hgt * 0.05); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(px, base); ctx.quadraticCurveTo(px + side * hgt * 0.1, base - hgt * 0.5, px + side * hgt * 0.05, base - hgt); ctx.stroke();
    ctx.fillStyle = '#3a4a2e';
    for (let i = 0; i < 7; i++) { const a = -Math.PI + (i / 6) * Math.PI; ctx.beginPath(); ctx.moveTo(px + side * hgt * 0.05, base - hgt); ctx.quadraticCurveTo(px + Math.cos(a) * hgt * 0.3, base - hgt + Math.sin(a) * hgt * 0.2 - hgt * 0.1, px + Math.cos(a) * hgt * 0.45, base - hgt + hgt * 0.14); ctx.quadraticCurveTo(px + Math.cos(a) * hgt * 0.25, base - hgt - hgt * 0.02, px + side * hgt * 0.05, base - hgt); ctx.fill(); }
  }
  // cruiser silhouette, rear three-quarter from behind, centred on the lane
  const cw = Math.min(w * 0.36, 260), cy = h * 0.78, cx = vx;
  ctx.fillStyle = 'rgba(40,30,20,0.3)'; ctx.beginPath(); ctx.ellipse(cx + 8, cy + cw * 0.34, cw * 0.58, cw * 0.1, 0, 0, 7); ctx.fill();
  ctx.fillStyle = P.cruiserBody; ctx.beginPath(); ctx.roundRect(cx - cw / 2, cy - cw * 0.24, cw, cw * 0.5, cw * 0.1); ctx.fill();
  ctx.fillStyle = P.cruiserTrim; ctx.beginPath(); ctx.roundRect(cx - cw * 0.34, cy - cw * 0.45, cw * 0.68, cw * 0.28, cw * 0.08); ctx.fill();
  ctx.fillStyle = P.glass; ctx.beginPath(); ctx.roundRect(cx - cw * 0.28, cy - cw * 0.4, cw * 0.56, cw * 0.18, cw * 0.05); ctx.fill();
  const ph = Math.floor(t * 3) % 2 === 0;
  ctx.fillStyle = ph ? P.lightRed : '#6c3030'; ctx.fillRect(cx - cw * 0.2, cy - cw * 0.52, cw * 0.18, cw * 0.07);
  ctx.fillStyle = ph ? '#2f4a73' : P.lightBlue; ctx.fillRect(cx + cw * 0.02, cy - cw * 0.52, cw * 0.18, cw * 0.07);
  ctx.fillStyle = P.lightRed; ctx.fillRect(cx - cw * 0.46, cy - cw * 0.12, cw * 0.14, cw * 0.07); ctx.fillRect(cx + cw * 0.32, cy - cw * 0.12, cw * 0.14, cw * 0.07);
  ctx.fillStyle = P.cruiserTrim; ctx.fillRect(cx - cw * 0.5, cy + cw * 0.08, cw, cw * 0.05);
  // warm veil for text legibility
  const veil = ctx.createLinearGradient(0, 0, 0, h); veil.addColorStop(0, 'rgba(22,58,63,0.35)'); veil.addColorStop(0.5, 'rgba(22,58,63,0.1)'); veil.addColorStop(1, 'rgba(22,58,63,0.45)');
  ctx.fillStyle = veil; ctx.fillRect(0, 0, w, h);
}
