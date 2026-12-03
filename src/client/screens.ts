// DOM console-card screens (UI-5). Sentence-case prose, capitals only for headings and buttons.
import { query, type DemeritReason, type GameState, type Interrogation, type ShiftReport, type UpgradeId, type Wanted } from '../engine';
import type { Settings, TouchMode } from './input';
import { ago, peek, type SaveInfo } from './storage';
import { artImage } from './sprites';

export type ScreenName = 'none' | 'title' | 'howto' | 'settings' | 'briefing' | 'shift' | 'pause' | 'interrogation' | 'result' | 'shiftEnd' | 'shop' | 'fired';
export interface ResultData { wanted: Wanted; result: 'confessed' | 'lawyer'; score: number; cash: number }

export interface ScreenApi {
  state(): GameState | null;
  newShift(): void; continueSave(): void; discardSave(): void;
  startShift(): void; resume(): void; quit(): void; pause(): void;
  settings(): Settings; setSettings(s: Settings): void;
  /** True when the browser offers vibration; the Vibration setting is hidden otherwise. */
  hapticsSupported(): boolean;
  /** The browser's deferred install prompt, or null when it is not installable right now. */
  install(): (() => void) | null;
  interrogationTap(): void; continuePatrol(): void;
  enterShop(): void; buy(id: UpgradeId): { ok: boolean; reason?: string };
  leaveShop(): void; newCareer(): void;
  storageBlocked(): boolean;
}

type Kid = Node | string | null | undefined | false;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text?: string, kids: Kid[] = []): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text;
  for (const k of kids) if (k) e.append(k);
  return e;
}
/** Set by main: a click blip for every button. */
export let onButton: () => void = () => {};
export function setButtonSound(f: () => void): void { onButton = f; }

