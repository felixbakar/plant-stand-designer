import { IDENTITY, rotationX, translation, type Vec3 } from '../../core/math';
import type { PlatformParams, Seat } from '../../core/types';
import { intersect, subtract, transformSolid, union, type Solid } from '../kernel/csg';
import { simplify } from '../kernel/mesh';
import { polygon } from '../kernel/polygon';
import { signedArea, type Point2 } from '../kernel/triangulate';
import { notchRect, onPlate, plateOutline } from '../../library/plateShape';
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
  // Lines along the cut-out of an L-shape, and along the rim and lip inside it.
  const n = notchRect(p);
  const around = [0, ...(p.ribbed ? [fw] : []), ...lip];
  const nxs = n ? around.flatMap((o) => [n[0] - o, n[1] + o]).filter((v) => Math.abs(v) < hw) : [];
  const nys = n ? around.flatMap((o) => [n[2] - o, n[3] + o]).filter((v) => Math.abs(v) < hd) : [];
  const xs = uniqueSorted([
    -hw, hw, ...(p.ribbed ? [-hw + fw, hw - fw] : []),
    ...rx.flatMap((x) => [x - h, x + h]), ...blocks.flatMap((s) => [s[0], s[1]]), ...lip.flatMap((l) => [-hw + l, hw - l]), ...nxs,
  ]);
  const ys = uniqueSorted([
    -hd, hd, ...(p.ribbed ? [-hd + fw, hd - fw] : []),
    ...ry.flatMap((y) => [y - h, y + h]), ...blocks.flatMap((s) => [s[2], s[3]]), ...lip.flatMap((l) => [-hd + l, hd - l]), ...nys,
  ]);
  const under = p.ribbed ? p.thickness - p.deck : 0;
  const zs = [...(under > 0.2 ? [0, under] : [0]), p.thickness, ...(p.lip > 0 ? [p.thickness + p.lip] : [])];
  const nx = xs.length - 1;
  const ny = ys.length - 1;
  const nz = zs.length - 1;
  const deckLayer = under > 0.2 ? 1 : 0;

  const filled = (i: number, j: number, k: number): boolean => {
    if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) return false;
    const x = (xs[i] + xs[i + 1]) / 2;
    const y = (ys[j] + ys[j + 1]) / 2;
    if (!onPlate(p, x, y)) return false;
    if (k === deckLayer) return true;
    if (k > deckLayer) return !onPlate(p, x, y, lipW);
    return (
      !onPlate(p, x, y, fw) ||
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

/** The plate's outline with rounded outer corners, counter-clockwise. */
export function roundedOutline(p: PlatformParams, radius: number): Point2[] {
  const pts = plateOutline(p);
  const n = Math.max(3, Math.min(10, Math.ceil(radius / 1.5)));
  const out: Point2[] = [];
  pts.forEach((c, i) => {
    const a = pts[(i + pts.length - 1) % pts.length];
    const b = pts[(i + 1) % pts.length];
    const la = Math.hypot(a[0] - c[0], a[1] - c[1]);
    const lb = Math.hypot(b[0] - c[0], b[1] - c[1]);
    const u: Point2 = [(a[0] - c[0]) / la, (a[1] - c[1]) / la];
    const v: Point2 = [(b[0] - c[0]) / lb, (b[1] - c[1]) / lb];
    // The inner corner of an L-shape stays sharp.
    if (signedArea([0, 1, 2], [a, c, b]) <= 0) {
      out.push([c[0], c[1]]);
      return;
    }
    const m: Point2 = [c[0] + (u[0] + v[0]) * radius, c[1] + (u[1] + v[1]) * radius];
    for (let k = 0; k <= n; k++) {
      const t = (Math.PI / 2) * (k / n);
      out.push([m[0] - v[0] * radius * Math.cos(t) - u[0] * radius * Math.sin(t), m[1] - v[1] * radius * Math.cos(t) - u[1] * radius * Math.sin(t)]);
    }
  });
  return out;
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
      if (hit || !onPlate(p, x - slot, y, fw + r) || !onPlate(p, x + slot, y, fw + r)) continue;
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
  const cut = notchRect(p);
  return Array.from({ length: n + 1 }, (_, i) => -half + (2 * half * i) / n).flatMap((x) => {
    let from = -reach;
    let to = reach;
    if (cut && x > cut[0] - edge && x < cut[1] + edge) {
      if (cut[3] >= p.depth / 2 - 1e-6) to = cut[2] - edge;
      else from = cut[3] + edge;
    }
    return to - from < 10 ? [] : [box(x - 1.6, x + 1.6, from, to, p.thickness - 0.5, p.thickness + p.rails)];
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
    const r = Math.min(p.cornerRadius, p.width / 2 - 1, p.depth / 2 - 1, p.shape === 'l' ? 19 : Infinity);
    s = intersect(s, prism(roundedOutline(p, r), -1, p.thickness + p.lip + p.rails + 1));
  }
  // A flat plate prints deck down. A raised lip has to point up, so the deck
  // underside then rests on the ribs and needs support.
  const lipped = p.lip > 0 || p.rails > 0;
  const print = lipped ? IDENTITY : rotationX(180);
  const note = lipped && p.ribbed ? 'deck-down-lip' : lipped ? (p.drainage === 'none' ? 'tray' : 'as-is') : 'deck-down';
  if (!plan) return [{ label: '', solid: s, print, note }];
  return tileSolid(s, plan, p, req.clearance).map((t) => ({ label: t.label, solid: t.solid, print, note }));
}
