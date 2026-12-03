// sfc32 seeded PRNG. The state lives in `state.rng` (four int32 words) so it serialises as plain JSON (ARCH-4).

export type RngState = [number, number, number, number];
export interface HasRng { rng: RngState }

/** Fill an sfc32 state from any number (splitmix32), then warm it up. */
export function seedRng(seed: number): RngState {
  let s = Math.floor(Number.isFinite(seed) ? seed : 0) | 0;
  const sm = (): number => {
    s = (s + 0x9e3779b9) | 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
    return (z ^ (z >>> 16)) | 0;
  };
  const h: HasRng = { rng: [sm(), sm(), sm(), sm()] };
  for (let i = 0; i < 16; i++) next(h);
  return h.rng;
}

/** Uniform float in [0, 1). */
export function next(h: HasRng): number {
  const r = h.rng;
  let a = r[0] | 0, b = r[1] | 0, c = r[2] | 0, d = r[3] | 0;
  const t = (((a + b) | 0) + d) | 0;
  d = (d + 1) | 0;
  a = b ^ (b >>> 9);
  b = (c + (c << 3)) | 0;
  c = (c << 21) | (c >>> 11);
  c = (c + t) | 0;
  r[0] = a; r[1] = b; r[2] = c; r[3] = d;
  return (t >>> 0) / 4294967296;
}

/** Integer in [0, n). */
export function int(h: HasRng, n: number): number { return Math.floor(next(h) * n); }
/** Float in [a, b). */
export function range(h: HasRng, a: number, b: number): number { return a + next(h) * (b - a); }
/** True with probability p. */
export function chance(h: HasRng, p: number): boolean { return next(h) < p; }
export function pick<T>(h: HasRng, list: readonly T[]): T { return list[int(h, list.length)]; }
/** Index chosen by weights. */
export function weighted(h: HasRng, weights: readonly number[]): number {
  let total = 0;
  for (const w of weights) total += w;
  let r = next(h) * total;
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i];
    if (r < 0) return i;
  }
  return weights.length - 1;
}
