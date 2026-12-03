// The fixed-tick simulation: player physics, collisions, bullets, and the per-tick orchestration (CAR, GUN, DNT, DAY-2).
import tuning from '../data/tuning.json';
import type { Car, GameEvent, GameState, Input, Offender } from './types';
import { TICK } from './types';
import { DIR_VEC, isSolidKind, lotsNear, surfaceAt, zoneAt } from './city';
import { addDemerit, finishShift, noteFuelLow, startInterrogation, stepInterrogation } from './day';
import { arrestable, fillOffenders, hitWanted, stepOffenders, stepSiren, stepTickets, stepWantedTimer } from './offenders';
import { carVsCar, clamp, stepCivilians, stepPedestrians, topUpPedestrians, wrapAngle } from './traffic';

const E = tuning.engine;
const P = tuning.player;

export function sanitizeInput(input: Partial<Input> | null | undefined): Input {
  const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  return {
    steer: clamp(num(input?.steer), -1, 1),
    throttle: clamp(num(input?.throttle), 0, 1),
    brake: clamp(num(input?.brake), 0, 1),
    siren: input?.siren === true,
    fire: input?.fire === true,
  };
}

export function playerMaxSpeed(s: GameState): number { return P.maxSpeed * (1 + s.upgrades.engine * P.upgradeMaxSpeedPerLevel); }

function circles(c: Car): [number, number, number, number, number] {
  const r = c.width / 2;
  const off = Math.max(0, c.length / 2 - r);
  const cx = Math.cos(c.heading) * off, cy = Math.sin(c.heading) * off;
  return [c.x + cx, c.y + cy, c.x - cx, c.y - cy, r];
}

function segDist(ax: number, ay: number, bx: number, by: number, px: number, py: number): number {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1) : 0;
  return Math.hypot(ax + dx * t - px, ay + dy * t - py);
}

// ---------------------------------------------------------------------------------------------------------
// Player movement (CAR-1..3, 6, 7), donuts (DNT-1)

function movePlayer(s: GameState, inp: Input, dt: number, ev: GameEvent[]): void {
  const p = s.player;
  const up = s.upgrades;
  const maxSp = playerMaxSpeed(s);
  const accel = P.accel * (1 + up.engine * P.upgradeAccelPerLevel);
  const brakeV = P.brake * (1 + up.brakes * P.upgradeBrakePerLevel);
  const surf = surfaceAt(s.city, p.x, p.y);
  const off = !(surf === 'road' || surf === 'zone');
  const cap = off ? maxSp * P.offRoadSpeedFactor : maxSp;
  const thr = inp.throttle, brk = inp.brake;
  let sp = p.speed;
  if (thr > 0) {
    if (sp >= 0) { if (sp < cap) sp = Math.min(cap, sp + accel * thr * dt); }
    else sp = Math.min(0, sp + brakeV * dt);
  }
  if (brk > 0) {
    if (sp > 0) sp = Math.max(0, sp - brakeV * brk * dt);
    else if (thr === 0 && sp <= 0.05) sp = Math.max(-P.reverseMax, sp - accel * brk * dt);
  }
  if (thr === 0 && brk === 0) sp = sp > 0 ? Math.max(0, sp - P.coast * dt) : Math.min(0, sp + P.coast * dt);
  if (off && sp !== 0) sp = sp > 0 ? Math.max(0, sp - P.offRoadDrag * dt) : Math.min(0, sp + P.offRoadDrag * dt);
  if (sp > cap) sp = Math.max(cap, sp - (P.coast + P.offRoadDrag) * dt);
  p.speed = sp;

  const grip = Math.min(1, P.steerHighSpeedFactor + up.tires * P.upgradeGripPerLevel);
  const low = Math.min(1, Math.abs(sp) / P.steerLowSpeed);
  const factor = 1 - (1 - grip) * clamp(Math.abs(sp) / maxSp, 0, 1);
  p.heading = wrapAngle(p.heading + inp.steer * P.steerRate * low * factor * Math.sign(sp) * dt);
  p.x += Math.cos(p.heading) * sp * dt;
  p.y += Math.sin(p.heading) * sp * dt;
  s.stats.distance += Math.abs(sp) * dt;

  p.siren = inp.siren;
  p.sirenTime = inp.siren ? p.sirenTime + dt : 0;
  p.crashCooldown = Math.max(0, p.crashCooldown - dt);
  p.fireCooldown = Math.max(0, p.fireCooldown - dt);

  // fuel (CAR-6) and refuelling (CAR-7)
  const before = p.fuel;
  p.fuel = Math.max(0, p.fuel - (P.fuelBurnIdle + P.fuelBurnThrottle * thr) * dt);
  if (before >= P.fuelLowAt && p.fuel < P.fuelLowAt) noteFuelLow(s, ev);
  const z = zoneAt(s.city, p.x, p.y);
  if (z && z.kind === 'gas' && Math.abs(p.speed) <= P.refuelMaxSpeed && p.fuel < P.fuelMax) {
    p.fuel = Math.min(P.fuelMax, p.fuel + P.refuelRate * dt);
    if (!p.refuelling) { p.refuelling = true; ev.push({ t: 'refuelStart' }); }
  } else if (p.refuelling) {
    p.refuelling = false;
    ev.push({ t: 'refuelStop' });
  }
  if (z && z.kind === 'donut' && Math.abs(p.speed) <= tuning.donut.maxSpeed && p.donutsThisShift < tuning.donut.perShift) {
    p.donutsThisShift++;
    s.stats.donuts++;
    s.score += tuning.donut.score;
    s.clock += tuning.donut.timeBonus;
    ev.push({ t: 'donut', score: tuning.donut.score, timeBonus: tuning.donut.timeBonus });
  }
}

