// Procedural vector stand-ins (UI-9), pre-rendered per device pixel ratio behind one interface.
// M3 swaps generated images in at the same names; the renderer only calls sprites.get / sprites.dims.
import { P } from './palette';

type Draw = (c: CanvasRenderingContext2D, w: number, h: number) => void;

/** Sprite size in metres (vehicles/people face east; tiles repeat every `w` metres). */
const DIMS: Record<string, [number, number]> = {};
const store = new Map<string, HTMLCanvasElement>();
let ppm = 24;
export let version = 0;

function seeded(seed: number) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

function make(name: string, w: number, h: number, draw: Draw): void {
  DIMS[name] = [w, h];
  const cv = document.createElement('canvas');
  cv.width = Math.max(2, Math.ceil(w * ppm)); cv.height = Math.max(2, Math.ceil(h * ppm));
  const c = cv.getContext('2d')!;
  c.scale(cv.width / w, cv.height / h);
  draw(c, w, h);
  store.set(name, cv);
}
function rr(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  c.beginPath(); c.roundRect(x, y, w, h, r);
}
function ell(c: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, rot = 0): void {
  c.beginPath(); c.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
}

interface CarLook { len: number; wid: number; body: string; trim?: string; roof?: string; stripe?: string; box?: boolean; bed?: boolean; sport?: boolean }
function car(name: string, k: CarLook): void {
  make(name, k.len, k.wid, (c, w, h) => {
    const r = Math.min(w, h) * 0.28;
    c.fillStyle = k.body; rr(c, 0.05, 0.05, w - 0.1, h - 0.1, r); c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.28)'; c.lineWidth = 0.07; c.stroke();
    if (k.stripe) {
      c.fillStyle = k.stripe;
      c.fillRect(w * 0.1, h * 0.38, w * 0.8, h * 0.07); c.fillRect(w * 0.1, h * 0.55, w * 0.8, h * 0.07);
    }
    if (k.trim) { c.fillStyle = k.trim; rr(c, w * 0.34, 0.05, w * 0.32, h - 0.1, 0.1); c.fill(); }
    // cabin glass and roof
    const cx0 = k.box ? w * 0.12 : k.bed ? w * 0.18 : w * 0.3, cx1 = k.box ? w * 0.88 : k.bed ? w * 0.52 : w * 0.78;
    c.fillStyle = P.glass; rr(c, cx0, h * 0.14, cx1 - cx0, h * 0.72, h * 0.18); c.fill();
    c.fillStyle = k.roof ?? k.body; rr(c, cx0 + (cx1 - cx0) * 0.22, h * 0.2, (cx1 - cx0) * (k.box ? 0.62 : 0.5), h * 0.6, h * 0.12); c.fill();
    if (k.bed) { c.fillStyle = 'rgba(0,0,0,0.25)'; rr(c, w * 0.58, h * 0.14, w * 0.34, h * 0.72, 0.1); c.fill(); }
    // lamps
    c.fillStyle = '#fff6cf'; c.fillRect(w - 0.28, h * 0.12, 0.2, h * 0.16); c.fillRect(w - 0.28, h * 0.72, 0.2, h * 0.16);
    c.fillStyle = P.lightRed; c.fillRect(0.08, h * 0.12, 0.16, h * 0.14); c.fillRect(0.08, h * 0.74, 0.16, h * 0.14);
  });
}

