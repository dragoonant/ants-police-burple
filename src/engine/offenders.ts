// Offenders (OFF-1..5), siren pull-over and tickets (TKT-1..4), the APB wanted car (APB-1..2, 5).
import tuning from '../data/tuning.json';
import type { GameEvent, GameState, Offender, OffenderKind, Wanted } from './types';
import { DIR_VEC, dirHeading, nextIntersection } from './city';
import { chance, int, range, weighted } from './rng';
import { dispatchApb, dispatchQuotaMet, makeWantedIdentity } from './names';
import { DriveOpts, distToPlayer, laneSpawn, lanePerpTarget, stepVehicle } from './traffic';

const E = tuning.engine;
const O = tuning.offenders;
const S = tuning.siren;
const W = tuning.wanted;

export function offenderReward(kind: OffenderKind): { score: number; cash: number } {
  switch (kind) {
    case 'litterbug': return O.litterbug;
    case 'speeder': return O.speeder;
    case 'hitchhiker': return O.hitchhiker;
    case 'drunk': return O.drunk;
    case 'honker': return O.honker;
    default: return { score: W.bounty, cash: W.bountyCash };
  }
}

export function unlockedKinds(day: number): OffenderKind[] {
  const list = tuning.shift.kindsByDay as OffenderKind[];
  return list.slice(0, Math.min(day - 1, list.length - 1) + 1);
}

export function isAlive(o: Offender): boolean {
  return o.kind !== 'wanted' && (o.status === 'loose' || o.status === 'stopping' || o.status === 'stopped');
}

export function sirenRange(s: GameState): number {
  return S.range * (1 + s.upgrades.siren * tuning.player.upgradeSirenRangePerLevel);
}

function kindSpeed(kind: OffenderKind): number {
  switch (kind) {
    case 'litterbug': return O.litterbug.speed;
    case 'speeder': return O.speeder.speed;
    case 'hitchhiker': return 0;
    case 'drunk': return O.drunk.speed;
    case 'honker': return O.honker.speed;
    default: return W.speed;
  }
}

function sidewalkSpot(s: GameState, minD: number, maxD: number): { x: number; y: number; dir: 0 | 1 | 2 | 3 } | null {
  const c = s.city;
  const inset = E.propEdgeInset / 2;
  for (let k = 0; k < E.spawnAttempts; k++) {
    const b = c.blocks[int(s, c.blocks.length)];
    const side = int(s, 4);
    const t = range(s, 6, b.w - 6);
    const x = side === 3 ? b.x + inset : side === 1 ? b.x + b.w - inset : b.x + t;
    const y = side === 0 ? b.y + inset : side === 2 ? b.y + b.h - inset : b.y + t;
    const d = distToPlayer(s, x, y);
    if (d < minD || d > maxD) continue;
    return { x, y, dir: side as 0 | 1 | 2 | 3 }; // faces the road on its side
  }
  return null;
}

export function spawnOffender(s: GameState, kind: OffenderKind): Offender | null {
  const foot = kind === 'hitchhiker';
  let pos: { x: number; y: number; dir: 0 | 1 | 2 | 3 } | null = null;
  for (const maxD of [O.spawnMaxDistance, O.spawnMaxDistance * 1.5, O.spawnMaxDistance * 2]) {
    pos = foot ? sidewalkSpot(s, E.viewDistance, maxD) : laneSpawn(s, E.viewDistance, maxD);
    if (pos) break;
  }
  if (!pos) return null;
  let timer = 0;
  if (kind === 'litterbug') timer = range(s, 0, O.litterbug.litterEvery);
  else if (kind === 'honker') timer = range(s, 0, O.honker.honkEvery);
  else if (kind === 'drunk') timer = range(s, 0, O.drunk.weavePeriod);
  const o: Offender = {
    id: s.nextId++, kind, status: 'loose', dir: pos.dir, onFoot: foot, pullover: 0, timer,
    colour: int(s, E.colours), hitsLeft: kind === 'wanted' ? W.ramsToDisable : 0, ramCooldown: 0, fleeing: false,
    plan: -2, fleeRolled: false,
    x: pos.x, y: pos.y, heading: dirHeading(pos.dir), speed: kindSpeed(kind),
    length: foot ? E.hitchhikerSize : kind === 'wanted' ? tuning.player.length : tuning.traffic.carLength,
    width: foot ? E.hitchhikerSize : kind === 'wanted' ? tuning.player.width : tuning.traffic.carWidth,
  };
  s.offenders.push(o);
  return o;
}

