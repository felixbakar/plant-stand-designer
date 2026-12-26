export interface Point {
  x: number;
  y: number;
}

/**
 * Distributes a vertical load over supports of a rigid plate. With three or
 * more supports that are not in line this is the classic pile-group formula.
 */
export function distribute(load: number, at: Point, supports: Point[]): number[] {
  const n = supports.length;
  if (n === 0) return [];
  if (n === 1) return [load];
  const cx = supports.reduce((s, p) => s + p.x, 0) / n;
  const cy = supports.reduce((s, p) => s + p.y, 0) / n;
  let ixx = 0;
  let iyy = 0;
  let ixy = 0;
  for (const p of supports) {
    ixx += (p.x - cx) ** 2;
    iyy += (p.y - cy) ** 2;
    ixy += (p.x - cx) * (p.y - cy);
  }
  const mx = load * (at.x - cx);
  const my = load * (at.y - cy);
  const det = ixx * iyy - ixy * ixy;
  const scale = Math.max(ixx, iyy);
  if (det > 1e-6 * scale * scale) {
    const a = (mx * iyy - my * ixy) / det;
    const b = (my * ixx - mx * ixy) / det;
    return supports.map((p) => load / n + a * (p.x - cx) + b * (p.y - cy));
  }
  // Supports in a line: balance along the line only.
  const angle = 0.5 * Math.atan2(2 * ixy, ixx - iyy);
  const ux = Math.cos(angle);
  const uy = Math.sin(angle);
  const t = supports.map((p) => (p.x - cx) * ux + (p.y - cy) * uy);
  const it = t.reduce((s, v) => s + v * v, 0);
  const m = mx * ux + my * uy;
  return t.map((v) => load / n + (it > 1e-9 ? (m * v) / it : 0));
}

/** Convex hull, counter-clockwise. */
export function convexHull(points: Point[]): Point[] {
  const p = points.slice().sort((a, b) => a.x - b.x || a.y - b.y);
  if (p.length < 3) return p;
  const cross = (o: Point, a: Point, b: Point): number => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const half = (list: Point[]): Point[] => {
    const out: Point[] = [];
    for (const q of list) {
      while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], q) <= 0) out.pop();
      out.push(q);
    }
    out.pop();
    return out;
  };
  return [...half(p), ...half(p.slice().reverse())];
}

/** Signed distance from a point to the hull's nearest edge. Negative = outside. */
export function insideDistance(p: Point, hull: Point[]): number {
  if (hull.length === 0) return -Infinity;
  if (hull.length < 3) {
    const a = hull[0];
    const b = hull[hull.length - 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
    return -Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
  }
  let min = Infinity;
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i];
    const b = hull[(i + 1) % hull.length];
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    min = Math.min(min, ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / l);
  }
  return min;
}
