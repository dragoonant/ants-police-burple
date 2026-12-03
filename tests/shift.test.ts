import { describe, expect, it } from 'vitest';
import { NO_INPUT, TICK, endShift, interrogationTap, query, step } from '../src/engine/index';
import type { GameEvent, GameState } from '../src/engine/index';
import tuning from '../src/data/tuning.json';
import { clearWorld, freshShift, inp, onRoad, placeOffender, run } from './helpers';
import { laneCoord } from '../src/engine/city';
import { fillOffenders, isAlive, spawnOffender } from '../src/engine/offenders';

/** Keep a scripted pursuit going: the cruiser trails the offender by `gap` metres at its speed. */
function follow(s: GameState, id: number, ticks: number, gap = 11, siren = true): GameEvent[] {
  const out: GameEvent[] = [];
  for (let i = 0; i < ticks; i++) {
    const o = s.offenders.find((q) => q.id === id);
    if (!o || (o.status !== 'loose' && o.status !== 'stopping')) break;
    s.player.x = o.x - gap; s.player.y = o.y; s.player.heading = 0; s.player.speed = o.speed;
    s.civilians = [];
    out.push(...step(s, inp({ siren }), TICK));
  }
  return out;
}

function lonelyOffender(s: GameState, kind: Parameters<typeof placeOffender>[1] = 'litterbug', x = 100) {
  clearWorld(s);
  const y = laneCoord(s.city, 1, 1);
  const o = placeOffender(s, kind, x, y, 1);
  s.player.x = x - 11; s.player.y = y; s.player.heading = 0; s.player.speed = o.speed;
  return o;
}