/** OFF-2: keep aliveOfQuotaKind of the quota kind and aliveOther of other unlocked kinds in play. */
export function fillOffenders(s: GameState, all: boolean): void {
  const qk = s.quota.kind;
  const others = unlockedKinds(s.day).filter((k) => k !== qk);
  let aq = 0, ao = 0;
  for (const o of s.offenders) if (isAlive(o)) { if (o.kind === qk) aq++; else ao++; }
  let budget = all ? 1000 : 1;
  while (aq < O.aliveOfQuotaKind && budget > 0) {
    budget--;
    if (!spawnOffender(s, qk)) break;
    aq++;
  }
  budget = all ? 1000 : 1;
  while (others.length > 0 && ao < O.aliveOther && budget > 0) {
    budget--;
    if (!spawnOffender(s, others[int(s, others.length)])) break;
    ao++;
  }
}

// ---------------------------------------------------------------------------------------------------------

function kerbExtra(s: GameState, o: Offender): number {
  const c = s.city;
  return Math.max(0, c.roadWidth / 2 - c.laneOffset - o.width / 2 - E.kerbMargin);
}

function wantedChooser(s: GameState): DriveOpts['chooser'] {
  return (opts, v) => {
    const away = [v.x - s.player.x, v.y - s.player.y];
    if (Math.hypot(away[0], away[1]) < E.fleeDistance) {
      let best = opts[0], bestScore = -Infinity;
      for (const o of opts) {
        const nd = (o === 0 ? v.dir : o === 1 ? (v.dir + 1) % 4 : (v.dir + 3) % 4) as 0 | 1 | 2 | 3;
        const sc = DIR_VEC[nd][0] * away[0] + DIR_VEC[nd][1] * away[1];
        if (sc > bestScore) { bestScore = sc; best = o; }
      }
      return best;
    }
    return opts[weighted(s, opts.map((q) => (q === 0 ? E.straightWeight : 1)))];
  };
}

export function stepOffenders(s: GameState, dt: number, ev: GameEvent[]): void {
  const c = s.city;
  for (const o of s.offenders) {
    if (o.ramCooldown > 0) o.ramCooldown = Math.max(0, o.ramCooldown - dt);
    switch (o.status) {
      case 'ticketed': o.timer -= dt; continue;
      case 'loose': case 'stopping': break;
      default: continue;
    }
    if (o.kind !== 'wanted' && distToPlayer(s, o.x, o.y) > O.despawnDistance) {
      if (o.fleeing) ev.push({ t: 'fled', id: o.id, kind: o.kind });
      o.status = 'fled';
      continue;
    }
    if (o.onFoot) continue;

    if (o.status === 'stopping') {
      const extra = kerbExtra(s, o);
      stepVehicle(s, o, 0, dt, { accel: 0, brake: S.offenderStopDecel, extra, lat: E.kerbSpeed, noTurn: true, ignoreLead: false });
      if (o.speed < 0.05) {
        o.speed = 0;
        const horiz = o.dir === 1 || o.dir === 3;
        if (Math.abs((horiz ? o.y : o.x) - lanePerpTarget(c, o, extra)) < 0.3) {
          o.status = 'stopped';
          ev.push({ t: 'pulloverDone', id: o.id });
        }
      }
      continue;
    }

    // loose: kind behaviours
    let desired = kindSpeed(o.kind);
    let extra = 0;
    let chooser: DriveOpts['chooser'];
    switch (o.kind) {
      case 'litterbug':
        o.timer -= dt;
        if (o.timer <= 0) {
          o.timer += O.litterbug.litterEvery;
          ev.push({ t: 'litter', x: o.x, y: o.y });
          s.litter.push({ id: s.nextId++, x: o.x, y: o.y, life: E.litterLife });
          if (s.litter.length > E.litterMax) s.litter.shift();
        }
        break;
      case 'honker':
        o.timer -= dt;
        if (o.timer <= 0) { o.timer += O.honker.honkEvery; ev.push({ t: 'honk', x: o.x, y: o.y }); }
        break;
      case 'drunk':
        o.timer += dt;
        extra = O.drunk.weaveAmplitude * Math.sin((2 * Math.PI * o.timer) / O.drunk.weavePeriod);
        break;
      case 'speeder':
        if (o.fleeing) {
          desired = O.speeder.fleeSpeed;
          if (o.timer > 0) o.timer = Math.max(0, o.timer - dt);
        }
        break;
      case 'wanted':
        chooser = wantedChooser(s);
        if (o.plan !== -2 && distToPlayer(s, o.x, o.y) < E.fleeDistance) {
          const ni = nextIntersection(c, o.x, o.y, o.dir, -(c.roadWidth / 2 + c.laneOffset));
          if (ni && ni.fd > c.laneOffset + 1.5) o.plan = -2;
        }
        break;
      default: break;
    }
    stepVehicle(s, o, desired, dt, {
      accel: E.civAccel, brake: E.civBrake, extra, lat: E.lateralSpeed, noTurn: false, ignoreLead: false, chooser,
    });
  }
  // sweep the finished
  for (let i = s.offenders.length - 1; i >= 0; i--) {
    const o = s.offenders[i];
    if (o.status === 'fled' || (o.status === 'ticketed' && o.timer <= 0)) s.offenders.splice(i, 1);
  }
}

