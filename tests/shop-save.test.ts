import { describe, expect, it } from 'vitest';
import { NO_INPUT, TICK, buyUpgrade, createGame, endShift, enterShop, leaveShop, query, save, startShift, step } from '../src/engine/index';
import type { GameState } from '../src/engine/index';
import tuning from '../src/data/tuning.json';
import { assertPlain, freshShift } from './helpers';

function shopGame(cash: number): GameState {
  const s = freshShift(1);
  endShift(s, 'time');
  enterShop(s);
  s.cash = cash;
  return s;
}

describe('SHOP', () => {
  it('SHOP-1 shopItems lists every upgrade with level, max, price base*growth^level rounded to 10, and affordability', () => {
    const s = shopGame(320);
    const items = query.shopItems(s);
    expect(items.map((i) => i.id)).toEqual(['engine', 'brakes', 'siren', 'tires', 'armor', 'radar', 'gun']);
    const price = (id: string) => items.find((i) => i.id === id)!.price;
    expect(price('engine')).toBe(300);
    expect(price('brakes')).toBe(200);
    expect(price('radar')).toBe(350);
    expect(price('gun')).toBe(500);
    expect(items.find((i) => i.id === 'engine')!.affordable).toBe(true);
    expect(items.find((i) => i.id === 'radar')!.affordable).toBe(false);
    expect(items.find((i) => i.id === 'gun')!.max).toBe(1);
    s.cash = 5000;
    expect(buyUpgrade(s, 'engine').ok).toBe(true);
    expect(query.shopItems(s).find((i) => i.id === 'engine')!.price).toBe(450);
    expect(buyUpgrade(s, 'engine').ok).toBe(true);
    expect(query.shopItems(s).find((i) => i.id === 'engine')!.price).toBe(680);
    expect(buyUpgrade(s, 'engine').ok).toBe(true);
    const maxed = query.shopItems(s).find((i) => i.id === 'engine')!;
    expect(maxed.price).toBeNull();
    expect(maxed.affordable).toBe(false);
    expect(maxed.level).toBe(tuning.shop.engine.max);
  });

  it('SHOP-2 buyUpgrade spends cash, raises the level and emits purchase; it refuses with a reason otherwise', () => {
    const s = shopGame(1000);
    const r = buyUpgrade(s, 'brakes');
    expect(r.ok).toBe(true);
    expect(s.cash).toBe(800);
    expect(s.upgrades.brakes).toBe(1);
    expect(r.events).toEqual([{ t: 'purchase', id: 'brakes', level: 1, price: 200 }]);

    const poor = shopGame(10);
    const refused = buyUpgrade(poor, 'engine');
    expect(refused.ok).toBe(false);
    expect(refused.reason).toBeTruthy();
    expect(poor.cash).toBe(10);
    expect(poor.upgrades.engine).toBe(0);

    const rich = shopGame(100000);
    buyUpgrade(rich, 'gun');
    const again = buyUpgrade(rich, 'gun');
    expect(again.ok).toBe(false);
    expect(again.reason).toMatch(/top|max/i);
    expect(again.events).toEqual([]);

    const live = freshShift(1);
    live.cash = 1000;
    const closed = buyUpgrade(live, 'engine');
    expect(closed.ok).toBe(false);
    expect(live.cash).toBe(1000);
  });

  it('DAY-5 the shop loop: shiftEnd to shop to briefing, day plus one, report cleared, illegal calls change nothing', () => {
    const s = freshShift(1);
    expect(enterShop(s)).toEqual([]);
    expect(leaveShop(s)).toEqual([]);
    endShift(s, 'time');
    expect(s.phase).toBe('shiftEnd');
    expect(leaveShop(s)).toEqual([]);
    expect(s.phase).toBe('shiftEnd');
    enterShop(s);
    expect(s.phase).toBe('shop');
    expect(s.report).not.toBeNull();
    leaveShop(s);
    expect(s.phase).toBe('briefing');
    expect(s.day).toBe(2);
    expect(s.report).toBeNull();
    expect(s.quota.kind).toBe('speeder');
    expect(s.quota.need).toBe(4);
    expect(step(s, NO_INPUT, TICK)).toEqual([]);
    const ev = startShift(s);
    expect(ev.some((e) => e.t === 'shiftStart' && e.day === 2)).toBe(true);
    expect(s.phase).toBe('shift');
    assertPlain(s);
  });

  it('hud and minimap come from the engine', () => {
    const s = freshShift(1);
    const h = query.hud(s);
    expect(h.clockText).toBe('2:00');
    expect(h.quota.label).toBe('litterbugs');
    expect(h.demeritsMax).toBe(9);
    expect(h.fuel01).toBe(1);
    expect(query.kmh(10)).toBe(36);
    const m = query.minimap(s);
    expect(m.offenders).toEqual([]);
    expect(m.zones.length).toBe(6);
    s.upgrades.radar = 1;
    expect(query.minimap(s).offenders.length).toBe(3);
    expect(query.minimap(s).offenders.every((o) => o.quota)).toBe(true);
  });
});

