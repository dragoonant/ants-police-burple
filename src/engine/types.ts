// ROOKIE BEAT engine contract. Frozen once tests exist: fields may be ADDED (with a comment) but nothing the
// client reads may be removed or renamed. Everything here is plain JSON: no classes, Maps, Sets, functions
// or undefined (use null). docs/spec/10-rules.md ARCH-1..ARCH-9.

export const TICK = 1 / 60;

export interface Input {
  steer: number;      // -1 (left) .. 1 (right)
  throttle: number;   // 0..1
  brake: number;      // 0..1
  siren: boolean;     // held
  fire: boolean;      // held; the engine applies its own fire interval
}

export const NO_INPUT: Input = { steer: 0, throttle: 0, brake: 0, siren: false, fire: false };

export type Phase = 'briefing' | 'shift' | 'interrogation' | 'shiftEnd' | 'shop' | 'fired';

export type OffenderKind = 'litterbug' | 'speeder' | 'hitchhiker' | 'drunk' | 'honker' | 'wanted';
export type OffenderStatus = 'loose' | 'stopping' | 'stopped' | 'ticketed' | 'fled' | 'disabled' | 'arrested';
export type UpgradeId = 'engine' | 'brakes' | 'siren' | 'tires' | 'armor' | 'radar' | 'gun';
export type DemeritReason = 'civilianCar' | 'pedestrian' | 'missedQuota' | 'outOfFuel' | 'excessiveForce' | 'shotCivilian';
export type Surface = 'road' | 'sidewalk' | 'grass' | 'lot' | 'building' | 'water' | 'zone';
export type LotKind = 'house' | 'store' | 'office' | 'park' | 'pool' | 'parking';
export type ZoneKind = 'gas' | 'donut' | 'precinct';
export type PropKind = 'palm' | 'tree' | 'bush' | 'hydrant' | 'lamp' | 'sign' | 'cactus';
export type Direction = 0 | 1 | 2 | 3; // 0 north (-y), 1 east (+x), 2 south (+y), 3 west (-x)

export interface Rect { x: number; y: number; w: number; h: number }

export interface Lot extends Rect {
  kind: LotKind;
  roof: number;        // palette index 0..n chosen by the engine; the client maps it to a colour or tile
  height: number;      // 1..3 storeys, for shadow length
}

export interface Block extends Rect {
  bx: number; by: number;
  lots: Lot[];
}

export interface Zone extends Rect {
  id: string;
  kind: ZoneKind;
  facing: Direction;   // which road the entrance opens onto
}

export interface Prop {
  kind: PropKind;
  x: number; y: number;
  r: number;           // collision radius (0 = decorative only)
  solid: boolean;
  broken: boolean;
}

export interface City {
  blocksX: number; blocksY: number;
  blockSize: number; roadWidth: number; sidewalk: number; laneOffset: number;
  width: number; height: number;      // world size in metres; roads ring the outside
  blocks: Block[];
  zones: Zone[];                      // gas stations, donut shops, the precinct
  props: Prop[];
}

export interface Car {
  x: number; y: number;
  heading: number;     // radians, 0 = east (+x), pi/2 = south (+y) (screen-space y down)
  speed: number;       // m/s along heading; negative = reversing
  length: number; width: number;
}

export interface Player extends Car {
  fuel: number;        // 0..fuelMax
  damage: number;      // cosmetic 0..1
  siren: boolean;
  sirenTime: number;   // seconds the siren has been on, for the light pattern
  crashCooldown: number;
  fireCooldown: number;
  refuelling: boolean;
  donutsThisShift: number;
}

export interface Civilian extends Car {
  id: number;
  dir: Direction;
  colour: number;      // 0..n
  kind: 'car' | 'van' | 'pickup';
  stopped: number;     // seconds stopped (waiting at a blocked lane)
  plan: number;        // added: committed turn at the next intersection: -2 undecided, -1 left, 0 straight, 1 right (TRF-1)
  hold: number;        // added: seconds a hit civilian stays stopped (TRF-2)
  hit: boolean;        // already cost a demerit this collision
}

export interface Pedestrian {
  id: number;
  x: number; y: number;
  dir: Direction;
  speed: number;
  state: 'walk' | 'cross' | 'stand';
  colour: number;
  hit: boolean;
}

export interface Offender extends Car {
  id: number;
  kind: OffenderKind;
  status: OffenderStatus;
  dir: Direction;
  onFoot: boolean;     // hitchhikers stand on the sidewalk
  pullover: number;    // 0..1, how far the siren has talked them down
  timer: number;       // kind-specific: next litter, next honk, weave phase
  colour: number;
  hitsLeft: number;    // wanted only: rams or shots left before disabled
  ramCooldown: number;
  fleeing: boolean;
  plan: number;        // added: committed turn at the next intersection: -2 undecided, -1 left, 0 straight, 1 right
  fleeRolled: boolean; // added: the OFF-5 flee roll has been made once for this speeder
}

export interface Bullet { id: number; x: number; y: number; vx: number; vy: number; life: number }
export interface Litter { id: number; x: number; y: number; life: number }

export interface Wanted {
  id: number;          // offender id
  name: string;        // original, generated from word lists
  crime: string;
  portrait: number;    // mugshot index 0..n (client art)
  bounty: number;
  bountyCash: number;
}