function person(name: string, cloth: string, skin: string, thumb = false): void {
  make(name, 1.0, thumb ? 1.5 : 1.0, (c, w, h) => {
    const cy = h / 2;
    c.fillStyle = cloth; ell(c, w * 0.46, cy, 0.2, 0.38); c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.3)'; c.lineWidth = 0.05; c.stroke();
    c.fillStyle = skin; c.beginPath(); c.arc(w * 0.58, cy, 0.17, 0, 7); c.fill();
    c.fillStyle = P.shade; c.beginPath(); c.arc(w * 0.52, cy, 0.17, Math.PI * 0.55, Math.PI * 1.45); c.fill();
    if (thumb) {
      c.strokeStyle = cloth; c.lineWidth = 0.14; c.lineCap = 'round';
      c.beginPath(); c.moveTo(w * 0.5, cy - 0.3); c.lineTo(w * 0.7, 0.35); c.stroke();
      c.strokeStyle = skin; c.lineWidth = 0.12;
      c.beginPath(); c.moveTo(w * 0.7, 0.35); c.lineTo(w * 0.7, 0.12); c.stroke();
    }
  });
}

function tile(name: string, draw: Draw, size = 4): void { make(name, size, size, draw); }

function build(): void {
  store.clear();
  // vehicles
  car('cruiser', { len: 4.7, wid: 2.0, body: P.cruiserBody, trim: P.cruiserTrim, roof: P.cruiserBody });
  P.car.forEach((col, i) => car(`civilian-${i}`, { len: 4.4, wid: 1.9, body: col }));
  car('van', { len: 5.4, wid: 2.1, body: '#e8e4d8', box: true, trim: undefined });
  car('pickup', { len: 5.0, wid: 2.0, body: '#b8793f', bed: true });
  car('offender-litterbug', { len: 4.5, wid: 1.9, body: '#cdb98a', stripe: undefined });
  car('offender-speeder', { len: 4.6, wid: 1.9, body: '#f0a53a', stripe: '#fff6e0', sport: true });
  car('offender-drunk', { len: 4.6, wid: 1.95, body: '#6aa07a', roof: '#86bb94' });
  car('offender-honker', { len: 4.4, wid: 1.9, body: '#e5c946', trim: '#1b1b1b', roof: '#f2dc6b' });
  car('offender-wanted', { len: 4.9, wid: 2.0, body: '#7a1f24', stripe: '#16110f', roof: '#5f171b' });
  P.cloth.forEach((cl, i) => person(`pedestrian-${i}`, cl, P.skin[i % 4]));
  person('hitchhiker', '#3f7cc4', P.skin[1], true);

  // props (top-down)
  make('palm', 4.6, 4.6, (c, w, h) => {
    c.translate(w / 2, h / 2);
    for (let i = 0; i < 9; i++) {
      c.save(); c.rotate((i / 9) * Math.PI * 2);
      c.fillStyle = i % 2 ? '#4f8a3c' : '#5f9c47';
      c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(1.2, -0.55, 2.2, 0); c.quadraticCurveTo(1.2, 0.5, 0, 0); c.fill();
      c.strokeStyle = 'rgba(0,0,0,0.18)'; c.lineWidth = 0.04; c.beginPath(); c.moveTo(0, 0); c.lineTo(2.1, 0); c.stroke();
      c.restore();
    }
    c.fillStyle = '#7a5a36'; c.beginPath(); c.arc(0, 0, 0.3, 0, 7); c.fill();
  });
  make('tree', 4.0, 4.0, (c, w, h) => {
    const rnd = seeded(7);
    const pts: [number, number, number, string][] = [[0, 0, 1.7, '#5c8c43'], [-0.6, -0.5, 1.1, '#6b9c4e'], [0.6, 0.4, 1.2, '#4f7f3a'], [0.3, -0.7, 0.8, '#78a85a']];
    for (const [x, y, r, col] of pts) { c.fillStyle = col; c.beginPath(); c.arc(w / 2 + x, h / 2 + y, r, 0, 7); c.fill(); }
    c.fillStyle = 'rgba(255,255,255,0.12)';
    for (let i = 0; i < 14; i++) { c.beginPath(); c.arc(w / 2 + (rnd() - 0.5) * 2.4, h / 2 + (rnd() - 0.5) * 2.4, 0.12, 0, 7); c.fill(); }
  });
  make('bush', 1.8, 1.8, (c, w, h) => {
    c.fillStyle = '#6c9a4a'; c.beginPath(); c.arc(w / 2, h / 2, 0.8, 0, 7); c.fill();
    c.fillStyle = '#7fae5a'; c.beginPath(); c.arc(w / 2 - 0.2, h / 2 - 0.2, 0.45, 0, 7); c.fill();
    c.fillStyle = '#e48a86'; for (const [x, y] of [[0.3, 0.2], [-0.1, 0.4], [0.2, -0.3]]) { c.beginPath(); c.arc(w / 2 + x, h / 2 + y, 0.1, 0, 7); c.fill(); }
  });
  make('hydrant', 0.9, 0.9, (c, w, h) => {
    c.fillStyle = '#c8402f'; c.beginPath(); c.arc(w / 2, h / 2, 0.3, 0, 7); c.fill();
    c.fillRect(w / 2 - 0.42, h / 2 - 0.1, 0.84, 0.2);
    c.fillStyle = '#e4d6a8'; c.beginPath(); c.arc(w / 2, h / 2, 0.15, 0, 7); c.fill();
  });
  make('lamp', 1.4, 1.4, (c, w, h) => {
    c.strokeStyle = '#59595a'; c.lineWidth = 0.12; c.beginPath(); c.moveTo(w / 2, h / 2); c.lineTo(w / 2 + 0.6, h / 2); c.stroke();
    c.fillStyle = '#6e6e70'; c.beginPath(); c.arc(w / 2, h / 2, 0.18, 0, 7); c.fill();
    c.fillStyle = '#fff1b8'; rr(c, w / 2 + 0.45, h / 2 - 0.12, 0.3, 0.24, 0.08); c.fill();
  });
  make('sign', 1.2, 1.2, (c, w, h) => {
    c.fillStyle = '#59595a'; c.beginPath(); c.arc(w / 2, h / 2, 0.1, 0, 7); c.fill();
    c.fillStyle = P.paper; rr(c, w / 2 - 0.08, h / 2 - 0.45, 0.16, 0.9, 0.04); c.fill();
    c.fillStyle = P.alert; c.fillRect(w / 2 - 0.08, h / 2 - 0.45, 0.16, 0.3);
  });
  make('cactus', 1.6, 1.6, (c, w, h) => {
    c.fillStyle = '#5f9a63'; c.strokeStyle = '#497a4e'; c.lineWidth = 0.05;
    for (const [x, y, ww, hh] of [[-0.14, -0.6, 0.28, 1.2], [-0.6, -0.14, 1.2, 0.28], [0.35, -0.4, 0.22, 0.3]] as const) { rr(c, w / 2 + x, h / 2 + y, ww, hh, 0.13); c.fill(); c.stroke(); }
    c.fillStyle = '#f2d4e2'; c.beginPath(); c.arc(w / 2, h / 2, 0.08, 0, 7); c.fill();
  });
  make('litter', 0.9, 0.9, (c, w, h) => {
    c.save(); c.translate(w / 2, h / 2);
    c.fillStyle = P.paper; c.rotate(0.5); c.fillRect(-0.22, -0.14, 0.4, 0.26);
    c.rotate(-1.1); c.fillStyle = '#e8d27a'; c.fillRect(0.05, 0.02, 0.28, 0.2);
    c.fillStyle = '#7fb3c7'; c.fillRect(-0.3, -0.2, 0.18, 0.12);
    c.restore();
  });

  // ground tiles (repeat every 4 m)
  tile('asphalt', (c, w, h) => {
    c.fillStyle = P.asphalt; c.fillRect(0, 0, w, h);
    const r = seeded(11);
    for (let i = 0; i < 110; i++) { c.fillStyle = r() > 0.5 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.08)'; c.fillRect(r() * w, r() * h, 0.06 + r() * 0.1, 0.06 + r() * 0.1); }
  });
  tile('sidewalk', (c, w, h) => {
    c.fillStyle = P.sidewalk; c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(0,0,0,0.12)'; c.lineWidth = 0.05;
    for (let i = 0; i <= 2; i++) { c.beginPath(); c.moveTo(i * 2, 0); c.lineTo(i * 2, h); c.moveTo(0, i * 2); c.lineTo(w, i * 2); c.stroke(); }
  });
  tile('grass', (c, w, h) => {
    c.fillStyle = P.grass; c.fillRect(0, 0, w, h);
    const r = seeded(5);
    for (let i = 0; i < 90; i++) { c.fillStyle = r() > 0.5 ? 'rgba(255,255,255,0.09)' : 'rgba(40,70,20,0.12)'; c.fillRect(r() * w, r() * h, 0.05, 0.16); }
  });
  tile('sand', (c, w, h) => {
    c.fillStyle = P.sand; c.fillRect(0, 0, w, h);
    const r = seeded(9);
    for (let i = 0; i < 100; i++) { c.fillStyle = r() > 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(120,90,40,0.1)'; c.fillRect(r() * w, r() * h, 0.07, 0.07); }
    c.strokeStyle = 'rgba(255,255,255,0.45)'; c.lineWidth = 0.08; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, h); c.stroke();
  });
  tile('pool', (c, w, h) => {
    c.fillStyle = P.pool; c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(255,255,255,0.4)'; c.lineWidth = 0.08;
    for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(0, 0.5 + i); c.bezierCurveTo(1, 0.1 + i, 2, 0.9 + i, 4, 0.5 + i); c.stroke(); }
  });
  const roofBase = [P.roofTerracotta, P.roofSand, P.roofGrey, P.roofTerracotta, P.roofSand, P.roofGrey];
  roofBase.forEach((col, i) => tile(`roof-${i}`, (c, w, h) => {
    c.fillStyle = col; c.fillRect(0, 0, w, h);
    if (i < 3) { // ridged tiles
      c.strokeStyle = 'rgba(0,0,0,0.14)'; c.lineWidth = 0.06;
      for (let y = 0; y < h; y += 0.5) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
      c.strokeStyle = 'rgba(255,255,255,0.12)';
      for (let y = 0.25; y < h; y += 0.5) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
    } else { // flat roofs with fittings
      c.fillStyle = 'rgba(0,0,0,0.1)'; c.fillRect(0, 0, w, 0.12); c.fillRect(0, 0, 0.12, h);
      c.fillStyle = 'rgba(255,255,255,0.35)'; rr(c, 0.7, 0.8, 1.1, 0.9, 0.1); c.fill();
      c.fillStyle = 'rgba(0,0,0,0.22)'; c.beginPath(); c.arc(2.9, 2.7, 0.45, 0, 7); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.3)'; c.beginPath(); c.arc(2.9, 2.7, 0.3, 0, 7); c.fill();
    }
  }));
  tile('gas-zone', (c, w, h) => {
    c.fillStyle = '#a7a6a2'; c.fillRect(0, 0, w, h);
    c.fillStyle = P.led; for (let i = -1; i < 6; i++) { c.save(); c.translate(i, 0); c.beginPath(); c.moveTo(0, h); c.lineTo(0.35, h); c.lineTo(0.35 + 0.5, h - 0.5); c.lineTo(0.5, h - 0.5); c.fill(); c.restore(); }
    c.fillStyle = 'rgba(0,0,0,0.08)'; c.fillRect(0, 0, w, 0.1);
  });
  tile('donut-zone', (c, w, h) => {
    c.fillStyle = '#e9b8c2'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#f6e2c4'; c.fillRect(0, 0, w / 2, h / 2); c.fillRect(w / 2, h / 2, w / 2, h / 2);
  });
  tile('precinct-zone', (c, w, h) => {
    c.fillStyle = '#8b9bb4'; c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(31,47,74,0.35)'; c.lineWidth = 0.1; c.strokeRect(0.05, 0.05, w - 0.1, h - 0.1);
  });
}


