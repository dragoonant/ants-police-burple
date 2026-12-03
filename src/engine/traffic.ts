// Civilian traffic, pedestrians and the lane-driving model shared with offenders (TRF-1..4, OFF-4).
import tuning from '../data/tuning.json';
import type { Car, Civilian, Direction, GameState, Pedestrian } from './types';
import { DIR_VEC, LANE_SIDE, dirHeading, isHorizontal, laneCoord, nearestRoadIndex, nextIntersection, pitch, roadCentre, surfaceAt, turnOptions, type IntersectionRef } from './city';
import { chance, int, range, weighted } from './rng';

const E = tuning.engine;
const T = tuning.traffic;

export function wrapAngle(a: number): number {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}
export function clamp(v: number, lo: number, hi: number): number { return v < lo ? lo : v > hi ? hi : v; }
export function approach(v: number, target: number, step: number): number {
  return v < target ? Math.min(target, v + step) : Math.max(target, v - step);
}

// ---------------------------------------------------------------------------------------------------------
// Collision geometry: a car is two circles (nose and tail) of radius width/2.

export interface Contact { depth: number; nx: number; ny: number }

export function carVsCar(a: Car, b: Car, margin = 0): Contact | null {
  const ra = a.width / 2, rb = b.width / 2;
  const oa = Math.max(0, a.length / 2 - ra), ob = Math.max(0, b.length / 2 - rb);
  const ax = Math.cos(a.heading) * oa, ay = Math.sin(a.heading) * oa;
  const bx = Math.cos(b.heading) * ob, by = Math.sin(b.heading) * ob;
  let best: Contact | null = null;
  for (let i = -1; i <= 1; i += 2) {
    for (let j = -1; j <= 1; j += 2) {
      const dx = a.x + ax * i - (b.x + bx * j);
      const dy = a.y + ay * i - (b.y + by * j);
      const d = Math.hypot(dx, dy);
      const depth = ra + rb + margin - d;
      if (depth > 0 && (!best || depth > best.depth)) {
        best = d > 1e-6 ? { depth, nx: dx / d, ny: dy / d } : { depth, nx: 1, ny: 0 };
      }
    }
  }
  return best;
}

// ---------------------------------------------------------------------------------------------------------
// Lane driving

export interface Veh extends Car { id: number; dir: Direction; plan: number }

export interface DriveOpts {
  accel: number; brake: number;
  extra: number;                 // lateral offset beyond the lane line, towards the kerb when positive
  lat: number;                   // max lateral speed
  noTurn: boolean;
  ignoreLead: boolean;           // deadlock breaker: ignore non-player leaders
  chooser?: (opts: number[], v: Veh) => number;
}

interface Lead { gap: number; speed: number; player: boolean }

function findLead(s: GameState, v: Veh, px: number, py: number, fx: number, fy: number): Lead | null {
  let best: Lead | null = null;
  const look = T.followGap + 6;
  const consider = (ox: number, oy: number, olen: number, ospeed: number, player: boolean): void => {
    const dx = ox - px, dy = oy - py;
    const fd = dx * fx + dy * fy;
    if (fd <= 0 || fd > look) return;
    if (Math.abs(-dx * fy + dy * fx) > E.laneTolerance) return;
    const gap = fd - (v.length + olen) / 2;
    if (gap >= T.followGap) return;
    if (!best || gap < best.gap) best = { gap, speed: Math.max(0, ospeed), player };
  };
  for (const o of s.civilians) {
    if (o === (v as unknown)) continue;
    consider(o.x, o.y, o.length, o.dir === v.dir ? o.speed : 0, false);
  }
  for (const o of s.offenders) {
    if (o === (v as unknown) || o.onFoot) continue;
    consider(o.x, o.y, o.length, o.dir === v.dir && o.status !== 'stopped' ? o.speed : 0, false);
  }
  const p = s.player;
  consider(p.x, p.y, p.length, p.speed * Math.max(0, Math.cos(p.heading) * fx + Math.sin(p.heading) * fy), true);
  for (const q of s.pedestrians) {
    if (q.state === 'walk') continue;
    const dx = q.x - px, dy = q.y - py;
    const fd = dx * fx + dy * fy;
    if (fd <= 0 || fd > E.pedBlockDistance || Math.abs(-dx * fy + dy * fx) > E.laneTolerance) continue;
    const gap = fd - v.length / 2;
    if (!best || gap < best.gap) best = { gap, speed: 0, player: false };
  }
  return best;
}

function defaultChooser(s: GameState, opts: number[]): number {
  const w = opts.map((o) => (o === 0 ? E.straightWeight : 1));
  return opts[weighted(s, w)];
}

