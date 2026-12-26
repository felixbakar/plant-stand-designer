import { IDENTITY, rotationX, translation, type Vec3 } from '../../core/math';
import type { PlatformParams, Seat } from '../../core/types';
import { intersect, subtract, transformSolid, union, type Solid } from '../kernel/csg';
import { simplify } from '../kernel/mesh';
import { polygon } from '../kernel/polygon';
import type { Point2 } from '../kernel/triangulate';
import { box, cylinder, prism } from '../primitives';
import { applyFeatures } from '../shapes';
import { planSplit, tileSolid, type SplitPlan } from '../split';
import type { PartBody, PartRequest } from './types';

type Request = Extract<PartRequest, { kind: 'platform' }>;

const uniqueSorted = (v: number[]): number[] => {
  const s = v.slice().sort((a, b) => a - b);
  return s.filter((x, i) => i === 0 || x - s[i - 1] > 1e-3);
};

const frameWidth = (p: PlatformParams): number => Math.max(4, p.ribWidth * 1.5);

/** Centre lines of the ribs along one axis. */
function ribLines(size: number, p: PlatformParams): number[] {
  const inner = size - 2 * frameWidth(p);
  const bays = Math.max(1, Math.round(inner / p.ribSpacing));
  return Array.from({ length: bays - 1 }, (_, i) => -inner / 2 + (inner * (i + 1)) / bays);
}

/**
 * Builds the plate from a grid of cells: a closed deck, a rim, ribs and solid
 * seats around every joint. Working on a grid avoids hundreds of booleans.
 */
function buildBody(p: PlatformParams, seats: Seat[]): Solid {
  const hw = p.width / 2;
  const hd = p.depth / 2;
  const fw = frameWidth(p);
  const rx = p.ribbed ? ribLines(p.width, p) : [];
  const ry = p.ribbed ? ribLines(p.depth, p) : [];
  const h = p.ribWidth / 2;
  const lipW = Math.max(2.4, p.ribWidth);
  const clip = (s: Seat): Seat => [Math.max(-hw, s[0]), Math.min(hw, s[1]), Math.max(-hd, s[2]), Math.min(hd, s[3])];
  const blocks = p.ribbed ? seats.map(clip).filter((s) => s[1] - s[0] > 0.1 && s[3] - s[2] > 0.1) : [];
  const lip = p.lip > 0 ? [lipW] : [];
  const xs = uniqueSorted([
    -hw, hw, ...(p.ribbed ? [-hw + fw, hw - fw] : []),
    ...rx.flatMap((x) => [x - h, x + h]), ...blocks.flatMap((s) => [s[0], s[1]]), ...lip.flatMap((l) => [-hw + l, hw - l]),
  ]);
  const ys = uniqueSorted([
    -hd, hd, ...(p.ribbed ? [-hd + fw, hd - fw] : []),
    ...ry.flatMap((y) => [y - h, y + h]), ...blocks.flatMap((s) => [s[2], s[3]]), ...lip.flatMap((l) => [-hd + l, hd - l]),
  ]);
  const under = p.ribbed ? p.thickness - p.deck : 0;
  const zs = [...(under > 0.2 ? [0, under] : [0]), p.thickness, ...(p.lip > 0 ? [p.thickness + p.lip] : [])];
  const nx = xs.length - 1;
  const ny = ys.length - 1;
  const nz = zs.length - 1;
  const deckLayer = under > 0.2 ? 1 : 0;

  const filled = (i: number, j: number, k: number): boolean => {
    if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) return false;
    if (k === deckLayer) return true;
    const x = (xs[i] + xs[i + 1]) / 2;
    const y = (ys[j] + ys[j + 1]) / 2;
    if (k > deckLayer) return Math.abs(x) > hw - lipW || Math.abs(y) > hd - lipW;
    return (
      Math.abs(x) > hw - fw || Math.abs(y) > hd - fw ||
      rx.some((r) => Math.abs(x - r) < h) || ry.some((r) => Math.abs(y - r) < h) ||
      blocks.some((s) => x > s[0] && x < s[1] && y > s[2] && y < s[3])
    );
  };

  const out: Solid = [];
  const quad = (...v: Vec3[]): void => void out.push(polygon(v));
  for (let k = 0; k < nz; k++) {
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < ny; j++) {
        if (!filled(i, j, k)) continue;
        const [x0, x1, y0, y1, z0, z1] = [xs[i], xs[i + 1], ys[j], ys[j + 1], zs[k], zs[k + 1]];
        if (!filled(i + 1, j, k)) quad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]);
        if (!filled(i - 1, j, k)) quad([x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1]);
        if (!filled(i, j + 1, k)) quad([x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1]);
        if (!filled(i, j - 1, k)) quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
        if (!filled(i, j, k + 1)) quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
        if (!filled(i, j, k - 1)) quad([x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [x0, y0, z0]);
      }
    }
  }
  return simplify(out);
}

