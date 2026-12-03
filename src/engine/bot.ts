// Deterministic autopilot (ARCH-8). It plans along the road grid (BFS over intersections, pure pursuit on the
// lane lines), keeps off buildings by sampling ahead, brakes for anything in its corridor, sirens its target,
// slows to ticket or arrest, and refuels when the tank runs low. Memory is plain numbers so it can live in JSON.
import tuning from '../data/tuning.json';
const TICK = tuning.tick;
import type { City, Direction, GameState, Input, Offender } from './types';
import { DIR_VEC, LANE_SIDE, laneCoord, nearestRoadIndex, pitch, roadCentre, surfaceAt } from './city';
import { sirenRange } from './offenders';
import { clamp, wrapAngle } from './traffic';
import { playerMaxSpeed } from './sim';

export type BotMemory = Record<string, number>;

const P = tuning.player;
const FUEL_BELOW = P.fuelLowAt * 2;   // RULING: the bot heads for a pump at twice fuelLowAt, so it arrives before the tank is dry

export function createMemory(): BotMemory {
  return { stuck: 0, rev: 0, flip: 1, nodeI: -1, nodeJ: -1, target: -1, refuel: 0, pass: 0, chase: 0, lastHits: -1 };
}

const IDLE: Input = { steer: 0, throttle: 0, brake: 0, siren: false, fire: false };
const CHASE_NEAR = 45;   // m: a wanted car this close is worth a go even with the quota open
const CHASE_MAX = 30;    // s of fruitless chasing before the bot goes back to the quota

function bfsHops(c: City, gi: number, gj: number): number[][] {
  const hops: number[][] = [];
  for (let j = 0; j <= c.blocksY; j++) hops.push(new Array(c.blocksX + 1).fill(1e9));
  hops[gj][gi] = 0;
  const q: Array<[number, number]> = [[gi, gj]];
  for (let k = 0; k < q.length; k++) {
    const [i, j] = q[k];
    for (const [dx, dy] of DIR_VEC) {
      const ni = i + dx, nj = j + dy;
      if (ni < 0 || nj < 0 || ni > c.blocksX || nj > c.blocksY || hops[nj][ni] < 1e9) continue;
      hops[nj][ni] = hops[j][i] + 1;
      q.push([ni, nj]);
    }
  }
  return hops;
}

/** strict: only road and zone surfaces count as clear (used when chasing a car that stays on the road). */
function lineClear(c: City, x0: number, y0: number, x1: number, y1: number, strict: boolean): boolean {
  for (let k = 1; k <= 10; k++) {
    const t = k / 10;
    const sf = surfaceAt(c, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t);
    if (sf === 'building' || (strict && sf !== 'road' && sf !== 'zone')) return false;
  }
  return true;
}

interface Nav { ax: number; ay: number; turnRem: number; direct: boolean }

