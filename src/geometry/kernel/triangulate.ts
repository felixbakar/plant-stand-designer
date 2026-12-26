/**
 * Ear-clipping triangulation of a polygon with holes.
 *
 * Unlike most implementations this one never drops collinear vertices: a
 * neighbouring face may use them, and leaving one out would open a crack in
 * the exported mesh.
 */
export type Point2 = readonly [number, number];

const cross2 = (a: Point2, b: Point2, c: Point2): number =>
  (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

export function signedArea(loop: number[], pts: Point2[]): number {
  let s = 0;
  for (let i = 0; i < loop.length; i++) {
    const a = pts[loop[i]];
    const b = pts[loop[(i + 1) % loop.length]];
    s += a[0] * b[1] - a[1] * b[0];
  }
  return s / 2;
}

export function pointInLoop(p: Point2, loop: number[], pts: Point2[]): boolean {
  let inside = false;
  for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
    const a = pts[loop[i]];
    const b = pts[loop[j]];
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) {
      inside = !inside;
    }
  }
  return inside;
}

const TINY = 1e-9;

/** True when segment ab properly crosses or touches segment cd away from shared vertices. */
function blocks(a: Point2, b: Point2, c: Point2, d: Point2): boolean {
  const d1 = cross2(a, b, c);
  const d2 = cross2(a, b, d);
  const d3 = cross2(c, d, a);
  const d4 = cross2(c, d, b);
  if (((d1 > TINY && d2 < -TINY) || (d1 < -TINY && d2 > TINY)) && ((d3 > TINY && d4 < -TINY) || (d3 < -TINY && d4 > TINY))) {
    return true;
  }
  const on = (p: Point2, q: Point2, r: Point2, area: number): boolean =>
    Math.abs(area) <= TINY &&
    r[0] >= Math.min(p[0], q[0]) - TINY &&
    r[0] <= Math.max(p[0], q[0]) + TINY &&
    r[1] >= Math.min(p[1], q[1]) - TINY &&
    r[1] <= Math.max(p[1], q[1]) + TINY;
  return on(a, b, c, d1) || on(a, b, d, d2) || on(c, d, a, d3) || on(c, d, b, d4);
}

/** Is the direction v->t inside the interior wedge prev-v-next of a CCW loop? */
function locallyInside(prev: Point2, v: Point2, next: Point2, t: Point2): boolean {
  if (cross2(prev, v, next) > 0) return cross2(v, next, t) > 0 && cross2(prev, v, t) > 0;
  return !(cross2(v, next, t) <= 0 && cross2(prev, v, t) <= 0);
}

function bridgeHole(outer: number[], hole: number[], others: number[][], pts: Point2[]): number[] {
  let h = 0;
  for (let i = 1; i < hole.length; i++) if (pts[hole[i]][0] > pts[hole[h]][0]) h = i;
  const hp = pts[hole[h]];
  const order = outer
    .map((_, i) => i)
    .sort((i, j) => {
      const a = pts[outer[i]];
      const b = pts[outer[j]];
      return (a[0] - hp[0]) ** 2 + (a[1] - hp[1]) ** 2 - ((b[0] - hp[0]) ** 2 + (b[1] - hp[1]) ** 2);
    });
  const loops = [outer, hole, ...others];
  const visible = (o: number): boolean => {
    const oi = outer[o];
    const op = pts[oi];
    const n = outer.length;
    if (!locallyInside(pts[outer[(o + n - 1) % n]], op, pts[outer[(o + 1) % n]], hp)) return false;
    for (const loop of loops) {
      for (let i = 0; i < loop.length; i++) {
        const a = loop[i];
        const b = loop[(i + 1) % loop.length];
        if (a === oi || b === oi || a === hole[h] || b === hole[h]) {
          // Shares an endpoint: only a problem if the other end lies on the bridge.
          const other = a === oi || a === hole[h] ? b : a;
          if (other === oi || other === hole[h]) continue;
          const q = pts[other];
          if (
            Math.abs(cross2(hp, op, q)) <= TINY &&
            (q[0] - hp[0]) * (q[0] - op[0]) + (q[1] - hp[1]) * (q[1] - op[1]) < 0
          ) {
            return false;
          }
          continue;
        }
        if (blocks(hp, op, pts[a], pts[b])) return false;
      }
    }
    return true;
  };
  const o = order.find(visible) ?? order[0];
  const rotated = hole.slice(h).concat(hole.slice(0, h));
  return [...outer.slice(0, o + 1), ...rotated, hole[h], ...outer.slice(o)];
}

