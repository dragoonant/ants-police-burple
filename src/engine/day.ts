// Game creation and the phase machine: shifts, quota, demerits, interrogation, shop (DAY-1..7, INT-1..4, SHOP-1..2).
import tuning from '../data/tuning.json';
import type { City, DemeritReason, GameEvent, GameState, Interrogation, Offender, OffenderKind, Player, ShiftReport, UpgradeId } from './types';
import { generateCity, precinctStart } from './city';
import { range, seedRng } from './rng';
import { spawnCivilians, spawnPedestrians } from './traffic';
import { fillOffenders } from './offenders';
import { dispatchFuelLow, dispatchShiftEnd, dispatchShiftStart } from './names';

const SH = tuning.shift;
const I = tuning.interrogation;
export const UPGRADE_IDS: UpgradeId[] = ['engine', 'brakes', 'siren', 'tires', 'armor', 'radar', 'gun'];

export function shiftSeconds(day: number): number {
  return Math.min(SH.maxSeconds, SH.baseSeconds + SH.secondsPerDay * (day - 1));
}
export function shiftQuota(day: number): { kind: OffenderKind; need: number } {
  const kinds = SH.kindsByDay as OffenderKind[];
  return { kind: kinds[(day - 1) % kinds.length], need: Math.min(SH.maxQuota, SH.baseQuota + SH.quotaPerDay * (day - 1)) };
}

export function upgradePrice(id: UpgradeId, level: number): number {
  const u = tuning.shop[id];
  return Math.round((u.base * Math.pow(u.growth, level)) / 10) * 10;
}

function placePlayer(player: Player, city: City): void {
  const st = precinctStart(city);
  player.x = st.x; player.y = st.y; player.heading = st.heading; player.speed = 0;
  player.siren = false; player.sirenTime = 0; player.crashCooldown = 0; player.fireCooldown = 0;
  player.refuelling = false; player.donutsThisShift = 0; player.damage = 0;
}

function newPlayer(city: City): Player {
  const p: Player = {
    x: 0, y: 0, heading: 0, speed: 0, length: tuning.player.length, width: tuning.player.width,
    fuel: tuning.player.fuelMax, damage: 0, siren: false, sirenTime: 0, crashCooldown: 0, fireCooldown: 0, refuelling: false, donutsThisShift: 0,
  };
  placePlayer(p, city);
  return p;
}

export function createGame(seed: number): GameState {
  const city = generateCity(seed + 1);
  const q = shiftQuota(1);
  return {
    version: 1, seed, rng: seedRng(seed), nextId: 1, day: 1, phase: 'briefing', shiftTime: 0, clock: shiftSeconds(1),
    score: 0, cash: 0, demerits: 0, quota: { kind: q.kind, need: q.need, done: 0 },
    upgrades: { engine: 0, brakes: 0, siren: 0, tires: 0, armor: 0, radar: 0, gun: 0 },
    city, player: newPlayer(city), civilians: [], pedestrians: [], offenders: [], bullets: [], litter: [],
    wanted: null, wantedTimer: -1, interrogation: null, report: null,
    shiftScoreStart: 0, shiftCashStart: 0, shiftDemeritLog: [],
    stats: { tickets: 0, arrests: 0, crashes: 0, donuts: 0, shifts: 0, distance: 0 },
    shiftStats: { tickets: 0, arrests: 0, bonusTickets: 0 },
  };
}

/** DAY-4: every demerit is counted here; the total never passes demeritsToFire. */
export function addDemerit(s: GameState, reason: DemeritReason, ev: GameEvent[]): void {
  if (s.demerits >= SH.demeritsToFire) return;
  s.demerits = Math.min(SH.demeritsToFire, s.demerits + tuning.demerits[reason]);
  s.shiftDemeritLog.push(reason);
  ev.push({ t: 'demerit', reason, total: s.demerits });
}