function btn(label: string, onClick: () => void, cls = ''): HTMLButtonElement {
  const b = h('button', `btn ${cls}`.trim(), label); b.type = 'button'; b.addEventListener('click', () => { onButton(); onClick(); }); return b;
}
const mmss = (s: number): string => { const t = Math.max(0, Math.round(s)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };

const DEMERIT_TEXT: Record<DemeritReason, string> = {
  civilianCar: 'Hit a civilian car', pedestrian: 'Hit a pedestrian', missedQuota: 'Missed the quota',
  outOfFuel: 'Ran out of fuel', excessiveForce: 'Excessive force', shotCivilian: 'Shot a civilian',
};

export function reportText(r: ShiftReport, s: GameState): string {
  const lines = [
    `ROOKIE BEAT shift report, day ${r.day}`,
    `Quota: ${query.quotaLabel(r.quota.kind)} (${r.quota.done}/${r.quota.need}) ${r.quotaMet ? 'met' : 'missed'}`,
    `Tickets ${r.tickets}, bonus tickets ${r.bonusTickets}, arrests ${r.arrests}`,
    `Demerits gained: ${r.demeritsGained.length ? r.demeritsGained.map(d => DEMERIT_TEXT[d] ?? d).join(', ') : 'none'} (total ${s.demerits})`,
    `Time left ${mmss(r.timeLeft)}`,
    `Score +${r.scoreGained} (total ${s.score}), cash +$${r.cashGained}`,
    'by evilgouki',
  ];
  return lines.join('\n');
}

export class Screens {
  private layer = h('div', 'screens');
  private name: ScreenName = 'none';
  private pauseBtn: HTMLButtonElement;
  private live: { meter?: HTMLElement; time?: HTMLElement; chief?: HTMLElement; tapHint?: HTMLElement; card?: HTMLElement } = {};
  private titleConfirm = false;
  private shopMsg: Partial<Record<UpgradeId, string>> = {};

  constructor(ui: HTMLElement, private api: ScreenApi) {
    ui.appendChild(this.layer);
    this.pauseBtn = h('button', 'pause-btn', ''); this.pauseBtn.type = 'button'; this.pauseBtn.setAttribute('aria-label', 'Pause');
    this.pauseBtn.innerHTML = '<span></span><span></span>';
    this.pauseBtn.addEventListener('click', () => this.api.pause());
    ui.appendChild(this.pauseBtn);
    this.pauseBtn.hidden = true;
  }
  private lastData: ResultData | undefined;
  get current(): ScreenName { return this.name; }

  show(name: ScreenName, data?: ResultData): void {
    if (name === this.name && (name !== 'result' || data === this.lastData)) return;
    this.name = name; this.lastData = data; this.titleConfirm = false; this.shopMsg = {};
    this.render(data);
  }
  rerender(data?: ResultData): void { this.render(data); }

  private render(data?: ResultData): void {
    const name = this.name;
    this.layer.replaceChildren(); this.live = {};
    this.pauseBtn.hidden = name !== 'shift';
    this.layer.className = `screens s-${name}`;
    const s = this.api.state();
    let card: HTMLElement | null = null;
    switch (name) {
      case 'title': card = this.title(); break;
      case 'howto': card = this.howTo(); break;
      case 'settings': card = this.settingsCard(); break;
      case 'briefing': if (s) card = this.briefing(s); break;
      case 'pause': card = this.pausing(); break;
      case 'interrogation': if (s?.interrogation) card = this.interrogation(s.interrogation); break;
      case 'result': if (data) card = this.result(data); break;
      case 'shiftEnd': if (s) card = this.shiftEnd(s); break;
      case 'shop': if (s) card = this.shop(s); break;
      case 'fired': if (s) card = this.fired(s); break;
      default: break;
    }
    if (card) { card.classList.add('card'); this.layer.append(card); }
  }

  /** Called every frame: keeps the interrogation meters live without rebuilding the card. */
  update(s: GameState): void {
    const i = s.interrogation;
    if (this.name !== 'interrogation' || !i) return;
    const goal = (i as Interrogation & { meterGoal?: number }).meterGoal ?? 100;
    if (this.live.meter) this.live.meter.style.width = `${Math.max(0, Math.min(100, (i.meter / goal) * 100))}%`;
    if (this.live.time) this.live.time.textContent = mmss(i.timeLeft);
    if (this.live.chief) {
      this.live.chief.textContent = i.chief === 'watching' ? 'THE CHIEF IS WATCHING' : i.chief === 'warn' ? 'Knock, knock: the chief is coming' : 'The chief is away';
      this.live.chief.className = `chief ${i.chief}`;
    }
    if (this.live.card) this.live.card.classList.toggle('watching', i.chief === 'watching');
  }

  // ---------------- cards ----------------
  private title(): HTMLElement {
    const info: SaveInfo = peek();
    const c = h('div', 'title-card');
    c.append(h('h1', 'logo', 'ROOKIE BEAT'), h('div', 'rule'), h('p', 'byline', 'an original patrol arcade game by evilgouki'));
    const col = h('div', 'stack');
    if (info.kind === 'ok') {
      const b = btn('CONTINUE', () => this.api.continueSave(), 'primary');
      b.append(h('small', '', `Day ${info.summary.day}, score ${info.summary.score}, saved ${ago(info.savedAt)}`));
      col.append(b);
    }
    if (info.kind === 'bad') {
      col.append(h('div', 'note warn', `Your saved shift could not be loaded: ${info.reason}`), btn('DISCARD SAVE', () => { this.api.discardSave(); this.rerender(); }));
    }
    if (info.kind === 'blocked' || this.api.storageBlocked()) col.append(h('div', 'note warn', 'This browser is blocking saved games, so progress will not be kept.'));
    if (this.titleConfirm) {
      col.append(h('div', 'note', 'This replaces your saved shift.'), btn('YES, START A NEW SHIFT', () => this.api.newShift(), 'primary'), btn('CANCEL', () => { this.titleConfirm = false; this.rerender(); }));
    } else {
      col.append(btn('NEW SHIFT', () => { if (info.kind === 'ok') { this.titleConfirm = true; this.rerender(); } else this.api.newShift(); }, info.kind === 'ok' ? '' : 'primary'));
      col.append(btn('HOW TO PLAY', () => this.show('howto')));
      col.append(btn('SETTINGS', () => this.show('settings')));
      const inst = this.api.install();
      if (inst) { const b = btn('INSTALL', () => inst()); b.append(h('small', '', 'Add to the home screen, play offline')); col.append(b); }
    }
    c.append(col);
    return c;
  }

  /** The settings rows shared by the pause card and the title's settings card. */
  private settingRows(): HTMLElement[] {
    const st = this.api.settings();
    const rows: HTMLElement[] = [];
    const seg = h('div', 'seg');
    for (const m of ['auto', 'on', 'off'] as TouchMode[]) {
      seg.append(btn(m === 'auto' ? 'Auto' : m === 'on' ? 'On' : 'Off', () => { this.api.setSettings({ ...this.api.settings(), touch: m }); this.rerender(); }, m === st.touch ? 'sel' : ''));
    }
    rows.push(h('div', 'setting', '', [h('span', '', 'Touch controls'), seg]));
    const toggle = (label: string, key: 'autoGas' | 'sfx' | 'music' | 'haptics') => {
      const s = h('div', 'seg');
      for (const on of [true, false]) s.append(btn(on ? 'On' : 'Off', () => { this.api.setSettings({ ...this.api.settings(), [key]: on }); this.rerender(); }, on === st[key] ? 'sel' : ''));
      rows.push(h('div', 'setting', '', [h('span', '', label), s]));
    };
    toggle('Auto-gas', 'autoGas');
    toggle('Sound', 'sfx');
    toggle('Music', 'music');
    if (this.api.hapticsSupported()) toggle('Vibration', 'haptics');
    return rows;
  }

  private settingsCard(): HTMLElement {
    const c = h('div', 'wide');
    c.append(h('h2', '', 'SETTINGS'), ...this.settingRows());
    c.append(h('p', 'lead', 'Sound and music start after your first tap; the browser asks for that.'));
    c.append(btn('BACK', () => this.show('title'), 'primary'));
    return c;
  }

  private howTo(): HTMLElement {
    const c = h('div', 'wide');
    c.append(h('h2', '', 'HOW TO PLAY'));
    const ul = h('ul', 'howto');
    for (const t of [
      'Cruise the city and meet the daily quota before the shift clock runs out.',
      'Turn the siren on near an offender and keep close until the ring around them fills. They pull over and you write the ticket.',
      'Hitting civilian cars or pedestrians earns a demerit. Nine demerits and you are fired.',
      'Watch your fuel. Gas stations refuel you, and the donut shop buys you time.',
      'When dispatch calls an all points bulletin, chase the wanted car, ram it or shoot it, then interrogate the suspect.',
      'Spend your cash in the speed shop between shifts.',
      'Touch: steer pad on the left, gas and brake on the right, siren above them. Keyboard: arrows or WASD, Space for the siren, F to fire, Esc to pause.',
    ]) ul.append(h('li', '', t));
    c.append(ul, btn('BACK', () => this.show('title'), 'primary'));
    return c;
  }

  private briefing(s: GameState): HTMLElement {
    const c = h('div', 'wide');
    c.append(h('div', 'eyebrow', 'Dispatch'), h('h2', '', `DAY ${s.day}`));
    const shiftLen = s.clock;
    c.append(h('p', 'lead', `Today's quota: ${query.quotaLabel(s.quota.kind)}, ${s.quota.need} needed.`));
    c.append(h('div', 'kv', '', [h('span', '', 'Shift'), h('b', '', mmss(shiftLen))]));
    c.append(h('div', 'kv', '', [h('span', '', 'Demerits'), h('b', '', `${s.demerits} of ${query.hud(s).demeritsMax}`)]));
    c.append(btn('START SHIFT', () => this.api.startShift(), 'primary'));
    return c;
  }

  private pausing(): HTMLElement {
    const c = h('div', 'wide');
    c.append(h('h2', '', 'PAUSED'), ...this.settingRows());
    c.append(btn('RESUME', () => this.api.resume(), 'primary'), btn('QUIT TO TITLE', () => this.api.quit()));
    return c;
  }

  private interrogation(i: Interrogation): HTMLElement {
    const c = h('div', 'wide interro');
    c.append(h('div', 'eyebrow', 'Interrogation'), h('h2', '', i.wanted.name.toUpperCase()));
    const row = h('div', 'interro-row');
    row.append(mugshot(i.wanted.portrait), h('div', 'stack-s', '', [h('p', 'lead', `Wanted: ${i.wanted.crime}.`), h('div', 'kv', '', [h('span', '', 'Time left'), (this.live.time = h('b', '', mmss(i.timeLeft)))])]));
    c.append(row);
    const bar = h('div', 'meter'); const fill = h('i'); bar.append(fill); this.live.meter = fill;
    c.append(h('div', 'meter-label', 'Confession'), bar);
    const chief = h('div', 'chief away', 'The chief is away'); this.live.chief = chief; c.append(chief);
    c.append(h('p', 'hint', 'Tap anywhere on this card to press the suspect. Stop when the chief is watching.'));
    this.live.card = c;
    c.addEventListener('pointerdown', e => { e.preventDefault(); this.api.interrogationTap(); });
    return c;
  }

  private result(d: ResultData): HTMLElement {
    const c = h('div', 'wide');
    const ok = d.result === 'confessed';
    c.append(h('div', 'eyebrow', 'Interrogation over'), h('h2', ok ? 'okc' : 'badc', ok ? 'CONFESSION' : 'LAWYERED UP'));
    row2(c, mugshot(d.wanted.portrait), ok ? `${d.wanted.name} confessed: ${d.wanted.crime}.` : `${d.wanted.name} asked for a lawyer and walked.`);
    c.append(h('div', 'kv', '', [h('span', '', 'Score'), h('b', '', `+${d.score}`)]), h('div', 'kv', '', [h('span', '', 'Cash'), h('b', '', `+$${d.cash}`)]));
    c.append(btn('CONTINUE PATROL', () => this.api.continuePatrol(), 'primary'));
    return c;
  }

  private shiftEnd(s: GameState): HTMLElement {
    const c = h('div', 'wide citation');
    const r = s.report;
    c.append(h('div', 'eyebrow', 'Shift report'), h('h2', '', `DAY ${r?.day ?? s.day} CITATION`));
    if (!r) { c.append(h('p', 'lead', 'No report was filed for this shift.'), btn('SPEED SHOP', () => this.api.enterShop(), 'primary')); return c; }
    const stamp = h('div', `stamp ${r.quotaMet ? 'okc' : 'badc'}`, r.quotaMet ? 'QUOTA MET' : 'QUOTA MISSED'); c.append(stamp);
    const rows: [string, string][] = [
      ['Quota', `${query.quotaLabel(r.quota.kind)}: ${r.quota.done} of ${r.quota.need}`],
      ['Tickets', String(r.tickets)], ['Bonus tickets', String(r.bonusTickets)], ['Arrests', String(r.arrests)],
      ['Time left', mmss(r.timeLeft)], ['Score gained', `+${r.scoreGained}`], ['Cash gained', `+$${r.cashGained}`],
    ];
    for (const [k, v] of rows) c.append(h('div', 'kv', '', [h('span', '', k), h('b', '', v)]));
    c.append(h('div', 'kv col', '', [h('span', '', 'Demerits gained'), h('div', 'reasons', r.demeritsGained.length ? '' : 'None', r.demeritsGained.map(d => h('span', 'chip', DEMERIT_TEXT[d] ?? d)))]));
    if (r.demeritsCleared > 0) c.append(h('div', 'kv', '', [h('span', '', 'Commendation'), h('b', 'okc', `${r.demeritsCleared} demerit${r.demeritsCleared === 1 ? '' : 's'} cleared`)]));
    c.append(h('div', 'kv', '', [h('span', '', 'Demerits on file'), h('b', '', `${s.demerits} of ${query.hud(s).demeritsMax}`)]));
    const copy = btn('COPY REPORT', () => { void copyText(reportText(r, s)).then(ok => { copy.textContent = ok ? 'COPIED' : 'COPY FAILED'; setTimeout(() => { copy.textContent = 'COPY REPORT'; }, 1600); }); });
    c.append(copy, btn('SPEED SHOP', () => this.api.enterShop(), 'primary'));
    return c;
  }

  private shop(s: GameState): HTMLElement {
    const c = h('div', 'wide shop');
    c.append(h('div', 'eyebrow', 'Speed shop'), h('h2', '', 'SPEED SHOP'), h('div', 'cash', `Cash $${s.cash}`));
    const list = h('div', 'items');
    for (const it of query.shopItems(s)) {
      const pips = h('div', 'pips');
      for (let i = 0; i < it.max; i++) pips.append(h('i', i < it.level ? 'on' : ''));
      const label = it.price === null ? 'MAXED' : `BUY ${it.name.toUpperCase()} $${it.price}`;
      const b = btn(label, () => {
        const r = this.api.buy(it.id);
        this.shopMsg = r.ok ? {} : { [it.id]: r.reason ?? 'Cannot buy that right now.' };
        this.rerender();
      }, it.price === null ? 'maxed' : it.affordable ? 'primary' : 'dim');
      if (it.price === null) b.disabled = true;
      const msg = this.shopMsg[it.id];
      list.append(h('div', 'item', '', [h('div', 'item-top', '', [h('b', '', it.name), pips]), h('p', 'desc', it.desc), b, msg ? h('div', 'note warn', msg) : null]));
    }
    c.append(list, btn('START NEXT SHIFT', () => this.api.leaveShop(), 'primary sticky'));
    return c;
  }

  private fired(s: GameState): HTMLElement {
    const c = h('div', 'wide citation');
    c.append(h('div', 'eyebrow', 'Final report'), h('h2', 'badc', 'YOU ARE FIRED'));
    c.append(h('p', 'lead', `Nine demerits and the chief wants your badge. You lasted ${s.stats.shifts} shift${s.stats.shifts === 1 ? '' : 's'}.`));
    const rows: [string, string][] = [['Final score', String(s.score)], ['Cash', `$${s.cash}`], ['Tickets', String(s.stats.tickets)], ['Arrests', String(s.stats.arrests)], ['Crashes', String(s.stats.crashes)], ['Donuts', String(s.stats.donuts)]];
    for (const [k, v] of rows) c.append(h('div', 'kv', '', [h('span', '', k), h('b', '', v)]));
    if (s.report) {
      const r = s.report;
      const copy = btn('COPY REPORT', () => { void copyText(reportText(r, s)).then(ok => { copy.textContent = ok ? 'COPIED' : 'COPY FAILED'; setTimeout(() => { copy.textContent = 'COPY REPORT'; }, 1600); }); });
      c.append(copy);
    }
    c.append(btn('NEW CAREER', () => this.api.newCareer(), 'primary'));
    return c;
  }
}

function row2(parent: HTMLElement, a: Node, text: string): void {
  parent.append(h('div', 'interro-row', '', [a, h('p', 'lead', text)]));
}

export async function copyText(t: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(t); return true; } catch { /* fall through */ }
  try {
    const ta = document.createElement('textarea'); ta.value = t; ta.style.cssText = 'position:fixed;left:-999px;top:0';
    document.body.append(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); return ok;
  } catch { return false; }
}

