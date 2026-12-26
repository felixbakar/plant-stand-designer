import { compose, IDENTITY, rotationX, rotationY, rotationZ, transformBox, translation, type Mat4 } from '../../core/math';
import type { Feature } from '../../core/types';
import { solidBounds, subtract, transformSolid, union, type Solid } from '../kernel/csg';
import { simplify } from '../kernel/mesh';
import { box, chamferedBox, cylinder } from '../primitives';
import { applyFeatures } from '../shapes';
import { BED_MARGIN } from '../split';
import type { PartBody, PartRequest, PrintNote } from './types';

type Post = Extract<PartRequest, { kind: 'post' }>;
type Beam = Extract<PartRequest, { kind: 'beam' }>;
type Spacer = Extract<PartRequest, { kind: 'spacer' }>;

/** Longest bar that fits, using the bed's diagonal for slender parts. */
function maxLength(bed: [number, number, number], section: number): number {
  const diagonal = Math.hypot(bed[0] - 2 * BED_MARGIN, bed[1] - 2 * BED_MARGIN) - 2 * section;
  return Math.max(straightLength(bed), diagonal);
}

const straightLength = (bed: [number, number, number]): number => Math.max(bed[0], bed[1]) - 2 * BED_MARGIN;

/** Turns a lying bar that only fits across the bed, so that the file fits as it is. */
function layAcross(parts: PartBody[], bed: [number, number, number] | null): PartBody[] {
  if (!bed) return parts;
  return parts.map((p) => {
    const b = transformBox(p.print, solidBounds(p.solid));
    const [x, y] = [b.max[0] - b.min[0], b.max[1] - b.min[1]];
    if (Math.max(x, y) <= straightLength(bed)) return p;
    const angle = (Math.atan2(bed[1], bed[0]) * 180) / Math.PI;
    return { ...p, print: compose(rotationZ(x >= y ? angle : angle - 90), p.print) };
  });
}

/** A joint in a beam stays this far from the seams of the plate it carries. */
const SEAM = 45;

/** Range along a bar that a feature touches, with a margin. */
function featureRange(f: Feature, axis: 0 | 2): [number, number] {
  const s = f.s;
  const b: [number, number][] =
    s.k === 'box' || s.k === 'cbox'
      ? [[s.b[0], s.b[1]], [s.b[2], s.b[3]], [s.b[4], s.b[5]]]
      : s.k === 'prism'
        ? [[Math.min(...s.p.map((q) => q[0])), Math.max(...s.p.map((q) => q[0]))], [Math.min(...s.p.map((q) => q[1])), Math.max(...s.p.map((q) => q[1]))], [s.z0, s.z1]]
        : (() => {
            const r = s.k === 'cyl' ? s.r : Math.max(s.r0, s.r1);
            return [[-r, r], [-r, r], [s.z0, s.z1]] as [number, number][];
          })();
  const row = axis * 4;
  let lo = f.m[row + 3];
  let hi = lo;
  for (let i = 0; i < 3; i++) {
    const k = f.m[row + i];
    lo += Math.min(k * b[i][0], k * b[i][1]);
    hi += Math.max(k * b[i][0], k * b[i][1]);
  }
  return [lo, hi];
}

/** Divides a long bar and joins the pieces with a glued loose tenon. */
function segment(
  solid: Solid, req: Post | Beam, axis: 0 | 2, from: number, to: number, section: number, print: Mat4, note: PrintNote,
): PartBody[] {
  const total = to - from;
  const limit = req.bed ? maxLength(req.bed, section) : Infinity;
  if (total <= limit) return layAcross([{ label: '', solid, print, note }], req.bed);
  const n = Math.ceil(total / limit);
  const reach = Math.min(section * 0.9, 34);
  const taken = req.features.map((f) => featureRange(f, axis));
  const seams = req.avoid ?? [];
  const free = (v: number, apart: number): boolean => taken.every(([a, b]) => v + reach + 4 < a || v - reach - 4 > b) && seams.every((s) => Math.abs(s - v) > apart);
  /** Cuts clear of all joints with no piece longer than `most`, or null. */
  const plan = (most: number, apart: number): number[] | null => {
    const found: number[] = [];
    for (let i = 1; i < n; i++) {
      const last = found[i - 2] ?? from;
      const ideal = from + (total * i) / n;
      const lo = Math.max(last + 2 * reach, to - most * (n - i));
      const hi = Math.min(last + most, to - 2 * reach);
      const steps = Array.from({ length: Math.ceil(total / n) }, (_, d) => [ideal + d, ideal - d]).flat();
      const at = steps.find((v) => v >= lo && v <= hi && free(v, apart));
      if (at === undefined) return null;
      found.push(at);
    }
    return found;
  };
  // Pieces that lie straight on the bed are easier to place than diagonal ones.
  const straight = straightLength(req.bed!);
  const cuts = plan(straight, SEAM) ?? plan(limit, SEAM) ?? plan(straight, 0) ?? plan(limit, 0) ?? Array.from({ length: n - 1 }, (_, i) => from + (total * (i + 1)) / n);
  const orient = (z: number): Mat4 => (axis === 2 ? translation(0, 0, z) : compose(translation(z, 0, (req as Beam).params.height / 2), rotationY(90)));
  const ts = section * 0.6;
  let s = solid;
  for (const at of cuts) {
    const h = ts / 2 + req.clearance;
    s = subtract(s, transformSolid(box(-h, h, -h, h, -reach - 0.5, reach + 0.5), orient(at)));
  }
  const big = 1e4;
  const slab = (a: number, b: number): Solid => (axis === 2 ? box(-big, big, -big, big, a, b) : box(a, b, -big, big, -big, big));
  const out: PartBody[] = [];
  const stops = [from - 200, ...cuts, to + 200];
  for (let i = 0; i + 1 < stops.length; i++) {
    let piece = s;
    if (i > 0) piece = subtract(piece, slab(-big, stops[i]));
    if (i + 2 < stops.length) piece = subtract(piece, slab(stops[i + 1], big));
    out.push({ label: `del ${i + 1}`, solid: simplify(piece), print, note });
  }
  cuts.forEach((at, i) => {
    const h = ts / 2;
    const half = chamferedBox(-h, h, -h, h, 0, reach, 1);
    const tenon = union(half, transformSolid(half, rotationX(180)));
    out.push({ label: `skarvtapp ${i + 1}`, solid: transformSolid(tenon, orient(at)), print, note: 'tenon-lying' });
  });
  return layAcross(out, req.bed);
}

