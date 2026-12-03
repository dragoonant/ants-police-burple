// Keyboard + gamepad + touch merged into one Input (UI-3, PLAN D6).
import type { Input } from '../engine';

export type TouchMode = 'auto' | 'on' | 'off';
export interface Settings { touch: TouchMode; autoGas: boolean; sfx: boolean; music: boolean; haptics: boolean }

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const STEER_RANGE = 60;

export class Controls {
  settings: Settings = { touch: 'auto', autoGas: false, sfx: true, music: true, haptics: true };
  onPause: () => void = () => {};
  onConfirm: () => void = () => {};
  /** Overrides from window.__rb.setInput; a defined key wins over every device. */
  forced: Partial<Input> = {};

  private keys = new Set<string>();
  private tSteer = 0; private tGas = false; private tBrake = false; private tSiren = false; private tFire = false;
  private touchSeen = false; private kbSeen = false;
  private padStart = false; private padA = false;
  private root: HTMLElement;
  private padBase!: HTMLElement; private padKnob!: HTMLElement;
  private fireBtn!: HTMLElement;
  private shown = false;

  constructor(ui: HTMLElement) {
    this.root = document.createElement('div'); this.root.id = 'touch'; ui.appendChild(this.root);
    this.build();
    addEventListener('keydown', e => this.key(e, true));
    addEventListener('keyup', e => this.key(e, false));
    addEventListener('blur', () => { this.keys.clear(); });
    addEventListener('pointerdown', e => { if (e.pointerType === 'touch') { this.touchSeen = true; this.kbSeen = false; this.refresh(); } }, { capture: true });
    this.refresh();
  }

  private key(e: KeyboardEvent, down: boolean): void {
    const t = e.target as HTMLElement | null;
    if (t && /^(input|textarea|select)$/i.test(t.tagName)) return;
    const k = e.code;
    const game = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyA', 'KeyD', 'KeyW', 'KeyS', 'Space', 'KeyF'];
    if (game.includes(k)) { e.preventDefault(); if (down && !this.kbSeen) { this.kbSeen = true; this.touchSeen = false; this.refresh(); } }
    if (down) this.keys.add(k); else this.keys.delete(k);
    if (down && !e.repeat) {
      if (k === 'Escape') this.onPause();
      if (k === 'Enter') this.onConfirm();
    }
  }

  setSettings(s: Settings): void { this.settings = s; this.refresh(); }
  /** Touch HUD is shown for coarse pointers or after a first touch, hidden after keyboard/gamepad use. */
  refresh(): void {
    const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    const want = this.settings.touch === 'on' ? true : this.settings.touch === 'off' ? false : (this.touchSeen || (coarse && !this.kbSeen));
    this.shown = want;
    this.root.classList.toggle('on', want);
    this.root.classList.toggle('live', this.active && want);
    if (!want) { this.tSteer = 0; this.tGas = this.tBrake = this.tSiren = this.tFire = false; }
  }
  private active = false;
  get touchShown(): boolean { return this.shown; }
  setGameActive(active: boolean, hasGun: boolean): void {
    this.active = active;
    this.root.classList.toggle('live', active && this.shown);
    this.fireBtn.classList.toggle('hidden', !hasGun);
  }

  private hold(el: HTMLElement, set: (v: boolean) => void): void {
    const ids = new Set<number>();
    const release = (e: PointerEvent) => { ids.delete(e.pointerId); if (!ids.size) { set(false); el.classList.remove('down'); } };
    el.addEventListener('pointerdown', e => { e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch { /* ignore */ } ids.add(e.pointerId); set(true); el.classList.add('down'); });
    el.addEventListener('pointerup', release); el.addEventListener('pointercancel', release); el.addEventListener('lostpointercapture', release);
  }