/** The perpendicular coordinate a vehicle is settling towards: its lane line plus `extra` towards the kerb. */
export function lanePerpTarget(c: GameState['city'], v: Veh, extra: number): number {
  const horiz = isHorizontal(v.dir);
  const ri = nearestRoadIndex(c, horiz ? v.y : v.x, horiz ? c.blocksY : c.blocksX);
  return roadCentre(c, ri) + LANE_SIDE[v.dir] * (c.laneOffset + extra);
}

/** Advance one lane-bound vehicle. Returns true when it is held up by something ahead. */
export function stepVehicle(s: GameState, v: Veh, desired: number, dt: number, o: DriveOpts): boolean {
  const c = s.city;
  const [fx, fy] = DIR_VEC[v.dir];
  let target = desired;
  let blocked = false;
  let lead = findLead(s, v, v.x, v.y, fx, fy);
  if (!lead && (v.plan === 1 || v.plan === -1)) {
    // about to turn: look into the lane we are turning into
    const ni = nextIntersection(c, v.x, v.y, v.dir, -(c.roadWidth / 2 + c.laneOffset));
    if (ni) {
      const remaining = ni.fd - (v.plan === 1 ? c.laneOffset : -c.laneOffset);
      if (remaining > -1 && remaining < 14) {
        const nd = ((v.dir + (v.plan === 1 ? 1 : 3)) % 4) as Direction;
        const tx = isHorizontal(v.dir) ? ni.cx - fx * v.plan * c.laneOffset : v.x;
        const ty = isHorizontal(v.dir) ? v.y : ni.cy - fy * v.plan * c.laneOffset;
        const l2 = findLead(s, v, tx, ty, DIR_VEC[nd][0], DIR_VEC[nd][1]);
        if (l2) lead = { gap: l2.gap + Math.max(0, remaining), speed: l2.speed, player: l2.player };
      }
    }
  }
  if (lead && !(o.ignoreLead && !lead.player)) {
    target = lead.gap < 2 ? 0 : Math.min(desired, (lead.speed * (lead.gap - 2)) / (T.followGap - 2));
    blocked = target < 0.5;
  }
  v.speed = approach(v.speed, target, (target > v.speed ? o.accel : o.brake) * dt);
  if (v.speed < 0) v.speed = 0;
  v.x += fx * v.speed * dt;
  v.y += fy * v.speed * dt;
  const wm = E.edgeMargin;
  if (v.x < wm || v.y < wm || v.x > c.width - wm || v.y > c.height - wm) {   // never leave the world
    v.x = clamp(v.x, wm, c.width - wm);
    v.y = clamp(v.y, wm, c.height - wm);
    v.speed = 0;
  }

  if (!o.noTurn) {
    if (v.plan === -2) {
      const ni = nextIntersection(c, v.x, v.y, v.dir);
      if (ni && ni.fd < E.turnDecideDistance) {
        const opts = turnOptions(c, ni.i, ni.j, v.dir);
        v.plan = opts.length === 0 ? 0 : o.chooser ? o.chooser(opts, v) : defaultChooser(s, opts);
      }
    } else {
      const ni: IntersectionRef | null = nextIntersection(c, v.x, v.y, v.dir, -(c.roadWidth / 2 + c.laneOffset));
      if (!ni) v.plan = -2;
      else if (v.plan === 0) {
        if (ni.fd <= -E.turnPassDistance) v.plan = -2;
      } else if (ni.fd <= (v.plan === 1 ? c.laneOffset : -c.laneOffset)) {
        if (isHorizontal(v.dir)) v.x = ni.cx - fx * v.plan * c.laneOffset;
        else v.y = ni.cy - fy * v.plan * c.laneOffset;
        v.dir = ((v.dir + (v.plan === 1 ? 1 : 3)) % 4) as Direction;
        v.plan = -2;
      }
    }
  } else if (v.plan !== -2) v.plan = -2;

  // lateral: settle onto the lane line (plus any weave / kerb offset)
  const horiz = isHorizontal(v.dir);
  const perp = horiz ? v.y : v.x;
  const tgt = lanePerpTarget(c, v, o.extra);
  const move = clamp(tgt - perp, -o.lat * dt, o.lat * dt);
  if (horiz) v.y += move; else v.x += move;

  const [gx, gy] = DIR_VEC[v.dir];
  const pv = move / dt;
  const vx = gx * v.speed + (horiz ? 0 : pv), vy = gy * v.speed + (horiz ? pv : 0);
  const want = Math.hypot(vx, vy) > 0.5 ? Math.atan2(vy, vx) : dirHeading(v.dir);
  const diff = wrapAngle(want - v.heading);
  const maxTurn = E.headingRate * dt;
  v.heading = wrapAngle(v.heading + clamp(diff, -maxTurn, maxTurn));
  return blocked;
}

