import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/barlow/400.css';
import '@fontsource/barlow/600.css';
import './client/style.css';
import {
  TICK, createGame, step, startShift, enterShop, buyUpgrade, leaveShop, interrogationTap, query, bot,
  type GameEvent, type GameState, type Input, type UpgradeId,
} from './engine';
import { Camera } from './client/camera';
import { Controls } from './client/input';
import { Fx } from './client/fx';
import { sprites } from './client/sprites';
import { drawWorld, drawTitleArt } from './client/render';
import { drawHud, hudTopInset, type HudLayout } from './client/hud';
import { Screens, type ResultData, type ScreenApi, type ScreenName } from './client/screens';
import * as store from './client/storage';
import { GameAudio } from './client/audio';
import { Haptics } from './client/haptics';
import { setButtonSound } from './client/screens';
import tuning from './data/tuning.json';

const canvas = document.getElementById('screen') as HTMLCanvasElement;
const ui = document.getElementById('ui') as HTMLElement;
const ctx = canvas.getContext('2d')!;

// rule 24: no text selection or context menu except where someone types
const typing = (t: EventTarget | null): boolean => !!(t as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable="true"]');
document.addEventListener('selectstart', e => { if (!typing(e.target)) e.preventDefault(); });
document.addEventListener('contextmenu', e => { if (!typing(e.target)) e.preventDefault(); });

const cam = new Camera();
const fx = new Fx();
const controls = new Controls(ui);
const audio = new GameAudio();
const haptics = new Haptics();
setButtonSound(() => audio.ui());
let lastInput: Input = { steer: 0, throttle: 0, brake: 0, siren: false, fire: false };
controls.setSettings(store.loadSettings());
audio.setSettings({ sfx: controls.settings.sfx, music: controls.settings.music });
haptics.enabled = controls.settings.haptics;

// ---------- install (UI-11) ----------
// The browser hands us its install prompt; the title shows INSTALL while we hold one.
type InstallPrompt = Event & { prompt(): Promise<unknown> };
let installPrompt: InstallPrompt | null = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e as InstallPrompt; if (!game) screens.rerender(); });
addEventListener('appinstalled', () => { installPrompt = null; if (!game) screens.rerender(); });
function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  if (window.top !== window) return;                       // embedded (the Artifact frame refuses workers)
  if (/(^|\.)claude\.ai$/.test(location.hostname)) return;
  const secure = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if (!secure) return;
  navigator.serviceWorker.register('./sw.js').catch(() => undefined);
}

let game: GameState | null = null;
let showHowTo = false;
let showSettings = false;
let paused = false;
let hidden = false;
let hold: ResultData | null = null;      // interrogation result card, stepping stays frozen until the button
let events: GameEvent[] = [];
let L: HudLayout = { w: 1, h: 1, dpr: 1, top: 0, right: 0, bottom: 0, left: 0, portrait: true };
let clockNow = 0;

// ---------- fit (UI-1) ----------
const probe = document.createElement('div');
probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
document.body.appendChild(probe);

function fit(): void {
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
  const bw = Math.round(w * dpr), bh = Math.round(h * dpr);
  if (canvas.width !== bw || canvas.height !== bh) { canvas.width = bw; canvas.height = bh; }
  const cs = getComputedStyle(probe);
  L = { w, h, dpr, top: parseFloat(cs.paddingTop) || 0, right: parseFloat(cs.paddingRight) || 0, bottom: parseFloat(cs.paddingBottom) || 0, left: parseFloat(cs.paddingLeft) || 0, portrait: h >= w };
  cam.fit(bw, bh);
  sprites.rebuild(dpr);
  draw();
}
addEventListener('resize', fit);
addEventListener('orientationchange', () => setTimeout(fit, 60));

