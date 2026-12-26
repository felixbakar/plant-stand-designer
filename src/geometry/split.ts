import type { PlatformParams, Seat } from '../core/types';
import { cornerSigns, notchRect, onPlate, type Rect } from '../library/plateShape';
import { subtract, union, type Solid } from './kernel/csg';
import { simplify } from './kernel/mesh';
import { box, prism } from './primitives';

/** Margin kept free around the edge of the print bed. */
export const BED_MARGIN = 4;
const TAB = { neck: 10, wide: 18, reach: 12 };

type Dir = 1 | -1;

/** Straight cut with dovetail tabs that point in the given direction. */
interface Cut {
  axis: 0 | 1;
  at: number;
  dir: Dir;
  /** Tab positions along the cut. */
  tabs: number[];
}

/** Rectangle that is divided by its own grid of cuts. */
interface Region {
  rect: Rect;
  cuts: [Cut[], Cut[]];
}

export interface SplitPlan {
  /** Separates the two arms of an L-shape before they are divided further. */
  arms: Cut | null;
  /** The back or only region first; the side arm second. */
  regions: Region[];
  /** Solid areas needed around the cuts and tabs. */
  seats: Seat[];
}

/** Moves a cut line away from joints without making a piece too large. */
function shiftClear(ideal: number, blocked: [number, number][], slack: number): number {
  const free = (v: number): boolean => blocked.every(([a, b]) => v < a - TAB.reach - 2 || v > b + TAB.reach + 2);
  for (let d = 0; d <= slack; d += 1) {
    if (free(ideal + d)) return ideal + d;
    if (free(ideal - d)) return ideal - d;
  }
  return ideal;
}

const axisRange = (r: Rect, axis: 0 | 1): [number, number] => (axis === 0 ? [r[0], r[1]] : [r[2], r[3]]);

/** Number of prints that a length needs, when all but one carry tabs. */
const pieces = (size: number, limit: number): number => {
  if (size <= limit) return 1;
  let n = 2;
  while ((size + (n - 1) * TAB.reach) / n > limit) n++;
  return n;
};

/**
 * Cut positions along one axis of a region. Pieces that carry tabs are a little
 * shorter, so that all prints end up equally large. `tail` is the length of
 * tabs that already stick out of the region on the side that `dir` points to.
 */
function cutLines(range: [number, number], limit: number, dir: Dir, tail: number, seats: Seat[], axis: 0 | 1): number[] {
  const size = range[1] - range[0] + tail;
  const n = pieces(size, limit);
  if (n === 1) return [];
  const extent = (size + (n - 1) * TAB.reach) / n;
  const step = extent - TAB.reach;
  // A groove runs the whole way, so there is no way around it.
  const blocked = seats.map((s): [number, number] => (axis === 0 ? [s[0], s[1]] : [s[2], s[3]])).filter(([a, b]) => b - a < 150);
  const start = dir > 0 ? range[0] : range[1];
  return Array.from({ length: n - 1 }, (_, i) => shiftClear(start + dir * step * (i + 1), blocked, Math.max(0, limit - extent) / 2)).sort((a, b) => a - b);
}

/** Spreads tabs along a cut, clear of joints, edges and crossing cuts. */
function placeTabs(p: PlatformParams, cut: Omit<Cut, 'tabs'>, along: [number, number], crossing: number[], seats: Seat[]): Cut {
  const { axis, at, dir } = cut;
  const stops = [along[0], ...crossing.filter((v) => v > along[0] + 1 && v < along[1] - 1), along[1]].sort((a, b) => a - b);
  const reach: [number, number] = dir > 0 ? [at - 2, at + TAB.reach] : [at - TAB.reach, at + 2];
  const tabs: number[] = [];
  for (let i = 0; i + 1 < stops.length; i++) {
    const len = stops[i + 1] - stops[i];
    if (len < TAB.wide + 14) continue;
    const count = Math.max(1, Math.round(len / 90));
    for (let k = 0; k < count; k++) {
      const v = stops[i] + (len * (k + 0.5)) / count;
      const clash = seats.some((s) => {
        const [a0, a1, b0, b1] = axis === 0 ? s : [s[2], s[3], s[0], s[1]];
        return reach[1] > a0 && reach[0] < a1 && v + TAB.wide / 2 > b0 && v - TAB.wide / 2 < b1;
      });
      const solid = [at - dir * 6, at + dir * TAB.reach].every((a) => (axis === 0 ? onPlate(p, a, v, TAB.wide / 2) : onPlate(p, v, a, TAB.wide / 2)));
      if (!clash && solid) tabs.push(v);
    }
  }
  return { ...cut, tabs };
}