// ---------------------------------------------------------------------------------------------------------
// Spawning on lanes

export function distToPlayer(s: GameState, x: number, y: number): number {
  return Math.hypot(x - s.player.x, y - s.player.y);
}

function clearOfVehicles(s: GameState, x: number, y: number, gap: number, self: unknown): boolean {
  for (const o of s.civilians) if (o !== self && Math.abs(o.x - x) < gap && Math.abs(o.y - y) < gap) return false;
  for (const o of s.offenders) if (o !== self && !o.onFoot && Math.abs(o.x - x) < gap && Math.abs(o.y - y) < gap) return false;
  return true;
}

/** A random lane position with the player between minD and maxD away and clear of other vehicles. */
export function laneSpawn(s: GameState, minD: number, maxD: number, self: unknown = null): { x: number; y: number; dir: Direction } | null {
  const c = s.city;
  for (let k = 0; k < E.spawnAttempts; k++) {
    const horizontal = chance(s, 0.5);
    const idx = int(s, (horizontal ? c.blocksY : c.blocksX) + 1);
    const dir = (horizontal ? (chance(s, 0.5) ? 1 : 3) : (chance(s, 0.5) ? 0 : 2)) as Direction;
    const along = range(s, 4, (horizontal ? c.width : c.height) - 4);
    const lane = laneCoord(c, dir, idx);
    const x = horizontal ? along : lane, y = horizontal ? lane : along;
    if (!nextIntersection(c, x, y, dir)) continue;   // would drive off the end of the road
    const d = distToPlayer(s, x, y);
    if (d < minD || d > maxD) continue;
    if (!clearOfVehicles(s, x, y, E.spawnClearGap, self)) continue;
    return { x, y, dir };
  }
  return null;
}

// ---------------------------------------------------------------------------------------------------------
// Civilians

export function civDesired(id: number): number {
  const u = ((Math.imul(id + 1, 2654435761) >>> 0) / 4294967296) * 2 - 1;
  return T.carSpeed + T.carSpeedVariance * u;
}

function fillCivilian(s: GameState, civ: Civilian, pos: { x: number; y: number; dir: Direction }): void {
  const roll = int(s, 1000) / 1000;
  const kind: Civilian['kind'] = roll < E.vanChance ? 'van' : roll < E.vanChance + E.pickupChance ? 'pickup' : 'car';
  civ.kind = kind;
  civ.length = T.carLength * (kind === 'van' ? E.vanLengthFactor : kind === 'pickup' ? E.pickupLengthFactor : 1);
  civ.width = T.carWidth;
  civ.x = pos.x; civ.y = pos.y; civ.dir = pos.dir;
  civ.heading = dirHeading(pos.dir);
  civ.speed = civDesired(civ.id);
  civ.colour = int(s, E.colours);
  civ.stopped = 0; civ.hit = false; civ.plan = -2; civ.hold = 0;
}

export function spawnCivilians(s: GameState): void {
  s.civilians = [];
  for (let n = 0; n < T.cars; n++) {
    const pos = laneSpawn(s, T.spawnMinDistance, 1e9);
    if (!pos) continue;
    const civ = { id: s.nextId++ } as Civilian;
    fillCivilian(s, civ, pos);
    s.civilians.push(civ);
  }
}

export function stepCivilians(s: GameState, dt: number): void {
  for (const civ of s.civilians) {
    if (distToPlayer(s, civ.x, civ.y) > T.despawnDistance) {
      const pos = laneSpawn(s, E.viewDistance, T.despawnDistance, civ);
      if (pos) fillCivilian(s, civ, pos);
      continue;
    }
    if (civ.hold > 0) {
      civ.hold -= dt;
      civ.speed = 0;
      continue;
    }
    const blocked = stepVehicle(s, civ, civDesired(civ.id), dt, {
      accel: E.civAccel, brake: E.civBrake, extra: 0, lat: E.lateralSpeed, noTurn: false, ignoreLead: civ.stopped > E.deadlockSeconds,
    });
    civ.stopped = blocked ? civ.stopped + dt : Math.max(0, civ.stopped - 2 * dt);
    if (civ.stopped > E.deadlockSeconds * 1.5) civ.stopped = E.deadlockSeconds * 1.5;
  }
}

// ---------------------------------------------------------------------------------------------------------
// Pedestrians: walk the ring of sidewalk round a block, sometimes crossing the road at a corner.