// ---------------------------------------------------------------------------------------------------------
// Collisions (CAR-4, 5; CITY-1, 5)

function crashEvent(s: GameState, what: 'building' | 'prop' | 'civilian' | 'pedestrian' | 'offender' | 'edge', speed: number, ev: GameEvent[]): void {
  const p = s.player;
  if (p.crashCooldown > 0) return;
  p.crashCooldown = P.crashCooldown;
  p.damage = Math.min(1, p.damage + 0.05);
  s.stats.crashes++;
  ev.push({ t: 'crash', x: p.x, y: p.y, what, speed });
}

function bounceFactor(s: GameState): number {
  return Math.min(E.armorBounceCap, P.buildingBounceSpeedFactor + s.upgrades.armor * P.upgradeArmorPerLevel);
}

function collideEdge(s: GameState, ev: GameEvent[]): void {
  const p = s.player, c = s.city, m = E.edgeMargin;
  const nx = clamp(p.x, m, c.width - m), ny = clamp(p.y, m, c.height - m);
  if (nx !== p.x || ny !== p.y) {
    const sp = Math.abs(p.speed);
    p.x = nx; p.y = ny;
    if (sp >= P.crashMinSpeed) crashEvent(s, 'edge', sp, ev);
    p.speed = 0;
  }
}


/** Wall guidance while scraping: turn the heading toward the wall tangent so the car slides along instead of pinning (CAR-4/5). */
function guideAlongWall(p: Car, nx: number, ny: number, into: number, dt: number): void {
  const hx = Math.cos(p.heading), hy = Math.sin(p.heading);
  const tx = -ny, ty = nx;
  const sign = hx * tx + hy * ty >= 0 ? 1 : -1;
  const want = Math.atan2(ty * sign, tx * sign);
  const diff = wrapAngle(want - p.heading);
  const maxTurn = E.wallGuideRate * into * dt;
  p.heading = wrapAngle(p.heading + clamp(diff, -maxTurn, maxTurn));
}