/** Triangulates one CCW outer loop with CW holes. Returns vertex index triples. */
export function triangulate(outer: number[], holes: number[][], pts: Point2[]): number[] {
  let poly = outer;
  const maxX = (l: number[]): number => l.reduce((m, i) => Math.max(m, pts[i][0]), -Infinity);
  const sorted = holes.map((h) => ({ h, x: maxX(h) })).sort((a, b) => b.x - a.x);
  for (let i = 0; i < sorted.length; i++) {
    poly = bridgeHole(poly, sorted[i].h, sorted.slice(i + 1).map((s) => s.h), pts);
  }

  const n = poly.length;
  const tris: number[] = [];
  if (n < 3) return tris;
  const prev = new Int32Array(n);
  const next = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    prev[i] = (i + n - 1) % n;
    next[i] = (i + 1) % n;
  }
  const area = (i: number): number => cross2(pts[poly[prev[i]]], pts[poly[i]], pts[poly[next[i]]]);

  const isEar = (i: number): boolean => {
    const ia = poly[prev[i]];
    const ib = poly[i];
    const ic = poly[next[i]];
    if (ia === ib || ib === ic || ia === ic) return false;
    const a = pts[ia];
    const b = pts[ib];
    const c = pts[ic];
    if (cross2(a, b, c) <= TINY) return false;
    const x0 = Math.min(a[0], b[0], c[0]);
    const x1 = Math.max(a[0], b[0], c[0]);
    const y0 = Math.min(a[1], b[1], c[1]);
    const y1 = Math.max(a[1], b[1], c[1]);
    for (let k = next[next[i]]; k !== prev[i]; k = next[k]) {
      const ik = poly[k];
      if (ik === ia || ik === ib || ik === ic) continue;
      const p = pts[ik];
      if (p[0] < x0 - TINY || p[0] > x1 + TINY || p[1] < y0 - TINY || p[1] > y1 + TINY) continue;
      if (cross2(a, b, p) >= -TINY && cross2(b, c, p) >= -TINY && cross2(c, a, p) >= -TINY) return false;
    }
    return true;
  };

  let remaining = n;
  let i = 0;
  let misses = 0;
  while (remaining > 3) {
    if (isEar(i)) {
      tris.push(poly[prev[i]], poly[i], poly[next[i]]);
      next[prev[i]] = next[i];
      prev[next[i]] = prev[i];
      remaining--;
      misses = 0;
      // Skipping a vertex spreads the cuts and avoids long fans.
      i = next[next[i]];
      continue;
    }
    i = next[i];
    if (++misses > remaining) {
      // Numerically stuck: cut the flattest corner. The mesh stays closed.
      let best = i;
      let bestArea = Infinity;
      for (let k = i, c = 0; c < remaining; c++, k = next[k]) {
        const ar = Math.abs(area(k));
        if (ar < bestArea) {
          bestArea = ar;
          best = k;
        }
      }
      tris.push(poly[prev[best]], poly[best], poly[next[best]]);
      next[prev[best]] = next[best];
      prev[next[best]] = prev[best];
      remaining--;
      misses = 0;
      i = next[best];
    }
  }
  tris.push(poly[prev[i]], poly[i], poly[next[i]]);
  return tris;
}
