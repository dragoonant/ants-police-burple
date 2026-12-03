import type { GameState, Rect } from '../engine';

export const VIEW_METRES = 56;
const LOOKAHEAD = 10;

/** North-up camera. `scale` is canvas pixels per metre. Screen space = backing pixels. */
export class Camera {
  x = 0; y = 0; scale = 20; w = 1; h = 1;
  /** Screen pixels covered by the HUD strip (top) and the touch controls (bottom); the free area between them is the view. */
  insetTop = 0; insetBottom = 0;
  private primed = false;
  /** Screen y of the camera centre: the middle of the unobstructed area. */
  get cy(): number { return this.insetTop + (this.h - this.insetTop - this.insetBottom) / 2; }

  fit(w: number, h: number): void {
    this.w = w; this.h = h;
    this.scale = (h >= w ? w : h) / VIEW_METRES;   // 56 m across the short side
  }
  snap(): void { this.primed = false; }

  follow(s: GameState, dt: number): void {
    const p = s.player;
    const tx = p.x + Math.cos(p.heading) * LOOKAHEAD;
    const ty = p.y + Math.sin(p.heading) * LOOKAHEAD;
    if (!this.primed) { this.x = tx; this.y = ty; this.primed = true; }
    else {
      const k = 1 - Math.exp(-dt * 4);
      this.x += (tx - this.x) * k;
      this.y += (ty - this.y) * k;
    }
    // Keep the view inside the city (plus a verge of out-of-bounds ground) so the screen never fills with void.
    const verge = 6;
    const hw = this.w / 2 / this.scale;
    const minX = hw - verge, maxX = s.city.width - hw + verge;
    const minY = this.cy / this.scale - verge, maxY = s.city.height - (this.h - this.cy) / this.scale + verge;
    if (minX < maxX) this.x = Math.min(maxX, Math.max(minX, this.x)); else this.x = s.city.width / 2;
    if (minY < maxY) this.y = Math.min(maxY, Math.max(minY, this.y)); else this.y = s.city.height / 2;
  }
  sx(wx: number): number { return (wx - this.x) * this.scale + this.w / 2; }
  sy(wy: number): number { return (wy - this.y) * this.scale + this.cy; }
  toScreen(wx: number, wy: number): [number, number] { return [this.sx(wx), this.sy(wy)]; }
  toWorld(px: number, py: number): [number, number] {
    return [(px - this.w / 2) / this.scale + this.x, (py - this.cy) / this.scale + this.y];
  }
  visible(margin = 0): Rect {
    const hw = this.w / 2 / this.scale + margin;
    const top = this.y - this.cy / this.scale - margin, bottom = this.y + (this.h - this.cy) / this.scale + margin;
    return { x: this.x - hw, y: top, w: hw * 2, h: bottom - top };
  }
  apply(ctx: CanvasRenderingContext2D): void {
    const s = this.scale;
    ctx.setTransform(s, 0, 0, s, this.w / 2 - this.x * s, this.cy - this.y * s);
  }
}

export function overlaps(a: Rect, x: number, y: number, w: number, h: number): boolean {
  return x < a.x + a.w && x + w > a.x && y < a.y + a.h && y + h > a.y;
}
