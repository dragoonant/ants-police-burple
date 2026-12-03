// Haptics (UI-10): short vibration patterns on the events a thumb should feel.
// `navigator.vibrate` exists on Android browsers; iOS Safari has no API, so this is silent there.
import type { GameEvent } from '../engine';

const PATTERNS: Partial<Record<GameEvent['t'], number | number[]>> = {
  ticket: 18,
  crash: 45,
  demerit: [60, 40, 60],
  wantedHit: 30,
  wantedDisabled: [40, 30, 40],
  arrest: [50, 60, 50, 60, 90],
  commendation: [30, 40, 30],
  fired: [120, 80, 120, 80, 200],
  purchase: 20,
};

export class Haptics {
  enabled = true;
  private readonly ok = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
  private last = 0;

  get supported(): boolean { return this.ok; }

  handle(evs: GameEvent[]): void {
    if (!this.ok || !this.enabled) return;
    let best: number | number[] | null = null, bestLen = 0;
    for (const e of evs) {
      const p = PATTERNS[e.t];
      if (p === undefined) continue;
      if (e.t === 'crash' && e.speed < 6) continue;        // scrapes do not buzz
      const len = Array.isArray(p) ? p.reduce((a, b) => a + b, 0) : p;
      if (len > bestLen) { best = p; bestLen = len; }      // one pattern per batch: the longest wins
    }
    if (best === null) return;
    const now = performance.now();
    if (bestLen <= 45 && now - this.last < 120) return;    // do not machine-gun short taps
    this.last = now;
    try { navigator.vibrate(best); } catch { /* blocked without a gesture: ignore */ }
  }
}