export function startShift(s: GameState): GameEvent[] {
  if (s.phase !== 'briefing') return [];
  const ev: GameEvent[] = [];
  s.city = generateCity(s.seed + s.day);
  const q = shiftQuota(s.day);
  s.quota = { kind: q.kind, need: q.need, done: 0 };
  s.clock = shiftSeconds(s.day);
  s.shiftTime = 0;
  placePlayer(s.player, s.city);
  s.player.fuel = tuning.player.fuelMax;   // DAY-6: the precinct fills the tank every shift
  s.bullets = []; s.litter = []; s.offenders = [];
  s.wanted = null;
  s.wantedTimer = s.day >= tuning.wanted.firstDay && (s.day - tuning.wanted.firstDay) % tuning.wanted.everyDays === 0 ? tuning.wanted.spawnAfterSeconds : -1;
  s.interrogation = null;
  s.report = null;
  s.shiftScoreStart = s.score;
  s.shiftCashStart = s.cash;
  s.shiftDemeritLog = [];
  s.shiftStats = { tickets: 0, arrests: 0, bonusTickets: 0 };
  s.stats.shifts++;
  spawnCivilians(s);
  spawnPedestrians(s);
  fillOffenders(s, true);
  s.phase = 'shift';
  ev.push({ t: 'shiftStart', day: s.day, quota: { kind: q.kind, need: q.need } });
  ev.push({ t: 'dispatch', text: dispatchShiftStart(s, q.need, q.kind) });
  return ev;
}

/** Ends the shift from any live phase. Used by step (clock, fuel, fired) and by endShift. */
export function finishShift(s: GameState, reason: 'time' | 'fuel' | 'fired', ev: GameEvent[]): void {
  if (s.player.refuelling) { s.player.refuelling = false; ev.push({ t: 'refuelStop' }); }
  s.player.siren = false;
  s.bullets = [];
  s.interrogation = null;
  if (reason !== 'fired') {
    if (reason === 'fuel') addDemerit(s, 'outOfFuel', ev);
    if (s.quota.done < s.quota.need) addDemerit(s, 'missedQuota', ev);
  }
  const fired = reason === 'fired' || s.demerits >= SH.demeritsToFire;
  const met = s.quota.done >= s.quota.need;
  if (reason !== 'fired') s.score += Math.round(s.clock * SH.timeBonusPerSecond) + (met ? SH.quotaBonus : 0);
  // RULING: DAY-3 | meeting the quota clears quotaClearsDemerits demerits (a commendation) | gives a careful officer a career longer than nine mistakes.
  let cleared = 0;
  if (!fired && met) {
    cleared = Math.min(s.demerits, SH.quotaClearsDemerits);
    if (cleared > 0) { s.demerits -= cleared; ev.push({ t: 'commendation', cleared, total: s.demerits }); }
  }
  const report: ShiftReport = {
    day: s.day, quota: { ...s.quota }, quotaMet: met, tickets: s.shiftStats.tickets, arrests: s.shiftStats.arrests,
    bonusTickets: s.shiftStats.bonusTickets, demeritsGained: [...s.shiftDemeritLog], demeritsCleared: cleared, timeLeft: Math.max(0, s.clock),
    scoreGained: s.score - s.shiftScoreStart, cashGained: s.cash - s.shiftCashStart, reason: fired ? 'fired' : reason,
  };
  s.report = report;
  ev.push({ t: 'dispatch', text: dispatchShiftEnd(s) });
  ev.push({ t: 'shiftEnd', report });
  if (fired) {
    s.phase = 'fired';
    ev.push({ t: 'fired', demerits: s.demerits });
  } else {
    s.phase = 'shiftEnd';
  }
}

export function endShift(s: GameState, reason: 'time' | 'fuel' | 'fired'): GameEvent[] {
  if (s.phase !== 'shift') return [];
  const ev: GameEvent[] = [];
  finishShift(s, reason, ev);
  return ev;
}

export function noteFuelLow(s: GameState, ev: GameEvent[]): void {
  ev.push({ t: 'fuelLow' });
  ev.push({ t: 'dispatch', text: dispatchFuelLow(s) });
}

// ---------------------------------------------------------------------------------------------------------
// Shop

export function enterShop(s: GameState): GameEvent[] {
  if (s.phase !== 'shiftEnd') return [];
  s.phase = 'shop';
  return [];
}

