import { IDENTITY, multiply, rotationX, rotationY, translation, type Mat4 } from '../../core/math';
import { SCREWS } from '../../connections/fits';
import { bracketHoles, CLIP_TAB, clipSpan, LED_WING, ledOuterWidth } from '../../library/accessories';
import { HOOK_PLATE, HOOK_TIP, HOOK_TOP } from '../../library/hooks';
import { COUPLING_ARMS, couplingHub, couplingSockets } from '../../library/couplings';
import { intersect, subtract, transformSolid, union, type Solid } from '../kernel/csg';
import { simplify } from '../kernel/mesh';
import type { Point2 } from '../kernel/triangulate';
import { box, circle, cone, cylinder, prism } from '../primitives';
import { applyFeatures } from '../shapes';
import type { PartBody, PartRequest } from './types';

type Req<K extends PartRequest['kind']> = Extract<PartRequest, { kind: K }>;

/** Extrudes an outline drawn in the XZ plane along Y, centred on y = 0. */
const profile = (outline: Point2[], width: number): Solid => transformSolid(prism(outline, -width / 2, width / 2), rotationX(90));

/** Turns the XZ profile flat on the bed: layers follow the outline. */
const ON_SIDE: Mat4 = rotationX(-90);

const M4 = SCREWS.M4;

/** Countersunk screw hole. Local +Z points out of the head side; the head sits at z = surface. */
function screwHole(s: Solid, m: Mat4, surface: number, comp: number): Solid {
  const r = (M4.clear + comp) / 2;
  const head = (M4.head + comp) / 2;
  const depth = Math.min(head - r, surface - 1);
  let out = subtract(s, transformSolid(cylinder(r, -1, surface + 30), m));
  out = subtract(out, transformSolid(cone(head - depth, head + 0.2, surface - depth, surface + 0.2), m));
  return out;
}

export function buildCoupling(req: Req<'coupling'>): PartBody[] {
  const p = req.params;
  const hub = couplingHub(p);
  let s: Solid = box(-hub[0], hub[0], -hub[1], hub[1], -hub[2], hub[2]);
  const sockets = couplingSockets(p);
  for (const k of sockets) {
    const hx = k.w / 2 + p.wall;
    const hy = k.d / 2 + p.wall;
    s = union(s, transformSolid(box(-hx, hx, -hy, hy, -p.wall / 2, k.reach), k.frame));
  }
  for (const k of sockets) {
    const hx = k.w / 2 + req.clearance;
    const hy = k.d / 2 + req.clearance;
    s = subtract(s, transformSolid(box(-hx, hx, -hy, hy, 0, k.reach + 1), k.frame));
  }
  const vertical = COUPLING_ARMS[p.variant].some((a) => a[2] > 0);
  return [{
    label: '',
    solid: simplify(applyFeatures(simplify(s), req.features)),
    print: p.variant === 'corner' || p.variant === 'elbow' ? rotationX(180) : vertical && p.variant !== 'straight' ? ON_SIDE : IDENTITY,
    note: p.variant === 'straight' ? 'upright' : 'side',
  }];
}

export function buildBracket(req: Req<'bracket'>): PartBody[] {
  const p = req.params;
  const t = p.thickness;
  const f = Math.min(6, p.legA - t - 2, p.legB - t - 2);
  let s = profile([[0, 0], [p.legA, 0], [p.legA, t], [t + f, t], [t, t + f], [t, p.legB], [0, p.legB]], p.width);
  if (p.web !== 'none') {
    s = union(s, profile([[t / 2, t / 2], [p.legA - 2, t / 2], [p.legA - 2, t], [t, p.legB - 2], [t / 2, p.legB - 2]], p.webThickness));
  }
  s = simplify(s);
  for (const [x, y] of bracketHoles(p.legA, p)) s = screwHole(s, translation(x, y, 0), t, req.holeCompensation);
  for (const [z, y] of bracketHoles(p.legB, p)) s = screwHole(s, multiply(translation(0, y, z), rotationY(90)), t, req.holeCompensation);
  return [{ label: '', solid: simplify(applyFeatures(s, req.features)), print: ON_SIDE, note: 'side' }];
}

export function buildBrace(req: Req<'brace'>): PartBody[] {
  const p = req.params;
  const t = 6;
  const pad = Math.min(p.pad, p.run - 4, p.rise - 4);
  // Strut from the lower end of the side pad to the outer end of the top pad.
  const inward = Math.min(p.thickness * 1.3, pad - 4);
  let s = profile([[0, -p.rise], [t, -p.rise], [t, -p.rise + pad], [0, -p.rise + pad]], p.width);
  s = union(s, profile([[p.run - pad, -t], [p.run, -t], [p.run, 0], [p.run - pad, 0]], p.width));
  const a: Point2 = [t / 2, -p.rise + pad - inward];
  const b: Point2 = [t / 2, -p.rise + pad];
  const c: Point2 = [p.run - pad, -t / 2];
  const d: Point2 = [p.run - pad + inward, -t / 2];
  s = simplify(union(s, profile([a, d, c, b], p.width)));
  s = screwHole(s, multiply(translation(p.run - 9, 0, 0), rotationX(180)), t, req.holeCompensation);
  s = screwHole(s, multiply(translation(0, 0, -p.rise + 9), rotationY(90)), t, req.holeCompensation);
  return [{ label: '', solid: simplify(applyFeatures(s, req.features)), print: ON_SIDE, note: 'side' }];
}