/** TKT-1/2 and OFF-5: the siren talks down the nearest loose offender in range. */
export function stepSiren(s: GameState, dt: number, ev: GameEvent[]): void {
  const p = s.player;
  let target: Offender | null = null;
  if (p.siren) {
    let best = sirenRange(s);
    for (const o of s.offenders) {
      if (o.status !== 'loose' || o.kind === 'wanted' || o.onFoot) continue;
      if (o.fleeing && o.timer > 0) continue;
      const d = Math.hypot(o.x - p.x, o.y - p.y);
      if (d <= best) { best = d; target = o; }
    }
  }
  for (const o of s.offenders) {
    if (o.status !== 'loose' || o.kind === 'wanted' || o.onFoot) continue;
    if (o === target) {
      const before = o.pullover;
      o.pullover = Math.min(1, o.pullover + dt / S.pulloverTime);
      if (before === 0 && o.pullover > 0) ev.push({ t: 'pulloverStart', id: o.id });
      if (o.kind === 'speeder' && O.speeder.canFlee && !o.fleeRolled && o.pullover > E.fleePulloverMark) {
        o.fleeRolled = true;
        if (chance(s, E.fleeChance)) {
          o.fleeing = true;
          o.timer = E.fleeIgnoreSeconds;
          o.pullover = 0;
          continue;
        }
      }
      if (o.pullover >= 1) {
        o.status = 'stopping';
        o.fleeing = false;
        o.plan = -2;
      }
    } else if (o.pullover > 0) {
      o.pullover = Math.max(0, o.pullover - S.pulloverDecay * dt);
    }
  }
}

/** TKT-3: ticket stopped offenders (and waiting hitchhikers) within ticketRange at low speed. */
export function stepTickets(s: GameState, ev: GameEvent[]): void {
  const p = s.player;
  if (Math.abs(p.speed) > S.ticketMaxSpeed) return;
  for (const o of s.offenders) {
    if (!(o.status === 'stopped' || (o.kind === 'hitchhiker' && o.status === 'loose'))) continue;
    if (Math.hypot(o.x - p.x, o.y - p.y) > S.ticketRange) continue;
    const r = offenderReward(o.kind);
    s.score += r.score;
    s.cash += r.cash;
    s.stats.tickets++;
    s.shiftStats.tickets++;
    const counts = o.kind === s.quota.kind && s.quota.done < s.quota.need;
    if (counts) s.quota.done++; else s.shiftStats.bonusTickets++;
    o.status = 'ticketed';
    o.timer = E.ticketedFade;
    o.speed = 0;
    ev.push({ t: 'ticket', id: o.id, kind: o.kind, x: o.x, y: o.y, score: r.score, cash: r.cash, quota: counts });
    if (counts && s.quota.done === s.quota.need) {
      ev.push({ t: 'quotaMet' });
      ev.push({ t: 'dispatch', text: dispatchQuotaMet(s) });
    }
  }
}

/** APB-1: call the wanted car in once the timer runs out. */
export function stepWantedTimer(s: GameState, dt: number, ev: GameEvent[]): void {
  if (s.wantedTimer < 0) return;
  s.wantedTimer -= dt;
  if (s.wantedTimer > 0) return;
  const o = spawnOffender(s, 'wanted');
  if (!o) { s.wantedTimer = 0; return; }
  const ident = makeWantedIdentity(s);
  const wanted: Wanted = { id: o.id, name: ident.name, crime: ident.crime, portrait: ident.portrait, bounty: W.bounty, bountyCash: W.bountyCash };
  s.wanted = wanted;
  s.wantedTimer = -1;
  ev.push({ t: 'apb', wanted });
  ev.push({ t: 'dispatch', text: dispatchApb(s, wanted.name, wanted.crime) });
}

/** The disabled wanted car the cruiser can arrest right now, if any (APB-4). */
export function arrestable(s: GameState): Offender | null {
  const p = s.player;
  if (Math.abs(p.speed) > W.arrestMaxSpeed) return null;
  for (const o of s.offenders) {
    if (o.kind === 'wanted' && o.status === 'disabled' && Math.hypot(o.x - p.x, o.y - p.y) <= W.arrestRange) return o;
  }
  return null;
}

/** Apply one hit (a ram counts 1, a shot counts ramsToDisable / shotsToDisable). */
export function hitWanted(s: GameState, o: Offender, amount: number, by: 'ram' | 'shot', ev: GameEvent[]): void {
  if (o.status !== 'loose') return;
  o.hitsLeft = Math.max(0, o.hitsLeft - amount);
  if (o.hitsLeft < 1e-9) o.hitsLeft = 0;
  ev.push({ t: 'wantedHit', id: o.id, hitsLeft: o.hitsLeft, by });
  if (o.hitsLeft === 0) {
    o.status = 'disabled';
    o.speed = 0;
    ev.push({ t: 'wantedDisabled', id: o.id });
  }
  void s;
}
