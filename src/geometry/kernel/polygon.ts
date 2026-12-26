import { cross, dot, growBox, emptyBox, normalize, sub, type Box3, type Vec3 } from '../../core/math';

/**
 * Classification tolerance in millimetres. Points closer to a plane than this
 * are treated as lying on it. Double precision leaves plenty of head-room for
 * models of a few metres.
 */
export const EPS = 1e-5;

export interface Plane {
  /** Unit normal. */
  n: Vec3;
  /** Signed distance from the origin: dot(n, p) = w for points on the plane. */
  w: number;
}

/** Convex, planar polygon. Vertices are counter-clockwise seen from outside. */
export interface Polygon {
  v: Vec3[];
  plane: Plane;
}

export const planeFromPoints = (a: Vec3, b: Vec3, c: Vec3): Plane => {
  const n = normalize(cross(sub(b, a), sub(c, a)));
  return { n, w: dot(n, a) };
};

export const flipPlane = (p: Plane): Plane => ({ n: [-p.n[0], -p.n[1], -p.n[2]], w: -p.w });

export const flipPolygon = (p: Polygon): Polygon => ({ v: p.v.slice().reverse(), plane: flipPlane(p.plane) });

/** Newell normal; robust for polygons that start with collinear vertices. */
export function polygon(v: Vec3[]): Polygon {
  let nx = 0;
  let ny = 0;
  let nz = 0;
  for (let i = 0; i < v.length; i++) {
    const a = v[i];
    const b = v[(i + 1) % v.length];
    nx += (a[1] - b[1]) * (a[2] + b[2]);
    ny += (a[2] - b[2]) * (a[0] + b[0]);
    nz += (a[0] - b[0]) * (a[1] + b[1]);
  }
  const n = normalize([nx, ny, nz]);
  let w = 0;
  for (const p of v) w += dot(n, p);
  return { v, plane: { n, w: w / v.length } };
}

export function polygonBounds(p: Polygon): Box3 {
  const b = emptyBox();
  for (const q of p.v) growBox(b, q);
  return b;
}

export const enum Side {
  Coplanar = 0,
  Front = 1,
  Back = 2,
  Spanning = 3,
}

export interface SplitResult {
  side: Side;
  front?: Polygon;
  back?: Polygon;
}

/** Splits a convex polygon by a plane. Child polygons keep the original plane. */
export function splitPolygon(plane: Plane, poly: Polygon): SplitResult {
  const { n, w } = plane;
  const count = poly.v.length;
  const dist = new Float64Array(count);
  let side = 0;
  for (let i = 0; i < count; i++) {
    const p = poly.v[i];
    const d = n[0] * p[0] + n[1] * p[1] + n[2] * p[2] - w;
    dist[i] = d;
    if (d > EPS) side |= Side.Front;
    else if (d < -EPS) side |= Side.Back;
  }
  if (side !== Side.Spanning) return { side };

  const f: Vec3[] = [];
  const b: Vec3[] = [];
  for (let i = 0; i < count; i++) {
    const j = (i + 1) % count;
    const di = dist[i];
    const dj = dist[j];
    const vi = poly.v[i];
    const vj = poly.v[j];
    if (di >= -EPS) f.push(vi);
    if (di <= EPS) b.push(vi);
    if ((di > EPS && dj < -EPS) || (di < -EPS && dj > EPS)) {
      const t = di / (di - dj);
      const m: Vec3 = [
        vi[0] + (vj[0] - vi[0]) * t,
        vi[1] + (vj[1] - vi[1]) * t,
        vi[2] + (vj[2] - vi[2]) * t,
      ];
      f.push(m);
      b.push(m);
    }
  }
  return {
    side,
    front: f.length >= 3 ? { v: f, plane: poly.plane } : undefined,
    back: b.length >= 3 ? { v: b, plane: poly.plane } : undefined,
  };
}