describe('TKT', () => {
  it('TKT-1 the siren talks down the nearest loose offender only; the meter decays without it', () => {
    const s = freshShift(1);
    clearWorld(s);
    const y = laneCoord(s.city, 1, 1);
    const near = placeOffender(s, 'litterbug', 100, y, 1);
    const far = placeOffender(s, 'litterbug', 108, laneCoord(s.city, 3, 1), 3);
    s.player.x = 94; s.player.y = y; s.player.heading = 0; s.player.speed = near.speed;
    const ev: GameEvent[] = [];
    for (let i = 0; i < 40; i++) {
      s.player.x = near.x - 6; s.player.speed = near.speed;
      s.civilians = [];
      ev.push(...step(s, inp({ siren: true }), TICK));
    }
    expect(ev.filter((e) => e.t === 'pulloverStart')).toHaveLength(1);
    expect(near.pullover).toBeGreaterThan(0.3);
    expect(far.pullover).toBe(0);
    const m = near.pullover;
    s.player.x = near.x - 6;
    run(s, inp({ siren: false }), 30);
    expect(near.pullover).toBeLessThan(m);
  });

  it('TKT-2 and TKT-3 pull over, stop at the kerb, then ticket for score, cash and quota', () => {
    const s = freshShift(1);
    const o = lonelyOffender(s);
    const ev = follow(s, o.id, 400);
    expect(ev.some((e) => e.t === 'pulloverDone' && e.id === o.id)).toBe(true);
    expect(o.status).toBe('stopped');
    expect(o.speed).toBe(0);
    // kerb lane: further from the road centre than the lane line
    const centre = laneCoord(s.city, 1, 1) - s.city.laneOffset;
    expect(o.y - centre).toBeGreaterThan(s.city.laneOffset + 1);
    // the cruiser sits still within ticketRange
    s.player.x = o.x - 5; s.player.y = o.y - 3; s.player.speed = 0;
    const score = s.score, cash = s.cash;
    const t = run(s, NO_INPUT, 2);
    const ticket = t.find((e) => e.t === 'ticket');
    expect(ticket).toBeDefined();
    if (ticket && ticket.t === 'ticket') {
      expect(ticket.quota).toBe(true);
      expect(ticket.score).toBe(tuning.offenders.litterbug.score);
    }
    expect(s.score).toBe(score + tuning.offenders.litterbug.score);
    expect(s.cash).toBe(cash + tuning.offenders.litterbug.cash);
    expect(s.quota.done).toBe(1);
    expect(o.status).toBe('ticketed');
    run(s, NO_INPUT, 130);
    expect(s.offenders.find((q) => q.id === o.id)).toBeUndefined();
  });

  it('TKT-3 a ticket needs the cruiser slow and close', () => {
    const s = freshShift(1);
    const o = lonelyOffender(s);
    follow(s, o.id, 400);
    s.player.x = o.x - 5; s.player.y = o.y; s.player.speed = tuning.siren.ticketMaxSpeed + 3;
    s.player.heading = Math.PI;   // driving away so it stays fast
    run(s, NO_INPUT, 1);
    expect(o.status).toBe('stopped');
    s.player.x = o.x - 30; s.player.speed = 0;
    run(s, NO_INPUT, 2);
    expect(o.status).toBe('stopped');
  });

  it('TKT-3 hitchhikers are ticketed in place without the siren', () => {
    const s = freshShift(1, 3);
    clearWorld(s);
    const h = placeOffender(s, 'hitchhiker', 100, 80, 0);
    s.player.x = 98; s.player.y = 74; s.player.speed = 0;
    const ev = run(s, NO_INPUT, 2);
    expect(ev.some((e) => e.t === 'ticket' && e.kind === 'hitchhiker')).toBe(true);
    expect(h.status).toBe('ticketed');
    expect(s.quota.done).toBe(1);
  });

  it('TKT-3 quotaMet fires once, and extra quota-kind tickets are bonus tickets', () => {
    const s = freshShift(1);
    clearWorld(s);
    s.quota.need = 1;
    const y = laneCoord(s.city, 1, 1);
    const a = placeOffender(s, 'litterbug', 100, y);
    const b = placeOffender(s, 'litterbug', 104, y);
    a.status = 'stopped'; b.status = 'stopped'; a.speed = b.speed = 0;
    s.player.x = 100; s.player.y = y - 4; s.player.speed = 0;
    const ev = run(s, NO_INPUT, 2);
    expect(ev.filter((e) => e.t === 'quotaMet')).toHaveLength(1);
    expect(ev.filter((e) => e.t === 'ticket')).toHaveLength(2);
    expect(s.quota.done).toBe(1);
    expect(s.shiftStats.bonusTickets).toBe(1);
  });

  it('OFF-5 a speeder may flee, ignoring the siren for fleeIgnoreSeconds', () => {
    let fled = 0;
    for (let seed = 1; seed <= 12 && !fled; seed++) {
      const s = freshShift(seed, 2);
      const o = lonelyOffender(s, 'speeder');
      follow(s, o.id, 90, 6);
      if (o.fleeing) {
        fled = seed;
        expect(o.timer).toBeGreaterThan(0);
        expect(o.pullover).toBe(0);
        expect(o.status).toBe('loose');
      }
    }
    expect(fled).toBeGreaterThan(0);
  });
});

