// localStorage wrapper (SAVE-1..4). Every call is guarded: storage can be missing or refused.
import { save, type GameState, type SaveSummary } from '../engine';
import type { Settings } from './input';

export type SaveInfo =
  | { kind: 'none' }
  | { kind: 'blocked' }
  | { kind: 'ok'; summary: SaveSummary; savedAt: string }
  | { kind: 'bad'; reason: string };

let blocked = false;

export function peek(): SaveInfo {
  let text: string | null;
  try { text = localStorage.getItem(save.KEY); } catch { blocked = true; return { kind: 'blocked' }; }
  if (text === null) return blocked ? { kind: 'blocked' } : { kind: 'none' };
  const r = save.fromJSON(text);
  if (!r.ok) return { kind: 'bad', reason: r.reason };
  try {
    const env = JSON.parse(text) as { savedAt?: string; summary?: SaveSummary };
    const summary = env.summary ?? { day: r.state.day, score: r.state.score, cash: r.state.cash, demerits: r.state.demerits, savedAt: env.savedAt ?? '' };
    return { kind: 'ok', summary, savedAt: env.savedAt ?? summary.savedAt };
  } catch { return { kind: 'bad', reason: 'The saved shift could not be read.' }; }
}

export function load(): GameState | null {
  try {
    const text = localStorage.getItem(save.KEY);
    if (text === null) return null;
    const r = save.fromJSON(text);
    return r.ok ? r.state : null;
  } catch { blocked = true; return null; }
}

/** Returns false when the browser refused the write. */
export function write(state: GameState): boolean {
  try {
    const env = save.toEnvelope(state);
    const now = new Date().toISOString();
    env.savedAt = now; env.summary.savedAt = now;
    localStorage.setItem(save.KEY, JSON.stringify(env)); return true;
  }
  catch { blocked = true; return false; }
}

export function clear(): void { try { localStorage.removeItem(save.KEY); } catch { blocked = true; } }
export function isBlocked(): boolean { return blocked; }

const SETTINGS_KEY = 'apb-settings';
export function loadSettings(): Settings {
  const d: Settings = { touch: 'auto', autoGas: false, sfx: true, music: true, haptics: true };
  try {
    const t = localStorage.getItem(SETTINGS_KEY); if (!t) return d;
    const j = JSON.parse(t) as Partial<Settings>;
    return { touch: j.touch === 'on' || j.touch === 'off' ? j.touch : 'auto', autoGas: !!j.autoGas, sfx: j.sfx !== false, music: j.music !== false, haptics: j.haptics !== false };
  } catch { return d; }
}
export function saveSettings(s: Settings): void { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch { blocked = true; } }

export function ago(iso: string): string {
  const t = Date.parse(iso); if (!Number.isFinite(t)) return 'earlier';
  const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (m < 1) return 'just now'; if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60); if (h < 24) return `${h} h ago`;
  return new Date(t).toLocaleDateString();
}