  private build(): void {
    const mk = (cls: string, label?: string) => { const d = document.createElement('div'); d.className = cls; if (label) d.innerHTML = label; this.root.appendChild(d); return d; };
    const pad = mk('pad-zone');
    this.padBase = document.createElement('div'); this.padBase.className = 'pad-base';
    this.padKnob = document.createElement('div'); this.padKnob.className = 'pad-knob';
    this.padBase.appendChild(this.padKnob); pad.appendChild(this.padBase);
    let origin: { x: number; id: number } | null = null;
    const move = (e: PointerEvent) => {
      if (!origin || e.pointerId !== origin.id) return;
      const dx = e.clientX - origin.x;
      this.tSteer = clamp(dx / STEER_RANGE, -1, 1);
      this.padKnob.style.transform = `translate(${this.tSteer * STEER_RANGE}px, 0)`;
    };
    const end = (e: PointerEvent) => {
      if (!origin || e.pointerId !== origin.id) return;
      origin = null; this.tSteer = 0; pad.classList.remove('down'); this.padKnob.style.transform = 'translate(0,0)'; this.padBase.style.left = ''; this.padBase.style.top = '';
    };
    pad.addEventListener('pointerdown', e => {
      if (origin) return; e.preventDefault();
      try { pad.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      origin = { x: e.clientX, id: e.pointerId }; pad.classList.add('down');
      const r = pad.getBoundingClientRect();
      this.padBase.style.left = `${e.clientX - r.left}px`; this.padBase.style.top = `${e.clientY - r.top}px`;
      move(e);
    });
    pad.addEventListener('pointermove', move); pad.addEventListener('pointerup', end); pad.addEventListener('pointercancel', end); pad.addEventListener('lostpointercapture', end);

    const gas = mk('pedal gas', '<span>GAS</span>'); const brake = mk('pedal brake', '<span>BRAKE</span>');
    const siren = mk('round siren', '<span>SIREN</span>'); this.fireBtn = mk('round fire hidden', '<span>FIRE</span>');
    this.hold(gas, v => { this.tGas = v; }); this.hold(brake, v => { this.tBrake = v; });
    this.hold(siren, v => { this.tSiren = v; }); this.hold(this.fireBtn, v => { this.tFire = v; });
  }

  private pollPad(): { steer: number; gas: number; brake: number; siren: boolean; fire: boolean } | null {
    const pads = typeof navigator.getGamepads === 'function' ? navigator.getGamepads() : [];
    for (const g of pads) {
      if (!g || !g.connected) continue;
      const ax = Math.abs(g.axes[0] ?? 0) > 0.12 ? g.axes[0] : 0;
      const b = (i: number) => g.buttons[i]?.value ?? 0, p = (i: number) => !!g.buttons[i]?.pressed;
      const start = p(9), a = p(0);
      if (start && !this.padStart) this.onPause();
      if (a && !this.padA) this.onConfirm();
      this.padStart = start; this.padA = a;
      const any = ax !== 0 || b(7) > 0.1 || b(6) > 0.1 || a || p(2);
      if (any && !this.kbSeen) { this.kbSeen = true; this.touchSeen = false; this.refresh(); }
      return { steer: ax, gas: b(7), brake: b(6), siren: a, fire: p(2) };
    }
    return null;
  }

  /** Merge every device into one Input for the next tick. */
  read(): Input {
    const k = (c: string) => this.keys.has(c);
    const g = this.pollPad();
    const kSteer = (k('ArrowRight') || k('KeyD') ? 1 : 0) - (k('ArrowLeft') || k('KeyA') ? 1 : 0);
    let steer = clamp(kSteer + this.tSteer + (g?.steer ?? 0), -1, 1);
    let gas = Math.max(k('ArrowUp') || k('KeyW') ? 1 : 0, this.tGas ? 1 : 0, g?.gas ?? 0);
    const brake = Math.max(k('ArrowDown') || k('KeyS') ? 1 : 0, this.tBrake ? 1 : 0, g?.brake ?? 0);
    if (this.settings.autoGas && brake === 0) gas = 1;
    const siren = k('Space') || this.tSiren || !!g?.siren;
    const fire = k('KeyF') || this.tFire || !!g?.fire;
    const f = this.forced;
    steer = f.steer ?? steer;
    return { steer, throttle: f.throttle ?? gas, brake: f.brake ?? brake, siren: f.siren ?? siren, fire: f.fire ?? fire };
  }
}
