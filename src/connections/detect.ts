import {
  boxesOverlap, dot, frame, invertRigid, multiply, poseMatrix, transformBox, transformDir, transformPoint,
  type Box3, type Mat4, type Vec3,
} from '../core/math';
import type { Component, PlatformParams } from '../core/types';
import { definitionOf } from '../library/definitions';
import type { BarEnd, Flange, Socket } from '../library/types';
import { spread } from '../library/accessories';
import { maxGroove } from '../library/groove';
import { isWood } from '../library/stock';
import { onPlate, sideRange } from '../library/plateShape';
import type { Connection, EndRef } from './types';

/** Faces closer than this count as touching. */
export const CONTACT = 0.6;
const LATERAL = 1;
const PARALLEL = 0.9995;

/** Component together with the geometry that joints need. */
export interface Placed {
  c: Component;
  m: Mat4;
  inv: Mat4;
  receiver?: Box3;
  ends: BarEnd[];
  sockets: Socket[];
  flanges: Flange[];
  bounds: Box3;
}

export function place(c: Component): Placed {
  const def = definitionOf(c.type);
  const p = c.params as never;
  const m = poseMatrix(c.position, c.rotation);
  return {
    c,
    m,
    inv: invertRigid(m),
    receiver: def.receiver?.(p),
    ends: def.ends?.(p) ?? [],
    sockets: def.sockets?.(p) ?? [],
    flanges: def.flanges?.(p) ?? [],
    bounds: transformBox(m, def.bounds(p)),
  };
}

interface FaceHit {
  axis: 0 | 1 | 2;
  /** -1 when entering through the box's min face. */
  sign: 1 | -1;
  point: Vec3;
  /** Distance through the box along the direction. */
  depth: number;
}

const near = (a: Box3, b: Box3): boolean => boxesOverlap(a, b, -CONTACT - 0.5);

/** Finds the box face that a point touches when moving along a direction. */
function hitFace(host: Placed, origin: Vec3, dir: Vec3, inset: number): FaceHit | null {
  const box = host.receiver!;
  const inv = host.inv;
  const p = transformPoint(inv, origin);
  const d = transformDir(inv, dir);
  for (const axis of [0, 1, 2] as const) {
    if (Math.abs(d[axis]) < PARALLEL) continue;
    const sign = d[axis] > 0 ? -1 : 1;
    const face = sign < 0 ? box.min[axis] : box.max[axis];
    if (Math.abs(p[axis] - face) > CONTACT) return null;
    for (const o of [0, 1, 2]) {
      if (o !== axis && (p[o] < box.min[o] + inset || p[o] > box.max[o] - inset)) return null;
    }
    if (host.c.type === 'platform' && axis === 2 && !onPlate(host.c.params, p[0], p[1], inset)) return null;
    return { axis, sign, point: p, depth: box.max[axis] - box.min[axis] };
  }
  return null;
}

const colOf = (m: Mat4, i: 0 | 1 | 2): Vec3 => [m[i], m[4 + i], m[8 + i]];
const originOf = (m: Mat4): Vec3 => [m[3], m[7], m[11]];
const isBar = (c: Component): boolean => c.type === 'post' || c.type === 'beam';
/** Local axis that runs along a bar. */
const barAxis = (c: Component): 0 | 2 => (c.type === 'beam' ? 0 : 2);

/** Finds every joint that the current placement of components implies. */
export function detectConnections(components: Component[]): Connection[] {
  const placed = components.map(place);
  const out: Connection[] = [];
  const used = new Set<string>();
  const endKey = (id: string, end: BarEnd): string => `${id}.${end.id}`;

  const ends = placed.flatMap((p) => p.ends.map((end) => ({ p, end, m: multiply(p.m, end.frame) })));

  detectSockets(placed, ends, out, used, endKey);
  detectPlatformEnds(placed, ends, out, used, endKey);
  detectSplices(ends, out, used, endKey);
  detectTees(placed, ends, out, used, endKey);
  detectThrough(placed, out);
  detectBeamPlatforms(placed, out);
  detectCrossings(placed, out);
  detectEdges(placed, out);
  detectFlanges(placed, out);
  return out;
}

interface WorldEnd {
  p: Placed;
  end: BarEnd;
  m: Mat4;
}
type EndKey = (id: string, end: BarEnd) => string;