function collideBuildings(s: GameState, ev: GameEvent[]): void {
  const p = s.player;
  const r = p.width / 2;
  const off = Math.max(0, p.length / 2 - r);
  const ox = Math.cos(p.heading) * off, oy = Math.sin(p.heading) * off;
  let hit = false;
  let nx = 0, ny = 0;
  const sp = Math.abs(p.speed);
  for (let iter = 0; iter < 2; iter++) {
    for (let k = -1; k <= 1; k += 2) {
      const x = p.x + ox * k, y = p.y + oy * k;
      for (const l of lotsNear(s.city, x, y)) {
        if (!isSolidKind(l.kind)) continue;
        const qx = clamp(x, l.x, l.x + l.w), qy = clamp(y, l.y, l.y + l.h);
        let dx = x - qx, dy = y - qy;
        const d = Math.hypot(dx, dy);
        let depth: number;
        if (d >= r) continue;
        if (d < 1e-6) {
          const a = x - l.x, b = l.x + l.w - x, c = y - l.y, e = l.y + l.h - y;
          const m = Math.min(a, b, c, e);
          if (m === a) { dx = -1; dy = 0; } else if (m === b) { dx = 1; dy = 0; } else if (m === c) { dx = 0; dy = -1; } else { dx = 0; dy = 1; }
          depth = r + m;
        } else { dx /= d; dy /= d; depth = r - d; }
        p.x += dx * depth;
        p.y += dy * depth;
        nx = dx; ny = dy;
        hit = true;
      }
    }
  }
  if (hit) {
    // RULING: CAR-5 | a building hit at crash speed bounces once (bounceFactor); after that, or below crash speed, the car scrapes along the wall losing only the speed component into it | a cruiser pinned nose-first could not slide free; the autopilot lost whole shifts against walls (sim 2026-12-02).
    const into = Math.abs(Math.cos(p.heading) * nx + Math.sin(p.heading) * ny);
    if (sp >= P.crashMinSpeed && p.crashCooldown <= 0) { crashEvent(s, 'building', sp, ev); p.speed *= bounceFactor(s); }
    else { p.speed *= 1 - into * E.wallScrape; guideAlongWall(p, nx, ny, into, tuning.tick); }
  }
}

function collideProps(s: GameState, ev: GameEvent[]): void {
  const p = s.player;
  const cs = circles(p);
  for (const pr of s.city.props) {
    if (!pr.solid || pr.broken) continue;
    if (Math.abs(pr.x - p.x) > 5 || Math.abs(pr.y - p.y) > 5) continue;
    for (let k = 0; k < 2; k++) {
      const cx = cs[k * 2], cy = cs[k * 2 + 1];
      const dx = cx - pr.x, dy = cy - pr.y;
      const d = Math.hypot(dx, dy);
      const need = cs[4] + pr.r;
      if (d >= need) continue;
      const sp = Math.abs(p.speed);
      if (sp >= P.propBreakSpeed) {
        pr.broken = true;
        crashEvent(s, 'prop', sp, ev);
        p.speed *= P.propBounceSpeedFactor;
      } else if (d > 1e-6) {
        const nx = dx / d, ny = dy / d;
        p.x += nx * (need - d);
        p.y += ny * (need - d);
        // RULING: CAR-5 | a slow touch on a solid prop scrapes past it like a wall (same wallScrape) instead of halving speed every tick | a cruiser could be pinned on a cactus for good.
        if (sp >= P.crashMinSpeed && p.crashCooldown <= 0) { crashEvent(s, 'prop', sp, ev); p.speed *= P.propBounceSpeedFactor; }
        else { const into = Math.abs(Math.cos(p.heading) * nx + Math.sin(p.heading) * ny); p.speed *= 1 - into * E.wallScrape; guideAlongWall(p, nx, ny, into, tuning.tick); }
      } else {
        p.speed *= P.propBounceSpeedFactor;
      }
      break;
    }
  }
}

function velOf(c: { speed: number; heading: number }): [number, number] { return [Math.cos(c.heading) * c.speed, Math.sin(c.heading) * c.speed]; }

