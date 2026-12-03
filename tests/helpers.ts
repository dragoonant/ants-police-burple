import { NO_INPUT, TICK, createGame, startShift, step } from '../src/engine/index';
import type { GameEvent, GameState, Input, OffenderKind } from '../src/engine/index';
import { laneCoord } from '../src/engine/city';
import { spawnOffender } from '../src/engine/offenders';

export function freshShift(seed = 1, day = 1): GameState {
  const s = createGame(seed);
  s.day = day;
  const ev = startShift(s);
  if (s.phase !== 'shift' || ev.length === 0) throw new Error('shift did not start');
  return s;
}

export function inp(partial: Partial<Input> = {}): Input { return { ...NO_INPUT, ...partial }; }

/** Run n ticks, optionally wiping traffic and offenders every tick so nothing interferes. */
export function run(s: GameState, input: Input, n: number, quiet = false): GameEvent[] {
  const out: GameEvent[] = [];
  for (let i = 0; i < n; i++) {
    if (quiet) { s.civilians = []; s.offenders = s.offenders.filter((o) => o.kind === 'wanted'); }
    out.push(...step(s, input, TICK));
  }
  return out;
}

/** Put the cruiser on the eastbound lane of horizontal road `j`, heading east. */
export function onRoad(s: GameState, x = 30, j = 1, speed = 0): void {
  const p = s.player;
  p.x = x; p.y = laneCoord(s.city, 1, j); p.heading = 0; p.speed = speed;
  p.fuel = 100;
}

export function clearWorld(s: GameState): void {
  s.civilians = []; s.pedestrians = []; s.offenders = []; s.city.props = [];
}

export function placeOffender(s: GameState, kind: OffenderKind, x: number, y: number, dir: 0 | 1 | 2 | 3 = 1) {
  const o = spawnOffender(s, kind);
  if (!o) throw new Error('could not spawn');
  o.x = x; o.y = y; o.dir = dir; o.heading = [-Math.PI / 2, 0, Math.PI / 2, Math.PI][dir]; o.plan = -2;
  return o;
}

export function assertPlain(v: unknown, path = 'state'): void {
  if (v === undefined) throw new Error(`${path} is undefined`);
  if (typeof v === 'function') throw new Error(`${path} is a function`);
  if (typeof v === 'number' && !Number.isFinite(v)) throw new Error(`${path} is ${v}`);
  if (v === null || typeof v !== 'object') return;
  if (v instanceof Map || v instanceof Set) throw new Error(`${path} is a Map or Set`);
  const proto = Object.getPrototypeOf(v);
  if (proto !== Object.prototype && proto !== Array.prototype) throw new Error(`${path} is a class instance`);
  for (const [k, c] of Object.entries(v as Record<string, unknown>)) assertPlain(c, `${path}.${k}`);
}
