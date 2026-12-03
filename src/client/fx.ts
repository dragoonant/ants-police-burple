// Floating texts, particles and the dispatch ticker. Driven ONLY by engine events (ARCH-9).
import type { GameEvent, GameState } from '../engine';
import { P } from './palette';

export interface Float { x: number; y: number; text: string; color: string; age: number; life: number; size: number }
export interface Particle { x: number; y: number; vx: number; vy: number; age: number; life: number; r: number; r1: number; color: string; alpha: number }

export const TICKER_SECONDS = 5;

export class Fx {
  floats: Float[] = [];
  parts: Particle[] = [];
  time = 0;
  ticker: { text: string; at: number } | null = null;
  private refuelling = false;
  private n = 1;

  reset(): void { this.floats.length = 0; this.parts.length = 0; this.ticker = null; this.refuelling = false; }

  private rnd(): number { this.n = (this.n * 1664525 + 1013904223) >>> 0; return this.n / 4294967296; }
  private float(x: number, y: number, text: string, color: string, size = 1, life = 1.3): void {
    this.floats.push({ x, y, text, color, age: 0, life, size });
    if (this.floats.length > 40) this.floats.shift();
  }
  private burst(x: number, y: number, n: number, color: string, speed: number, life: number, r0: number, r1: number, alpha = 0.6): void {
    for (let i = 0; i < n; i++) {
      const a = this.rnd() * Math.PI * 2, v = speed * (0.4 + this.rnd() * 0.6);
      this.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, age: 0, life: life * (0.7 + this.rnd() * 0.6), r: r0, r1, color, alpha });
    }
    if (this.parts.length > 300) this.parts.splice(0, this.parts.length - 300);
  }

  handle(events: GameEvent[], s: GameState): void {
    for (const e of events) {
      switch (e.t) {
        case 'ticket': this.float(e.x, e.y, `+${e.score}`, P.led, 1.2); this.burst(e.x, e.y, 8, P.ok, 5, 0.6, 0.15, 0.05, 0.9); break;
        case 'demerit': this.float(s.player.x, s.player.y - 2.5, 'DEMERIT', P.alert, 1.3, 1.6); break;
        case 'crash': this.burst(e.x, e.y, Math.min(14, 5 + Math.floor(e.speed / 2)), P.paper, 4, 0.7, 0.3, 1.0, 0.5); break;
        case 'refuelStart': this.refuelling = true; break;
        case 'refuelStop': this.refuelling = false; break;
        case 'donut': this.float(s.player.x, s.player.y - 2.5, `+${e.score}`, P.led, 1.1); this.burst(s.player.x, s.player.y, 10, '#e9b8c2', 4, 0.8, 0.18, 0.06, 0.9); break;
        case 'quotaMet': this.float(s.player.x, s.player.y - 3.5, 'QUOTA MET', P.ok, 1.4, 1.8); break;
        case 'litter': this.burst(e.x, e.y, 3, P.sidewalk, 1.5, 0.5, 0.2, 0.5, 0.4); break;
        case 'honk': this.burst(e.x, e.y, 4, P.lane, 2.4, 0.6, 0.2, 0.9, 0.5); this.float(e.x, e.y - 1.4, 'HONK', P.lane, 0.8, 0.8); break;
        case 'shot': this.burst(e.x + Math.cos(e.heading) * 2.4, e.y + Math.sin(e.heading) * 2.4, 3, P.led, 4, 0.15, 0.25, 0.05, 0.9); break;
        case 'fled': this.float(s.player.x, s.player.y - 3, 'GOT AWAY', P.alert, 1.0, 1.4); break;
        case 'wantedHit': this.float(s.player.x, s.player.y - 3, `HIT ${e.hitsLeft} LEFT`, P.led, 1.0, 1.2); break;
        case 'dispatch': this.ticker = { text: e.text, at: this.time }; break;
        default: break;
      }
    }
  }

  update(dt: number, s: GameState | null): void {
    this.time += dt;
    for (const f of this.floats) { f.age += dt; f.y -= dt * 1.6; }
    this.floats = this.floats.filter(f => f.age < f.life);
    if (this.refuelling && s) {   // drops while the engine says we are refuelling (refuelStart..refuelStop)
      if (this.rnd() < 0.25) this.burst(s.player.x + Math.cos(s.player.heading) * 0.5, s.player.y - 1.2, 1, P.pool, 1.2, 0.5, 0.18, 0.06, 0.9);
    }
    for (const p of this.parts) { p.age += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.94; p.vy *= 0.94; }
    this.parts = this.parts.filter(p => p.age < p.life);
  }

  tickerText(): string | null {
    if (!this.ticker) return null;
    return this.time - this.ticker.at < TICKER_SECONDS ? this.ticker.text : null;
  }
  tickerAlpha(): number {
    if (!this.ticker) return 0;
    const a = this.time - this.ticker.at;
    return a > TICKER_SECONDS ? 0 : Math.min(1, (TICKER_SECONDS - a) * 2, a * 6 + 0.2);
  }
}