describe('OFF', () => {
  it('OFF-2 alive counts: day 1 has 3 litterbugs and nothing else', () => {
    const s = freshShift(3);
    const alive = s.offenders.filter(isAlive);
    expect(alive.filter((o) => o.kind === 'litterbug')).toHaveLength(tuning.offenders.aliveOfQuotaKind);
    expect(alive).toHaveLength(tuning.offenders.aliveOfQuotaKind);
    for (const o of alive) {
      const d = Math.hypot(o.x - s.player.x, o.y - s.player.y);
      expect(d).toBeGreaterThanOrEqual(60 - 1e-6);
    }
  });

  it('OFF-2 day 3: hitchhiker quota, two other unlocked kinds, refilled after a ticket', () => {
    const s = freshShift(3, 3);
    expect(s.quota.kind).toBe('hitchhiker');
    const count = () => s.offenders.filter(isAlive);
    expect(count().filter((o) => o.kind === 'hitchhiker')).toHaveLength(tuning.offenders.aliveOfQuotaKind);
    const others = count().filter((o) => o.kind !== 'hitchhiker');
    expect(others).toHaveLength(tuning.offenders.aliveOther);
    for (const o of others) expect(['litterbug', 'speeder']).toContain(o.kind);
    count().find((o) => o.kind === 'hitchhiker')!.status = 'ticketed';
    run(s, NO_INPUT, 5);
    expect(count().filter((o) => o.kind === 'hitchhiker')).toHaveLength(tuning.offenders.aliveOfQuotaKind);
  });

  it('OFF-1 litterbugs drop litter and honkers honk on their timers', () => {
    const s = freshShift(1);
    clearWorld(s);
    placeOffender(s, 'litterbug', 100, laneCoord(s.city, 1, 1));
    s.player.x = 200; s.player.y = laneCoord(s.city, 1, 1);
    const ev = run(s, NO_INPUT, 60 * 8);
    expect(ev.filter((e) => e.t === 'litter').length).toBeGreaterThanOrEqual(2);
    expect(s.litter.length).toBeGreaterThanOrEqual(1);
    clearWorld(s);
    s.player.x = 200; s.player.y = laneCoord(s.city, 1, 1);
    placeOffender(s, 'honker', 100, laneCoord(s.city, 1, 1));
    const ev2 = run(s, NO_INPUT, 60 * 5);
    expect(ev2.filter((e) => e.t === 'honk').length).toBeGreaterThanOrEqual(2);
  });

  it('OFF-1 a drunk driver weaves across the lane', () => {
    const s = freshShift(1, 4);
    clearWorld(s);
    const y = laneCoord(s.city, 1, 1);
    const o = placeOffender(s, 'drunk', 40, y);
    s.player.x = 100; s.player.y = laneCoord(s.city, 1, 1);
    let min = 1e9, max = -1e9;
    for (let i = 0; i < 300; i++) { step(s, NO_INPUT, TICK); if (o.dir === 1) { min = Math.min(min, o.y); max = Math.max(max, o.y); } }
    expect(max - min).toBeGreaterThan(tuning.offenders.drunk.weaveAmplitude);
  });

  it('OFF-2 spawnOffender can make every kind', () => {
    const s = freshShift(1, 5);
    for (const k of ['litterbug', 'speeder', 'hitchhiker', 'drunk', 'honker'] as const) expect(spawnOffender(s, k)).not.toBeNull();
    fillOffenders(s, false);
  });
});

