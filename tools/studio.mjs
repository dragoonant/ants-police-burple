// Shared client for the local AI studios (Flux Studio 7880, Audio Studio 7890).
// API per tabletop-kb local-ai-studios.md and the studios' server.js (read 2026-12-02):
//   POST /api/jobs -> job {id,status}; GET /api/jobs/<id> -> {status: queued|running|done|failed|cancelled, images|audios: [name]}
//   GET /files/<id>/<name> -> bytes.  POST /api/settings {freeAfter:false} keeps the model loaded for a batch.
import fs from 'node:fs';
import path from 'node:path';

export const FLUX = 'http://127.0.0.1:7880';
export const AUDIO = 'http://127.0.0.1:7890';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function up(base) {
  try { const r = await fetch(`${base}/api/jobs`, { signal: AbortSignal.timeout(2000) }); return r.ok; } catch { return false; }
}

export async function setFreeAfter(base, freeAfter) {
  await fetch(`${base}/api/settings`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ freeAfter }) });
}

export async function submit(base, params) {
  const r = await fetch(`${base}/api/jobs`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(params) });
  if (!r.ok) throw new Error(`${base} POST /api/jobs ${r.status}: ${await r.text()}`);
  return r.json();
}

export async function wait(base, id, { timeoutMs = 15 * 60_000, onPhase } = {}) {
  const t0 = Date.now();
  let lastPhase = '';
  for (;;) {
    const r = await fetch(`${base}/api/jobs/${id}`);
    if (!r.ok) throw new Error(`${base} GET job ${id}: ${r.status}`);
    const j = await r.json();
    if (j.phase !== lastPhase) { lastPhase = j.phase; onPhase?.(j); }
    if (j.status === 'done') return j;
    if (j.status === 'failed' || j.status === 'cancelled') throw new Error(`job ${id} ${j.status}: ${j.error || (j.log || []).slice(-3).join(' | ')}`);
    if (Date.now() - t0 > timeoutMs) throw new Error(`job ${id} timed out`);
    await sleep(1500);
  }
}

export async function download(base, id, name, dest) {
  const r = await fetch(`${base}/files/${id}/${name}`);
  if (!r.ok) throw new Error(`${base} GET file ${id}/${name}: ${r.status}`);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, Buffer.from(await r.arrayBuffer()));
  return dest;
}

export async function run(base, params, outDir, stem, opts = {}) {
  const job = await submit(base, params);
  const done = await wait(base, job.id, opts);
  const names = done.images || done.audios || [];
  const files = [];
  for (let i = 0; i < names.length; i++) {
    const ext = path.extname(names[i]) || '.bin';
    files.push(await download(base, job.id, names[i], path.join(outDir, `${stem}-${i}${ext}`)));
  }
  return { id: job.id, seed: done.params?.seed, files, log: done.log };
}
