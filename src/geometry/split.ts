import type { PlatformParams, Seat } from '../core/types';
import { subtract, union, type Solid } from './kernel/csg';
import { cornerSigns, onPlate } from '../library/plateShape';
import { simplify } from './kernel/mesh';
import { box, prism } from './primitives';

/** Margin kept free around the edge of the print bed. */
export const BED_MARGIN = 4;
const TAB = { neck: 10, wide: 18, reach: 12 };

interface Tab {
  axis: 0 | 1;
  /** Position of the cut line. */
  at: number;
  /** Position along the cut line. */
  along: number;
  /** Which way the tab points across the line. */
  dir: 1 | -1;
}

export interface SplitPlan {
  xs: number[];
  ys: number[];
  /** Direction of the tabs across the x and y cuts. */
  dirs: [1 | -1, 1 | -1];
  tabs: Tab[];
  /** Solid areas needed around the dovetail tabs. */
  seats: Seat[];
}

/**
 * Smallest number of pieces that fit. Every piece but one also carries tabs, so
 * those are made a little shorter and all prints end up equally large.
 */
function pieces(size: number, limit: number): number {
  if (size <= limit) return 1;
  let n = 2;
  while (extent(size, n) > limit) n++;
  return n;
}

/** Printed length of each piece, tabs included. */
const extent = (size: number, n: number): number => (size + (n - 1) * TAB.reach) / n;

/** Moves a cut line away from joints without making a piece too large. */
function shiftClear(ideal: number, blocked: [number, number][], slack: number): number {
  const free = (v: number): boolean => blocked.every(([a, b]) => v < a - TAB.reach - 2 || v > b + TAB.reach + 2);
  for (let d = 0; d <= slack; d += 1) {
    if (free(ideal + d)) return ideal + d;
    if (free(ideal - d)) return ideal - d;
  }
  return ideal;
}

/** Decides where a plate has to be divided to fit the print bed. */
export function planSplit(p: PlatformParams, seats: Seat[], bed: [number, number, number]): SplitPlan | null {
  const limitA = bed[0] - 2 * BED_MARGIN;
  const limitB = bed[1] - 2 * BED_MARGIN;
  if ((p.width <= limitA && p.depth <= limitB) || (p.width <= limitB && p.depth <= limitA)) return null;
  const nx = pieces(p.width, limitA);
  const ny = pieces(p.depth, limitB);
  // On an L-shape the cuts stay on the far side of the inner corner. A cut just
  // short of it would leave a thin strip hanging from one piece.
  const open = p.shape === 'l' ? cornerSigns(p.notchCorner) : [-1, -1];
  const dirs: SplitPlan['dirs'] = [open[0] > 0 ? -1 : 1, open[1] > 0 ? -1 : 1];
  const lines = (size: number, n: number, limit: number, axis: 0 | 1): number[] => {
    const dir = dirs[axis];
    const blocked = seats.map((s): [number, number] => (axis === 0 ? [s[0], s[1]] : [s[2], s[3]]));
    const slack = Math.max(0, limit - extent(size, n)) / 2;
    const step = extent(size, n) - TAB.reach;
    // Measured from the side that the tabs point away from.
    return Array.from({ length: n - 1 }, (_, i) => shiftClear(dir * (-size / 2 + step * (i + 1)), blocked, slack)).sort((x, y) => x - y);
  };
  const xs = lines(p.width, nx, limitA, 0);
  const ys = lines(p.depth, ny, limitB, 1);
  const tabs: Tab[] = [];
  const place = (axis: 0 | 1, cuts: number[], across: number[], size: number): void => {
    const stops = [-size / 2, ...across, size / 2];
    for (const at of cuts) {
      for (let i = 0; i + 1 < stops.length; i++) {
        const len = stops[i + 1] - stops[i];
        const count = Math.max(1, Math.round(len / 90));
        const dir = dirs[axis];
        const reach: [number, number] = dir > 0 ? [at - 2, at + TAB.reach] : [at - TAB.reach, at + 2];
        for (let k = 0; k < count; k++) {
          const along = stops[i] + (len * (k + 0.5)) / count;
          const clash = seats.some((s) => {
            const [a0, a1, b0, b1] = axis === 0 ? s : [s[2], s[3], s[0], s[1]];
            return reach[1] > a0 && reach[0] < a1 && along + TAB.wide / 2 > b0 && along - TAB.wide / 2 < b1;
          });
          const here = axis === 0 ? [at - dir * 6, along] : [along, at - dir * 6];
          const there = axis === 0 ? [at + dir * TAB.reach, along] : [along, at + dir * TAB.reach];
          const solid = [here, there].every(([x, y]) => onPlate(p, x, y, TAB.wide / 2));
          if (!clash && solid) tabs.push({ axis, at, along, dir });
        }
      }
    }
  };
  place(0, xs, ys, p.depth);
  place(1, ys, xs, p.width);
  const m = 4;
  const tabSeats = tabs.map((t): Seat => {
    const a: [number, number] = t.dir > 0 ? [t.at - 9, t.at + TAB.reach + m] : [t.at - TAB.reach - m, t.at + 9];
    const b: [number, number] = [t.along - TAB.wide / 2 - m, t.along + TAB.wide / 2 + m];
    return t.axis === 0 ? [...a, ...b] : [...b, ...a];
  });
  // A solid strip along every cut gives the glue joint some surface.
  const strips: Seat[] = [
    ...xs.map((x): Seat => [x - 4, x + 4, -p.depth / 2, p.depth / 2]),
    ...ys.map((y): Seat => [-p.width / 2, p.width / 2, y - 4, y + 4]),
  ];
  return { xs, ys, dirs, tabs, seats: [...tabSeats, ...strips] };
}