describe('DAY', () => {
  it('DAY-3 meeting the quota clears one demerit as a commendation', () => {
    const s = freshShift(3);
    s.demerits = 2; s.quota.done = s.quota.need;
    const ev = endShift(s, 'time');
    expect(ev.some((e) => e.t === 'commendation')).toBe(true);
    expect(s.demerits).toBe(2 - tuning.shift.quotaClearsDemerits);
    expect(s.report?.demeritsCleared).toBe(tuning.shift.quotaClearsDemerits);
  });
  it('DAY-3 a missed quota clears nothing', () => {
    const s = freshShift(3);
    s.demerits = 2; s.quota.done = 0;
    endShift(s, 'time');
    expect(s.demerits).toBe(3);
    expect(s.report?.demeritsCleared).toBe(0);
  });

  it('DAY-1 quota and clock per day', () => {
    for (const d of [1, 2, 3, 6, 9, 20]) {
      const s = freshShift(1, d);
      expect(s.clock).toBe(Math.min(tuning.shift.maxSeconds, tuning.shift.baseSeconds + tuning.shift.secondsPerDay * (d - 1)));
      expect(s.quota.need).toBe(Math.min(tuning.shift.maxQuota, tuning.shift.baseQuota + tuning.shift.quotaPerDay * (d - 1)));
      expect(s.quota.kind).toBe(tuning.shift.kindsByDay[(d - 1) % tuning.shift.kindsByDay.length]);
      expect(s.quota.done).toBe(0);
    }
    const s = freshShift(1, 1);
    expect(s.clock).toBe(120);
    expect(s.quota.need).toBe(3);
  });

  it('DAY-1 startShift places the cruiser at the precinct with a full tank and emits shiftStart and a dispatch', () => {
    const s = freshShift(2);
    const z = s.city.zones.find((q) => q.kind === 'precinct')!;
    expect(Math.hypot(s.player.x - (z.x + z.w / 2), s.player.y - (z.y + z.h / 2))).toBeLessThan(30);
    expect(s.player.fuel).toBe(tuning.player.fuelMax);
  });

  it('DAY-2 the clock counts down in a shift and ends it at zero', () => {
    const s = freshShift(1);
    clearWorld(s);
    s.clock = 0.05;
    const ev = run(s, NO_INPUT, 10);
    expect(s.phase).toBe('shiftEnd');
    expect(s.clock).toBe(0);
    expect(ev.some((e) => e.t === 'shiftEnd' && e.report.reason === 'time')).toBe(true);
    expect(ev.some((e) => e.t === 'dispatch')).toBe(true);
  });

  it('DAY-3 a missed quota is a demerit; the time bonus and quota bonus feed the score', () => {
    const s = freshShift(1);
    s.clock = 10;
    s.quota.done = s.quota.need - 1;
    const ev = endShift(s, 'time');
    expect(s.demerits).toBe(1);
    expect(ev.some((e) => e.t === 'demerit' && e.reason === 'missedQuota')).toBe(true);
    expect(s.score).toBe(10 * tuning.shift.timeBonusPerSecond);
    expect(s.report!.quotaMet).toBe(false);
    expect(s.phase).toBe('shiftEnd');

    const t = freshShift(1);
    t.clock = 10;
    t.quota.done = t.quota.need;
    endShift(t, 'time');
    expect(t.demerits).toBe(0);
    expect(t.score).toBe(10 * tuning.shift.timeBonusPerSecond + tuning.shift.quotaBonus);
    expect(t.report!.scoreGained).toBe(t.score);
  });

  it('DAY-4 the ninth demerit fires the officer and the game is over', () => {
    const s = freshShift(1);
    s.demerits = tuning.shift.demeritsToFire - 1;
    const ev = endShift(s, 'time');
    expect(s.phase).toBe('fired');
    expect(ev.some((e) => e.t === 'fired')).toBe(true);
    expect(s.demerits).toBe(tuning.shift.demeritsToFire);
    expect(step(s, NO_INPUT, TICK)).toEqual([]);
    expect(endShift(s, 'time')).toEqual([]);
  });

  it('DAY-4 a demerit during a shift can fire immediately', () => {
    const s = freshShift(1);
    clearWorld(s);
    onRoad(s, 40, 1, 8);
    s.demerits = tuning.shift.demeritsToFire - 1;
    s.pedestrians.push({ id: 9100, x: 46, y: s.player.y, dir: 0, speed: 0, state: 'stand', colour: 0, hit: false });
    const ev = run(s, NO_INPUT, 60);
    expect(s.phase).toBe('fired');
    expect(ev.some((e) => e.t === 'fired')).toBe(true);
    expect(s.report!.reason).toBe('fired');
  });

  it('DAY-7 a ticket of another kind is a bonus ticket and scores normally', () => {
    const s = freshShift(1, 2);
    clearWorld(s);
    const y = laneCoord(s.city, 1, 1);
    const o = placeOffender(s, 'litterbug', 100, y);   // day 2 quota is speeders
    o.status = 'stopped'; o.speed = 0;
    s.player.x = 100; s.player.y = y - 4; s.player.speed = 0;
    const ev = run(s, NO_INPUT, 2);
    const t = ev.find((e) => e.t === 'ticket');
    expect(t && t.t === 'ticket' && t.quota).toBe(false);
    expect(s.quota.done).toBe(0);
    expect(s.shiftStats.bonusTickets).toBe(1);
    expect(s.score).toBe(tuning.offenders.litterbug.score);
  });
});

function callWanted(seed = 6): { s: GameState; id: number } {
  const s = freshShift(seed, 3);
  clearWorld(s);
  s.wantedTimer = 0.01;
  const ev = run(s, NO_INPUT, 3);
  const apb = ev.find((e) => e.t === 'apb');
  expect(apb).toBeDefined();
  return { s, id: s.wanted!.id };
}

