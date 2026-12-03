// Radio-console HUD drawn on the canvas (UI-4). Every number comes from query.hud / query.minimap.
import { query, type GameState, type OffenderKind, type ZoneKind } from '../engine';
import type { Fx } from './fx';
import { P } from './palette';

export interface HudLayout { w: number; h: number; dpr: number; top: number; right: number; bottom: number; left: number; portrait: boolean }

const FONT_C = '"Barlow Condensed", sans-serif';
const font = (wt: number, px: number) => `${wt} ${px}px ${FONT_C}`;

function panel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r = 14): void {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 3;
  ctx.fillStyle = P.console; ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill();
  ctx.restore();
  ctx.strokeStyle = P.consoleEdge; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(x + 1, y + 1, w - 2, h - 2, r - 1); ctx.stroke();
  const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, 'rgba(0,0,0,0.0)'); g.addColorStop(1, 'rgba(0,0,0,0.28)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(x + 2, y + 2, w - 4, h - 4, r - 2); ctx.fill();
}

export function icon(ctx: CanvasRenderingContext2D, kind: OffenderKind | ZoneKind | 'siren', cx: number, cy: number, s: number, col: string): void {
  ctx.save(); ctx.translate(cx, cy); ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = Math.max(1.4, s * 0.11); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const u = s / 2;
  switch (kind) {
    case 'litterbug': ctx.beginPath(); ctx.moveTo(-u * 0.6, -u * 0.5); ctx.lineTo(u * 0.6, -u * 0.5); ctx.lineTo(u * 0.45, u); ctx.lineTo(-u * 0.45, u); ctx.closePath(); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-u * 0.8, -u * 0.5); ctx.lineTo(u * 0.8, -u * 0.5); ctx.moveTo(-u * 0.25, -u * 0.5); ctx.lineTo(-u * 0.25, -u * 0.8); ctx.lineTo(u * 0.25, -u * 0.8); ctx.lineTo(u * 0.25, -u * 0.5); ctx.stroke(); break;
    case 'speeder': ctx.beginPath(); ctx.arc(0, u * 0.3, u * 0.9, Math.PI, 0); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, u * 0.3); ctx.lineTo(u * 0.55, -u * 0.3); ctx.stroke(); break;
    case 'hitchhiker': ctx.beginPath(); ctx.roundRect(-u * 0.5, -u * 0.1, u * 0.9, u * 0.9, u * 0.2); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-u * 0.1, -u * 0.1); ctx.lineTo(-u * 0.1, -u * 0.8); ctx.stroke(); break;
    case 'drunk': ctx.beginPath(); ctx.moveTo(-u * 0.25, -u); ctx.lineTo(u * 0.25, -u); ctx.lineTo(u * 0.25, -u * 0.3); ctx.lineTo(u * 0.5, u * 0.1); ctx.lineTo(u * 0.5, u); ctx.lineTo(-u * 0.5, u); ctx.lineTo(-u * 0.5, u * 0.1); ctx.lineTo(-u * 0.25, -u * 0.3); ctx.closePath(); ctx.stroke(); break;
    case 'honker': ctx.beginPath(); ctx.moveTo(-u * 0.8, -u * 0.25); ctx.lineTo(-u * 0.2, -u * 0.25); ctx.lineTo(u * 0.5, -u * 0.8); ctx.lineTo(u * 0.5, u * 0.8); ctx.lineTo(-u * 0.2, u * 0.25); ctx.lineTo(-u * 0.8, u * 0.25); ctx.closePath(); ctx.stroke(); break;
    case 'wanted': star(ctx, 0, 0, u * 1.05, u * 0.45); ctx.fill(); break;
    case 'gas': ctx.beginPath(); ctx.roundRect(-u * 0.6, -u, u * 1.0, u * 2, u * 0.15); ctx.stroke(); ctx.beginPath(); ctx.moveTo(u * 0.4, -u * 0.3); ctx.lineTo(u * 0.85, 0); ctx.lineTo(u * 0.85, u * 0.7); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-u * 0.45, -u * 0.6); ctx.lineTo(u * 0.25, -u * 0.6); ctx.stroke(); break;
    case 'donut': ctx.beginPath(); ctx.arc(0, 0, u * 0.9, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.arc(0, 0, u * 0.3, 0, 7); ctx.stroke(); break;
    case 'precinct': ctx.beginPath(); ctx.moveTo(0, -u); ctx.lineTo(u * 0.85, -u * 0.4); ctx.lineTo(u * 0.6, u * 0.7); ctx.lineTo(0, u); ctx.lineTo(-u * 0.6, u * 0.7); ctx.lineTo(-u * 0.85, -u * 0.4); ctx.closePath(); ctx.stroke(); break;
    case 'siren': ctx.beginPath(); ctx.arc(0, u * 0.5, u * 0.7, Math.PI, 0); ctx.closePath(); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-u * 0.9, u * 0.5); ctx.lineTo(u * 0.9, u * 0.5); ctx.stroke(); break;
  }
  ctx.restore();
}
function star(ctx: CanvasRenderingContext2D, x: number, y: number, ro: number, ri: number): void {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) { const r = i % 2 ? ri : ro, a = -Math.PI / 2 + i * Math.PI / 5; ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
  ctx.closePath();
}