function tabSolid(t: Tab, grow: number, z0: number, z1: number): Solid {
  const n = TAB.neck / 2 + grow;
  const w = TAB.wide / 2 + grow;
  const r = TAB.reach + grow;
  const outline: [number, number][] = [
    [-1, t.along - n], [0, t.along - n], [r, t.along - w],
    [r, t.along + w], [0, t.along + n], [-1, t.along + n],
  ].map(([x, y]): [number, number] => [t.at + t.dir * x, y]);
  const s = prism(outline, z0, z1);
  if (t.axis === 0) return s;
  // Cuts along Y use the same outline with the axes swapped.
  const swapped = outline.map(([x, y]): [number, number] => [y, x]);
  return prism(swapped, z0, z1);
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

  const cut = (tiles: { s: Solid; label: string }[], axis: 0 | 1, cuts: number[], names: string): { s: Solid; label: string }[] =>
    tiles.flatMap(({ s, label }) => {
      const out: { s: Solid; label: string }[] = [];
      let rest = s;
      const dir = plan.dirs[axis];
      // Pieces are cut off one by one from the side that the tabs point away from.
      const order = dir > 0 ? cuts : cuts.slice().reverse();
      const half = (from: number, to: number): Solid =>
        axis === 0 ? box(from, to, -big, big, z0, z1) : box(-big, big, from, to, z0, z1);
      const name = (i: number): string => names[dir > 0 ? i : cuts.length - i];
      order.forEach((at, i) => {
        const tabs = plan.tabs.filter((t) => t.axis === axis && t.at === at);
        let keepOut = dir > 0 ? half(at, big) : half(-big, at);
        let female = dir > 0 ? half(-big, at) : half(at, big);
        for (const t of tabs) {
          keepOut = subtract(keepOut, tabSolid(t, 0, z0 - 1, z1 + 1));
          female = union(female, tabSolid(t, clearance, z0 + 0.5, z1 - 0.5));
        }
        out.push({ s: subtract(rest, keepOut), label: label + name(i) });
        rest = subtract(rest, female);
      });
      out.push({ s: rest, label: label + name(cuts.length) });
      return out;
    });

  let tiles = [{ s: solid, label: '' }];
  tiles = cut(tiles, 0, plan.xs, 'ABCDEFGHIJ');
  tiles = cut(tiles, 1, plan.ys, '123456789');
  // The missing corner of an L-shape can leave a tile without material.
  return tiles.filter((t) => t.s.length > 0).map((t) => ({ label: `del ${t.label}`, solid: simplify(t.s) }));
}