function collideCars(s: GameState, ev: GameEvent[]): void {
  const p = s.player;
  const margin = 0.3;
  for (const civ of s.civilians) {
    if (Math.abs(civ.x - p.x) > 8 || Math.abs(civ.y - p.y) > 8) { civ.hit = false; continue; }
    const near = carVsCar(p, civ, margin);
    if (!near) { civ.hit = false; continue; }
    const depth = near.depth - margin;
    if (depth <= 0) continue;
    const [vx, vy] = velOf(p);
    const rel = Math.hypot(vx - DIR_VEC[civ.dir][0] * civ.speed, vy - DIR_VEC[civ.dir][1] * civ.speed);
    p.x += near.nx * (depth + 0.02);
    p.y += near.ny * (depth + 0.02);
    if (rel >= P.crashMinSpeed) {
      if (!civ.hit) {
        civ.hit = true;
        // RULING: CAR-5 a parked or crawling cruiser is not blamed when a civilian drives into it
        if (Math.abs(p.speed) >= P.crashMinSpeed / 2) addDemerit(s, 'civilianCar', ev);
      }
      crashEvent(s, 'civilian', rel, ev);
      p.speed *= E.playerHitSpeedFactor;
      civ.speed *= E.civHitSpeedFactor;
      civ.hold = E.civHitHold;
    }
  }
  for (const o of s.offenders) {
    if (o.onFoot || o.status === 'ticketed' || o.status === 'arrested' || o.status === 'fled') continue;
    if (Math.abs(o.x - p.x) > 8 || Math.abs(o.y - p.y) > 8) continue;
    const near = carVsCar(p, o, 0);
    if (!near) continue;
    const [vx, vy] = velOf(p);
    const rel = Math.hypot(vx - DIR_VEC[o.dir][0] * o.speed, vy - DIR_VEC[o.dir][1] * o.speed);
    p.x += near.nx * (near.depth + 0.02);
    p.y += near.ny * (near.depth + 0.02);
    if (o.kind === 'wanted' && o.status === 'loose' && rel >= tuning.wanted.ramMinRelativeSpeed && o.ramCooldown <= 0) {
      o.ramCooldown = tuning.wanted.ramCooldown;
      o.speed *= E.rammedSpeedFactor;
      hitWanted(s, o, 1, 'ram', ev);
    }
    if (rel >= P.crashMinSpeed) {
      crashEvent(s, 'offender', rel, ev);
      p.speed *= E.playerHitSpeedFactor;
      if (o.kind !== 'wanted' && o.status !== 'stopped') o.speed *= E.offenderHitSpeedFactor;
    }
  }
}

function collidePeople(s: GameState, ev: GameEvent[]): void {
  const p = s.player;
  const cs = circles(p);
  const touches = (x: number, y: number, r: number): boolean => {
    if (Math.abs(x - p.x) > 4 || Math.abs(y - p.y) > 4) return false;
    return Math.hypot(cs[0] - x, cs[1] - y) < cs[4] + r || Math.hypot(cs[2] - x, cs[3] - y) < cs[4] + r;
  };
  for (let i = s.pedestrians.length - 1; i >= 0; i--) {
    const q = s.pedestrians[i];
    if (!touches(q.x, q.y, E.pedRadius)) continue;
    s.pedestrians.splice(i, 1);
    crashEvent(s, 'pedestrian', Math.abs(p.speed), ev);
    addDemerit(s, 'pedestrian', ev);
  }
  for (let i = s.offenders.length - 1; i >= 0; i--) {
    const o = s.offenders[i];
    if (!o.onFoot || o.status !== 'loose' || !touches(o.x, o.y, o.width / 2)) continue;
    s.offenders.splice(i, 1);
    crashEvent(s, 'pedestrian', Math.abs(p.speed), ev);
    addDemerit(s, 'pedestrian', ev);
  }
}

// ---------------------------------------------------------------------------------------------------------
// Gun (GUN-1, 2)