export interface Interrogation {
  wanted: Wanted;
  meter: number;       // 0..meterGoal
  timeLeft: number;
  chief: 'away' | 'warn' | 'watching';
  chiefTimer: number;
  forceDemerits: number;
  result: null | 'confessed' | 'lawyer';
}

export interface ShiftReport {
  day: number;
  quota: { kind: OffenderKind; need: number; done: number };
  quotaMet: boolean;
  tickets: number;
  arrests: number;
  bonusTickets: number;
  demeritsGained: DemeritReason[];
  demeritsCleared: number;   // commendation: demerits wiped for meeting the quota (DAY-3)
  timeLeft: number;
  scoreGained: number;
  cashGained: number;
  reason: 'time' | 'fuel' | 'fired';
}

export interface Stats {
  tickets: number; arrests: number; crashes: number; donuts: number; shifts: number; distance: number;
}

export interface GameState {
  version: 1;
  seed: number;
  rng: [number, number, number, number];   // sfc32 state
  nextId: number;
  day: number;
  phase: Phase;
  shiftTime: number;      // seconds elapsed this shift
  clock: number;          // seconds left this shift
  score: number;
  cash: number;
  demerits: number;
  quota: { kind: OffenderKind; need: number; done: number };
  upgrades: Record<UpgradeId, number>;
  city: City;
  player: Player;
  civilians: Civilian[];
  pedestrians: Pedestrian[];
  offenders: Offender[];
  bullets: Bullet[];
  litter: Litter[];
  wanted: Wanted | null;              // the APB of the current shift, if any
  wantedTimer: number;                // seconds until the APB is called, -1 when none this shift
  interrogation: Interrogation | null;
  report: ShiftReport | null;         // set at shiftEnd, cleared on the next startShift
  shiftScoreStart: number;
  shiftCashStart: number;
  shiftDemeritLog: DemeritReason[];
  stats: Stats;
  shiftStats: { tickets: number; arrests: number; bonusTickets: number };   // added: per-shift counters for the ShiftReport
}

export type GameEvent =
  | { t: 'ticket'; id: number; kind: OffenderKind; x: number; y: number; score: number; cash: number; quota: boolean }
  | { t: 'pulloverStart'; id: number }
  | { t: 'pulloverDone'; id: number }
  | { t: 'fled'; id: number; kind: OffenderKind }
  | { t: 'crash'; x: number; y: number; what: 'building' | 'prop' | 'civilian' | 'pedestrian' | 'offender' | 'edge'; speed: number }
  | { t: 'demerit'; reason: DemeritReason; total: number }
  | { t: 'refuelStart' } | { t: 'refuelStop' } | { t: 'fuelLow' } | { t: 'fuelEmpty' }
  | { t: 'donut'; score: number; timeBonus: number }
  | { t: 'quotaMet' }
  | { t: 'litter'; x: number; y: number }
  | { t: 'honk'; x: number; y: number }
  | { t: 'shot'; x: number; y: number; heading: number }
  | { t: 'apb'; wanted: Wanted }
  | { t: 'wantedHit'; id: number; hitsLeft: number; by: 'ram' | 'shot' }
  | { t: 'wantedDisabled'; id: number }
  | { t: 'arrest'; id: number; wanted: Wanted }
  | { t: 'interrogationTap'; meter: number }
  | { t: 'chief'; state: 'warn' | 'watching' | 'away' }
  | { t: 'interrogationEnd'; result: 'confessed' | 'lawyer'; score: number; cash: number }
  | { t: 'shiftStart'; day: number; quota: { kind: OffenderKind; need: number } }
  | { t: 'commendation'; cleared: number; total: number }
  | { t: 'shiftEnd'; report: ShiftReport }
  | { t: 'fired'; demerits: number }
  | { t: 'purchase'; id: UpgradeId; level: number; price: number }
  | { t: 'dispatch'; text: string };   // a radio line for the ticker, in our own words

export interface HudView {
  day: number;
  clock: number;              // seconds left
  clockText: string;          // m:ss
  quota: { kind: OffenderKind; need: number; done: number; label: string };
  demerits: number; demeritsMax: number;
  score: number; cash: number;
  fuel01: number; fuelLow: boolean;
  speedKmh: number;
  siren: boolean;
  hasGun: boolean; radar: boolean;
  wanted: Wanted | null;
  wantedHitsLeft: number | null;
  phase: Phase;
}

export interface MinimapView {
  width: number; height: number;    // world size
  player: { x: number; y: number; heading: number };
  zones: { kind: ZoneKind; x: number; y: number }[];
  offenders: { kind: OffenderKind; x: number; y: number; quota: boolean }[];   // empty without radar, except the wanted car once called
}

export interface ShopItem {
  id: UpgradeId; name: string; level: number; max: number;
  price: number | null;   // null when maxed
  affordable: boolean;
  desc: string;
}

export interface SaveSummary { day: number; score: number; cash: number; demerits: number; savedAt: string }
export interface SaveEnvelope { v: 1; game: 'rookie-beat'; savedAt: string; summary: SaveSummary; state: GameState }
export type LoadResult = { ok: true; state: GameState } | { ok: false; reason: string };