/** Rectangle with rounded corners, counter-clockwise. */
export function roundedRect(w: number, d: number, r: number): Point2[] {
  const n = Math.max(3, Math.min(10, Math.ceil(r / 1.5)));
  const pts: Point2[] = [];
  const corners: [number, number, number][] = [
    [w / 2 - r, d / 2 - r, 0],
    [-w / 2 + r, d / 2 - r, 90],
    [-w / 2 + r, -d / 2 + r, 180],
    [w / 2 - r, -d / 2 + r, 270],
  ];
  for (const [cx, cy, a0] of corners) {
    for (let i = 0; i <= n; i++) {
      const a = ((a0 + (90 * i) / n) * Math.PI) / 180;
      pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
  }
  return pts;
}

/** Drain openings in the middle of the rib bays, clear of every seat. */
function drainCutters(p: PlatformParams, seats: Seat[]): Solid[] {
  if (p.drainage === 'none') return [];
  const fw = frameWidth(p);
  const lines = (size: number): number[] => {
    const inner = size - 2 * fw;
    const bays = Math.max(1, Math.round(inner / p.ribSpacing));
    return Array.from({ length: bays }, (_, i) => -inner / 2 + (inner * (i + 0.5)) / bays);
  };
  const r = p.drainSize / 2;
  const z0 = p.ribbed ? p.thickness - p.deck - 0.5 : -1;
  const z1 = p.thickness + 1;
  const bay = (p.width - 2 * fw) / Math.max(1, Math.round((p.width - 2 * fw) / p.ribSpacing));
  const slot = p.drainage === 'slots' ? Math.max(r, bay / 2 - p.ribWidth - 4) : r;
  const out: Solid[] = [];
  for (const x of lines(p.width)) {
    for (const y of lines(p.depth)) {
      const hit = seats.some((s) => x + slot > s[0] - 2 && x - slot < s[1] + 2 && y + r > s[2] - 2 && y - r < s[3] + 2);
      if (hit) continue;
      out.push(
        p.drainage === 'slots'
          ? box(x - slot, x + slot, y - r, y + r, z0, z1)
          : transformSolid(cylinder(r, z0, z1), translation(x, y, 0)),
      );
    }
  }
  return out;
}

/** Low ridges with gaps at both ends, so that water spreads over the whole tray. */
function railSolids(p: PlatformParams): Solid[] {
  if (p.rails <= 0) return [];
  const edge = (p.lip > 0 ? Math.max(2.4, p.ribWidth) : 0) + 12;
  const half = p.width / 2 - edge;
  const reach = p.depth / 2 - edge;
  if (half < 10 || reach < 10) return [];
  const n = Math.max(1, Math.round((2 * half) / 26));
  return Array.from({ length: n + 1 }, (_, i) => {
    const x = -half + (2 * half * i) / n;
    return box(x - 1.6, x + 1.6, -reach, reach, p.thickness - 0.5, p.thickness + p.rails);
  });
}

export function buildPlatform(req: Request): PartBody[] {
  const p = req.params;
  const plan: SplitPlan | null = req.bed ? planSplit(p, req.seats, req.bed) : null;
  const seats = plan ? [...req.seats, ...plan.seats] : req.seats;
  let s = buildBody(p, seats);
  for (const c of drainCutters(p, seats)) s = subtract(s, c);
  s = simplify(s);
  for (const r of railSolids(p)) s = union(s, r);
  s = applyFeatures(s, req.features);
  // Rounding comes last so that walls around posts follow the corners too.
  if (p.cornerRadius > 0.2) {
    const r = Math.min(p.cornerRadius, p.width / 2 - 1, p.depth / 2 - 1);
    s = intersect(s, prism(roundedRect(p.width, p.depth, r), -1, p.thickness + p.lip + p.rails + 1));
  }
  // A flat plate prints deck down. A raised lip has to point up, so the deck
  // underside then rests on the ribs and needs support.
  const lipped = p.lip > 0 || p.rails > 0;
  const print = lipped ? IDENTITY : rotationX(180);
  const note = lipped && p.ribbed ? 'deck-down-lip' : lipped ? (p.drainage === 'none' ? 'tray' : 'as-is') : 'deck-down';
  if (!plan) return [{ label: '', solid: s, print, note }];
  return tileSolid(s, plan, p, req.clearance).map((t) => ({ label: t.label, solid: t.solid, print, note }));
}