export function buyUpgrade(s: GameState, id: UpgradeId): { ok: boolean; reason?: string; events: GameEvent[] } {
  if (s.phase !== 'shop') return { ok: false, reason: 'The shop is closed.', events: [] };
  const def = tuning.shop[id];
  if (!def) return { ok: false, reason: 'No such upgrade.', events: [] };
  const level = s.upgrades[id];
  if (level >= def.max) return { ok: false, reason: 'Already at the top level.', events: [] };
  const price = upgradePrice(id, level);
  if (s.cash < price) return { ok: false, reason: 'Not enough cash.', events: [] };
  s.cash -= price;
  s.upgrades[id] = level + 1;
  return { ok: true, events: [{ t: 'purchase', id, level: level + 1, price }] };
}

export function leaveShop(s: GameState): GameEvent[] {
  if (s.phase !== 'shop') return [];
  s.day += 1;
  s.report = null;
  const q = shiftQuota(s.day);
  s.quota = { kind: q.kind, need: q.need, done: 0 };
  s.clock = shiftSeconds(s.day);
  s.shiftTime = 0;
  s.player.fuel = tuning.player.fuelMax;
  s.phase = 'briefing';
  return [];
}

// ---------------------------------------------------------------------------------------------------------
// Interrogation

export function startInterrogation(s: GameState, o: Offender, ev: GameEvent[]): void {
  if (!s.wanted) return;
  o.status = 'arrested';
  o.speed = 0;
  s.stats.arrests++;
  s.shiftStats.arrests++;
  s.player.siren = false;
  if (s.player.refuelling) { s.player.refuelling = false; ev.push({ t: 'refuelStop' }); }
  const it: Interrogation = {
    wanted: s.wanted, meter: 0, timeLeft: I.duration, chief: 'away',
    chiefTimer: range(s, I.chiefMinGap, I.chiefMaxGap), forceDemerits: 0, result: null,
  };
  s.interrogation = it;
  s.phase = 'interrogation';
  ev.push({ t: 'arrest', id: o.id, wanted: s.wanted });
}

function endInterrogation(s: GameState, result: 'confessed' | 'lawyer', ev: GameEvent[]): void {
  const it = s.interrogation;
  if (!it) return;
  let score = 0, cash = 0;
  if (result === 'confessed') {
    score = it.wanted.bounty;
    cash = it.wanted.bountyCash;
    s.score += score;
    s.cash += cash;
    s.clock += tuning.wanted.timeBonus;
  }
  s.offenders = s.offenders.filter((o) => o.status !== 'arrested');
  s.wanted = null;
  s.interrogation = null;
  s.phase = 'shift';
  ev.push({ t: 'interrogationEnd', result, score, cash });
}

export function stepInterrogation(s: GameState, dt: number, ev: GameEvent[]): void {
  const it = s.interrogation;
  if (!it) { s.phase = 'shift'; return; }
  it.timeLeft -= dt;
  it.meter = Math.max(0, it.meter - I.meterDecay * dt);
  it.chiefTimer -= dt;
  if (it.chiefTimer <= 0) {
    if (it.chief === 'away') { it.chief = 'warn'; it.chiefTimer = I.chiefWarn; }
    else if (it.chief === 'warn') { it.chief = 'watching'; it.chiefTimer = I.chiefWatch; }
    else { it.chief = 'away'; it.chiefTimer = range(s, I.chiefMinGap, I.chiefMaxGap); }
    ev.push({ t: 'chief', state: it.chief });
  }
  if (it.timeLeft <= 0) { it.timeLeft = 0; endInterrogation(s, 'lawyer', ev); }
}

export function interrogationTap(s: GameState): GameEvent[] {
  const it = s.interrogation;
  if (s.phase !== 'interrogation' || !it) return [];
  const ev: GameEvent[] = [];
  if (it.chief === 'watching') {
    if (it.forceDemerits < I.maxForceDemerits) {
      it.forceDemerits++;
      addDemerit(s, 'excessiveForce', ev);
      if (s.demerits >= SH.demeritsToFire) finishShift(s, 'fired', ev);
    }
    return ev;
  }
  it.meter = Math.min(I.meterGoal, it.meter + I.meterPerTap);
  ev.push({ t: 'interrogationTap', meter: it.meter });
  if (it.meter >= I.meterGoal) endInterrogation(s, 'confessed', ev);
  return ev;
}