function pedSpawnAt(s: GameState, p: Pedestrian, minD: number, maxD: number): boolean {
  const c = s.city;
  const wl = E.pedWalkLine;
  for (let k = 0; k < E.spawnAttempts; k++) {
    const b = c.blocks[int(s, c.blocks.length)];
    const side = int(s, 4);
    const t = range(s, wl, b.w - wl);
    const x = side === 3 ? b.x + wl : side === 1 ? b.x + b.w - wl : b.x + t;
    const y = side === 0 ? b.y + wl : side === 2 ? b.y + b.h - wl : b.y + t;
    const d = distToPlayer(s, x, y);
    if (d < minD || d > maxD) continue;
    p.x = x; p.y = y;
    p.dir = (side === 0 || side === 2 ? (chance(s, 0.5) ? 1 : 3) : (chance(s, 0.5) ? 0 : 2)) as Direction;
    p.speed = T.pedSpeed * range(s, 0.8, 1.2);
    p.state = 'walk';
    p.colour = int(s, E.colours);
    p.hit = false;
    return true;
  }
  return false;
}

export function spawnPedestrians(s: GameState): void {
  s.pedestrians = [];
  for (let n = 0; n < T.pedestrians; n++) {
    const p = { id: s.nextId++ } as Pedestrian;
    if (pedSpawnAt(s, p, T.spawnMinDistance, 1e9)) s.pedestrians.push(p);
  }
}

function carAhead(s: GameState, p: Pedestrian, fx: number, fy: number): boolean {
  const reach = E.pedStopDistance;
  const test = (x: number, y: number, len: number, w: number): boolean => {
    const dx = x - p.x, dy = y - p.y;
    const fd = dx * fx + dy * fy;
    if (fd < -len / 2 || fd > reach + len / 2) return false;
    return Math.abs(-dx * fy + dy * fx) < w / 2 + 0.8;
  };
  for (const o of s.civilians) if (test(o.x, o.y, o.length, o.width)) return true;
  for (const o of s.offenders) if (!o.onFoot && test(o.x, o.y, o.length, o.width)) return true;
  return test(s.player.x, s.player.y, s.player.length, s.player.width);
}

/** Keep the pedestrian count up after some are removed (TRF-3). */
export function topUpPedestrians(s: GameState): void {
  if (s.pedestrians.length >= T.pedestrians) return;
  const p = { id: s.nextId++ } as Pedestrian;
  if (pedSpawnAt(s, p, E.viewDistance, T.despawnDistance)) s.pedestrians.push(p);
}

export function stepPedestrians(s: GameState, dt: number): void {
  const c = s.city;
  const p0 = pitch(c);
  const wl = E.pedWalkLine;
  for (const p of s.pedestrians) {
    if (distToPlayer(s, p.x, p.y) > T.despawnDistance) {
      pedSpawnAt(s, p, E.viewDistance, T.despawnDistance);
      continue;
    }
    const [fx, fy] = DIR_VEC[p.dir];
    if (carAhead(s, p, fx, fy)) { p.state = 'stand'; continue; }
    if (p.state === 'stand') p.state = surfaceAt(c, p.x, p.y) === 'road' ? 'cross' : 'walk';
    p.x += fx * p.speed * dt;
    p.y += fy * p.speed * dt;
    const horiz = isHorizontal(p.dir);
    const a = horiz ? p.x : p.y;
    const bx = clamp(Math.floor(p.x / p0), 0, c.blocksX - 1), by = clamp(Math.floor(p.y / p0), 0, c.blocksY - 1);
    const b = c.blocks[by * c.blocksX + bx];
    if (p.state === 'walk') {
      const lo = (horiz ? b.x : b.y) + wl, hi = (horiz ? b.x + b.w : b.y + b.h) - wl;
      const sgn = horiz ? fx : fy;
      const toCorner = sgn > 0 ? hi - a : a - lo;
      if (toCorner < E.pedCrossLookahead) {
        const nb = horiz ? bx + sgn : by + sgn;
        const exists = nb >= 0 && nb < (horiz ? c.blocksX : c.blocksY);
        if (exists && chance(s, T.crossChance)) p.state = 'cross';
      }
      if (p.state === 'walk' && toCorner <= 0) {
        // turn the corner, keeping the same sense round the block
        const mx = b.x + b.w / 2, my = b.y + b.h / 2;
        const cw = p.dir === 1 ? p.y < my : p.dir === 3 ? p.y > my : p.dir === 2 ? p.x > mx : p.x < mx;
        if (horiz) p.x = sgn > 0 ? hi : lo; else p.y = sgn > 0 ? hi : lo;
        p.dir = ((p.dir + (cw ? 1 : 3)) % 4) as Direction;
      }
    } else if (p.state === 'cross') {
      const la = (((a - c.roadWidth) % p0) + p0) % p0;
      const inner = c.blockSize - wl;
      const sgn = horiz ? fx : fy;
      const arrived = sgn > 0 ? la >= wl && la <= wl + 3 : la <= inner && la >= inner - 3;
      if (arrived) p.state = 'walk';
    }
  }
}