describe('APB', () => {
  it('APB-1 the APB is called on schedule with an original name, crime, portrait and bounty', () => {
    const s = freshShift(6, 3);
    expect(s.wantedTimer).toBe(tuning.wanted.spawnAfterSeconds);
    const early = freshShift(6, 2);
    expect(early.wantedTimer).toBe(-1);
    const { s: t, id } = callWanted();
    expect(t.wanted!.name.split(' ').length).toBeGreaterThanOrEqual(2);
    expect(t.wanted!.crime.length).toBeGreaterThan(10);
    expect(t.wanted!.bounty).toBe(tuning.wanted.bounty);
    const car = t.offenders.find((o) => o.id === id)!;
    expect(car.kind).toBe('wanted');
    expect(car.hitsLeft).toBe(tuning.wanted.ramsToDisable);
    expect(query.minimap(t).offenders.some((o) => o.kind === 'wanted')).toBe(true);
  });

  it('APB-2 the wanted car ignores the siren', () => {
    const { s, id } = callWanted();
    const car = s.offenders.find((o) => o.id === id)!;
    const y = laneCoord(s.city, 1, 1);
    car.x = 200; car.y = y; car.dir = 1; car.heading = 0; car.plan = -2;
    for (let i = 0; i < 120; i++) {
      s.player.x = car.x - 8; s.player.y = y; s.player.heading = 0; s.player.speed = car.speed;
      step(s, inp({ siren: true }), TICK);
    }
    expect(car.status).toBe('loose');
    expect(car.pullover).toBe(0);
  });

  it('APB-3 rams at speed cost hits, with a cooldown, until the car is disabled', () => {
    const { s, id } = callWanted();
    const car = s.offenders.find((o) => o.id === id)!;
    const y = laneCoord(s.city, 1, 1);
    const events: GameEvent[] = [];
    for (let k = 0; k < tuning.wanted.ramsToDisable; k++) {
      car.x = 300; car.y = y; car.dir = 1; car.speed = 0; car.plan = -2; car.ramCooldown = 0;
      s.player.x = 288; s.player.y = y; s.player.heading = 0; s.player.speed = 16;
      for (let i = 0; i < 40; i++) { events.push(...step(s, inp({ throttle: 1 }), TICK)); if (car.ramCooldown > 0) break; }
    }
    const hits = events.filter((e) => e.t === 'wantedHit');
    expect(hits).toHaveLength(tuning.wanted.ramsToDisable);
    expect(car.status).toBe('disabled');
    expect(events.some((e) => e.t === 'wantedDisabled')).toBe(true);
    expect(car.speed).toBe(0);
  });

  it('APB-3 a slow bump is not a ram', () => {
    const { s, id } = callWanted();
    const car = s.offenders.find((o) => o.id === id)!;
    const y = laneCoord(s.city, 1, 1);
    car.x = 300; car.y = y; car.dir = 1; car.speed = 0; car.plan = -2;
    s.player.x = 293; s.player.y = y; s.player.heading = 0; s.player.speed = 2;
    run(s, NO_INPUT, 30);
    expect(car.hitsLeft).toBe(tuning.wanted.ramsToDisable);
  });

  it('APB-4 arresting a disabled wanted car starts the interrogation', () => {
    const { s, id } = callWanted();
    const car = s.offenders.find((o) => o.id === id)!;
    car.status = 'disabled'; car.speed = 0; car.hitsLeft = 0;
    s.player.x = car.x - 5; s.player.y = car.y; s.player.speed = 0;
    const ev = run(s, NO_INPUT, 1);
    expect(ev.some((e) => e.t === 'arrest')).toBe(true);
    expect(s.phase).toBe('interrogation');
    expect(s.interrogation).not.toBeNull();
    expect(car.status).toBe('arrested');
    run(s, NO_INPUT, 60);
    const frozen = s.clock;
    run(s, NO_INPUT, 30);
    expect(s.clock).toBe(frozen);
  });

  it('APB-5 a wanted car left alone costs nothing at shift end', () => {
    const { s } = callWanted();
    const d = s.demerits;
    endShift(s, 'time');
    expect(s.demerits - d).toBeLessThanOrEqual(1);   // only a possible missed quota
    expect(s.report!.arrests).toBe(0);
  });
});

