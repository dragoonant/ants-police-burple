// Audio client (M4): Web Audio over the generated takes in public/audio/index.json.
// Rules applied: unlock on the first user gesture (iOS), several takes per frequent sound never repeating the
// last one (rule 35), music states crossfaded, dispatcher voice ducks the music. Judged by ear only in part.
import type { GameEvent, GameState } from '../engine';
import type { ScreenName } from './screens';

type Take = { m4a: string; ogg: string };
interface SfxEntry { files: Take[]; loop: boolean }
interface OneEntry extends Take { loop?: boolean; text?: string }
interface AudioIndex { sfx: Record<string, SfxEntry>; music: Record<string, OneEntry>; voice: Record<string, OneEntry> }

export type MusicState = 'title' | 'patrol' | 'pursuit' | 'shop' | 'shift-end' | 'fired' | 'none';
export interface AudioSettings { sfx: boolean; music: boolean }

const MUSIC_GAIN = 0.55;
const VOICE_DUCK = 0.3;
const FADE = 0.9;

function pickFormat(): 'm4a' | 'ogg' {
  const a = document.createElement('audio');
  if (a.canPlayType('audio/mp4; codecs="mp4a.40.2"')) return 'm4a';
  return 'ogg';
}

export class GameAudio {
  private ctx: AudioContext | null = null;
  private master!: GainNode; private sfxBus!: GainNode; private musicBus!: GainNode; private voiceBus!: GainNode;
  private index: AudioIndex | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private loading = new Map<string, Promise<AudioBuffer | null>>();
  private last = new Map<string, number>();
  private fmt: 'm4a' | 'ogg' = pickFormat();
  private settings: AudioSettings = { sfx: true, music: true };
  unlocked = false;

  // loops
  private siren: { src: AudioBufferSourceNode; g: GainNode } | null = null;
  private engine: { idle: GainNode; run: GainNode; srcs: AudioBufferSourceNode[] } | null = null;
  private music: { state: MusicState; src: AudioBufferSourceNode; g: GainNode } | null = null;
  private wantMusic: MusicState = 'none';
  private voicePlaying = 0;
  private skidCooldown = 0;
  private pumpCooldown = 0;

  constructor() {
    void fetch('./audio/index.json', { cache: 'force-cache' }).then(r => (r.ok ? r.json() : null)).then(j => { this.index = j as AudioIndex; }).catch(() => undefined);
    const unlock = () => { this.unlock(); };
    for (const ev of ['pointerup', 'touchend', 'keydown', 'click']) addEventListener(ev, unlock, { passive: true });
  }

  setSettings(s: AudioSettings): void {
    this.settings = s;
    if (!this.ctx) return;
    this.sfxBus.gain.value = s.sfx ? 1 : 0;
    this.voiceBus.gain.value = s.sfx ? 1 : 0;
    this.musicBus.gain.value = s.music ? 1 : 0;
  }