function detectSockets(placed: Placed[], ends: WorldEnd[], out: Connection[], used: Set<string>, endKey: EndKey): void {
  for (const cp of placed) {
    for (const socket of cp.sockets) {
      const sm = multiply(cp.m, socket.frame);
      const inv = invertRigid(sm);
      for (const e of ends) {
        if (e.p === cp || used.has(endKey(e.p.c.id, e.end)) || !near(e.p.bounds, cp.bounds)) continue;
        const local = multiply(inv, e.m);
        const o = originOf(local);
        if (local[10] > -PARALLEL || Math.abs(o[0]) > LATERAL || Math.abs(o[1]) > LATERAL) continue;
        if (o[2] < -LATERAL || o[2] > socket.reach - 10) continue;
        const turned = Math.abs(local[0]) < 0.5;
        const w = turned ? e.end.d : e.end.w;
        const d = turned ? e.end.w : e.end.d;
        if (Math.abs(w - socket.w) > 1 || Math.abs(d - socket.d) > 1) continue;
        used.add(endKey(e.p.c.id, e.end));
        out.push({
          key: `socket:${cp.c.id}.${socket.id}:${endKey(e.p.c.id, e.end)}`,
          kind: 'socket',
          members: [cp.c.id, e.p.c.id],
          frame: sm,
          bar: { id: e.p.c.id, end: e.end },
          coupling: cp.c.id,
          socket,
          inserted: socket.reach - Math.max(0, o[2]),
        });
        break;
      }
    }
  }
}

function detectPlatformEnds(placed: Placed[], ends: WorldEnd[], out: Connection[], used: Set<string>, endKey: EndKey): void {
  for (const plate of placed) {
    if (plate.c.type !== 'platform' || !plate.receiver) continue;
    const thickness = plate.receiver.max[2];
    const top: (WorldEnd & { hit: FaceHit })[] = [];
    const bottom: (WorldEnd & { hit: FaceHit })[] = [];
    for (const e of ends) {
      if (used.has(endKey(e.p.c.id, e.end)) || !near(e.p.bounds, plate.bounds)) continue;
      const hit = hitFace(plate, originOf(e.m), colOf(e.m, 2), Math.min(e.end.w, e.end.d) * 0.3);
      if (hit?.axis === 2) (hit.sign > 0 ? top : bottom).push({ ...e, hit });
    }
    const up = colOf(plate.m, 2);
    for (const lo of bottom) {
      const hi = top.find(
        (t) => Math.abs(t.hit.point[0] - lo.hit.point[0]) <= LATERAL && Math.abs(t.hit.point[1] - lo.hit.point[1]) <= LATERAL,
      );
      used.add(endKey(lo.p.c.id, lo.end));
      const lower: EndRef = { id: lo.p.c.id, end: lo.end };
      if (hi) {
        used.add(endKey(hi.p.c.id, hi.end));
        out.push({
          key: `stack:${plate.c.id}:${endKey(lo.p.c.id, lo.end)}:${endKey(hi.p.c.id, hi.end)}`,
          kind: 'stack',
          members: [lo.p.c.id, plate.c.id, hi.p.c.id],
          frame: frame(originOf(lo.m), up, colOf(lo.m, 0)),
          platform: plate.c.id,
          lower,
          upper: { id: hi.p.c.id, end: hi.end },
          thickness,
        });
      } else {
        out.push({
          key: `end:${plate.c.id}:${endKey(lo.p.c.id, lo.end)}`,
          kind: 'post-platform',
          members: [lo.p.c.id, plate.c.id],
          frame: frame(originOf(lo.m), up, colOf(lo.m, 0)),
          platform: plate.c.id,
          bar: lower,
          side: 'bottom',
          thickness,
        });
      }
    }
    for (const hi of top) {
      const key = endKey(hi.p.c.id, hi.end);
      if (used.has(key)) continue;
      used.add(key);
      out.push({
        key: `end:${plate.c.id}:${key}`,
        kind: 'post-platform',
        members: [hi.p.c.id, plate.c.id],
        frame: frame(originOf(hi.m), [-up[0], -up[1], -up[2]], colOf(hi.m, 0)),
        platform: plate.c.id,
        bar: { id: hi.p.c.id, end: hi.end },
        side: 'top',
        thickness,
      });
    }
  }
}