/** Decides where a plate has to be divided to fit the print bed. */
export function planSplit(p: PlatformParams, seats: Seat[], bed: [number, number, number]): SplitPlan | null {
  const limits: [number, number] = [bed[0] - 2 * BED_MARGIN, bed[1] - 2 * BED_MARGIN];
  if ((p.width <= limits[0] && p.depth <= limits[1]) || (p.width <= limits[1] && p.depth <= limits[0])) return null;
  const hw = p.width / 2;
  const hd = p.depth / 2;
  const notch = notchRect(p);

  // An L-shape is first separated into two rectangles along the inner corner.
  // Dividing them one by one gives fewer pieces and never leaves thin strips.
  let rects: Rect[] = [[-hw, hw, -hd, hd]];
  let armsCut: Omit<Cut, 'tabs'> | null = null;
  if (notch) {
    const [sx, sy] = cornerSigns(p.notchCorner);
    const corner = sy < 0 ? notch[3] : notch[2];
    // The cut may move a little into the side arm when that saves a piece.
    const backDepth = Math.abs((sy < 0 ? hd : -hd) - corner);
    const sideLength = p.depth - backDepth;
    const room = Math.max(0, Math.min(20, limits[1] - backDepth));
    const count = (d: number): number => pieces(sideLength - d + TAB.reach, limits[1]);
    let shift = 0;
    while (shift < room && count(shift) > count(room)) shift += 0.5;
    const edge = corner + sy * shift;
    const side: [number, number] = sx > 0 ? [-hw, notch[0]] : [notch[1], hw];
    rects = [[-hw, hw, ...(sy < 0 ? [edge, hd] : [-hd, edge])] as Rect, [...side, ...(sy < 0 ? [-hd, edge] : [edge, hd])] as Rect];
    armsCut = { axis: 1, at: edge, dir: sy < 0 ? 1 : -1 };
  }

  const lines = rects.map((r, i) => {
    // The side arm carries the tabs that reach into the other arm.
    const tail = i === 1 ? TAB.reach : 0;
    const dirY: Dir = i === 1 ? armsCut!.dir : 1;
    // Measured from the open side, so that cuts keep away from the inner corner.
    const dirX: Dir = notch && cornerSigns(p.notchCorner)[0] > 0 ? -1 : 1;
    return {
      dirX,
      xs: cutLines(axisRange(r, 0), limits[0], dirX, 0, seats, 0),
      ys: cutLines(axisRange(r, 1), limits[1], dirY, tail, seats, 1),
      dirY,
    };
  });
  const regions = rects.map((rect, i): Region => {
    const { xs, ys, dirX, dirY } = lines[i];
    return {
      rect,
      cuts: [
        xs.map((at) => placeTabs(p, { axis: 0, at, dir: dirX }, axisRange(rect, 1), ys, seats)),
        ys.map((at) => placeTabs(p, { axis: 1, at, dir: dirY }, axisRange(rect, 0), xs, seats)),
      ],
    };
  });
  const arms = armsCut ? placeTabs(p, armsCut, axisRange(rects[1], 0), [...lines[0].xs, ...lines[1].xs], seats) : null;

  const m = 4;
  const around = (c: Cut, along: [number, number]): Seat[] => {
    const span = (a: [number, number], b: [number, number]): Seat => (c.axis === 0 ? [...a, ...b] : [...b, ...a]);
    const reach: [number, number] = c.dir > 0 ? [c.at - 9, c.at + TAB.reach + m] : [c.at - TAB.reach - m, c.at + 9];
    // A solid strip along every cut gives the glue joint some surface.
    return [span([c.at - 4, c.at + 4], along), ...c.tabs.map((t) => span(reach, [t - TAB.wide / 2 - m, t + TAB.wide / 2 + m]))];
  };
  return {
    arms,
    regions,
    seats: [
      ...(arms ? around(arms, axisRange(rects[1], 0)) : []),
      ...regions.flatMap((r) => [...r.cuts[0].flatMap((c) => around(c, axisRange(r.rect, 1))), ...r.cuts[1].flatMap((c) => around(c, axisRange(r.rect, 0)))]),
    ],
  };
}

