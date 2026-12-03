// City generation (CITY-1..7) and the road-network helpers shared by traffic, offenders and the bot.
// Geometry: road index i runs along x = i*pitch + roadWidth/2 (vertical roads) and likewise for y.
// Block (bx,by) has x = roadWidth + bx*pitch. The sidewalk is the outer `sidewalk` metres of each block.
import tuning from '../data/tuning.json';
import type { Block, City, Direction, Lot, LotKind, Prop, PropKind, Rect, Surface, Zone, ZoneKind } from './types';
import { type HasRng, int, range, seedRng, weighted } from './rng';

const E = tuning.engine;

/** Unit vectors per Direction: 0 north (-y), 1 east (+x), 2 south (+y), 3 west (-x). */
export const DIR_VEC: ReadonlyArray<readonly [number, number]> = [[0, -1], [1, 0], [0, 1], [-1, 0]];
/** Which side of the road centre line the lane sits for each direction (right-hand traffic). */
export const LANE_SIDE: readonly number[] = [1, 1, -1, -1];
export function dirHeading(d: Direction): number { return [-Math.PI / 2, 0, Math.PI / 2, Math.PI][d]; }
export function isHorizontal(d: Direction): boolean { return d === 1 || d === 3; }
export function leftOf(d: Direction): Direction { return ((d + 3) % 4) as Direction; }
export function rightOf(d: Direction): Direction { return ((d + 1) % 4) as Direction; }

export function pitch(c: City): number { return c.blockSize + c.roadWidth; }
/** Centre line coordinate of road index i (x for vertical roads, y for horizontal roads). */
export function roadCentre(c: City, i: number): number { return i * pitch(c) + c.roadWidth / 2; }
/** Index of the road whose centre line is nearest to coordinate v; `count` is blocksX or blocksY. */
export function nearestRoadIndex(c: City, v: number, count: number): number {
  const i = Math.round((v - c.roadWidth / 2) / pitch(c));
  return i < 0 ? 0 : i > count ? count : i;
}
/** Lane centre coordinate (perpendicular to travel) for direction d on road index i. */
export function laneCoord(c: City, d: Direction, i: number): number {
  return roadCentre(c, i) + LANE_SIDE[d] * c.laneOffset;
}

export interface IntersectionRef { i: number; j: number; cx: number; cy: number; fd: number }

/**
 * The first intersection ahead of (x,y) travelling in direction d whose forward distance exceeds `minLead`
 * (default 4 m, so the intersection a vehicle just turned in is not "next"). Null past the last road.
 */
export function nextIntersection(c: City, x: number, y: number, d: Direction, minLead: number = E.turnMinLead): IntersectionRef | null {
  const p = pitch(c);
  const half = c.roadWidth / 2;
  if (isHorizontal(d)) {
    const j = nearestRoadIndex(c, y, c.blocksY);
    let i = d === 1 ? Math.ceil((x + minLead - half) / p) : Math.floor((x - minLead - half) / p);
    const f = DIR_VEC[d][0];
    for (let k = 0; k < 2; k++) {
      const fd = (roadCentre(c, i) - x) * f;
      if (fd > minLead) break;
      i += f;
    }
    if (i < 0 || i > c.blocksX) return null;
    const cx = roadCentre(c, i);
    return { i, j, cx, cy: roadCentre(c, j), fd: (cx - x) * f };
  }
  const i = nearestRoadIndex(c, x, c.blocksX);
  let j = d === 2 ? Math.ceil((y + minLead - half) / p) : Math.floor((y - minLead - half) / p);
  const f = DIR_VEC[d][1];
  for (let k = 0; k < 2; k++) {
    const fd = (roadCentre(c, j) - y) * f;
    if (fd > minLead) break;
    j += f;
  }
  if (j < 0 || j > c.blocksY) return null;
  const cy = roadCentre(c, j);
  return { i, j, cx: roadCentre(c, i), cy, fd: (cy - y) * f };
}

