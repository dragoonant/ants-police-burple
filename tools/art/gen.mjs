// Generate candidates for every asset in tools/art/manifest.json through the local Flux Studio (FLUX.2 klein).
// Usage: node tools/art/gen.mjs [name ...] [--batch 4] [--force] [--dry-run] [--only-missing]
// Output: art-raw/<name>/cand-<i>.png, art-raw/<name>/job.json (prompt, seed, job id), art-raw/<name>/sheet.png
// One GPU job at a time (rule 10). Idempotent: skips assets that already have candidates unless --force.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { FLUX, up, setFreeAfter, run } from '../studio.mjs';

const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const names = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1] === '--batch'));
const batch = +opt('--batch', 4);
const manifest = JSON.parse(fs.readFileSync(new URL('./manifest.json', import.meta.url), 'utf8'));
const RAW = path.resolve('art-raw');
const todo = manifest.assets.filter((a) => !names.length || names.includes(a.name));

const tailFor = (a) => a.frame === 'cutout' ? manifest.common.cutoutTail : a.frame === 'tile' ? manifest.common.tileTail : a.name.startsWith('mugshot') ? manifest.common.portraitTail : '';

async function sheet(dir, files, label) {
  const tiles = await Promise.all(files.map((f) => sharp(f).resize(384, 384, { fit: 'inside', background: '#ffffff' }).extend({ top: 0, bottom: 0, left: 0, right: 0 }).png().toBuffer()));
  const cols = Math.min(4, tiles.length);
  const rows = Math.ceil(tiles.length / cols);
  const comps = tiles.map((t, i) => ({ input: t, left: (i % cols) * 400 + 8, top: Math.floor(i / cols) * 420 + 28 }));
  const svg = Buffer.from(`<svg width="${cols * 400}" height="${rows * 420}"><text x="8" y="20" font-family="sans-serif" font-size="16">${label}</text>${tiles.map((_, i) => `<text x="${(i % cols) * 400 + 8}" y="${Math.floor(i / cols) * 420 + 418}" font-family="sans-serif" font-size="14">#${i}</text>`).join('')}</svg>`);
  await sharp({ create: { width: cols * 400, height: rows * 420, channels: 3, background: '#dddddd' } }).composite([{ input: svg, left: 0, top: 0 }, ...comps]).png().toFile(path.join(dir, 'sheet.png'));
}

if (!(await up(FLUX))) { console.error(`Flux Studio is not up at ${FLUX}. Start it with remote/studios.ps1 start -Only flux in the studio repo.`); process.exit(2); }
await setFreeAfter(FLUX, false);
let n = 0;
for (const a of todo) {
  const dir = path.join(RAW, a.name);
  const have = fs.existsSync(dir) && fs.readdirSync(dir).some((f) => f.startsWith('cand-'));
  if (have && !flag('--force')) { if (!flag('--only-missing')) console.log(`skip ${a.name} (has candidates)`); continue; }
  let prompt = a.prompt + tailFor(a);
  if (a.bg === 'green') prompt = prompt.replace('plain pure white background', 'plain flat uniform bright green background like a chroma key screen');
  if (flag('--dry-run')) { console.log(`[dry] ${a.name} (${a.aspect}) ${prompt}`); continue; }
  fs.mkdirSync(dir, { recursive: true });
  for (const f of fs.readdirSync(dir)) fs.unlinkSync(path.join(dir, f));
  const t0 = Date.now();
  process.stdout.write(`${a.name} ... `);
  const res = await run(FLUX, { model: 'klein', mode: 't2i', prompt, aspect: a.aspect, megapixels: 1, batch }, dir, 'cand', { onPhase: (j) => process.stdout.write(`${j.phase} `) });
  fs.writeFileSync(path.join(dir, 'job.json'), JSON.stringify({ name: a.name, prompt, aspect: a.aspect, batch, seed: res.seed, job: res.id, at: new Date().toISOString() }, null, 2));
  await sheet(dir, res.files, `${a.name}  seed ${res.seed}`);
  console.log(`${res.files.length} candidates in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  n++;
}
await setFreeAfter(FLUX, true);
console.log(`done: ${n} assets generated`);