export function buildHook(req: Req<'hook'>): PartBody[] {
  const p = req.params;
  const t = HOOK_PLATE;
  const a = p.thickness;
  const end = p.reach + HOOK_TIP;
  // The arm ends in a saddle with a raised tip, so that the pot can not slide off.
  let s = profile([
    [0, -a], [end - 5, -a], [end, -a + 5], [end, 9], [end - 5, 9], [p.reach + 6, -1], [p.reach + 2, -4], [p.reach - 2, -4], [p.reach - 7, 0], [0, 0],
  ], p.width);
  s = union(s, profile([[0, -p.height], [t, -p.height], [t, HOOK_TOP], [0, HOOK_TOP]], p.width));
  // Strut from just above the lower screw to two thirds out along the arm.
  const foot = -p.height + 22;
  const out = Math.max(t + 14, p.reach * 0.68);
  const w = Math.max(8, a * 0.75);
  if (foot + w * 1.5 < -a - 4) s = union(s, profile([[t / 2, foot], [out + w * 1.2, -a / 2], [out - w * 0.3, -a / 2], [t / 2, foot + w * 1.5]], p.width));
  s = simplify(s);
  for (const z of [HOOK_TOP - 11, -p.height + 10]) s = screwHole(s, multiply(translation(0, 0, z), rotationY(90)), t, req.holeCompensation);
  return [{ label: '', solid: simplify(applyFeatures(s, req.features)), print: ON_SIDE, note: 'side' }];
}

export function buildFoot(req: Req<'foot'>): PartBody[] {
  const p = req.params;
  const r = p.diameter / 2;
  let s = cone(r * 0.82, r, 0, p.height, 48);
  // The head sinks far enough into the foot never to touch the floor.
  const surface = Math.min(6, p.height - 3);
  const m = multiply(translation(0, 0, p.height), rotationX(180));
  s = screwHole(s, m, surface, req.holeCompensation);
  s = subtract(s, transformSolid(cylinder((M4.head + req.holeCompensation) / 2 + 0.2, surface, p.height + 1), m));
  return [{ label: '', solid: simplify(applyFeatures(s, req.features)), print: rotationX(180), note: 'as-is' }];
}

/** Open ring with the gap facing +Y of the outline plane. */
function cRing(cx: number, cy: number, inner: number, outer: number, gapDeg: number): Point2[] {
  const n = 28;
  const from = 90 + gapDeg / 2;
  const span = 360 - gapDeg;
  const arc = (r: number, i: number): Point2 => {
    const a = ((from + (span * i) / n) * Math.PI) / 180;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  };
  const outside = Array.from({ length: n + 1 }, (_, i) => arc(outer, i));
  const inside = Array.from({ length: n + 1 }, (_, i) => arc(inner, n - i));
  return [...outside, ...inside];
}

export function buildCableClip(req: Req<'cableClip'>): PartBody[] {
  const p = req.params;
  const r = p.cableDiameter / 2 + 0.2;
  const span = clipSpan(p);
  const pitch = span / p.count;
  const base = 3.2;
  let s = box(-span / 2, span / 2 + CLIP_TAB, -p.width / 2, p.width / 2, 0, base);
  const zc = r + p.wall;
  for (let i = 0; i < p.count; i++) {
    const x = -span / 2 + pitch * (i + 0.5);
    s = union(s, profile(cRing(x, zc, r, r + p.wall, 95), p.width));
    s = subtract(s, transformSolid(prism(circle(r, 32), -p.width, p.width), multiply(translation(x, 0, zc), rotationX(90))));
  }
  s = simplify(intersect(s, box(-1e3, 1e3, -p.width / 2, p.width / 2, 0, 1e3)));
  s = screwHole(s, translation(span / 2 + 6.5, 0, 0), base, req.holeCompensation);
  return [{ label: '', solid: simplify(applyFeatures(s, req.features)), print: ON_SIDE, note: 'side' }];
}

export function buildLedMount(req: Req<'ledMount'>): PartBody[] {
  const p = req.params;
  const w = ledOuterWidth(p) / 2;
  const base = 3.2;
  let s = box(-w - LED_WING, w + LED_WING, -p.length / 2, p.length / 2, -base, 0);
  if (p.variant === 'channel') {
    const h = p.size / 2 + 0.25;
    const bottom = -base - p.height - 0.4;
    const lip = Math.min(1.4, p.size * 0.12);
    for (const k of [1, -1]) {
      // Side wall with a hook that the profile snaps past.
      const o: Point2[] = [[h, -base / 2], [h, bottom], [h - lip, bottom - 0.8], [h - lip, bottom - 1.4], [h + 0.4, bottom - 3], [h + p.wall, bottom - 3], [h + p.wall, -base / 2]];
      s = union(s, profile(o.map(([x, z]): Point2 => [k * x, z]), p.length));
    }
  } else {
    const r = p.size / 2 + 0.25;
    const zc = -base - r;
    const ring = cRing(0, 0, r, r + p.wall, 110).map(([x, y]): Point2 => [x, zc - y]);
    s = union(s, profile(ring, p.length));
    s = subtract(s, transformSolid(prism(circle(r, 40), -p.length, p.length), multiply(translation(0, 0, zc), rotationX(90))));
  }
  s = simplify(s);
  for (const x of [w + 6.5, -w - 6.5]) {
    s = screwHole(s, multiply(translation(x, 0, 0), rotationX(180)), base, req.holeCompensation);
  }
  return [{ label: '', solid: simplify(applyFeatures(s, req.features)), print: ON_SIDE, note: 'side' }];
}

