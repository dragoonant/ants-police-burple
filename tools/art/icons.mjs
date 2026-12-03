// Renders the PWA icons from public/favicon.svg with sharp. Run: node tools/art/icons.mjs
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../..');
const svg = resolve(root, 'public/favicon.svg');
const out = resolve(root, 'public/icons');
mkdirSync(out, { recursive: true });

async function plain(size, name) {
  await sharp(svg, { density: Math.ceil((size / 64) * 72) }).resize(size, size).png().toFile(resolve(out, name));
}
// maskable: the badge on a full-bleed console-teal square, art inside the 80% safe zone
async function maskable(size, name) {
  const inner = Math.round(size * 0.78);
  const badge = await sharp(svg, { density: Math.ceil((inner / 64) * 72) }).resize(inner, inner).png().toBuffer();
  await sharp({ create: { width: size, height: size, channels: 4, background: '#163a3f' } })
    .composite([{ input: badge, gravity: 'centre' }]).png().toFile(resolve(out, name));
}
await plain(192, 'icon-192.png');
await plain(512, 'icon-512.png');
await plain(180, 'apple-touch-icon.png');
await maskable(512, 'icon-512-maskable.png');
console.log('icons written to public/icons');