function detectSplices(ends: WorldEnd[], out: Connection[], used: Set<string>, endKey: EndKey): void {
  for (let i = 0; i < ends.length; i++) {
    const a = ends[i];
    if (used.has(endKey(a.p.c.id, a.end))) continue;
    for (let j = i + 1; j < ends.length; j++) {
      const b = ends[j];
      if (b.p === a.p || used.has(endKey(b.p.c.id, b.end))) continue;
      const oa = originOf(a.m);
      const ob = originOf(b.m);
      if (Math.abs(oa[0] - ob[0]) > LATERAL || Math.abs(oa[1] - ob[1]) > LATERAL || Math.abs(oa[2] - ob[2]) > LATERAL) continue;
      if (dot(colOf(a.m, 2), colOf(b.m, 2)) > -PARALLEL) continue;
      // The part that points up is the lower one and receives the socket.
      const aLower = colOf(a.m, 2)[2] >= -0.01;
      const [lo, hi] = aLower ? [a, b] : [b, a];
      used.add(endKey(a.p.c.id, a.end));
      used.add(endKey(b.p.c.id, b.end));
      out.push({
        key: `splice:${endKey(lo.p.c.id, lo.end)}:${endKey(hi.p.c.id, hi.end)}`,
        kind: 'splice',
        members: [lo.p.c.id, hi.p.c.id],
        frame: frame(originOf(lo.m), colOf(lo.m, 2), colOf(lo.m, 0)),
        lower: { id: lo.p.c.id, end: lo.end },
        upper: { id: hi.p.c.id, end: hi.end },
      });
      break;
    }
  }
}

function detectTees(placed: Placed[], ends: WorldEnd[], out: Connection[], used: Set<string>, endKey: EndKey): void {
  for (const e of ends) {
    if (used.has(endKey(e.p.c.id, e.end))) continue;
    for (const host of placed) {
      if (host === e.p || !isBar(host.c) || !host.receiver || !near(e.p.bounds, host.bounds)) continue;
      const hit = hitFace(host, originOf(e.m), colOf(e.m, 2), 0);
      if (!hit || hit.axis === barAxis(host.c)) continue;
      const box = host.receiver;
      const along = barAxis(host.c);
      const side = ([0, 1, 2] as const).find((a) => a !== hit.axis && a !== along)!;
      used.add(endKey(e.p.c.id, e.end));
      const slot = (hit.axis === 0 || (along === 0 && hit.axis === 1) ? 0 : 2) + (hit.sign > 0 ? 0 : 1);
      out.push({
        key: `tee:${endKey(e.p.c.id, e.end)}:${host.c.id}`,
        kind: 'tee',
        members: [e.p.c.id, host.c.id],
        frame: e.m,
        bar: { id: e.p.c.id, end: e.end },
        host: host.c.id,
        hostDepth: hit.depth,
        hostWidth: box.max[side] - box.min[side],
        slot,
      });
      break;
    }
  }
}

function detectThrough(placed: Placed[], out: Connection[]): void {
  for (const plate of placed) {
    if (plate.c.type !== 'platform' || !plate.receiver) continue;
    for (const bar of placed) {
      if (bar.c.type !== 'post' || !near(bar.bounds, plate.bounds)) continue;
      const local = multiply(plate.inv, bar.m);
      if (Math.abs(local[10]) < PARALLEL) continue;
      const len = bar.c.params.length;
      const z0 = Math.min(local[11], local[11] + local[10] * len);
      const z1 = Math.max(local[11], local[11] + local[10] * len);
      const t = plate.receiver.max[2];
      if (z0 > -8 || z1 < t + 1) continue;
      const x = local[3];
      const y = local[7];
      // Close to the edge the hole becomes an open notch.
      if (!onPlate(plate.c.params, x, y)) continue;
      out.push({
        key: `through:${plate.c.id}:${bar.c.id}`,
        kind: 'through',
        members: [bar.c.id, plate.c.id],
        frame: frame(transformPoint(plate.m, [x, y, 0]), colOf(plate.m, 2), colOf(bar.m, 0)),
        platform: plate.c.id,
        bar: bar.c.id,
        w: bar.c.params.width,
        d: bar.c.params.depth,
        thickness: t,
      });
    }
  }
}