// ---------- generated art (M3): public/art/index.json, same names as the stand-ins ----------
interface ArtEntry { file: string; w: number; h: number; frame: 'cutout' | 'tile' | 'full' }
const images = new Map<string, HTMLImageElement>();
let artIndex: Record<string, ArtEntry> = {};
/** Names drawn nose-up in the art; the renderer wants them facing east. */
const ROTATE = /^(cruiser|civilian-|van$|pickup$|offender-|pedestrian-)/;
/** Repeat length in metres for generated tiles (the stand-ins repeat every 4 m). */
const TILE_M: Record<string, number> = { asphalt: 6, grass: 6, sand: 6, sidewalk: 3 };
/** Generated images that read worse than the stand-in at game scale (the model draws grass as a radial close-up). */
const SKIP = new Set(['grass']);

async function loadArt(): Promise<void> {
  try {
    const res = await fetch('./art/index.json', { cache: 'force-cache' });
    if (!res.ok) return;
    artIndex = (await res.json()) as Record<string, ArtEntry>;
  } catch { return; }
  await Promise.all(Object.entries(artIndex).map(([name, e]) => new Promise<void>((resolve) => {
    const img = new Image();
    img.onload = () => { images.set(name, img); resolve(); };
    img.onerror = () => resolve();
    img.src = './' + e.file;
  })));
}

