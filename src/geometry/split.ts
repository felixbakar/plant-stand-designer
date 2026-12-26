import type { PlatformParams, Seat } from '../core/types';
import { subtract, union, type Solid } from './kernel/csg';
import { onPlate } from '../library/plateShape';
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
}

export interface SplitPlan {
  xs: number[];
  ys: number[];
  tabs: Tab[];
  /** Solid areas needed around the dovetail tabs. */
  seats: Seat[];
}

/** Smallest number of equal pieces, leaving room for the dovetail tabs. */
function pieces(size: number, limit: number): number {
  if (size <= limit) return 1;
  let n = 2;
  while (size / n + TAB.reach > limit) n++;
  return n;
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

/** Decides where a plate has to be divided to fit the print bed. */
export function planSplit(p: PlatformParams, seats: Seat[], bed: [number, number, number]): SplitPlan | null {
  const limitA = bed[0] - 2 * BED_MARGIN;
  const limitB = bed[1] - 2 * BED_MARGIN;
  if ((p.width <= limitA && p.depth <= limitB) || (p.width <= limitB && p.depth <= limitA)) return null;
  const nx = pieces(p.width, limitA);
  const ny = pieces(p.depth, limitB);
  const lines = (size: number, n: number, limit: number, axis: 0 | 1): number[] => {
    const blocked = seats.map((s): [number, number] => (axis === 0 ? [s[0], s[1]] : [s[2], s[3]]));
    const slack = Math.max(0, limit - TAB.reach - size / n);
    return Array.from({ length: n - 1 }, (_, i) => shiftClear(-size / 2 + (size * (i + 1)) / n, blocked, slack));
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
        for (let k = 0; k < count; k++) {
          const along = stops[i] + (len * (k + 0.5)) / count;
          const clash = seats.some((s) => {
            const [a0, a1, b0, b1] = axis === 0 ? s : [s[2], s[3], s[0], s[1]];
            return at + TAB.reach > a0 && at - 2 < a1 && along + TAB.wide / 2 > b0 && along - TAB.wide / 2 < b1;
          });
          const here = axis === 0 ? [at - 6, along] : [along, at - 6];
          const there = axis === 0 ? [at + TAB.reach, along] : [along, at + TAB.reach];
          const solid = [here, there].every(([x, y]) => onPlate(p, x, y, TAB.wide / 2));
          if (!clash && solid) tabs.push({ axis, at, along });
        }
      }
    }
  };
  place(0, xs, ys, p.depth);
  place(1, ys, xs, p.width);
  const m = 4;
  const tabSeats = tabs.map((t): Seat => {
    const a: [number, number] = [t.at - 9, t.at + TAB.reach + m];
    const b: [number, number] = [t.along - TAB.wide / 2 - m, t.along + TAB.wide / 2 + m];
    return t.axis === 0 ? [...a, ...b] : [...b, ...a];
  });
  // A solid strip along every cut gives the glue joint some surface.
  const strips: Seat[] = [
    ...xs.map((x): Seat => [x - 4, x + 4, -p.depth / 2, p.depth / 2]),
    ...ys.map((y): Seat => [-p.width / 2, p.width / 2, y - 4, y + 4]),
  ];
  return { xs, ys, tabs, seats: [...tabSeats, ...strips] };
}

function tabSolid(t: Tab, grow: number, z0: number, z1: number): Solid {
  const n = TAB.neck / 2 + grow;
  const w = TAB.wide / 2 + grow;
  const r = TAB.reach + grow;
  const outline: [number, number][] = [
    [t.at - 1, t.along - n], [t.at, t.along - n], [t.at + r, t.along - w],
    [t.at + r, t.along + w], [t.at, t.along + n], [t.at - 1, t.along + n],
  ];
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
      cuts.forEach((at, i) => {
        const tabs = plan.tabs.filter((t) => t.axis === axis && t.at === at);
        const half = (from: number, to: number): Solid =>
          axis === 0 ? box(from, to, -big, big, z0, z1) : box(-big, big, from, to, z0, z1);
        let keepOut = half(at, big);
        let female = half(-big, at);
        for (const t of tabs) {
          keepOut = subtract(keepOut, tabSolid(t, 0, z0 - 1, z1 + 1));
          female = union(female, tabSolid(t, clearance, z0 + 0.5, z1 - 0.5));
        }
        out.push({ s: subtract(rest, keepOut), label: label + names[i] });
        rest = subtract(rest, female);
      });
      out.push({ s: rest, label: label + names[cuts.length] });
      return out;
    });

  let tiles = [{ s: solid, label: '' }];
  tiles = cut(tiles, 0, plan.xs, 'ABCDEFGHIJ');
  tiles = cut(tiles, 1, plan.ys, '123456789');
  // The missing corner of an L-shape can leave a tile without material.
  return tiles.filter((t) => t.s.length > 0).map((t) => ({ label: `del ${t.label}`, solid: simplify(t.s) }));
}