// ---------- screen state machine ----------
function screen(): ScreenName {
  if (!game) return showHowTo ? 'howto' : showSettings ? 'settings' : 'title';
  if (hold) return 'result';
  if (paused) return 'pause';
  switch (game.phase) {
    case 'briefing': return 'briefing';
    case 'shift': return 'shift';
    case 'interrogation': return 'interrogation';
    case 'shiftEnd': return 'shiftEnd';
    case 'shop': return 'shop';
    case 'fired': return 'fired';
  }
  return 'none';
}
const screens = new Screens(ui, {
  state: () => game,
  newShift() { newGame(); },
  continueSave() {
    const s = store.load(); if (!s) { screens.rerender(); return; }
    game = s; paused = s.phase === 'shift'; hold = null; fx.reset(); cam.snap(); sync();
  },
  discardSave() { store.clear(); },
  startShift() { if (!game) return; handle(startShift(game)); store.write(game); sync(); },
  resume() { paused = false; sync(); },
  pause() { if (screen() === 'shift') { paused = true; sync(); } },
  quit() { game = null; paused = false; hold = null; showHowTo = false; showSettings = false; fx.reset(); sync(); },
  settings: () => controls.settings,
  setSettings(s) { controls.setSettings(s); store.saveSettings(s); audio.setSettings({ sfx: s.sfx, music: s.music }); haptics.enabled = s.haptics; },
  hapticsSupported: () => haptics.supported,
  install: () => installPrompt ? () => { const p = installPrompt; installPrompt = null; void p?.prompt().catch(() => undefined); screens.rerender(); } : null,
  interrogationTap() { if (game && game.phase === 'interrogation' && !hold) handle(interrogationTap(game)); },
  continuePatrol() { hold = null; sync(); },
  enterShop() { if (game) { handle(enterShop(game)); sync(); } },
  buy(id: UpgradeId) { if (!game) return { ok: false }; const r = buyUpgrade(game, id); handle(r.events); if (r.ok) store.write(game); return { ok: r.ok, reason: r.reason }; },
  leaveShop() { if (game) { handle(leaveShop(game)); store.write(game); cam.snap(); sync(); } },
  newCareer() { store.clear(); newGame(); },
  storageBlocked: () => store.isBlocked(),
} satisfies ScreenApi);
// the title's HOW TO PLAY button and BACK use screens.show directly; mirror that into the flag
const origShow = screens.show.bind(screens);
screens.show = (n, d) => {
  if (n === 'howto') showHowTo = true;
  if (n === 'settings') showSettings = true;
  if (n === 'title') { showHowTo = false; showSettings = false; }
  origShow(n, d);
};

