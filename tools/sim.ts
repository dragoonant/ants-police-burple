// Headless playthrough with the autopilot and invariants checked after every step.
// npm run sim -- --days 3 --seeds 5 [--verbose]
// The engine ends the shift itself when the clock hits 0, the tank is empty or the officer is fired,
// so this loop only watches the phase.
import tuning from '../src/data/tuning.json';
import { NO_INPUT, TICK, bot, buyUpgrade, createGame, enterShop, interrogationTap, leaveShop, query, startShift, step } from '../src/engine/index';
import type { GameEvent, GameState, Phase } from '../src/engine/index';

function arg(name: string, def: number): number {
  const i = process.argv.indexOf(`--${name}`);
  if (i < 0 || i + 1 >= process.argv.length) return def;
  const v = Number(process.argv[i + 1]);
  return Number.isFinite(v) ? v : def;
}
const DAYS = arg('days', 3);
const SEEDS = arg('seeds', 5);
const VERBOSE = process.argv.includes('--verbose');
const PHASES: Phase[] = ['briefing', 'shift', 'interrogation', 'shiftEnd', 'shop', 'fired'];

class InvariantError extends Error {}

function check(s: GameState, seed: number, tick: number, full: boolean): void {
  const fail = (msg: string): never => { throw new InvariantError(`seed ${seed} day ${s.day} tick ${tick}: ${msg}`); };
  const fin = (v: number, what: string): void => { if (!Number.isFinite(v)) fail(`${what} is not finite (${v})`); };
  const p = s.player;
  fin(p.x, 'player.x'); fin(p.y, 'player.y'); fin(p.heading, 'player.heading'); fin(p.speed, 'player.speed'); fin(p.fuel, 'player.fuel');
  if (p.x < 0 || p.y < 0 || p.x > s.city.width || p.y > s.city.height) fail(`player outside the world (${p.x}, ${p.y})`);
  if (p.fuel < 0 || p.fuel > tuning.player.fuelMax + 1e-9) fail(`fuel ${p.fuel} out of range`);
  if (s.clock < 0) fail(`clock ${s.clock} < 0`);
  if (s.demerits > tuning.shift.demeritsToFire) fail(`demerits ${s.demerits} > ${tuning.shift.demeritsToFire}`);
  if (s.quota.done > s.quota.need) fail(`quota ${s.quota.done}/${s.quota.need}`);
  if (!PHASES.includes(s.phase)) fail(`illegal phase ${s.phase}`);
  const ids = new Set<number>();
  const uniq = (id: number, what: string): void => { if (ids.has(id)) fail(`duplicate id ${id} (${what})`); ids.add(id); };
  for (const c of s.civilians) {
    uniq(c.id, 'civilian'); fin(c.x, 'civilian.x'); fin(c.y, 'civilian.y'); fin(c.speed, 'civilian.speed');
    if (query.surfaceAt(s.city, c.x, c.y) === 'building') fail(`civilian ${c.id} inside a building at (${c.x.toFixed(1)}, ${c.y.toFixed(1)})`);
  }
  for (const q of s.pedestrians) { uniq(q.id, 'pedestrian'); fin(q.x, 'pedestrian.x'); fin(q.y, 'pedestrian.y'); }
  let alive = 0;
  for (const o of s.offenders) {
    uniq(o.id, 'offender'); fin(o.x, 'offender.x'); fin(o.y, 'offender.y'); fin(o.speed, 'offender.speed');
    if (!o.onFoot && query.surfaceAt(s.city, o.x, o.y) === 'building') fail(`offender ${o.id} inside a building`);
    if (o.kind !== 'wanted' && (o.status === 'loose' || o.status === 'stopping' || o.status === 'stopped')) alive++;
  }
  if (alive > tuning.offenders.aliveOfQuotaKind + tuning.offenders.aliveOther) fail(`${alive} offenders alive`);
  if (s.offenders.length > 14) fail(`${s.offenders.length} offenders in the list`);
  for (const b of s.bullets) uniq(b.id, 'bullet');
  for (const l of s.litter) uniq(l.id, 'litter');
  if (full && JSON.stringify(JSON.parse(JSON.stringify(s))) !== JSON.stringify(s)) fail('state is not plain JSON');
}