function text(ctx: CanvasRenderingContext2D, t: string, x: number, y: number, px: number, col: string, align: CanvasTextAlign = 'left', wt = 700): void {
  ctx.font = font(wt, px); ctx.fillStyle = col; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillText(t, x, y);
}

/** Space reserved at the top-right for the DOM pause button. */
export const PAUSE_SIZE = 44;

export function stripHeight(L: HudLayout): number { return L.portrait ? Math.min(Math.max(70, L.h * 0.1), L.h * 0.13) : 70; }
/** CSS pixels from the top of the window to the bottom of the ticker row: the world view starts below this. */
export function hudTopInset(L: HudLayout): number { return L.top + 8 + stripHeight(L) + 8 + 32; }

export function drawHud(ctx: CanvasRenderingContext2D, s: GameState, fx: Fx, L: HudLayout): void {
  ctx.setTransform(L.dpr, 0, 0, L.dpr, 0, 0);
  const hud = query.hud(s);
  const stripH = stripHeight(L);
  const x0 = L.left + 8, y0 = L.top + 8;
  const w = Math.min(L.w - L.left - L.right - 16 - PAUSE_SIZE - 6, 720);
  panel(ctx, x0, y0, w, stripH);
  const r1 = y0 + stripH * 0.3, r2 = y0 + stripH * 0.74;
  const small = Math.max(11, Math.min(13, stripH * 0.17)), big = Math.min(26, stripH * 0.36);
  const low = hud.clock < 15;

  // row 1: day | clock | quota | score
  text(ctx, `DAY ${hud.day}`, x0 + 14, r1 - 6, small, '#8fc3c7');
  text(ctx, hud.clockText, x0 + 14, r1 + 8, big, low ? P.alert : P.led);
  const qx = x0 + w * 0.34;
  icon(ctx, hud.quota.kind, qx + 10, r1, 20, P.led);
  text(ctx, `${hud.quota.done}/${hud.quota.need}`, qx + 28, r1 - 1, big, hud.quota.done >= hud.quota.need ? P.ok : P.led);
  text(ctx, hud.quota.label, qx + 28, r1 + big * 0.62 + 2, small - 1, '#8fc3c7', 'left', 600);
  text(ctx, 'SCORE', x0 + w - 14, r1 - 6, small, '#8fc3c7', 'right');
  text(ctx, String(hud.score), x0 + w - 14, r1 + 8, big, P.led, 'right');

  // row 2: demerit lamps | cash | fuel | siren
  const lampR = Math.min(5, stripH * 0.065), lampGap = lampR * 2.7;
  for (let i = 0; i < hud.demeritsMax; i++) {
    const lx = x0 + 18 + i * lampGap, lit = i < hud.demerits;
    ctx.fillStyle = lit ? P.alert : '#0e2528'; ctx.beginPath(); ctx.arc(lx, r2, lampR, 0, 7); ctx.fill();
    ctx.strokeStyle = lit ? '#ffb09c' : P.consoleEdge; ctx.lineWidth = 1.2; ctx.stroke();
    if (lit) { ctx.fillStyle = 'rgba(255,107,74,0.25)'; ctx.beginPath(); ctx.arc(lx, r2, lampR * 1.9, 0, 7); ctx.fill(); }
  }
  const cashX = x0 + 18 + hud.demeritsMax * lampGap + 6;
  text(ctx, `$${hud.cash}`, cashX, r2, big * 0.78, P.led);
  const fw = Math.min(110, w * 0.2), fxp = x0 + w - 14 - 24 - fw - 8, fy = r2;
  icon(ctx, 'gas', fxp - 12, fy, 14, hud.fuelLow ? P.alert : '#8fc3c7');
  ctx.fillStyle = '#0e2528'; ctx.beginPath(); ctx.roundRect(fxp, fy - 5, fw, 10, 5); ctx.fill();
  const fuelCol = hud.fuelLow ? P.alert : P.led;
  const blink = hud.fuelLow && Math.floor(fx.time * 3) % 2 === 0;
  ctx.fillStyle = blink ? '#ffb09c' : fuelCol; ctx.beginPath(); ctx.roundRect(fxp, fy - 5, Math.max(6, fw * hud.fuel01), 10, 5); ctx.fill();
  ctx.strokeStyle = P.consoleEdge; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.roundRect(fxp, fy - 5, fw, 10, 5); ctx.stroke();
  // siren indicator LED
  const sx = x0 + w - 22;
  ctx.fillStyle = hud.siren ? (Math.floor(fx.time * 6) % 2 ? P.lightBlue : P.lightRed) : '#0e2528';
  ctx.beginPath(); ctx.arc(sx, fy, 8, 0, 7); ctx.fill(); ctx.strokeStyle = P.consoleEdge; ctx.lineWidth = 1.2; ctx.stroke();
  icon(ctx, 'siren', sx, fy, 10, hud.siren ? P.cruiserBody : P.ledDim);

  // dispatch ticker
  const tt = fx.tickerText();
  let ty = y0 + stripH + 8;
  if (tt) {
    ctx.globalAlpha = fx.tickerAlpha();
    let px = 15;
    ctx.font = font(600, px);
    while (ctx.measureText(tt).width + 28 > w && px > 11) { px -= 1; ctx.font = font(600, px); }
    let shown = tt;
    while (ctx.measureText(shown).width + 28 > w && shown.length > 4) shown = shown.slice(0, -2).trimEnd() + '…';
    const tw = Math.min(w, ctx.measureText(shown).width + 28);
    panel(ctx, x0, ty, tw, 26, 13);
    text(ctx, shown, x0 + 14, ty + 14, px, P.led, 'left', 600);
    ctx.globalAlpha = 1;
  }
  ty += 32;
  // wanted card
  if (hud.wanted) {
    const cw = Math.min(200, w * 0.6);
    panel(ctx, x0, ty, cw, 42, 12);
    icon(ctx, 'wanted', x0 + 20, ty + 21, 18, P.alert);
    text(ctx, hud.wanted.name, x0 + 38, ty + 14, 16, P.cruiserBody);
    text(ctx, `${hud.wantedHitsLeft ?? '?'} hits left`, x0 + 38, ty + 31, 13, P.alert, 'left', 600);
  }

  drawMinimap(ctx, s, L);
}

