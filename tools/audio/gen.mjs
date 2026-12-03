// Generate every sound in tools/audio/manifest.json through the local Audio Studio, convert to .m4a (AAC) and .ogg,
// level to one loudness, and write public/audio/index.json. One GPU job at a time (rule 10). Idempotent per file.
// Usage: node tools/audio/gen.mjs [--only sfx|music|voice] [--name x] [--force] [--dry-run] [--reroll n]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { AUDIO, up, setFreeAfter, run } from '../studio.mjs';

const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const only = opt('--only', '');
const onlyName = opt('--name', '');
const reroll = +opt('--reroll', 0);
const manifest = JSON.parse(fs.readFileSync(new URL('./manifest.json', import.meta.url), 'utf8'));
const RAW = path.resolve('audio-raw');
const OUT = path.resolve('public/audio');
fs.mkdirSync(OUT, { recursive: true });
const indexPath = path.join(OUT, 'index.json');
const index = fs.existsSync(indexPath) ? JSON.parse(fs.readFileSync(indexPath, 'utf8')) : { sfx: {}, music: {}, voice: {} };

const hash = (s) => { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0) + reroll; };

function encode(src, stem, { loop = false, targetLufs = -16 } = {}) {
  // loudnorm to one loudness; loops get no fade, one-shots get a 10 ms fade in/out to kill clicks
  const m4a = path.join(OUT, `${stem}.m4a`), ogg = path.join(OUT, `${stem}.ogg`);
  fs.mkdirSync(path.dirname(m4a), { recursive: true });
  const af = [`loudnorm=I=${targetLufs}:TP=-1.5:LRA=11`, ...(loop ? [] : ['afade=t=in:d=0.01', 'areverse', 'afade=t=in:d=0.01', 'areverse'])].join(',');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', src, '-af', af, '-c:a', 'aac', '-b:a', '128k', m4a]);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', src, '-af', af, '-c:a', 'libvorbis', '-q:a', '5', ogg]);
  return { m4a: path.relative(path.resolve('public'), m4a).replace(/\\/g, '/'), ogg: path.relative(path.resolve('public'), ogg).replace(/\\/g, '/') };
}

if (!flag('--dry-run') && !(await up(AUDIO))) { console.error(`Audio Studio is not up at ${AUDIO}. Start it with remote/studios.ps1 start -Only audio in the studio repo.`); process.exit(2); }
if (!flag('--dry-run')) await setFreeAfter(AUDIO, false);
const save = () => fs.writeFileSync(indexPath, JSON.stringify(index, null, 2));

if (!only || only === 'sfx') for (const s of manifest.sfx) {
  if (onlyName && s.name !== onlyName) continue;
  const files = [];
  for (let t = 0; t < s.takes; t++) {
    const stem = `sfx/${s.name}-${t}`;
    if (index.sfx[s.name]?.files?.[t] && !flag('--force')) { files.push(index.sfx[s.name].files[t]); continue; }
    if (flag('--dry-run')) { console.log(`[dry] sfx ${stem}: ${s.prompt}`); continue; }
    process.stdout.write(`${stem} ... `);
    const seed = hash(`${s.name}-${t}`);
    const res = await run(AUDIO, { mode: 'sfx', prompt: s.prompt, seconds: s.seconds, steps: 50, guidance: 5, batch: 1, seed }, path.join(RAW, 'sfx'), `${s.name}-${t}`);
    files.push({ ...encode(res.files[0], stem, { loop: !!s.loop }), seed });
    index.sfx[s.name] = { files, loop: !!s.loop }; save();
    console.log('ok');
  }
  if (files.length) index.sfx[s.name] = { files, loop: !!s.loop };
  save();
}

if (!only || only === 'music') for (const m of manifest.music) {
  if (onlyName && m.name !== onlyName) continue;
  const stem = `music/${m.name}`;
  if (index.music[m.name] && !flag('--force')) continue;
  if (flag('--dry-run')) { console.log(`[dry] music ${stem}: ${m.prompt}`); continue; }
  process.stdout.write(`${stem} ... `);
  const seed = hash(m.name);
  const res = await run(AUDIO, { mode: 'music', prompt: m.prompt, lyrics: '[Instrumental]', duration: m.duration, steps: 8, bpm: m.bpm, key: m.key, timesig: '4', batch: 1, seed }, path.join(RAW, 'music'), m.name, { timeoutMs: 20 * 60_000 });
  index.music[m.name] = { ...encode(res.files[0], stem, { loop: !!m.loop, targetLufs: -18 }), loop: !!m.loop, seed }; save();
  console.log('ok');
}

if (!only || only === 'voice') for (const l of manifest.voice.lines) {
  if (onlyName && l.name !== onlyName) continue;
  const stem = `voice/${l.name}`;
  if (index.voice[l.name] && !flag('--force')) continue;
  if (flag('--dry-run')) { console.log(`[dry] voice ${stem}: ${l.text}`); continue; }
  process.stdout.write(`${stem} ... `);
  const seed = hash('dispatcher');
  const res = await run(AUDIO, { mode: 'voice', model: manifest.voice.model, text: l.text, instruct: manifest.voice.instruct, language: 'English', seed }, path.join(RAW, 'voice'), l.name);
  index.voice[l.name] = { ...encode(res.files[0], stem, { targetLufs: -16 }), text: l.text, seed }; save();
  console.log('ok');
}
if (!flag('--dry-run')) await setFreeAfter(AUDIO, true);
console.log('done');