function stepGun(s: GameState, inp: Input, dt: number, ev: GameEvent[]): void {
  const p = s.player;
  const G = tuning.gun;
  if (s.upgrades.gun > 0 && inp.fire && p.fireCooldown <= 0) {
    p.fireCooldown = G.fireInterval;
    const nose = p.length / 2;
    s.bullets.push({
      id: s.nextId++, x: p.x + Math.cos(p.heading) * nose, y: p.y + Math.sin(p.heading) * nose,
      vx: Math.cos(p.heading) * G.bulletSpeed, vy: Math.sin(p.heading) * G.bulletSpeed, life: G.bulletLife,
    });
    ev.push({ t: 'shot', x: p.x, y: p.y, heading: p.heading });
  }
  const R = E.bulletRadius;
  for (let i = s.bullets.length - 1; i >= 0; i--) {
    const b = s.bullets[i];
    const ax = b.x, ay = b.y;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.life -= dt;
    let dead = b.life <= 0;
    if (!dead && (surfaceAt(s.city, b.x, b.y) === 'building' || surfaceAt(s.city, (ax + b.x) / 2, (ay + b.y) / 2) === 'building')) dead = true;
    if (!dead) {
      const hitsCar = (c: Car): boolean => {
        const cs = circles(c);
        return segDist(ax, ay, b.x, b.y, cs[0], cs[1]) <= cs[4] + R || segDist(ax, ay, b.x, b.y, cs[2], cs[3]) <= cs[4] + R;
      };
      for (const o of s.offenders) {
        if (o.kind === 'wanted' && o.status === 'loose' && hitsCar(o)) {
          hitWanted(s, o, tuning.wanted.ramsToDisable / tuning.wanted.shotsToDisable, 'shot', ev);
          dead = true;
          break;
        }
      }
      if (!dead) {
        for (const civ of s.civilians) {
          if (hitsCar(civ)) {
            addDemerit(s, 'shotCivilian', ev);
            civ.speed *= E.shotHitSpeedFactor;
            dead = true;
            break;
          }
        }
      }
      if (!dead) {
        for (let k = s.pedestrians.length - 1; k >= 0; k--) {
          const q = s.pedestrians[k];
          if (segDist(ax, ay, b.x, b.y, q.x, q.y) <= E.pedRadius + R) {
            s.pedestrians.splice(k, 1);
            addDemerit(s, 'shotCivilian', ev);
            dead = true;
            break;
          }
        }
      }
    }
    if (dead) s.bullets.splice(i, 1);
  }
}

// ---------------------------------------------------------------------------------------------------------

export function step(s: GameState, input: Input, dt: number = TICK): GameEvent[] {
  const ev: GameEvent[] = [];
  if (!(typeof dt === 'number' && dt > 0 && Number.isFinite(dt))) dt = TICK;
  dt = Math.min(dt, E.maxDt);
  if (s.phase === 'interrogation') { stepInterrogation(s, dt, ev); return ev; }
  if (s.phase !== 'shift') return ev;
  const inp = sanitizeInput(input);

  s.clock -= dt;
  s.shiftTime += dt;
  movePlayer(s, inp, dt, ev);
  stepCivilians(s, dt);
  stepPedestrians(s, dt);
  topUpPedestrians(s);
  stepOffenders(s, dt, ev);

  collideCars(s, ev);
  collidePeople(s, ev);
  collideProps(s, ev);
  collideBuildings(s, ev);
  collideEdge(s, ev);

  stepSiren(s, dt, ev);
  stepTickets(s, ev);
  stepGun(s, inp, dt, ev);
  stepWantedTimer(s, dt, ev);
  fillOffenders(s, false);
  for (let i = s.litter.length - 1; i >= 0; i--) {
    s.litter[i].life -= dt;
    if (s.litter[i].life <= 0) s.litter.splice(i, 1);
  }

  if (s.demerits >= tuning.shift.demeritsToFire) { finishShift(s, 'fired', ev); return ev; }
  const a: Offender | null = arrestable(s);
  if (a) { startInterrogation(s, a, ev); return ev; }
  if (s.player.fuel <= 0) {
    ev.push({ t: 'fuelEmpty' });
    finishShift(s, 'fuel', ev);
    return ev;
  }
  if (s.clock <= 0) {
    s.clock = 0;
    finishShift(s, 'time', ev);
  }
  return ev;
}