function navigate(s: GameState, gx: number, gy: number, m: BotMemory, strict: boolean, pass: boolean): Nav {
  const c = s.city, p = s.player;
  const lo = c.laneOffset, half = c.roadWidth / 2, pt = pitch(c);
  const gDist = Math.hypot(gx - p.x, gy - p.y);
  if (gDist < 28 && lineClear(c, p.x, p.y, gx, gy, strict)) return { ax: gx, ay: gy, turnRem: 1e9, direct: true };

  const gi = nearestRoadIndex(c, gx, c.blocksX), gj = nearestRoadIndex(c, gy, c.blocksY);
  const hops = bfsHops(c, gi, gj);
  const pi = nearestRoadIndex(c, p.x, c.blocksX), pj = nearestRoadIndex(c, p.y, c.blocksY);
  const onH = Math.abs(p.y - roadCentre(c, pj)) <= half;
  const onV = Math.abs(p.x - roadCentre(c, pi)) <= half;
  const hx = Math.cos(p.heading), hy = Math.sin(p.heading);

  if (!onH && !onV) {
    // off the road network: aim for the nearest road centre line
    const dv = Math.abs(p.x - roadCentre(c, pi)), dh = Math.abs(p.y - roadCentre(c, pj));
    return dv < dh
      ? { ax: roadCentre(c, pi) + LANE_SIDE[0] * lo, ay: p.y, turnRem: 1e9, direct: true }
      : { ax: p.x, ay: roadCentre(c, pj) + LANE_SIDE[1] * lo, turnRem: 1e9, direct: true };
  }

  // candidate endpoint nodes
  const cand: Array<[number, number]> = [];
  if (onH && onV) {
    for (const [dx, dy] of DIR_VEC) {
      const ni = pi + dx, nj = pj + dy;
      if (ni >= 0 && nj >= 0 && ni <= c.blocksX && nj <= c.blocksY) cand.push([ni, nj]);
    }
  } else if (onH) {
    const i0 = clamp(Math.floor((p.x - half) / pt), 0, c.blocksX - 1);
    cand.push([i0, pj], [i0 + 1, pj]);
  } else {
    const j0 = clamp(Math.floor((p.y - half) / pt), 0, c.blocksY - 1);
    cand.push([pi, j0], [pi, j0 + 1]);
  }
  let best = cand[0], bestCost = 1e18;
  for (const [ei, ej] of cand) {
    const ex = roadCentre(c, ei), ey = roadCentre(c, ej);
    let cost = Math.hypot(ex - p.x, ey - p.y) + pt * hops[ej][ei];
    if ((ex - p.x) * hx + (ey - p.y) * hy < 0 && p.speed > 3) cost += 45;
    if (ei === m.nodeI && ej === m.nodeJ) cost -= 25;
    if (cost < bestCost) { bestCost = cost; best = [ei, ej]; }
  }
  const [ei, ej] = best;
  m.nodeI = ei; m.nodeJ = ej;
  const ex = roadCentre(c, ei), ey = roadCentre(c, ej);

  // travel direction towards the node along the current road
  let d0: Direction;
  if (onH && !onV) d0 = ex >= p.x ? 1 : 3;
  else if (onV && !onH) d0 = ey >= p.y ? 2 : 0;
  else d0 = Math.abs(ex - p.x) > Math.abs(ey - p.y) ? (ex >= p.x ? 1 : 3) : (ey >= p.y ? 2 : 0);
  const horiz0 = d0 === 1 || d0 === 3;
  const [f0x, f0y] = DIR_VEC[d0];

  // next hop after the node
  let d1: Direction = d0;
  let hasNext = false;
  if (hops[ej][ei] > 0) {
    let bh = 1e9;
    for (const dd of [d0, ((d0 + 1) % 4) as Direction, ((d0 + 3) % 4) as Direction]) {
      const ni = ei + DIR_VEC[dd][0], nj = ej + DIR_VEC[dd][1];
      if (ni < 0 || nj < 0 || ni > c.blocksX || nj > c.blocksY) continue;
      if (hops[nj][ni] < bh) { bh = hops[nj][ni]; d1 = dd; hasNext = true; }
    }
  }

  const L = clamp(6 + Math.abs(p.speed) * 0.45, 8, 16);
  const toNode = horiz0 ? (ex - p.x) * f0x : (ey - p.y) * f0y;
  const side = LANE_SIDE[d0] * (pass && toNode > 35 ? -1 : 1);   // overtaking uses the oncoming lane, never into a junction
  const laneY0 = horiz0 ? roadCentre(c, nearestRoadIndex(c, p.y, c.blocksY)) + side * lo : 0;
  const laneX0 = horiz0 ? 0 : roadCentre(c, nearestRoadIndex(c, p.x, c.blocksX)) + side * lo;
  // lane-line crossing point C of the current and next legs
  if (hasNext && d1 !== d0 && ((d1 % 2) !== (d0 % 2))) {
    const cx = horiz0 ? laneCoord(c, d1, ei) : laneX0;
    const cy = horiz0 ? laneY0 : laneCoord(c, d1, ej);
    const remC = horiz0 ? (cx - p.x) * f0x : (cy - p.y) * f0y;
    if (remC > L) {
      return horiz0 ? { ax: p.x + f0x * L, ay: laneY0, turnRem: remC, direct: false } : { ax: laneX0, ay: p.y + f0y * L, turnRem: remC, direct: false };
    }
    const left = L - Math.max(0, remC);
    return { ax: cx + DIR_VEC[d1][0] * left, ay: cy + DIR_VEC[d1][1] * left, turnRem: Math.max(0, remC), direct: false };
  }
  return horiz0
    ? { ax: p.x + f0x * L, ay: laneY0, turnRem: 1e9, direct: false }
    : { ax: laneX0, ay: p.y + f0y * L, turnRem: 1e9, direct: false };
}

