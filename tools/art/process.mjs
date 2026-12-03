// Cut out, trim and size the picked candidates into public/art/<name>.webp and public/art/index.json.
// Usage: node tools/art/process.mjs [name ...]   (reads tools/art/picks.json: { "<name>": <candidate index> | {"pick": i, "flip": true, "pad": 0.04} })
// cutout: flood-fill key from the four corners (tolerance), feather, trim, square pad; tile: centre crop; full: resize to px wide.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const names = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const manifest = JSON.parse(fs.readFileSync(new URL('./manifest.json', import.meta.url), 'utf8'));
const picksPath = new URL('./picks.json', import.meta.url);
const picks = fs.existsSync(picksPath) ? JSON.parse(fs.readFileSync(picksPath, 'utf8')) : {};
const RAW = path.resolve('art-raw');
const OUT = path.resolve('public/art');
fs.mkdirSync(OUT, { recursive: true });
const index = fs.existsSync(path.join(OUT, 'index.json')) ? JSON.parse(fs.readFileSync(path.join(OUT, 'index.json'), 'utf8')) : {};

function keyFloodFill(data, w, h, tol, erode) {
  // data: RGBA. Flood from corners over pixels within `tol` of the corner colour; those become alpha 0.
  const idx = (x, y) => (y * w + x) * 4;
  const seen = new Uint8Array(w * h);
  const stack = [];
  const corners = [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]];
  for (const [cx, cy] of corners) {
    const i = idx(cx, cy); const r = data[i], g = data[i + 1], b = data[i + 2];
    stack.push([cx, cy, r, g, b]);
  }
  while (stack.length) {
    const [x, y, r, g, b] = stack.pop();
    if (x < 0 || y < 0 || x >= w || y >= h) continue;
    const p = y * w + x; if (seen[p]) continue;
    const i = p * 4;
    const d = Math.abs(data[i] - r) + Math.abs(data[i + 1] - g) + Math.abs(data[i + 2] - b);
    if (d > tol) continue;
    seen[p] = 1; data[i + 3] = 0;
    stack.push([x + 1, y, r, g, b], [x - 1, y, r, g, b], [x, y + 1, r, g, b], [x, y - 1, r, g, b]);
  }
  return finishKey(data, seen, w, h, erode);
}

function keyChroma(data, w, h, erode) {
  // Green screen: a pixel is background when green clearly dominates red and blue, at any brightness (so cast shadows go too).
  const n = w * h;
  const seen = new Uint8Array(n);
  for (let p = 0; p < n; p++) {
    const i = p * 4, r = data[i], g = data[i + 1], b = data[i + 2];
    const m = Math.max(r, b);
    if (g > 40 && g > m * 1.25 && g - m > 25) { seen[p] = 1; data[i + 3] = 0; }
  }
  // despill: a kept pixel never keeps more green than its red or blue (kills the green fringe and glass tint)
  for (let p = 0; p < n; p++) {
    if (seen[p]) continue;
    const i = p * 4, m = Math.max(data[i], data[i + 2]);
    if (data[i + 1] > m) data[i + 1] = m;
  }
  return finishKey(data, seen, w, h, erode);
}

function finishKey(data, seen, w, h, erode) {
  // erode the edge by `erode` pixels (kills the fringe left by the key colour), then feather one pixel
  let keyed = seen;
  for (let e = 0; e < erode; e++) {
    const next = new Uint8Array(keyed);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const p = y * w + x; if (keyed[p]) continue;
      if (keyed[p - 1] || keyed[p + 1] || keyed[p - w] || keyed[p + w]) { next[p] = 1; data[p * 4 + 3] = 0; }
    }
    keyed = next;
  }
  const out = Buffer.from(data);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const p = y * w + x; if (keyed[p]) continue;
    const nb = keyed[p - 1] + keyed[p + 1] + keyed[p - w] + keyed[p + w];
    if (nb) out[p * 4 + 3] = Math.round(255 * (1 - nb / 5));
  }
  return out;
}

for (const a of manifest.assets) {
  if (names.length && !names.includes(a.name)) continue;
  const pk = picks[a.name];
  if (pk === undefined) { console.log(`no pick for ${a.name}`); continue; }
  const pick = typeof pk === 'number' ? { pick: pk } : pk;
  const src = path.join(RAW, a.name, `cand-${pick.pick}.png`);
  if (!fs.existsSync(src)) { console.log(`missing ${src}`); continue; }
  let img = sharp(src);
  if (pick.flip) img = img.rotate(180);
  const dest = path.join(OUT, `${a.name}.webp`);
  if (a.frame === 'cutout') {
    const { data, info } = await img.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const keyed = a.bg === 'green' ? keyChroma(data, info.width, info.height, pick.erode ?? 1) : keyFloodFill(data, info.width, info.height, pick.tol ?? 60, pick.erode ?? 1);
    const pad = Math.round((pick.pad ?? 0.04) * a.px);
    await sharp(keyed, { raw: { width: info.width, height: info.height, channels: 4 } })
      .trim({ threshold: 8 })
      .resize(a.px - 2 * pad, a.px - 2 * pad, { fit: 'inside', kernel: 'lanczos3' })
      .extend({ top: pad, bottom: pad, left: pad, right: pad, background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .webp({ quality: 92, alphaQuality: 90 }).toFile(dest);
  } else if (a.frame === 'tile') {
    const meta = await img.metadata();
    const s = Math.round(Math.min(meta.width, meta.height) * 0.82);
    await img.extract({ left: Math.round((meta.width - s) / 2), top: Math.round((meta.height - s) / 2), width: s, height: s })
      .resize(a.px, a.px, { kernel: 'lanczos3' }).webp({ quality: 88 }).toFile(dest);
  } else {
    await img.resize({ width: a.px, kernel: 'lanczos3' }).webp({ quality: 88 }).toFile(dest);
  }
  const meta = await sharp(dest).metadata();
  index[a.name] = { file: `art/${a.name}.webp`, w: meta.width, h: meta.height, frame: a.frame, pick: pick.pick };
  console.log(`${a.name} -> ${path.relative(process.cwd(), dest)} ${meta.width}x${meta.height}`);
}
fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(index, null, 2));