export function buildPost(req: Post): PartBody[] {
  const p = req.params;
  let s = box(-p.width / 2, p.width / 2, -p.depth / 2, p.depth / 2, 0, p.length);
  if (p.cableGroove !== 'none') {
    const g = Math.min(p.grooveSize, Math.min(p.width, p.depth) * 0.45) / 2;
    const deep = g * 2;
    const [axis, sign] = [p.cableGroove[0], p.cableGroove[1] === '+' ? 1 : -1];
    const half = axis === 'x' ? p.width / 2 : p.depth / 2;
    const a = sign > 0 ? half - deep : -half - 1;
    const b = sign > 0 ? half + 1 : -half + deep;
    s = subtract(s, axis === 'x' ? box(a, b, -g, g, -1, p.length + 1) : box(-g, g, a, b, -1, p.length + 1));
  }
  s = applyFeatures(s, req.features);
  // A tenon grown on the post would hang in the air if it were printed lying.
  const grown = req.features.some((f) => f.op === 'add');
  if (grown && (!req.bed || p.length + 40 <= req.bed[2])) {
    const bottom = req.features.some((f) => f.op === 'add' && featureRange(f, 2)[0] < -1);
    return segment(s, req, 2, 0, p.length, Math.min(p.width, p.depth), bottom ? rotationX(180) : IDENTITY, 'tenon-up');
  }
  // A cable groove faces up on the bed so that it prints without bridging.
  const turn: Mat4 = p.cableGroove === 'x-' ? rotationY(90) : p.cableGroove === 'y+' ? rotationX(90) : p.cableGroove === 'y-' ? rotationX(-90) : rotationY(-90);
  return segment(s, req, 2, 0, p.length, Math.min(p.width, p.depth), turn, 'lying');
}

export function buildBeam(req: Beam): PartBody[] {
  const p = req.params;
  const s = applyFeatures(box(-p.length / 2, p.length / 2, -p.width / 2, p.width / 2, 0, p.height), req.features);
  return segment(s, req, 0, -p.length / 2, p.length / 2, Math.min(p.width, p.height), IDENTITY, 'lying');
}

/** Telescopic spacer: outer sleeve, inner bar with a row of holes, and a pin. */
export function buildSpacer(req: Spacer): PartBody[] {
  const p = req.params;
  const w = p.width / 2;
  const inner = w - p.wall;
  const c = req.clearance;
  const floor = 26;
  const outerTop = Math.max(floor + 26, Math.round(p.height * 0.62));
  const overlap = Math.min(outerTop - floor - 2, Math.max(24, p.height * 0.3));
  const pinD = 5;
  const pinR = (pinD + req.holeCompensation) / 2;
  const pinZ = outerTop - 11;
  const drill = (z: number): Solid => transformSolid(cylinder(pinR, -w - 2, w + 2), compose(translation(0, 0, z), rotationY(90)));

  let sleeve = box(-w, w, -w, w, 0, outerTop);
  sleeve = subtract(sleeve, box(-inner - c, inner + c, -inner - c, inner + c, floor, outerTop + 1));
  sleeve = subtract(sleeve, drill(pinZ));
  const lower = req.features.filter((f) => featureRange(f, 2)[0] < p.height / 2);
  const upper = req.features.filter((f) => !lower.includes(f));

  let bar = box(-inner, inner, -inner, inner, outerTop - overlap, p.height);
  for (let z = pinZ; z > outerTop - overlap + 5; z -= p.pitch) bar = subtract(bar, drill(z));
  for (let z = pinZ + p.pitch; z < p.height - 28; z += p.pitch) bar = subtract(bar, drill(z));

  const r = pinD / 2 - c / 2;
  const at = compose(translation(0, 0, pinZ), rotationY(90));
  let pin = union(cylinder(r, -w, w + 0.5), cylinder(r + 2, w + 0.1, w + 2.6));
  pin = subtract(pin, box(-9, 9, -9, -r * 0.72, -w - 1, w + 4));
  return [
    { label: 'hylsa', solid: simplify(applyFeatures(sleeve, lower)), print: IDENTITY, note: 'upright' },
    { label: 'innerdel', solid: simplify(applyFeatures(bar, upper)), print: rotationY(-90), note: 'lying' },
    { label: 'sprint', solid: transformSolid(simplify(pin), at), print: rotationX(90), note: 'lying' },
  ];
}