function detectBeamPlatforms(placed: Placed[], out: Connection[]): void {
  for (const beam of placed) {
    if (beam.c.type !== 'beam') continue;
    const bp = beam.c.params;
    for (const plate of placed) {
      if (plate.c.type !== 'platform' || !plate.receiver || !near(beam.bounds, plate.bounds)) continue;
      const local = multiply(plate.inv, beam.m);
      if (Math.abs(local[10]) < PARALLEL) continue;
      const t = plate.receiver.max[2];
      const faces = [local[11], local[11] + local[10] * bp.height];
      const under = faces.find((z) => Math.abs(z) <= CONTACT);
      const over = faces.find((z) => Math.abs(z - t) <= CONTACT);
      const other = faces[0] === (under ?? over) ? faces[1] : faces[0];
      // Pushed up into the underside, the beam lies in a groove.
      const sunk = Math.min(...faces) < 0 && Math.max(...faces) > CONTACT && !isWood(plate.c) && Math.max(...faces) <= maxGroove(plate.c.params) + 0.01 ? Math.max(...faces) : 0;
      const side = sunk > 0 || (under !== undefined && other < 0) ? 'bottom' : over !== undefined && other > t ? 'top' : null;
      if (!side) continue;
      // Walk along the beam and keep the stretch that has plate above it.
      const inset = bp.width / 2;
      let from = Infinity;
      let to = -Infinity;
      for (let x = -bp.length / 2; x <= bp.length / 2; x += 2) {
        const q = transformPoint(local, [x, 0, 0]);
        if (onPlate(plate.c.params, q[0], q[1], inset)) {
          from = Math.min(from, x);
          to = Math.max(to, x);
        }
      }
      if (to - from < 24) continue;
      const into: Vec3 = side === 'bottom' ? colOf(plate.m, 2) : (colOf(plate.m, 2).map((v) => -v) as Vec3);
      const z = side === 'bottom' ? sunk : t;
      const start = transformPoint(local, [0, 0, 0]);
      out.push({
        key: `beam:${beam.c.id}:${plate.c.id}`,
        kind: 'beam-platform',
        members: [beam.c.id, plate.c.id],
        frame: frame(transformPoint(plate.m, [start[0], start[1], z]), into, colOf(beam.m, 0)),
        beam: beam.c.id,
        platform: plate.c.id,
        beamHeight: bp.height,
        beamWidth: bp.width,
        thickness: t - sunk,
        sunk,
        beamLength: bp.length,
        range: [from, to],
        points: spread(from + 14, to - 14, 110),
      });
    }
  }
}

/** Beams that lie flat on top of each other at an angle. */
function detectCrossings(placed: Placed[], out: Connection[]): void {
  const beams = placed.flatMap((p) => (p.c.type === 'beam' && p.m[10] > PARALLEL ? [{ p, params: p.c.params }] : []));
  for (const lower of beams) {
    for (const upper of beams) {
      if (lower === upper || Math.abs(upper.p.m[11] - lower.p.m[11] - lower.params.height) > CONTACT || !near(lower.p.bounds, upper.p.bounds)) continue;
      const a = colOf(lower.p.m, 0);
      const b = colOf(upper.p.m, 0);
      const det = a[0] * b[1] - a[1] * b[0];
      if (Math.abs(det) < 0.7) continue;
      // Where the two centre lines cross, seen from above.
      const dx = upper.p.m[3] - lower.p.m[3];
      const dy = upper.p.m[7] - lower.p.m[7];
      const s = (dx * b[1] - dy * b[0]) / det;
      const t = (dx * a[1] - dy * a[0]) / det;
      if (Math.abs(s) > lower.params.length / 2 - 8 || Math.abs(t) > upper.params.length / 2 - 8) continue;
      out.push({
        key: `cross:${lower.p.c.id}:${upper.p.c.id}`,
        kind: 'cross',
        members: [lower.p.c.id, upper.p.c.id],
        frame: frame([lower.p.m[3] + a[0] * s, lower.p.m[7] + a[1] * s, lower.p.m[11] + lower.params.height], [0, 0, 1], a),
        lower: lower.p.c.id,
        upper: upper.p.c.id,
        lowerHeight: lower.params.height,
        upperHeight: upper.params.height,
        width: Math.min(lower.params.width, upper.params.width),
      });
    }
  }
}