/** Redraw every stand-in that has a generated image, at the current pixel density. */
function applyArt(): void {
  for (const [name, img] of images) {
    const e = artIndex[name];
    const dims = DIMS[name];
    if (!e || !dims || e.frame === 'full' || SKIP.has(name)) continue;
    const [w, h] = dims;
    const cv = document.createElement('canvas');
    cv.width = Math.max(2, Math.ceil(w * ppm)); cv.height = Math.max(2, Math.ceil(h * ppm));
    const c = cv.getContext('2d')!;
    if (e.frame === 'tile') {
      const m = TILE_M[name] ?? w;
      if (m !== w) { DIMS[name] = [m, m]; cv.width = Math.ceil(m * ppm); cv.height = Math.ceil(m * ppm); }
      c.drawImage(img, 0, 0, cv.width, cv.height);
    } else if (ROTATE.test(name) && img.height > img.width) {
      // portrait cutout, nose up -> rotate a quarter turn so the nose points +x
      const k = Math.min(cv.width / img.height, cv.height / img.width);
      c.translate(cv.width / 2, cv.height / 2); c.rotate(Math.PI / 2);
      c.drawImage(img, -img.width * k / 2, -img.height * k / 2, img.width * k, img.height * k);
    } else {
      const k = Math.min(cv.width / img.width, cv.height / img.height);
      c.drawImage(img, (cv.width - img.width * k) / 2, (cv.height - img.height * k) / 2, img.width * k, img.height * k);
    }
    store.set(name, cv);
  }
}

/** A generated full-frame image (mugshots, title key art) or null while the stand-ins are in use. */
export function artImage(name: string): HTMLImageElement | null { return images.get(name) ?? null; }

export const sprites = {
  ready: loadArt().then(() => { if (store.size) { applyArt(); version++; } }),
  get version() { return version; },
  /** Rebuild for a device pixel ratio. M3 replaces `build` with an image loader behind the same names. */
  rebuild(dpr: number): void {
    const next = Math.min(3, Math.max(1, dpr));
    if (store.size && next * 24 === ppm) return;
    ppm = next * 24; build(); applyArt(); version++;
  },
  get(name: string): CanvasImageSource {
    const s = store.get(name) ?? store.get('asphalt');
    if (!s) throw new Error('sprites not built');
    return s;
  },
  has(name: string): boolean { return store.has(name); },
  /** Natural size in metres. */
  dims(name: string): [number, number] { return DIMS[name] ?? [1, 1]; },
};