function drawMinimap(ctx: CanvasRenderingContext2D, s: GameState, L: HudLayout): void {
  const m = query.minimap(s);
  const size = L.portrait ? Math.min(0.2 * L.w, 96) : Math.min(0.14 * L.h * 1.6, 120);
  const aspect = m.width / Math.max(1, m.height);
  const mw = aspect >= 1 ? size : size * aspect, mh = aspect >= 1 ? size / aspect : size;
  const x = L.portrait ? L.w - L.right - mw - 12 : L.w * 0.5 - mw / 2;
  const y = L.portrait ? hudTopInset(L) + 12 : L.h - L.bottom - mh - 12;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 8; ctx.fillStyle = 'rgba(22,58,63,0.82)';
  ctx.beginPath(); ctx.roundRect(x - 4, y - 4, mw + 8, mh + 8, 12); ctx.fill(); ctx.restore();
  ctx.strokeStyle = P.consoleEdge; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(x - 3, y - 3, mw + 6, mh + 6, 11); ctx.stroke();
  ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, mw, mh, 8); ctx.clip();
  ctx.fillStyle = '#1b4a50'; ctx.fillRect(x, y, mw, mh);
  const k = mw / m.width;
  for (const z of m.zones) icon(ctx, z.kind, x + z.x * k, y + z.y * k, 10, z.kind === 'precinct' ? '#8fb6ff' : P.led);
  for (const o of m.offenders) {
    const ox = x + o.x * k, oy = y + o.y * k;
    if (o.kind === 'wanted') { ctx.fillStyle = P.alert; star(ctx, ox, oy, 5.5, 2.4); ctx.fill(); }
    else { ctx.fillStyle = o.quota ? P.ok : P.cruiserBody; ctx.beginPath(); ctx.arc(ox, oy, o.quota ? 3 : 2.2, 0, 7); ctx.fill(); }
  }
  ctx.translate(x + m.player.x * k, y + m.player.y * k); ctx.rotate(m.player.heading);
  ctx.fillStyle = P.cruiserBody; ctx.strokeStyle = P.ink; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(6, 0); ctx.lineTo(-4, 4); ctx.lineTo(-2, 0); ctx.lineTo(-4, -4); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
}