function newGame(): void {
  game = createGame((Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0);
  paused = false; hold = null; showHowTo = false; showSettings = false; fx.reset(); cam.snap(); sync();
}
function sync(): void {
  const n = screen();
  screens.show(n, hold ?? undefined);
  const hud = game ? query.hud(game) : null;
  controls.setGameActive(n === 'shift' || (n === 'interrogation' && false), !!hud?.hasGun);
}

// ---------- events ----------
function handle(evs: GameEvent[]): void {
  if (!evs.length || !game) return;
  fx.handle(evs, game);
  audio.handle(evs, game);
  haptics.handle(evs);
  for (const e of evs) {
    events.push(e);
    if (e.t === 'shiftEnd') store.write(game);
    if (e.t === 'fired') store.clear();
    if (e.t === 'interrogationEnd' && game.interrogation?.wanted !== undefined) hold = { wanted: game.interrogation.wanted, result: e.result, score: e.score, cash: e.cash };
    else if (e.t === 'interrogationEnd') {
      const w = game.wanted ?? lastWanted;
      if (w) hold = { wanted: w, result: e.result, score: e.score, cash: e.cash };
    }
    if (e.t === 'arrest') lastWanted = e.wanted;
  }
  if (events.length > 200) events = events.slice(-200);
}
let lastWanted: ResultData['wanted'] | null = null;

// ---------- loop ----------
const params = new URLSearchParams(location.search);
let botOn = params.has('bot');
let botMem = bot.createMemory();
function tick(): void {
  if (!game) return;
  const inp: Input = botOn ? bot.drive(game, botMem) : controls.read();
  lastInput = inp;
  const evs = step(game, inp, TICK);
  handle(evs);
  fx.update(TICK, game);
  cam.insetTop = hudTopInset(L) * L.dpr;
  cam.insetBottom = (controls.touchShown && L.portrait ? L.h * 0.3 : 0) * L.dpr;
  cam.follow(game, TICK);
  if (game.phase === 'fired' && store.peek().kind === 'ok') store.clear();
}
function runnable(): boolean {
  if (!game || paused || hidden || hold) return false;
  return game.phase === 'shift' || game.phase === 'interrogation';
}

let acc = 0, last = 0;
function frame(t: number): void {
  requestAnimationFrame(frame);
  const dt = Math.min(0.25, Math.max(0, (t - last) / 1000)); last = t; clockNow = t / 1000;
  if (runnable()) {
    acc += dt;
    let n = 0;
    while (acc >= TICK && n < 5) { tick(); acc -= TICK; n++; if (!runnable()) break; }
    if (acc > TICK * 5) acc = 0;
  } else {
    acc = 0;
    if (game) { fx.update(dt, game); cam.follow(game, dt); }
  }
  sync();
  draw();
  audio.update(dt, game, screen(), lastInput.throttle, lastInput.steer, tuning.player.maxSpeed * (1 + (game?.upgrades.engine ?? 0) * tuning.player.upgradeMaxSpeedPerLevel));
}

function draw(): void {
  if (!game || screen() === 'title' || screen() === 'howto' || screen() === 'settings') {
    drawTitleArt(ctx, canvas.width, canvas.height, clockNow);
    return;
  }
  drawWorld(ctx, game, cam, fx, clockNow);
  const n = screen();
  if (n === 'shift' || n === 'pause' || n === 'interrogation' || n === 'result') drawHud(ctx, game, fx, L);
  screens.update(game);
}

document.addEventListener('visibilitychange', () => {
  hidden = document.hidden; last = performance.now();
  if (hidden && screen() === 'shift') { paused = true; sync(); }
});
controls.onPause = () => { const n = screen(); if (n === 'shift') { paused = true; sync(); } else if (n === 'pause') { paused = false; sync(); } };
controls.onConfirm = () => {
  const n = screen();
  if (n === 'briefing' && game) { handle(startShift(game)); store.write(game); sync(); }
  else if (n === 'result') { hold = null; sync(); }
  else if (n === 'pause') { paused = false; sync(); }
  else if (n === 'interrogation' && game) handle(interrogationTap(game));
};

// ---------- test hook (UI-7) ----------
declare global { interface Window { __rb: unknown } }
window.__rb = {
  get state() { return game; },
  get screen() { return screen(); },
  get events() { return events; },
  advance(sec: number): void {
    if (!game) return;
    const n = Math.max(0, Math.round(sec / TICK));
    for (let i = 0; i < n; i++) tick();
    sync(); draw();
  },
  setInput(p: Partial<Input>): void { controls.forced = { ...controls.forced, ...p }; },
  clearInput(): void { controls.forced = {}; },
  bot(on: boolean): void { botOn = on; botMem = bot.createMemory(); },
  newGame(seed?: number): GameState { game = createGame(seed ?? 1); paused = false; hold = null; sync(); return game; },
  startShift(): void { if (game) { handle(startShift(game)); sync(); } },
};

// ---------- boot ----------
void Promise.all([
  sprites.ready,
  document.fonts?.load('700 20px "Barlow Condensed"'), document.fonts?.load('600 20px "Barlow Condensed"'),
  document.fonts?.load('400 16px "Barlow"'), document.fonts?.load('600 16px "Barlow"'),
]).catch(() => undefined).then(() => {
  fit(); sync(); last = performance.now(); requestAnimationFrame(frame);
  registerServiceWorker();
});
