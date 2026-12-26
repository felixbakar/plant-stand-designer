import type { Vec3 } from '../core/math';
import type { Solid } from './kernel/csg';
import { polygon } from './kernel/polygon';
import { signedArea, triangulate, type Point2 } from './kernel/triangulate';

/** Axis-aligned box. */
export function box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Solid {
  const v = (x: number, y: number, z: number): Vec3 => [x, y, z];
  return [
    polygon([v(x0, y0, z1), v(x1, y0, z1), v(x1, y1, z1), v(x0, y1, z1)]),
    polygon([v(x0, y1, z0), v(x1, y1, z0), v(x1, y0, z0), v(x0, y0, z0)]),
    polygon([v(x0, y0, z0), v(x1, y0, z0), v(x1, y0, z1), v(x0, y0, z1)]),
    polygon([v(x1, y1, z0), v(x0, y1, z0), v(x0, y1, z1), v(x1, y1, z1)]),
    polygon([v(x1, y0, z0), v(x1, y1, z0), v(x1, y1, z1), v(x1, y0, z1)]),
    polygon([v(x0, y1, z0), v(x0, y0, z0), v(x0, y0, z1), v(x0, y1, z1)]),
  ];
}

const isConvex = (pts: Point2[]): boolean => {
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const c = pts[(i + 2) % pts.length];
    if ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) < -1e-9) return false;
  }
  return true;
};

/** Extrudes a simple 2D outline between two heights. */
export function prism(outline: Point2[], z0: number, z1: number): Solid {
  const ids = outline.map((_, i) => i);
  const pts = signedArea(ids, outline) < 0 ? outline.slice().reverse() : outline;
  const out: Solid = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    out.push(polygon([[a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1]]));
  }
  if (isConvex(pts)) {
    out.push(polygon(pts.map((p): Vec3 => [p[0], p[1], z1])));
    out.push(polygon(pts.map((p): Vec3 => [p[0], p[1], z0]).reverse()));
  } else {
    const t = triangulate(ids, [], pts);
    for (let i = 0; i < t.length; i += 3) {
      const tri = [pts[t[i]], pts[t[i + 1]], pts[t[i + 2]]];
      out.push(polygon(tri.map((p): Vec3 => [p[0], p[1], z1])));
      out.push(polygon(tri.map((p): Vec3 => [p[0], p[1], z0]).reverse()));
    }
  }
  return out;
}

export function circle(r: number, segments: number, cx = 0, cy = 0): Point2[] {
  return Array.from({ length: segments }, (_, i): Point2 => {
    // Half-step phase gives flat sides on the axes, which prints cleaner.
    const a = ((i + 0.5) / segments) * Math.PI * 2;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  });
}

/** Segment count that keeps the facet error of a circle below 0.05 mm. */
export const circleSegments = (r: number): number => {
  const step = 2 * Math.acos(Math.max(0, 1 - 0.05 / Math.max(r, 0.1)));
  return Math.min(64, Math.max(12, Math.ceil((Math.PI * 2) / step / 4) * 4));
};

export const cylinder = (r: number, z0: number, z1: number, segments = circleSegments(r)): Solid =>
  prism(circle(r, segments), z0, z1);

/** Truncated cone along Z, for example a countersink. */
export function cone(r0: number, r1: number, z0: number, z1: number, segments = circleSegments(Math.max(r0, r1))): Solid {
  const a = circle(r0, segments);
  const b = circle(r1, segments);
  const out: Solid = [];
  for (let i = 0; i < segments; i++) {
    const j = (i + 1) % segments;
    out.push(polygon([[a[i][0], a[i][1], z0], [a[j][0], a[j][1], z0], [b[j][0], b[j][1], z1], [b[i][0], b[i][1], z1]]));
  }
  out.push(polygon(b.map((p): Vec3 => [p[0], p[1], z1])));
  out.push(polygon(a.map((p): Vec3 => [p[0], p[1], z0]).reverse()));
  return out;
}

/** Box with a chamfer around its top edge, used for tenon tips. */
export function chamferedBox(
  x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, c: number,
): Solid {
  const zc = z1 - c;
  const lo: Vec3[] = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]];
  const mid: Vec3[] = [[x0, y0, zc], [x1, y0, zc], [x1, y1, zc], [x0, y1, zc]];
  const hi: Vec3[] = [[x0 + c, y0 + c, z1], [x1 - c, y0 + c, z1], [x1 - c, y1 - c, z1], [x0 + c, y1 - c, z1]];
  const out: Solid = [polygon(lo.slice().reverse()), polygon(hi)];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    out.push(polygon([lo[i], lo[j], mid[j], mid[i]]));
    out.push(polygon([mid[i], mid[j], hi[j], hi[i]]));
  }
  return out;
}