/** The seams of a plate that is printed in pieces, in the plate's own space. */
export function seamLines(p: PlatformParams, seats: Seat[], bed: [number, number, number]): { axis: 0 | 1; at: number; along: [number, number] }[] {
  const plan = planSplit(p, seats, bed);
  if (!plan) return [];
  const side = plan.regions[1]?.rect;
  return [
    ...(plan.arms && side ? [{ axis: plan.arms.axis, at: plan.arms.at, along: axisRange(side, 0) }] : []),
    ...plan.regions.flatMap((r) => [...r.cuts[0].map((c) => ({ axis: c.axis, at: c.at, along: axisRange(r.rect, 1) })), ...r.cuts[1].map((c) => ({ axis: c.axis, at: c.at, along: axisRange(r.rect, 0) }))]),
  ];
}

function tabSolid(c: Cut, along: number, grow: number, z0: number, z1: number): Solid {
  const n = TAB.neck / 2 + grow;
  const w = TAB.wide / 2 + grow;
  const r = TAB.reach + grow;
  const outline = [[-1, along - n], [0, along - n], [r, along - w], [r, along + w], [0, along + n], [-1, along + n]].map(([x, y]): [number, number] => {
    const at = c.at + c.dir * x;
    return c.axis === 0 ? [at, y] : [y, at];
  });
  return prism(outline, z0, z1);
}

export interface Tile {
  label: string;
  solid: Solid;
}

/** Cuts a finished plate into tiles that interlock with dovetail tabs. */
export function tileSolid(solid: Solid, plan: SplitPlan, p: PlatformParams, clearance: number): Tile[] {
  const z0 = -5;
  const z1 = p.thickness + p.lip + p.rails + 5;
  const big = Math.max(p.width, p.depth) + 50;

  /** Returns the part with the tabs and the part that receives them. */
  const divide = (s: Solid, c: Cut): [Solid, Solid] => {
    const half = (from: number, to: number): Solid =>
      c.axis === 0 ? box(from, to, -big, big, z0, z1) : box(-big, big, from, to, z0, z1);
    let keepOut = c.dir > 0 ? half(c.at, big) : half(-big, c.at);
    let female = c.dir > 0 ? half(-big, c.at) : half(c.at, big);
    for (const t of c.tabs) {
      keepOut = subtract(keepOut, tabSolid(c, t, 0, z0 - 1, z1 + 1));
      female = union(female, tabSolid(c, t, clearance, z0 + 0.5, z1 - 0.5));
    }
    return [subtract(s, keepOut), subtract(s, female)];
  };
  /** Cuts pieces off one by one from the side that the tabs point away from. */
  const slice = (s: Solid, cuts: Cut[]): Solid[] => {
    const out: Solid[] = [];
    let rest = s;
    for (const c of cuts.length > 0 && cuts[0].dir < 0 ? cuts.slice().reverse() : cuts) {
      const [male, female] = divide(rest, c);
      out.push(male);
      rest = female;
    }
    return [...out, rest];
  };

  let parts = [solid];
  if (plan.arms) {
    const [side, back] = divide(solid, plan.arms);
    parts = [back, side];
  }
  return parts
    .flatMap((s, i) => slice(s, plan.regions[i].cuts[0]).flatMap((column) => slice(column, plan.regions[i].cuts[1])))
    .map((s, i) => ({ label: `del ${i + 1}`, solid: simplify(s) }));
}
