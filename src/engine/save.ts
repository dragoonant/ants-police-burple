// Save and Continue (SAVE-1..4, ARCH-7). The engine never touches storage or the clock: the client stores the
// text and may stamp `savedAt`.
import type { GameState, LoadResult, SaveEnvelope } from './types';

export const KEY = 'apb-save' as const;

export function toEnvelope(s: GameState): SaveEnvelope {
  const state = JSON.parse(JSON.stringify(s)) as GameState;
  return { v: 1, game: 'rookie-beat', savedAt: '', summary: { day: s.day, score: s.score, cash: s.cash, demerits: s.demerits, savedAt: '' }, state };
}

const PHASES = ['briefing', 'shift', 'interrogation', 'shiftEnd', 'shop', 'fired'];
const NUMBERS = ['seed', 'nextId', 'day', 'shiftTime', 'clock', 'score', 'cash', 'demerits', 'wantedTimer', 'shiftScoreStart', 'shiftCashStart'];
const OBJECTS = ['quota', 'upgrades', 'city', 'player', 'stats', 'shiftStats'];
const ARRAYS = ['rng', 'civilians', 'pedestrians', 'offenders', 'bullets', 'litter', 'shiftDemeritLog'];

function isObj(v: unknown): v is Record<string, unknown> { return typeof v === 'object' && v !== null && !Array.isArray(v); }

function shapeProblem(st: Record<string, unknown>): string | null {
  if (st.version !== 1) return 'the saved state has an unsupported version';
  for (const k of NUMBERS) if (typeof st[k] !== 'number' || !Number.isFinite(st[k] as number)) return `the saved state is missing "${k}"`;
  for (const k of OBJECTS) if (!isObj(st[k])) return `the saved state is missing "${k}"`;
  for (const k of ARRAYS) if (!Array.isArray(st[k])) return `the saved state is missing "${k}"`;
  if (typeof st.phase !== 'string' || !PHASES.includes(st.phase)) return 'the saved state has an unknown phase';
  if ((st.rng as unknown[]).length !== 4) return 'the saved random state is damaged';
  const city = st.city as Record<string, unknown>;
  for (const k of ['blocks', 'zones', 'props']) if (!Array.isArray(city[k])) return `the saved city is missing "${k}"`;
  const p = st.player as Record<string, unknown>;
  for (const k of ['x', 'y', 'heading', 'speed', 'fuel']) if (typeof p[k] !== 'number' || !Number.isFinite(p[k] as number)) return `the saved cruiser is missing "${k}"`;
  const q = st.quota as Record<string, unknown>;
  if (typeof q.kind !== 'string' || typeof q.need !== 'number' || typeof q.done !== 'number') return 'the saved quota is damaged';
  return null;
}

export function fromJSON(text: string): LoadResult {
  let env: unknown;
  try { env = JSON.parse(text); } catch { return { ok: false, reason: 'The save is not valid JSON.' }; }
  if (!isObj(env)) return { ok: false, reason: 'The save is not a Rookie Beat save.' };
  if (env.game !== 'rookie-beat') return { ok: false, reason: 'The save belongs to a different game.' };
  if (env.v !== 1) return { ok: false, reason: `The save has an unsupported version (${String(env.v)}).` };
  if (!isObj(env.state)) return { ok: false, reason: 'The save has no game state.' };
  const problem = shapeProblem(env.state);
  if (problem) return { ok: false, reason: `The save is damaged: ${problem}.` };
  const state = env.state as unknown as GameState;
  if (state.phase === 'fired') return { ok: false, reason: 'That career is over; start a new one.' };
  if (state.phase === 'shift' || state.phase === 'interrogation') {
    // SAVE-2: a mid-shift save reopens at the start of that shift, from the numbers saved at shift start.
    state.score = state.shiftScoreStart;
    state.cash = state.shiftCashStart;
    state.demerits = Math.max(0, state.demerits - state.shiftDemeritLog.length);
    state.shiftDemeritLog = [];
    state.interrogation = null;
    state.wanted = null;
    state.phase = 'briefing';
  }
  return { ok: true, state };
}