function pickTarget(s: GameState, m: BotMemory): Offender | null {
  const p = s.player, c = s.city;
  const metQuota = s.quota.done >= s.quota.need;
  if (s.wanted) {
    const w = s.offenders.find((o) => o.id === s.wanted!.id && (o.status === 'loose' || o.status === 'disabled'));
    if (w) {
      // RULING: ARCH-8 | the bot chases the wanted car only once the quota is met or when it is close, and gives up after CHASE_MAX s without landing a hit | a 100 s futile chase cost it whole shifts in the sim.
      if (w.hitsLeft !== m.lastHits) { m.lastHits = w.hitsLeft; m.chase = 0; }
      const near = Math.hypot(w.x - p.x, w.y - p.y) < CHASE_NEAR;
      if (w.status === 'disabled' || ((metQuota || near) && m.chase < CHASE_MAX)) return w;
    }
  }
  const hops = bfsHops(c, nearestRoadIndex(c, p.x, c.blocksX), nearestRoadIndex(c, p.y, c.blocksY));
  const cost = (o: Offender): number => {
    const h = hops[nearestRoadIndex(c, o.y, c.blocksY)][nearestRoadIndex(c, o.x, c.blocksX)];
    return (h * pitch(c) + 0.3 * Math.hypot(o.x - p.x, o.y - p.y)) * (o.status === 'loose' ? 1 : 0.5);
  };
  let best: Offender | null = null, bestScore = 1e18;
  let current: Offender | null = null, currentScore = 1e18;
  for (const pass of [0, 1]) {
    for (const o of s.offenders) {
      if (o.kind === 'wanted' || !(o.status === 'loose' || o.status === 'stopping' || o.status === 'stopped')) continue;
      if (pass === 0 && !metQuota && o.kind !== s.quota.kind) continue;
      const sc = cost(o);
      if (sc < bestScore) { bestScore = sc; best = o; }
      if (o.id === m.target) { current = o; currentScore = sc; }
    }
    if (best) break;   // nothing of the quota kind in play: any offender will do
  }
  if (current && currentScore < bestScore * 1.3 + 30) return current;
  return best;
}

/** The slowest same-direction vehicle ahead in our lane, and whether anything oncoming occupies the lane beside it. */
function scanLane(s: GameState): { lead: { fd: number; speed: number } | null; oncoming: boolean } {
  const p = s.player, c = s.city;
  const hx = Math.cos(p.heading), hy = Math.sin(p.heading);
  let lead: { fd: number; speed: number } | null = null;
  let oncoming = false;
  const look = (x: number, y: number, vx: number, vy: number): void => {
    const dx = x - p.x, dy = y - p.y;
    const fd = dx * hx + dy * hy;
    const lat = -dx * hy + dy * hx;   // positive = to our right
    const vf = vx * hx + vy * hy;
    if (Math.abs(lat) < 1.8 && fd > -12 && fd < 24 && vf > -1) {
      if (!lead || (fd > -2 && fd < lead.fd)) lead = { fd, speed: vf };
      return;
    }
    if (lat < -1.8 && lat > -c.roadWidth && fd > -15 && fd < 110 && (fd < 15 || vf < -1)) oncoming = true;
  };
  for (const o of s.civilians) look(o.x, o.y, DIR_VEC[o.dir][0] * o.speed, DIR_VEC[o.dir][1] * o.speed);
  for (const o of s.offenders) if (!o.onFoot) look(o.x, o.y, DIR_VEC[o.dir][0] * o.speed, DIR_VEC[o.dir][1] * o.speed);
  return { lead, oncoming };
}