interface Row { seed: number; day: number; done: number; need: number; kind: string; tickets: number; crashes: number; demerits: number; score: number; fuel: number; reason: string; arrests: number }
const rows: Row[] = [];
let failures = 0;

for (let seed = 1; seed <= SEEDS; seed++) {
  try {
    const s = createGame(seed);
    let tick = 0;
    for (let d = 0; d < DAYS; d++) {
      const mem = bot.createMemory();
      const crashesBefore = s.stats.crashes;
      const events: GameEvent[] = [];
      events.push(...startShift(s));
      check(s, seed, tick, true);
      let tapClock = 0;
      const limit = 400 * 60;
      let local = 0;
      while ((s.phase === 'shift' || s.phase === 'interrogation') && local < limit) {
        let ev: GameEvent[];
        if (s.phase === 'interrogation') {
          ev = step(s, NO_INPUT, TICK);
          tapClock += TICK;
          if (tapClock >= 0.15 && s.interrogation && s.interrogation.chief !== 'watching') {
            tapClock = 0;
            ev.push(...interrogationTap(s));
          }
        } else {
          ev = step(s, bot.drive(s, mem), TICK);
        }
        events.push(...ev);
        tick++; local++;
        check(s, seed, tick, tick % 600 === 0);
      }
      if (s.phase === 'shift' || s.phase === 'interrogation') throw new InvariantError(`seed ${seed} day ${s.day}: shift did not end in ${limit} ticks`);
      const r = s.report!;
      rows.push({
        seed, day: r.day, done: r.quota.done, need: r.quota.need, kind: r.quota.kind, tickets: r.tickets, crashes: s.stats.crashes - crashesBefore,
        demerits: s.demerits, score: s.score, fuel: Math.round(s.player.fuel), reason: r.reason, arrests: r.arrests,
      });
      if (VERBOSE) for (const e of events) if (e.t === 'dispatch' || e.t === 'demerit' || e.t === 'apb' || e.t === 'arrest' || e.t === 'interrogationEnd') console.log(`  [s${seed} d${r.day}]`, JSON.stringify(e));
      if (s.phase === 'fired') break;
      enterShop(s);
      for (;;) {
        const items = query.shopItems(s).filter((i) => i.affordable).sort((a, b) => (a.price ?? 0) - (b.price ?? 0));
        if (items.length === 0) break;
        const res = buyUpgrade(s, items[0].id);
        if (!res.ok) break;
      }
      leaveShop(s);
      check(s, seed, tick, true);
    }
  } catch (e) {
    failures++;
    console.error(`INVARIANT FAILURE: ${(e as Error).message}`);
    if (!(e instanceof InvariantError)) console.error((e as Error).stack);
  }
}

const pad = (v: string | number, n: number): string => String(v).padEnd(n);
console.log(`${pad('seed', 5)}${pad('day', 4)}${pad('quota', 18)}${pad('tix', 5)}${pad('arr', 5)}${pad('crash', 7)}${pad('dem', 5)}${pad('score', 8)}${pad('fuel', 6)}reason`);
for (const r of rows) {
  console.log(`${pad(r.seed, 5)}${pad(r.day, 4)}${pad(`${r.done}/${r.need} ${r.kind}`, 18)}${pad(r.tickets, 5)}${pad(r.arrests, 5)}${pad(r.crashes, 7)}${pad(r.demerits, 5)}${pad(r.score, 8)}${pad(r.fuel, 6)}${r.reason}`);
}
const met = rows.filter((r) => r.done >= r.need).length;
const day1 = rows.filter((r) => r.day === 1);
const day1Met = day1.filter((r) => r.done >= r.need).length;
console.log(`shifts ${rows.length}, quota met ${met}/${rows.length} (${rows.length ? Math.round((100 * met) / rows.length) : 0}%), day-1 quota met ${day1Met}/${day1.length}`);
console.log(`tickets ${rows.reduce((a, r) => a + r.tickets, 0)}, arrests ${rows.reduce((a, r) => a + r.arrests, 0)}, crashes ${rows.reduce((a, r) => a + r.crashes, 0)}, fired ${rows.filter((r) => r.reason === 'fired').length}`);
if (failures > 0) { console.error(`${failures} invariant failure(s)`); process.exit(1); }