  /** Called from a user gesture: creates and resumes the context, warms the frequent sounds. */
  unlock(): void {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      try { this.ctx = new AC(); } catch { return; }
      this.master = this.ctx.createGain(); this.master.connect(this.ctx.destination);
      this.sfxBus = this.ctx.createGain(); this.sfxBus.connect(this.master);
      this.musicBus = this.ctx.createGain(); this.musicBus.connect(this.master);
      this.voiceBus = this.ctx.createGain(); this.voiceBus.connect(this.master);
      this.setSettings(this.settings);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => undefined);
    if (!this.unlocked && this.ctx.state !== 'closed') {
      this.unlocked = true;
      void this.warm();
    }
  }

  private async warm(): Promise<void> {
    if (!this.index) { await new Promise(r => setTimeout(r, 300)); if (!this.index) return; }
    const names = ['ui', 'ticket', 'crash-car', 'crash-building', 'bump-prop', 'siren-wail', 'engine-idle', 'engine-run', 'skid', 'demerit', 'honk', 'litter', 'shift-bell'];
    for (const n of names) { const e = this.index.sfx[n]; if (e) for (const t of e.files) void this.load(t); }
  }

  private load(t: Take): Promise<AudioBuffer | null> {
    const url = './' + t[this.fmt];
    const have = this.buffers.get(url);
    if (have) return Promise.resolve(have);
    let p = this.loading.get(url);
    if (!p) {
      p = (async () => {
        if (!this.ctx) return null;
        try {
          const res = await fetch(url, { cache: 'force-cache' });
          if (!res.ok) return null;
          const buf = await this.ctx.decodeAudioData(await res.arrayBuffer());
          this.buffers.set(url, buf); return buf;
        } catch { return null; }
      })();
      this.loading.set(url, p);
    }
    return p;
  }

  /** One-shot effect; picks a take at random, never the last one used. */
  play(name: string, gain = 1, rate = 1): void {
    if (!this.ctx || !this.index || !this.settings.sfx) return;
    const e = this.index.sfx[name];
    if (!e || e.files.length === 0) return;
    let i = Math.floor(Math.random() * e.files.length);
    const prev = this.last.get(name);
    if (e.files.length > 1 && i === prev) i = (i + 1) % e.files.length;
    this.last.set(name, i);
    void this.load(e.files[i]!).then(buf => {
      if (!buf || !this.ctx) return;
      const src = this.ctx.createBufferSource(); src.buffer = buf; src.playbackRate.value = rate;
      const g = this.ctx.createGain(); g.gain.value = gain;
      src.connect(g); g.connect(this.sfxBus); src.start();
    });
  }

  /** Dispatcher line; ducks the music while it plays. */
  voice(name: string): void {
    if (!this.ctx || !this.index || !this.settings.sfx) return;
    const e = this.index.voice[name];
    if (!e) return;
    void this.load(e).then(buf => {
      if (!buf || !this.ctx) return;
      const src = this.ctx.createBufferSource(); src.buffer = buf;
      const g = this.ctx.createGain(); g.gain.value = 1;
      src.connect(g); g.connect(this.voiceBus);
      this.voicePlaying++;
      this.duck(true);
      src.onended = () => { this.voicePlaying--; if (this.voicePlaying <= 0) { this.voicePlaying = 0; this.duck(false); } };
      src.start();
    });
  }

  private duck(on: boolean): void {
    if (!this.ctx || !this.music) return;
    const t = this.ctx.currentTime;
    this.music.g.gain.cancelScheduledValues(t);
    this.music.g.gain.setTargetAtTime(on ? MUSIC_GAIN * VOICE_DUCK : MUSIC_GAIN, t, 0.15);
  }

  /** Music state machine with a crossfade; the same state is a no-op. */
  setMusic(state: MusicState): void {
    this.wantMusic = state;
    if (!this.ctx || !this.index) return;
    if (this.music && this.music.state === state) return;
    const old = this.music;
    this.music = null;
    if (old) {
      const t = this.ctx.currentTime;
      old.g.gain.cancelScheduledValues(t);
      old.g.gain.setTargetAtTime(0, t, FADE / 3);
      const src = old.src; setTimeout(() => { try { src.stop(); } catch { /* already stopped */ } }, FADE * 1000 + 200);
    }
    if (state === 'none') return;
    const e = this.index.music[state];
    if (!e) return;
    void this.load(e).then(buf => {
      if (!buf || !this.ctx || this.wantMusic !== state || (this.music && this.music.state === state)) return;
      const src = this.ctx.createBufferSource(); src.buffer = buf; src.loop = e.loop !== false;
      const g = this.ctx.createGain(); g.gain.value = 0;
      src.connect(g); g.connect(this.musicBus); src.start();
      const t = this.ctx.currentTime;
      g.gain.setTargetAtTime(this.voicePlaying ? MUSIC_GAIN * VOICE_DUCK : MUSIC_GAIN, t, FADE / 3);
      this.music = { state, src, g };
    });
  }

  private sirenLoop(on: boolean): void {
    if (!this.ctx || !this.index) return;
    if (on && !this.siren) {
      const e = this.index.sfx['siren-wail'];
      if (!e) return;
      const take = e.files[Math.floor(Math.random() * e.files.length)]!;
      void this.load(take).then(buf => {
        if (!buf || !this.ctx || this.siren) return;
        const src = this.ctx.createBufferSource(); src.buffer = buf; src.loop = true;
        const g = this.ctx.createGain(); g.gain.value = 0;
        src.connect(g); g.connect(this.sfxBus); src.start();
        g.gain.setTargetAtTime(0.7, this.ctx.currentTime, 0.08);
        this.siren = { src, g };
      });
    } else if (!on && this.siren) {
      const s = this.siren; this.siren = null;
      s.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.12);
      setTimeout(() => { try { s.src.stop(); } catch { /* ok */ } }, 500);
    }
  }

  private engineLoop(speed01: number, throttle: number, on: boolean): void {
    if (!this.ctx || !this.index) return;
    if (!on) {
      if (this.engine) { const en = this.engine; this.engine = null; en.idle.gain.setTargetAtTime(0, this.ctx.currentTime, 0.2); en.run.gain.setTargetAtTime(0, this.ctx.currentTime, 0.2); setTimeout(() => en.srcs.forEach(s => { try { s.stop(); } catch { /* ok */ } }), 700); }
      return;
    }
    if (!this.engine) {
      const idleE = this.index.sfx['engine-idle'], runE = this.index.sfx['engine-run'];
      if (!idleE || !runE) return;
      const idle = this.ctx.createGain(), run = this.ctx.createGain();
      idle.gain.value = 0; run.gain.value = 0; idle.connect(this.sfxBus); run.connect(this.sfxBus);
      const en = { idle, run, srcs: [] as AudioBufferSourceNode[] };
      this.engine = en;
      for (const [e, g] of [[idleE, idle], [runE, run]] as const) {
        void this.load(e.files[0]!).then(buf => {
          if (!buf || !this.ctx || this.engine !== en) return;
          const src = this.ctx.createBufferSource(); src.buffer = buf; src.loop = true; src.connect(g); src.start(); en.srcs.push(src);
        });
      }
    }
    const t = this.ctx.currentTime;
    const run = Math.min(1, speed01 * 1.2) * (0.35 + 0.65 * Math.max(throttle, speed01 * 0.6));
    this.engine.idle.gain.setTargetAtTime(0.22 * (1 - speed01 * 0.8), t, 0.1);
    this.engine.run.gain.setTargetAtTime(0.4 * run, t, 0.1);
    for (const s of this.engine.srcs) if (s.buffer && s.buffer.duration > 1.5) s.playbackRate.setTargetAtTime(0.85 + speed01 * 0.6, t, 0.15);
  }

  /** Per-frame: engine and siren loops and the music state from the screen. */
  update(dt: number, s: GameState | null, screen: ScreenName, throttle: number, steer: number, maxSpeed: number): void {
    this.skidCooldown = Math.max(0, this.skidCooldown - dt);
    this.pumpCooldown = Math.max(0, this.pumpCooldown - dt);
    const driving = !!s && screen === 'shift';
    if (driving && s) {
      const sp = Math.abs(s.player.speed) / Math.max(1, maxSpeed);
      this.engineLoop(sp, throttle, true);
      this.sirenLoop(s.player.siren);
      if (Math.abs(steer) > 0.75 && Math.abs(s.player.speed) > 12 && this.skidCooldown <= 0) { this.skidCooldown = 1.6; this.play('skid', 0.35 + sp * 0.3); }
    } else {
      this.engineLoop(0, 0, false);
      this.sirenLoop(false);
    }
    let m: MusicState;
    if (!s || screen === 'title' || screen === 'howto') m = 'title';
    else if (screen === 'shop') m = 'shop';
    else if (screen === 'shiftEnd') m = 'shift-end';
    else if (screen === 'fired') m = 'fired';
    else if (screen === 'shift' || screen === 'pause') m = s.wanted && s.offenders.some(o => o.kind === 'wanted' && o.status === 'loose') ? 'pursuit' : 'patrol';
    else m = 'patrol';
    this.setMusic(m);
  }

  /** Engine events to sounds and dispatcher lines. */
  handle(evs: GameEvent[], s: GameState): void {
    const p = s.player;
    const near = (x: number, y: number, r = 45): number => { const d = Math.hypot(x - p.x, y - p.y); return d > r ? 0 : 1 - d / r; };
    for (const e of evs) {
      switch (e.t) {
        case 'ticket': this.play('ticket', 0.9); break;
        case 'crash': {
          const v = Math.min(1, e.speed / 20);
          if (e.what === 'building') this.play('crash-building', 0.5 + v * 0.5);
          else if (e.what === 'prop' || e.what === 'edge') this.play('bump-prop', 0.5 + v * 0.4);
          else this.play('crash-car', 0.5 + v * 0.5);
          break;
        }
        case 'demerit': this.play('demerit', 0.9); break;
        case 'refuelStart': if (this.pumpCooldown <= 0) { this.pumpCooldown = 4; this.play('pump', 0.8); } break;
        case 'fuelLow': this.voice('fuel-low'); break;
        case 'donut': this.play('donut', 0.9); break;
        case 'quotaMet': this.play('shift-bell', 0.6); this.voice('quota-met'); break;
        case 'litter': { const g = near(e.x, e.y, 30); if (g > 0) this.play('litter', 0.5 * g); break; }
        case 'honk': { const g = near(e.x, e.y, 60); if (g > 0) this.play('honk', 0.3 + 0.6 * g); break; }
        case 'shot': this.play('gunshot', 0.8); break;
        case 'apb': this.play('apb', 0.7); this.voice('apb'); break;
        case 'wantedHit': this.play('hit-metal', 0.9); break;
        case 'wantedDisabled': this.play('disabled', 0.9); break;
        case 'arrest': this.play('arrest', 0.8); this.voice('arrest'); break;
        case 'interrogationTap': this.play('tap', 0.7, 0.95 + Math.random() * 0.1); break;
        case 'chief': if (e.state === 'warn') this.play('knock', 0.8); break;
        case 'interrogationEnd': this.play(e.result === 'confessed' ? 'confession' : 'lawyer', 0.9); break;
        case 'shiftStart': this.play('shift-bell', 0.7); this.voice(`shift-${e.quota.kind}`); break;
        case 'shiftEnd': this.play('shift-bell', 0.7); if (e.report.reason !== 'fired') this.voice('shift-end'); break;
        case 'fired': this.voice('fired'); break;
        case 'purchase': this.play('purchase', 0.9); break;
        case 'commendation': this.play('ui', 0.8); break;
        default: break;
      }
    }
  }

  /** UI click blip, for buttons. */
  ui(): void { this.play('ui', 0.5); }
}