/** True when an intersection exists one step from (i,j) in direction d. */
export function hasNeighbour(c: City, i: number, j: number, d: Direction): boolean {
  const ni = i + DIR_VEC[d][0], nj = j + DIR_VEC[d][1];
  return ni >= 0 && ni <= c.blocksX && nj >= 0 && nj <= c.blocksY;
}
/** Allowed turn plans (-1 left, 0 straight, 1 right) at intersection (i,j) when arriving in direction d; never a U-turn. */
export function turnOptions(c: City, i: number, j: number, d: Direction): number[] {
  const out: number[] = [];
  if (hasNeighbour(c, i, j, leftOf(d))) out.push(-1);
  if (hasNeighbour(c, i, j, d)) out.push(0);
  if (hasNeighbour(c, i, j, rightOf(d))) out.push(1);
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// Lookup

export function blockAt(c: City, x: number, y: number): Block | null {
  const p = pitch(c);
  const lx = x - c.roadWidth, ly = y - c.roadWidth;
  if (lx < 0 || ly < 0) return null;
  const bx = Math.floor(lx / p), by = Math.floor(ly / p);
  if (bx >= c.blocksX || by >= c.blocksY) return null;
  if (lx - bx * p > c.blockSize || ly - by * p > c.blockSize) return null;
  return c.blocks[by * c.blocksX + bx];
}

export function inRect(r: Rect, x: number, y: number): boolean {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

export function zoneAt(c: City, x: number, y: number): Zone | null {
  const b = blockAt(c, x, y);
  if (!b) return null;
  for (const z of c.zones) if (inRect(z, x, y)) return z;
  return null;
}

export function isSolidKind(k: LotKind): boolean { return k === 'house' || k === 'store' || k === 'office'; }

/** The single door for "what is under this point" (CITY-6). */
export function surfaceAt(c: City, x: number, y: number): Surface {
  if (!(x >= 0 && y >= 0 && x <= c.width && y <= c.height)) return 'building';
  const b = blockAt(c, x, y);
  if (!b) return 'road';
  for (const z of c.zones) if (inRect(z, x, y)) return 'zone';
  for (const l of b.lots) {
    if (inRect(l, x, y)) {
      switch (l.kind) {
        case 'park': return 'grass';
        case 'pool': return 'water';
        case 'parking': return 'lot';
        default: return 'building';
      }
    }
  }
  return 'sidewalk';
}

// ---------------------------------------------------------------------------------------------------------
// Generation

function splitLots(h: HasRng, inner: Rect, n: number): Rect[] {
  const cells: Rect[] = [{ ...inner }];
  while (cells.length < n) {
    let bi = 0;
    for (let k = 1; k < cells.length; k++) if (cells[k].w * cells[k].h > cells[bi].w * cells[bi].h) bi = k;
    const r = cells[bi];
    const alongX = r.w >= r.h;
    const side = alongX ? r.w : r.h;
    if (side < 2 * E.lotMinSide) break;
    const t = range(h, E.lotSplitMin, E.lotSplitMax);
    const cut = Math.min(side - E.lotMinSide, Math.max(E.lotMinSide, side * t));
    if (alongX) {
      cells[bi] = { x: r.x, y: r.y, w: cut, h: r.h };
      cells.push({ x: r.x + cut, y: r.y, w: r.w - cut, h: r.h });
    } else {
      cells[bi] = { x: r.x, y: r.y, w: r.w, h: cut };
      cells.push({ x: r.x, y: r.y + cut, w: r.w, h: r.h - cut });
    }
  }
  return cells;
}

const LOT_KINDS: LotKind[] = ['house', 'store', 'office', 'park', 'pool', 'parking'];
const LOT_WEIGHTS = [40, 25, 15, 12, 5, 3];

const PROP_KINDS: PropKind[] = ['palm', 'tree', 'bush', 'hydrant', 'sign', 'cactus'];
const PROP_WEIGHTS = [30, 20, 20, 10, 10, 10];
const PROP_RADIUS: Record<PropKind, number> = { palm: 0.5, tree: 0.9, bush: 0.6, hydrant: 0.35, lamp: 0.3, sign: 0.3, cactus: 0.5 };

function makeProp(kind: PropKind, x: number, y: number): Prop {
  return { kind, x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, r: kind === 'bush' ? 0 : PROP_RADIUS[kind], solid: kind !== 'bush', broken: false };
}

function pickZoneBlocks(h: HasRng, c: { blocksX: number; blocksY: number }, count: number): Array<[number, number]> {
  let gap = E.zoneMinBlockGap;
  for (;;) {
    const chosen: Array<[number, number]> = [];
    for (let attempt = 0; attempt < 400 && chosen.length < count; attempt++) {
      const bx = int(h, c.blocksX), by = int(h, c.blocksY);
      if (chosen.every(([x, y]) => Math.max(Math.abs(x - bx), Math.abs(y - by)) >= gap)) chosen.push([bx, by]);
    }
    if (chosen.length === count || gap <= 1) return chosen;
    gap -= 1;
  }
}

export function generateCity(seed: number): City {
  const h: HasRng = { rng: seedRng(seed) };
  const t = tuning.city;
  const p = t.blockSize + t.roadWidth;
  const width = t.blocksX * t.blockSize + (t.blocksX + 1) * t.roadWidth;
  const height = t.blocksY * t.blockSize + (t.blocksY + 1) * t.roadWidth;
  const city: City = {
    blocksX: t.blocksX, blocksY: t.blocksY, blockSize: t.blockSize, roadWidth: t.roadWidth, sidewalk: t.sidewalk,
    laneOffset: t.laneOffset, width, height, blocks: [], zones: [], props: [],
  };
  for (let by = 0; by < t.blocksY; by++) {
    for (let bx = 0; bx < t.blocksX; bx++) {
      const blk: Block = { x: t.roadWidth + bx * p, y: t.roadWidth + by * p, w: t.blockSize, h: t.blockSize, bx, by, lots: [] };
      const inner: Rect = { x: blk.x + t.sidewalk, y: blk.y + t.sidewalk, w: t.blockSize - 2 * t.sidewalk, h: t.blockSize - 2 * t.sidewalk };
      const n = 2 + int(h, 5);
      for (const r of splitLots(h, inner, n)) {
        const kind = LOT_KINDS[weighted(h, LOT_WEIGHTS)];
        blk.lots.push({ ...r, kind, roof: int(h, 6), height: 1 + int(h, 3) });
      }
      city.blocks.push(blk);
    }
  }

  // Zones: gas stations, donut shops, one precinct, in blocks kept apart from each other (CITY-4).
  const kinds: ZoneKind[] = ['precinct'];
  for (let i = 0; i < t.gasStations; i++) kinds.push('gas');
  for (let i = 0; i < t.donutShops; i++) kinds.push('donut');
  const spots = pickZoneBlocks(h, t, kinds.length);
  const counters: Record<string, number> = { gas: 0, donut: 0, precinct: 0 };
  spots.forEach(([bx, by], k) => {
    const blk = city.blocks[by * t.blocksX + bx];
    const kind = kinds[k];
    const inner: Rect = { x: blk.x + t.sidewalk, y: blk.y + t.sidewalk, w: blk.w - 2 * t.sidewalk, h: blk.h - 2 * t.sidewalk };
    blk.lots = [{ ...inner, kind: 'parking', roof: 0, height: 1 }];
    const facing = int(h, 4) as Direction;
    const horizontalEdge = facing === 0 || facing === 2;
    const zw = horizontalEdge ? E.zoneLong : E.zoneShort;
    const zh = horizontalEdge ? E.zoneShort : E.zoneLong;
    let zx = inner.x + range(h, 3, inner.w - zw - 3);
    let zy = inner.y + range(h, 3, inner.h - zh - 3);
    if (facing === 0) zy = inner.y;
    else if (facing === 2) zy = inner.y + inner.h - zh;
    else if (facing === 1) zx = inner.x + inner.w - zw;
    else zx = inner.x;
    const id = kind === 'precinct' ? 'precinct' : `${kind}-${counters[kind]++}`;
    city.zones.push({ id, kind, facing, x: zx, y: zy, w: zw, h: zh });
  });

  // Props: lamps at block corners, spaced props along sidewalk edges, trees in parks.
  const nearZone = (x: number, y: number): boolean =>
    city.zones.some((z) => x > z.x - 2 && x < z.x + z.w + 2 && y > z.y - 2 && y < z.y + z.h + 2);
  const inset = E.propEdgeInset;
  for (const blk of city.blocks) {
    const x0 = blk.x + inset, x1 = blk.x + blk.w - inset, y0 = blk.y + inset, y1 = blk.y + blk.h - inset;
    for (const [px, py] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) city.props.push(makeProp('lamp', px, py));
    const edge = (ax: number, ay: number, dx: number, dy: number): void => {
      let s = E.propCornerClear + range(h, 0, E.propSpacingMin);
      const len = blk.w;
      while (s < len - E.propCornerClear) {
        const px = ax + dx * s, py = ay + dy * s;
        if (!nearZone(px, py)) city.props.push(makeProp(PROP_KINDS[weighted(h, PROP_WEIGHTS)], px, py));
        s += range(h, E.propSpacingMin, E.propSpacingMax);
      }
    };
    edge(blk.x, y0, 1, 0);
    edge(blk.x, y1, 1, 0);
    edge(x0, blk.y, 0, 1);
    edge(x1, blk.y, 0, 1);
    for (const l of blk.lots) {
      if (l.kind !== 'park') continue;
      const count = E.parkPropsMin + int(h, E.parkPropsMax - E.parkPropsMin + 1);
      for (let k = 0; k < count; k++) {
        const kind: PropKind = (['tree', 'palm', 'bush'] as const)[int(h, 3)];
        city.props.push(makeProp(kind, l.x + range(h, 2, l.w - 2), l.y + range(h, 2, l.h - 2)));
      }
    }
  }
  return city;
}

/** Where the cruiser starts a shift: on the lane in front of the precinct, heading along that road (DAY-1). */
export function precinctStart(c: City): { x: number; y: number; heading: number; dir: Direction } {
  const z = c.zones.find((q) => q.kind === 'precinct') ?? c.zones[0];
  const cx = z.x + z.w / 2, cy = z.y + z.h / 2;
  const lo = c.laneOffset;
  switch (z.facing) {
    case 0: { const j = nearestRoadIndex(c, z.y, c.blocksY); return { x: cx, y: roadCentre(c, j) + lo, heading: 0, dir: 1 }; }
    case 2: { const j = nearestRoadIndex(c, z.y + z.h, c.blocksY); return { x: cx, y: roadCentre(c, j) - lo, heading: Math.PI, dir: 3 }; }
    case 1: { const i = nearestRoadIndex(c, z.x + z.w, c.blocksX); return { x: roadCentre(c, i) - lo, y: cy, heading: Math.PI / 2, dir: 2 }; }
    default: { const i = nearestRoadIndex(c, z.x, c.blocksX); return { x: roadCentre(c, i) + lo, y: cy, heading: -Math.PI / 2, dir: 0 }; }
  }
}

export function lotsNear(c: City, x: number, y: number): Lot[] {
  const b = blockAt(c, x, y);
  return b ? b.lots : [];
}