function detectEdges(placed: Placed[], out: Connection[]): void {
  const plates = placed.filter((p) => p.c.type === 'platform');
  for (let i = 0; i < plates.length; i++) {
    for (let j = i + 1; j < plates.length; j++) {
      const a = plates[i];
      const b = plates[j];
      if (!near(a.bounds, b.bounds)) continue;
      const local = multiply(a.inv, b.m);
      if (local[10] < PARALLEL || Math.abs(local[11]) > CONTACT) continue;
      if (Math.abs(local[0]) > 0.001 && Math.abs(local[1]) > 0.001) continue;
      const ra = a.receiver!;
      const rb = transformBox(local, b.receiver!);
      for (const axis of [0, 1] as const) {
        for (const sign of [1, -1] as const) {
          const gap = sign > 0 ? rb.min[axis] - ra.max[axis] : ra.min[axis] - rb.max[axis];
          if (Math.abs(gap) > CONTACT) continue;
          const o = axis === 0 ? 1 : 0;
          const [a0, a1] = sideRange(a.c.params as PlatformParams, axis, sign);
          const [b0, b1] = facingRange(b, local, axis, sign);
          const lo = Math.max(a0, b0);
          const hi = Math.min(a1, b1);
          if (hi - lo < 50) continue;
          const at: Vec3 = [0, 0, 0];
          at[axis] = sign > 0 ? ra.max[axis] : ra.min[axis];
          at[o] = (lo + hi) / 2;
          const x: Vec3 = [0, 0, 0];
          x[axis] = sign;
          out.push({
            key: `edge:${a.c.id}:${b.c.id}`,
            kind: 'edge',
            members: [a.c.id, b.c.id],
            frame: multiply(a.m, frame(at, [0, 0, 1], x)),
            a: a.c.id,
            b: b.c.id,
            length: hi - lo,
            thickness: Math.min(ra.max[2], rb.max[2]),
          });
        }
      }
    }
  }
}

/** The neighbour's side that faces plate A, as a range in A's space. */
function facingRange(b: Placed, local: Mat4, axis: 0 | 1, sign: 1 | -1): [number, number] {
  const dir: Vec3 = [0, 0, 0];
  dir[axis] = -sign;
  const d = transformDir(invertRigid(local), dir);
  const own = Math.abs(d[0]) > 0.5 ? 0 : 1;
  const side = d[own] > 0 ? 1 : -1;
  const p = b.c.params as PlatformParams;
  const at = (side * (own === 0 ? p.width : p.depth)) / 2;
  const ends = sideRange(p, own, side).map((v) => transformPoint(local, own === 0 ? [at, v, 0] : [v, at, 0])[axis === 0 ? 1 : 0]);
  return [Math.min(...ends), Math.max(...ends)];
}

function detectFlanges(placed: Placed[], out: Connection[]): void {
  for (const owner of placed) {
    for (const flange of owner.flanges) {
      const fm = multiply(owner.m, flange.frame);
      const dir = colOf(fm, 2);
      const byMate = new Map<string, { holes: [number, number][]; depth: number }>();
      for (const h of flange.holes) {
        const at = transformPoint(fm, [h[0], h[1], 0]);
        for (const mate of placed) {
          if (mate === owner || !mate.receiver || !near(owner.bounds, mate.bounds)) continue;
          const hit = hitFace(mate, at, dir, 5);
          if (!hit) continue;
          const entry = byMate.get(mate.c.id) ?? { holes: [], depth: hit.depth };
          entry.holes.push(h);
          byMate.set(mate.c.id, entry);
          break;
        }
      }
      for (const [mateId, { holes, depth }] of byMate) {
        out.push({
          key: `flange:${owner.c.id}.${flange.id}:${mateId}`,
          kind: 'flange',
          members: [owner.c.id, mateId],
          frame: fm,
          owner: owner.c.id,
          flange: flange.id,
          mate: mateId,
          holes,
          flangeThickness: flange.thickness,
          mateDepth: depth,
        });
      }
    }
  }
}