export function drive(s: GameState, m: BotMemory): Input {
  if (s.phase !== 'shift') return { ...IDLE };
  const c = s.city, p = s.player;
  const maxSp = playerMaxSpeed(s);
  const brakeV = P.brake * (1 + s.upgrades.brakes * P.upgradeBrakePerLevel);
  const cruise = Math.min(maxSp * 0.85, 20);
  const hx = Math.cos(p.heading), hy = Math.sin(p.heading);
  const dt = tuning.tick;

  // reverse manoeuvre when stuck
  if (m.rev > 0) {
    m.rev -= dt;
    return { steer: m.flip, throttle: 0, brake: 1, siren: false, fire: false };
  }

  // refuel mode
  if (p.fuel < FUEL_BELOW && c.zones.some((z) => z.kind === 'gas')) m.refuel = 1;
  if (p.fuel >= P.fuelMax - 0.5) m.refuel = 0;

  let target: Offender | null = null;
  let gx: number, gy: number;
  let approachStop = false;   // slow right down on arrival (pump, ticket, arrest)
  let stopRadius = 0;
  if (m.refuel) {
    let bz = c.zones.find((z) => z.kind === 'gas')!;
    let bd = 1e18;
    for (const z of c.zones) {
      if (z.kind !== 'gas') continue;
      const d = Math.hypot(z.x + z.w / 2 - p.x, z.y + z.h / 2 - p.y);
      if (d < bd) { bd = d; bz = z; }
    }
    gx = bz.x + bz.w / 2; gy = bz.y + bz.h / 2;
    approachStop = true; stopRadius = 2;
  } else {
    target = pickTarget(s, m);
    m.target = target ? target.id : -1;
    if (target && target.kind === 'wanted' && target.status === 'loose') m.chase += TICK; else if (!target || target.kind !== 'wanted') m.chase = Math.max(0, m.chase - TICK * 0.5);
    if (target) { gx = target.x; gy = target.y; } else { gx = c.width / 2; gy = c.height / 2; }
  }

  // overtaking: pull into the oncoming lane when stuck behind something slow and the way is clear
  if (m.pass > 0) m.pass -= dt;
  if (target === null || target.status === 'loose' || target.onFoot) {
    const { lead, oncoming } = scanLane(s);
    if (lead) {
      if (m.pass <= 0 && !oncoming && lead.speed < cruise - 3 && lead.fd < 18 && Math.abs(p.speed) > 3) m.pass = 2.5;
      else if (m.pass > 0) m.pass = 2.5;
    }
  }
  const nav = navigate(s, gx, gy, m, target !== null && !target.onFoot, m.pass > 0);
  const goalDist = Math.hypot(gx - p.x, gy - p.y);
  let vdes = cruise;
  let steerAim = Math.atan2(nav.ay - p.y, nav.ax - p.x);
  let siren = false;

  if (target) {
    const tv = target.status === 'loose' && !target.onFoot ? target.speed : 0;
    if (target.kind === 'wanted' && target.status === 'loose') {
      vdes = maxSp;
      const lead = Math.min(1, goalDist / 40);
      if (nav.direct) steerAim = Math.atan2(gy + Math.sin(target.heading) * target.speed * lead - p.y, gx + Math.cos(target.heading) * target.speed * lead - p.x);
    } else if (target.status === 'loose' && !target.onFoot) {
      const range = sirenRange(s);
      siren = goalDist < range * 1.15;
      vdes = goalDist > 45 ? cruise : clamp(tv + (goalDist - 9) * 0.6, Math.max(2, tv * 0.6), cruise);
    } else {
      // stopping / stopped / hitchhiker / disabled wanted: arrive slowly enough to ticket or arrest
      vdes = goalDist > 40 ? cruise : Math.min(cruise, 2.2 + Math.max(0, goalDist - 8) * 0.7);
      if (target.status === 'stopping') siren = false;
    }
  } else if (approachStop) {
    vdes = goalDist > 40 ? cruise : clamp((goalDist - stopRadius) * 0.6, 0, cruise);
    const z = c.zones.find((q) => q.kind === 'gas' && gx === q.x + q.w / 2 && gy === q.y + q.h / 2);
    if (z && p.fuel < P.fuelMax && gx >= z.x && gx <= z.x + z.w) {
      if (p.x >= z.x && p.x <= z.x + z.w && p.y >= z.y && p.y <= z.y + z.h) vdes = Math.min(vdes, goalDist < 3 ? 0 : 3);
    }
  }

  // slow for turns
  if (nav.turnRem < 1e8) vdes = Math.min(vdes, Math.sqrt(7.5 * 7.5 + 24 * Math.max(0, nav.turnRem - 12)));

  // steering towards the aim point
  const err = wrapAngle(steerAim - p.heading);
  let steer = clamp(err * 2.2, -1, 1);
  if (Math.abs(err) > 0.7) vdes = Math.min(vdes, 8);
  if (Math.abs(err) > 1.3) vdes = Math.min(vdes, 4);

  // building avoidance: sample three points ahead
  const la = 5 + Math.abs(p.speed) * 0.5;
  const samp = (a: number): boolean => surfaceAt(c, p.x + Math.cos(p.heading + a) * la, p.y + Math.sin(p.heading + a) * la) === 'building';
  if (p.speed > 0.5 && samp(0)) {
    const l = samp(-0.5), r = samp(0.5);
    if (!l && (r || err < 0)) steer = -1;
    else if (!r) steer = 1;
    else { m.rev = 1.2; m.flip = -m.flip; }
    vdes = Math.min(vdes, 5);
  } else if (p.speed > 0.5) {
    if (samp(-0.5)) steer = Math.max(steer, 0.4);
    if (samp(0.5)) steer = Math.min(steer, -0.4);
  }

  // obstacles in the corridor ahead (not the target): civilians, other offenders, pedestrians
  let obsFd = 1e9;
  const consider = (x: number, y: number, w: number, ovx: number, ovy: number, ped: boolean): void => {
    const dx = x - p.x, dy = y - p.y;
    const fd = dx * hx + dy * hy;
    if (fd < -1) return;
    const lat = Math.abs(-dx * hy + dy * hx);
    const corridor = (p.width + w) / 2 + (ped ? 0.9 : 0.7) + Math.min(1.2, Math.abs(p.speed) * 0.05);
    if (lat > corridor) {
      // crossing traffic: will our paths meet within the next couple of seconds?
      if (!ped && Math.hypot(ovx, ovy) > 0.5 && Math.hypot(dx, dy) < 45) {
        const sp = Math.max(Math.abs(p.speed), 3);
        for (let t = 0.3; t <= 2.4; t += 0.3) {
          if (Math.hypot(dx + ovx * t - hx * sp * t, dy + ovy * t - hy * sp * t) < 4.2) {
            vdes = Math.min(vdes, Math.sqrt(2 * 0.6 * brakeV * Math.max(0, Math.hypot(dx, dy) - 6)));
            break;
          }
        }
      }
      return;
    }
    obsFd = Math.min(obsFd, fd);
    const ovf = Math.max(0, ovx * hx + ovy * hy);
    let room = Math.max(0, fd - (p.length + (ped ? 0 : 4.4)) / 2 - 1.5);
    if (ped && fd < 6 + Math.abs(p.speed) * 0.25) room = 0;
    vdes = Math.min(vdes, ovf + Math.sqrt(2 * 0.6 * brakeV * room));
  };
  for (const o of s.civilians) consider(o.x, o.y, o.width, DIR_VEC[o.dir][0] * o.speed, DIR_VEC[o.dir][1] * o.speed, false);
  for (const o of s.offenders) {
    if (o === target || o.status === 'ticketed') continue;
    if (o.onFoot) { if (o.status === 'loose') consider(o.x, o.y, o.width, 0, 0, true); continue; }
    consider(o.x, o.y, o.width, o.status === 'stopped' ? 0 : DIR_VEC[o.dir][0] * o.speed, o.status === 'stopped' ? 0 : DIR_VEC[o.dir][1] * o.speed, false);
  }
  for (const q of s.pedestrians) consider(q.x, q.y, 1, 0, 0, true);

  // stuck detection
  const waiting = (approachStop && goalDist < 8 && p.fuel < P.fuelMax - 0.5) || (target !== null && target.status !== 'loose' && goalDist < 12);
  if (!waiting && Math.abs(p.speed) < 0.6) m.stuck += dt; else m.stuck = 0;
  if (m.stuck > 2.2) { m.stuck = 0; m.rev = 1.6; m.flip = -m.flip; }

  const dv = vdes - p.speed;
  let throttle = 0, brake = 0;
  if (dv > 0.2) throttle = clamp(dv * 0.6, 0, 1);
  else if (dv < -0.3 && p.speed > 0.3) brake = clamp(-dv * 0.5, 0, 1);
  if (vdes <= 0.1 && p.speed < 0.3) { throttle = 0; brake = 0; }

  const fire = !!(target && target.kind === 'wanted' && target.status === 'loose' && s.upgrades.gun > 0 && goalDist < 45 && Math.abs(err) < 0.1 && obsFd > goalDist);
  return { steer, throttle, brake, siren, fire };
}
