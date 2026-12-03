import { describe, expect, it } from 'vitest';
import { NO_INPUT, TICK, bot, createGame, endShift, startShift, step, query } from '../src/engine/index';
import type { GameEvent } from '../src/engine/index';
import tuning from '../src/data/tuning.json';
import { clearWorld, freshShift, inp, onRoad, run, assertPlain } from './helpers';
import { laneCoord, roadCentre, surfaceAt } from '../src/engine/city';

describe('ARCH', () => {
  it('ARCH-2 state is plain JSON after 600 steps', () => {
    const s = createGame(3);
    assertPlain(s);
    startShift(s);
    const m = bot.createMemory();
    for (let i = 0; i < 600; i++) step(s, bot.drive(s, m), TICK);
    assertPlain(s);
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
    expect(JSON.stringify(JSON.parse(JSON.stringify(s)))).toBe(JSON.stringify(s));
  });

  it('ARCH-4 same seed and inputs replay to a deep-equal state; different seeds differ', () => {
    const script = (i: number) => inp({ steer: Math.sin(i / 40), throttle: i % 300 < 200 ? 1 : 0, brake: i % 300 >= 250 ? 1 : 0, siren: i % 100 < 50 });
    const a = freshShift(11), b = freshShift(11), c = freshShift(12);
    const ea: GameEvent[] = [], eb: GameEvent[] = [];
    for (let i = 0; i < 1200; i++) {
      ea.push(...step(a, script(i), TICK));
      eb.push(...step(b, script(i), TICK));
      step(c, script(i), TICK);
    }
    expect(a).toEqual(b);
    expect(ea).toEqual(eb);
    expect(JSON.stringify(a)).not.toBe(JSON.stringify(c));
  });

  it('ARCH-3 step never throws on garbage input and ignores phases that are not live', () => {
    const s = freshShift(5);
    const junk = { steer: NaN, throttle: 99, brake: -5, siren: 'yes', fire: 1 } as unknown as Parameters<typeof step>[1];
    expect(() => { for (let i = 0; i < 60; i++) step(s, junk, TICK); }).not.toThrow();
    expect(() => step(s, undefined as unknown as Parameters<typeof step>[1], NaN)).not.toThrow();
    const idle = createGame(5);
    expect(step(idle, NO_INPUT, TICK)).toEqual([]);
    expect(startShift(s)).toEqual([]);
    expect(endShift(idle, 'time')).toEqual([]);
  });
});

describe('CITY', () => {
  it('CITY-1 world size and every lot inside its block, none overlapping', () => {
    const s = createGame(7);
    const t = tuning.city;
    expect(s.city.width).toBe(t.blocksX * t.blockSize + (t.blocksX + 1) * t.roadWidth);
    expect(s.city.height).toBe(t.blocksY * t.blockSize + (t.blocksY + 1) * t.roadWidth);
    expect(s.city.blocks).toHaveLength(t.blocksX * t.blocksY);
    for (const b of s.city.blocks) {
      expect(b.x).toBe(t.roadWidth + b.bx * (t.blockSize + t.roadWidth));
      expect(b.lots.length).toBeGreaterThanOrEqual(1);
      expect(b.lots.length).toBeLessThanOrEqual(6);
      for (const l of b.lots) {
        expect(l.x).toBeGreaterThanOrEqual(b.x + t.sidewalk - 1e-9);
        expect(l.y).toBeGreaterThanOrEqual(b.y + t.sidewalk - 1e-9);
        expect(l.x + l.w).toBeLessThanOrEqual(b.x + b.w - t.sidewalk + 1e-9);
        expect(l.y + l.h).toBeLessThanOrEqual(b.y + b.h - t.sidewalk + 1e-9);
      }
      for (let i = 0; i < b.lots.length; i++) for (let j = i + 1; j < b.lots.length; j++) {
        const p = b.lots[i], q = b.lots[j];
        const overlap = p.x < q.x + q.w - 1e-6 && q.x < p.x + p.w - 1e-6 && p.y < q.y + q.h - 1e-6 && q.y < p.y + p.h - 1e-6;
        expect(overlap).toBe(false);
      }
    }
    expect(s.city.zones.filter((z) => z.kind === 'gas')).toHaveLength(t.gasStations);
    expect(s.city.zones.filter((z) => z.kind === 'donut')).toHaveLength(t.donutShops);
    expect(s.city.zones.filter((z) => z.kind === 'precinct')).toHaveLength(1);
  });

  it('CITY-6 surfaceAt: road on a road centre, building inside a house, zone inside a zone', () => {
    const s = createGame(7);
    const c = s.city;
    expect(surfaceAt(c, roadCentre(c, 2), roadCentre(c, 3))).toBe('road');
    expect(surfaceAt(c, roadCentre(c, 4), 200)).toBe('road');
    const house = c.blocks.flatMap((b) => b.lots).find((l) => l.kind === 'house' || l.kind === 'store' || l.kind === 'office')!;
    expect(surfaceAt(c, house.x + house.w / 2, house.y + house.h / 2)).toBe('building');
    const z = c.zones[0];
    expect(surfaceAt(c, z.x + z.w / 2, z.y + z.h / 2)).toBe('zone');
    expect(query.surfaceAt(c, roadCentre(c, 2), roadCentre(c, 3))).toBe('road');
  });

  it('CITY-7 each shift is a new district, but the same seed and day regenerate the same one', () => {
    const a = createGame(9), b = createGame(9);
    startShift(a);
    const first = JSON.stringify(a.city);
    expect(first).toBe(JSON.stringify(createGame(9).city));
    a.phase = 'shop'; a.day = 2; a.phase = 'briefing';
    startShift(a);
    expect(JSON.stringify(a.city)).not.toBe(first);
    startShift(b);
    expect(JSON.stringify(b.city)).toBe(first);
  });
});