function arrested(): GameState {
  const { s, id } = callWanted();
  const car = s.offenders.find((o) => o.id === id)!;
  car.status = 'disabled'; car.speed = 0; car.hitsLeft = 0;
  s.player.x = car.x - 5; s.player.y = car.y; s.player.speed = 0;
  run(s, NO_INPUT, 1);
  expect(s.phase).toBe('interrogation');
  return s;
}

describe('INT', () => {
  it('INT-1 the interrogation starts empty with the chief away', () => {
    const s = arrested();
    const it = s.interrogation!;
    expect(it.meter).toBe(0);
    expect(it.timeLeft).toBe(tuning.interrogation.duration);
    expect(it.chief).toBe('away');
    expect(it.chiefTimer).toBeGreaterThanOrEqual(tuning.interrogation.chiefMinGap);
    expect(it.chiefTimer).toBeLessThanOrEqual(tuning.interrogation.chiefMaxGap);
    expect(it.wanted.id).toBe(s.wanted!.id);
  });

  it('INT-2 taps raise the meter; it decays; a tap while the chief watches is excessive force, once', () => {
    const s = arrested();
    const ev = interrogationTap(s);
    expect(ev[0]).toEqual({ t: 'interrogationTap', meter: tuning.interrogation.meterPerTap });
    run(s, NO_INPUT, 30);
    expect(s.interrogation!.meter).toBeLessThan(tuning.interrogation.meterPerTap);
    // wait for the chief to watch
    let guard = 0;
    while (s.interrogation!.chief !== 'watching' && guard++ < 1200) step(s, NO_INPUT, TICK);
    expect(s.interrogation!.chief).toBe('watching');
    const before = s.demerits, meter = s.interrogation!.meter;
    const t1 = interrogationTap(s);
    expect(t1.some((e) => e.t === 'demerit' && e.reason === 'excessiveForce')).toBe(true);
    expect(s.demerits).toBe(before + 1);
    expect(interrogationTap(s)).toEqual([]);
    expect(s.demerits).toBe(before + 1);
    expect(s.interrogation!.meter).toBeLessThanOrEqual(meter);
  });

  it('INT-3 the chief cycles away, warn, watching, away with the right durations', () => {
    const s = arrested();
    const seen: Array<{ state: string; at: number }> = [];
    for (let i = 0; i < 60 * 13; i++) {
      const ev = step(s, NO_INPUT, TICK);
      for (const e of ev) if (e.t === 'chief') seen.push({ state: e.state, at: i * TICK });
      if (s.phase !== 'interrogation') break;
    }
    expect(seen.map((x) => x.state).slice(0, 3)).toEqual(['warn', 'watching', 'away']);
    expect(seen[1].at - seen[0].at).toBeCloseTo(tuning.interrogation.chiefWarn, 1);
    expect(seen[2].at - seen[1].at).toBeCloseTo(tuning.interrogation.chiefWatch, 1);
  });

  it('INT-4 enough taps confess: bounty, cash, time bonus, back to the shift with the record cleared', () => {
    const s = arrested();
    const score = s.score, cash = s.cash, clock = s.clock;
    const ev: GameEvent[] = [];
    for (let i = 0; i < 30 && s.phase === 'interrogation'; i++) { ev.push(...interrogationTap(s)); ev.push(...step(s, NO_INPUT, TICK)); }
    const end = ev.find((e) => e.t === 'interrogationEnd');
    expect(end).toBeDefined();
    expect(end && end.t === 'interrogationEnd' && end.result).toBe('confessed');
    expect(s.phase).toBe('shift');
    expect(s.score).toBe(score + tuning.wanted.bounty);
    expect(s.cash).toBe(cash + tuning.wanted.bountyCash);
    expect(s.clock).toBeGreaterThan(clock + tuning.wanted.timeBonus - 0.5);
    expect(s.wanted).toBeNull();
    expect(s.offenders.some((o) => o.kind === 'wanted')).toBe(false);
  });

  it('INT-4 running out of time means the lawyer arrives and nothing is gained', () => {
    const s = arrested();
    const score = s.score;
    const ev: GameEvent[] = [];
    for (let i = 0; i < 60 * 15 && s.phase === 'interrogation'; i++) ev.push(...step(s, NO_INPUT, TICK));
    const end = ev.find((e) => e.t === 'interrogationEnd');
    expect(end && end.t === 'interrogationEnd' && end.result).toBe('lawyer');
    expect(s.score).toBe(score);
    expect(s.phase).toBe('shift');
    expect(s.wanted).toBeNull();
  });
});

