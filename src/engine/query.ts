// Everything the HUD, minimap and shop show comes from here (ARCH-5).
import tuning from '../data/tuning.json';
import type { GameState, HudView, MinimapView, Offender, ShopItem } from './types';
import { surfaceAt } from './city';
import { UPGRADE_IDS, upgradePrice } from './day';
import { quotaLabel } from './names';

const P = tuning.player;

function clockText(clock: number): string {
  const t = Math.max(0, Math.ceil(clock));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}

export function kmh(speed: number): number { return Math.round(Math.abs(speed) * 3.6); }

function hud(s: GameState): HudView {
  let wantedHits: number | null = null;
  if (s.wanted) {
    const w = s.wanted;
    const o = s.offenders.find((q) => q.id === w.id);
    wantedHits = o ? (o.status === 'loose' ? Math.max(1, Math.ceil(o.hitsLeft - 1e-9)) : 0) : null;
  }
  return {
    day: s.day, clock: s.clock, clockText: clockText(s.clock),
    quota: { kind: s.quota.kind, need: s.quota.need, done: s.quota.done, label: quotaLabel(s.quota.kind) },
    demerits: s.demerits, demeritsMax: tuning.shift.demeritsToFire, score: s.score, cash: s.cash,
    fuel01: Math.max(0, Math.min(1, s.player.fuel / P.fuelMax)), fuelLow: s.player.fuel < P.fuelLowAt,
    speedKmh: kmh(s.player.speed), siren: s.player.siren, hasGun: s.upgrades.gun > 0, radar: s.upgrades.radar > 0,
    wanted: s.wanted, wantedHitsLeft: wantedHits, phase: s.phase,
  };
}

function minimap(s: GameState): MinimapView {
  const offenders: MinimapView['offenders'] = [];
  const radar = s.upgrades.radar > 0;
  for (const o of s.offenders) {
    if (o.status === 'ticketed' || o.status === 'fled' || o.status === 'arrested') continue;
    const isWanted = o.kind === 'wanted' && s.wanted !== null && s.wanted.id === o.id;
    if (radar || isWanted) offenders.push({ kind: o.kind, x: o.x, y: o.y, quota: o.kind === s.quota.kind });
  }
  return {
    width: s.city.width, height: s.city.height,
    player: { x: s.player.x, y: s.player.y, heading: s.player.heading },
    zones: s.city.zones.map((z) => ({ kind: z.kind, x: z.x + z.w / 2, y: z.y + z.h / 2 })),
    offenders,
  };
}

function pct(v: number): string { return `${Math.round(v * 100)}%`; }

const DESC: Record<string, string> = {
  engine: `Top speed and acceleration +${pct(P.upgradeMaxSpeedPerLevel)} per level.`,
  brakes: `Stopping power +${pct(P.upgradeBrakePerLevel)} per level.`,
  siren: `Siren range +${pct(P.upgradeSirenRangePerLevel)} per level.`,
  tires: `Better grip at speed, +${pct(P.upgradeGripPerLevel)} per level.`,
  armor: `Bounces off walls with more speed kept, +${pct(P.upgradeArmorPerLevel)} per level.`,
  radar: 'Shows every offender on the minimap.',
  gun: 'Fire bullets at the wanted car. Hitting civilians costs demerits.',
};

function shopItems(s: GameState): ShopItem[] {
  return UPGRADE_IDS.map((id) => {
    const def = tuning.shop[id];
    const level = s.upgrades[id];
    const price = level >= def.max ? null : upgradePrice(id, level);
    return { id, name: def.name, level, max: def.max, price, affordable: price !== null && s.cash >= price, desc: DESC[id] };
  });
}

function nearestTalkedDown(s: GameState): Offender | null {
  let best: Offender | null = null;
  for (const o of s.offenders) {
    if (o.status === 'loose' && o.pullover > 0 && (!best || o.pullover > best.pullover)) best = o;
  }
  return best;
}

export const query = { hud, minimap, shopItems, quotaLabel, kmh, surfaceAt, nearestTalkedDown };