describe('SAVE', () => {
  it('SAVE round trip: toEnvelope then fromJSON restores the state', () => {
    const s = shopGame(777);
    const env = save.toEnvelope(s);
    expect(save.KEY).toBe('apb-save');
    expect(env.v).toBe(1);
    expect(env.game).toBe('rookie-beat');
    expect(env.summary).toMatchObject({ day: 1, cash: 777, demerits: s.demerits, score: s.score });
    const r = save.fromJSON(JSON.stringify(env));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.state).toEqual(s);
    // the envelope is a copy
    s.cash = 1;
    expect(env.state.cash).toBe(777);
  });

  it('SAVE-2 a mid-shift save reopens at the briefing with the numbers from shift start', () => {
    const s = freshShift(2);
    const score = s.score;
    s.score += 900; s.cash += 400; s.demerits = 2; s.shiftDemeritLog = ['pedestrian', 'civilianCar'];
    const r = save.fromJSON(JSON.stringify(save.toEnvelope(s)));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.state.phase).toBe('briefing');
      expect(r.state.score).toBe(score);
      expect(r.state.cash).toBe(0);
      expect(r.state.demerits).toBe(0);
      expect(startShift(r.state).length).toBeGreaterThan(0);
    }
  });

  it('SAVE-4 refusals say why: bad JSON, wrong game, wrong version, missing fields, finished game', () => {
    const good = save.toEnvelope(createGame(1));
    const bad = (text: string) => { const r = save.fromJSON(text); expect(r.ok).toBe(false); return r.ok ? '' : r.reason; };
    expect(bad('{nope')).toMatch(/JSON/);
    expect(bad('[]')).toMatch(/Rookie Beat/);
    expect(bad(JSON.stringify({ ...good, game: 'other' }))).toMatch(/different game/);
    expect(bad(JSON.stringify({ ...good, v: 2 }))).toMatch(/version/);
    expect(bad(JSON.stringify({ v: 1, game: 'rookie-beat' }))).toMatch(/no game state/);
    const broken = JSON.parse(JSON.stringify(good));
    delete broken.state.city;
    expect(bad(JSON.stringify(broken))).toMatch(/city/);
    const broken2 = JSON.parse(JSON.stringify(good));
    delete broken2.state.score;
    expect(bad(JSON.stringify(broken2))).toMatch(/score/);
    const broken3 = JSON.parse(JSON.stringify(good));
    broken3.state.phase = 'nonsense';
    expect(bad(JSON.stringify(broken3))).toMatch(/phase/);
    const fired = JSON.parse(JSON.stringify(good));
    fired.state.phase = 'fired';
    expect(bad(JSON.stringify(fired))).toMatch(/over/);
  });
});