describe('CAR', () => {
  it('CAR-1 throttle accelerates to maxSpeed, brake stops, reverse tops out at reverseMax', () => {
    const s = freshShift(1);
    clearWorld(s);
    onRoad(s, 10);
    run(s, inp({ throttle: 1 }), 240, true);
    expect(s.player.speed).toBeCloseTo(tuning.player.maxSpeed, 5);
    run(s, inp({ brake: 1 }), Math.ceil((tuning.player.maxSpeed / tuning.player.brake) * 60) + 2, true);
    expect(s.player.speed).toBeLessThanOrEqual(0);
    expect(s.player.speed).toBeGreaterThan(-1);
    run(s, inp({ brake: 1 }), 600, true);
    expect(s.player.speed).toBeCloseTo(-tuning.player.reverseMax, 5);
  });

  it('CAR-1 coasting slows the car by coast per second', () => {
    const s = freshShift(1);
    clearWorld(s);
    onRoad(s, 100, 1, 10);
    run(s, NO_INPUT, 60, true);
    expect(s.player.speed).toBeCloseTo(10 - tuning.player.coast, 1);
  });

  it('CAR-2 a parked car does not spin when steering', () => {
    const s = freshShift(1);
    clearWorld(s);
    onRoad(s, 60);
    const h = s.player.heading;
    run(s, inp({ steer: 1 }), 120, true);
    expect(s.player.heading).toBe(h);
    onRoad(s, 60, 1, 10);
    run(s, inp({ steer: 1 }), 10, true);
    expect(s.player.heading).toBeGreaterThan(h);
  });

  it('CAR-3 off road the top speed is cut', () => {
    const s = freshShift(1);
    clearWorld(s);
    // sidewalk strip along the north edge of block (0,0): y = roadWidth + 1.5
    s.player.x = 20; s.player.y = tuning.city.roadWidth + 1.5; s.player.heading = 0; s.player.speed = 0;
    expect(surfaceAt(s.city, s.player.x, s.player.y)).toBe('sidewalk');
    run(s, inp({ throttle: 1 }), 100, false);
    expect(s.player.speed).toBeLessThanOrEqual(tuning.player.maxSpeed * tuning.player.offRoadSpeedFactor + 1e-6);
  });

  it('CAR-4 a building pushes the car out, slows it, and costs no demerit', () => {
    const s = freshShift(2);
    clearWorld(s);
    const lot = s.city.blocks.flatMap((b) => b.lots).find((l) => (l.kind === 'house' || l.kind === 'store' || l.kind === 'office') && l.h > 8)!;
    const p = s.player;
    p.x = lot.x - 4; p.y = lot.y + lot.h / 2; p.heading = 0; p.speed = 12;
    const ev = run(s, inp({ throttle: 1 }), 90);
    expect(ev.some((e) => e.t === 'crash' && e.what === 'building')).toBe(true);
    expect(s.demerits).toBe(0);
    expect(surfaceAt(s.city, p.x, p.y)).not.toBe('building');
    expect(p.x).toBeLessThanOrEqual(lot.x);
  });

  it('CAR-5 a civilian collision costs one demerit per collision, not per tick', () => {
    const s = freshShift(1);
    clearWorld(s);
    onRoad(s, 40, 1, 14);
    const lane = s.player.y;
    s.civilians.push({ id: 9001, x: 60, y: lane, heading: 0, speed: 0, length: 4.4, width: 1.9, dir: 1, colour: 0, kind: 'car', stopped: 0, hit: false, plan: -2, hold: 1000 });
    const ev = run(s, inp({ throttle: 1 }), 120);
    expect(ev.filter((e) => e.t === 'demerit' && e.reason === 'civilianCar')).toHaveLength(1);
    expect(s.demerits).toBe(1);
    expect(ev.filter((e) => e.t === 'crash' && e.what === 'civilian').length).toBeGreaterThanOrEqual(1);
    // backing away resets the flag
    run(s, inp({ brake: 1 }), 120);
    expect(s.civilians[0].hit).toBe(false);
  });

  it('CAR-5 hitting a pedestrian costs a demerit and removes them', () => {
    const s = freshShift(1);
    clearWorld(s);
    onRoad(s, 40, 1, 8);
    s.pedestrians.push({ id: 9002, x: 48, y: s.player.y, dir: 0, speed: 0, state: 'stand', colour: 0, hit: false });
    const ev = run(s, inp({ throttle: 0 }), 90);
    expect(ev.some((e) => e.t === 'crash' && e.what === 'pedestrian')).toBe(true);
    expect(ev.filter((e) => e.t === 'demerit' && e.reason === 'pedestrian')).toHaveLength(1);
    expect(s.pedestrians.find((p) => p.id === 9002)).toBeUndefined();
  });

  it('CITY-1 the edge of the map is a soft wall without a demerit', () => {
    const s = freshShift(1);
    clearWorld(s);
    s.player.x = 4; s.player.y = laneCoord(s.city, 3, 1); s.player.heading = Math.PI; s.player.speed = 15;
    const ev = run(s, inp({ throttle: 1 }), 60);
    expect(ev.some((e) => e.t === 'crash' && e.what === 'edge')).toBe(true);
    expect(s.player.x).toBeGreaterThanOrEqual(0);
    expect(s.demerits).toBe(0);
  });

  it('CAR-6 and DAY-6 an empty tank ends the shift with an outOfFuel demerit', () => {
    const s = freshShift(1);
    clearWorld(s);
    onRoad(s, 40);
    s.player.fuel = 0.02;
    const ev = run(s, inp({ throttle: 1 }), 30);
    expect(ev.some((e) => e.t === 'fuelEmpty')).toBe(true);
    expect(ev.some((e) => e.t === 'demerit' && e.reason === 'outOfFuel')).toBe(true);
    expect(s.phase).toBe('shiftEnd');
    expect(s.report!.reason).toBe('fuel');
    expect(s.report!.demeritsGained).toContain('outOfFuel');
  });

  it('CAR-6 fuelLow fires once when crossing the line', () => {
    const s = freshShift(1);
    clearWorld(s);
    onRoad(s, 40);
    s.player.fuel = tuning.player.fuelLowAt + 0.05;
    const ev = run(s, inp({ throttle: 1 }), 120, true);
    expect(ev.filter((e) => e.t === 'fuelLow')).toHaveLength(1);
  });

  it('CAR-7 refuelling in a gas zone when slow, free of charge', () => {
    const s = freshShift(1);
    clearWorld(s);
    const z = s.city.zones.find((q) => q.kind === 'gas')!;
    s.player.x = z.x + z.w / 2; s.player.y = z.y + z.h / 2; s.player.speed = 0; s.player.fuel = 10;
    const cash = s.cash;
    const ev = run(s, NO_INPUT, 60);
    expect(ev.some((e) => e.t === 'refuelStart')).toBe(true);
    expect(s.player.fuel).toBeGreaterThan(10 + tuning.player.refuelRate * 0.9 - 1);
    expect(s.cash).toBe(cash);
    s.player.speed = 5;
    const ev2 = run(s, NO_INPUT, 2);
    expect(ev2.some((e) => e.t === 'refuelStop')).toBe(true);
  });

  it('CAR-8 engine upgrade raises top speed', () => {
    const s = freshShift(1);
    clearWorld(s);
    s.upgrades.engine = 2;
    onRoad(s, 10);
    run(s, inp({ throttle: 1 }), 400, true);
    expect(s.player.speed).toBeGreaterThan(tuning.player.maxSpeed * 1.2);
  });
});

describe('TRF', () => {
  it('TRF-1 civilians stay on the road lanes and turn without leaving the map', () => {
    const s = freshShift(4);
    expect(s.civilians).toHaveLength(tuning.traffic.cars);
    for (let i = 0; i < 1800; i++) {
      step(s, NO_INPUT, TICK);
      if (i % 30 === 0) for (const c of s.civilians) {
        expect(surfaceAt(s.city, c.x, c.y)).toBe('road');
      }
    }
  });

  it('TRF-3 pedestrians stay on sidewalks or crossings and the count is kept', () => {
    const s = freshShift(4);
    for (let i = 0; i < 1200; i++) step(s, NO_INPUT, TICK);
    expect(s.pedestrians.length).toBe(tuning.traffic.pedestrians);
    for (const p of s.pedestrians) expect(['sidewalk', 'road']).toContain(surfaceAt(s.city, p.x, p.y));
  });
});