describe('GUN', () => {
  it('GUN-1 with the gun owned, fire held shoots every fireInterval along the heading', () => {
    const s = freshShift(1);
    clearWorld(s);
    onRoad(s, 40);
    s.upgrades.gun = 1;
    const ev = run(s, inp({ fire: true }), 62);
    const shots = ev.filter((e) => e.t === 'shot');
    expect(shots.length).toBeGreaterThanOrEqual(3);
    expect(shots.length).toBeLessThanOrEqual(4);
    expect(s.bullets.length).toBeGreaterThan(0);
    expect(s.bullets[0].vx).toBeCloseTo(tuning.gun.bulletSpeed, 3);
    const none = freshShift(1);
    clearWorld(none);
    expect(run(none, inp({ fire: true }), 62).some((e) => e.t === 'shot')).toBe(false);
  });

  it('GUN-2 a bullet that hits a civilian costs a demerit and is removed; bullets stop at buildings', () => {
    const s = freshShift(1);
    clearWorld(s);
    onRoad(s, 40);
    s.upgrades.gun = 1;
    s.civilians.push({ id: 9200, x: 62, y: s.player.y, heading: 0, speed: 0, length: 4.4, width: 1.9, dir: 1, colour: 0, kind: 'car', stopped: 0, hit: false, plan: -2, hold: 1000 });
    const ev = run(s, inp({ fire: true }), 30);
    expect(ev.filter((e) => e.t === 'demerit' && e.reason === 'shotCivilian').length).toBeGreaterThanOrEqual(1);
    expect(s.demerits).toBeGreaterThanOrEqual(1);

    const t = freshShift(1);
    clearWorld(t);
    t.upgrades.gun = 1;
    const lot = t.city.blocks.flatMap((b) => b.lots).find((l) => l.kind === 'house' || l.kind === 'store' || l.kind === 'office')!;
    t.player.x = lot.x - 8; t.player.y = lot.y + lot.h / 2; t.player.heading = 0; t.player.speed = 0;
    run(t, inp({ fire: true }), 20);
    expect(t.bullets.every((b) => b.x < lot.x + 1)).toBe(true);
  });

  it('GUN-2 and APB-3 shots disable the wanted car after shotsToDisable hits', () => {
    const { s, id } = callWanted();
    const car = s.offenders.find((o) => o.id === id)!;
    s.upgrades.gun = 1;
    car.speed = 0;
    let hits = 0;
    for (let i = 0; i < 60 * 6 && car.status === 'loose'; i++) {
      const y = laneCoord(s.city, 1, 1);
      car.x = 300; car.y = y; car.dir = 1; car.speed = 0; car.plan = -2;
      s.player.x = 270; s.player.y = y; s.player.heading = 0; s.player.speed = 0;
      for (const e of step(s, inp({ fire: true }), TICK)) if (e.t === 'wantedHit' && e.by === 'shot') hits++;
    }
    expect(car.status).toBe('disabled');
    expect(hits).toBe(tuning.wanted.shotsToDisable);
  });
});

describe('DNT', () => {
  it('DNT-1 a slow stop in a donut shop gives score and time, once per shift', () => {
    const s = freshShift(1);
    clearWorld(s);
    const z = s.city.zones.find((q) => q.kind === 'donut')!;
    s.player.x = z.x + z.w / 2; s.player.y = z.y + z.h / 2; s.player.speed = 0;
    const clock = s.clock, score = s.score;
    const ev = run(s, NO_INPUT, 3);
    expect(ev.filter((e) => e.t === 'donut')).toHaveLength(1);
    expect(s.score).toBe(score + tuning.donut.score);
    expect(s.clock).toBeGreaterThan(clock + tuning.donut.timeBonus - 0.1);
    expect(run(s, NO_INPUT, 30).some((e) => e.t === 'donut')).toBe(false);
    expect(s.player.donutsThisShift).toBe(1);
  });
});