/** Procedural mugshot placeholder, keyed by portrait index. */
export function mugshot(portrait: number): HTMLElement {
  const photo = artImage(`mugshot-${((portrait % 8) + 8) % 8}`);
  if (photo) { const im = new Image(); im.className = 'mug'; im.alt = ''; im.draggable = false; im.src = photo.src; return im; }
  const cv = document.createElement('canvas'); cv.className = 'mug';
  const dpr = Math.min(2, window.devicePixelRatio || 1), W = 120, H = 150;
  cv.width = W * dpr; cv.height = H * dpr;
  const c = cv.getContext('2d')!; c.scale(dpr, dpr);
  const k = ((portrait % 6) + 6) % 6;
  const walls = ['#cdd6d4', '#d6cdb9', '#c3cfdc', '#d9c9c4', '#c8d6c2', '#d4d0dd'];
  const skins = ['#e8b98f', '#c98f66', '#8d5a3b', '#f1cfa8', '#b57b52', '#d9a679'];
  const hairs = ['#2b2118', '#6b4a2b', '#151515', '#a8873f', '#8a8a8a', '#3b2a4a'];
  c.fillStyle = walls[k]; c.fillRect(0, 0, W, H);
  c.fillStyle = 'rgba(31,47,74,0.5)';   // height chart
  for (let y = 12; y < H; y += 14) c.fillRect(W - 22, y, 12, 2);
  c.fillStyle = k % 2 ? '#3f5a7a' : '#7a3f3f'; c.beginPath(); c.roundRect(14, 110, 92, 60, 22); c.fill();   // shoulders
  c.fillStyle = skins[k]; c.fillRect(50, 92, 20, 24);                                                   // neck
  c.beginPath(); c.ellipse(60, 66, 26 + (k % 3) * 2, 32, 0, 0, 7); c.fill();                            // head
  c.fillStyle = hairs[k];
  if (k === 2 || k === 4) { c.beginPath(); c.ellipse(60, 44, 26, 12, 0, Math.PI, 0); c.fill(); }          // cropped
  else if (k === 5) { c.beginPath(); c.ellipse(60, 66, 30, 36, 0, Math.PI * 0.92, Math.PI * 2.08); c.fill(); c.fillRect(30, 60, 8, 40); c.fillRect(82, 60, 8, 40); }
  else { c.beginPath(); c.ellipse(60, 48, 28, 18, 0, Math.PI, 0); c.fill(); c.fillRect(34, 44, 52, 8); }
  c.fillStyle = '#2a2420'; c.beginPath(); c.arc(50, 66, 2.6, 0, 7); c.arc(70, 66, 2.6, 0, 7); c.fill();
  c.fillRect(52, 84, 16, 2.4);
  if (k === 1 || k === 3) { c.fillStyle = hairs[k]; c.globalAlpha = 0.55; c.beginPath(); c.ellipse(60, 84, 16, 8, 0, 0, Math.PI); c.fill(); c.globalAlpha = 1; }
  c.fillStyle = '#10282c'; c.fillRect(0, H - 22, W, 22);   // placard
  c.fillStyle = '#f4efe2'; c.font = '700 13px "Barlow Condensed", sans-serif'; c.textAlign = 'center'; c.fillText(`No. ${4100 + portrait * 7}`, W / 2, H - 7);
  return cv;
}
