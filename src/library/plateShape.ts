import type { PlatformParams } from '../core/types';

/** Outline helpers for plates, which are rectangles or L-shapes. */
export type Corner = PlatformParams['notchCorner'];
export type Point2 = [number, number];
export type Rect = [x0: number, x1: number, y0: number, y1: number];

type Shape = Pick<PlatformParams, 'width' | 'depth' | 'shape' | 'sideArm' | 'backArm' | 'notchCorner'>;

/** Direction from the centre towards the missing corner. */
export const cornerSigns = (c: Corner): Point2 => [c === 'fr' || c === 'br' ? 1 : -1, c === 'br' || c === 'bl' ? 1 : -1];

/** Size of the cut-out. Arms are at least 40 mm wide and the opening at least 20 mm. */
export function notchSize(p: Shape): Point2 {
  if (p.shape !== 'l') return [0, 0];
  return [Math.max(20, p.width - Math.max(40, p.sideArm)), Math.max(20, p.depth - Math.max(40, p.backArm))];
}

/** Thickness of the raised rim. */
export const lipWidth = (p: Pick<PlatformParams, 'ribWidth' | 'lip'>): number => (p.lip > 0 ? Math.max(2.4, p.ribWidth) : 0);

/** The missing rectangle of an L-shape. */
export function notchRect(p: Shape): Rect | null {
  const [nw, nd] = notchSize(p);
  if (nw <= 0 || nd <= 0) return null;
  const [sx, sy] = cornerSigns(p.notchCorner);
  const x = (sx * p.width) / 2;
  const y = (sy * p.depth) / 2;
  return [Math.min(x, x - sx * nw), Math.max(x, x - sx * nw), Math.min(y, y - sy * nd), Math.max(y, y - sy * nd)];
}

/** Is a point on the plate, at least `inset` from every edge? */
export function onPlate(p: Shape, x: number, y: number, inset = 0): boolean {
  if (Math.abs(x) > p.width / 2 - inset || Math.abs(y) > p.depth / 2 - inset) return false;
  const n = notchRect(p);
  return !n || x <= n[0] - inset || x >= n[1] + inset || y <= n[2] - inset || y >= n[3] + inset;
}

/** Outline counter-clockwise, starting in the corner opposite the cut-out. */
export function plateOutline(p: Shape): Point2[] {
  const hw = p.width / 2;
  const hd = p.depth / 2;
  if (!notchRect(p)) return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]];
  const [nw, nd] = notchSize(p);
  const [sx, sy] = cornerSigns(p.notchCorner);
  const pts: Point2[] = [[-hw, -hd], [hw, -hd], [hw, hd - nd], [hw - nw, hd - nd], [hw - nw, hd], [-hw, hd]].map(([x, y]) => [x * sx, y * sy]);
  return sx * sy > 0 ? pts : pts.reverse();
}

/** The plate as one or two rectangles that do not overlap. */
export function plateRects(p: Shape): Rect[] {
  const hw = p.width / 2;
  const hd = p.depth / 2;
  const n = notchRect(p);
  if (!n) return [[-hw, hw, -hd, hd]];
  const [, sy] = cornerSigns(p.notchCorner);
  const full: Rect = sy > 0 ? [-hw, hw, -hd, n[2]] : [-hw, hw, n[3], hd];
  const arm: Rect = n[1] >= hw - 1e-6 ? [-hw, n[0], n[2], n[3]] : [n[1], hw, n[2], n[3]];
  return [full, arm];
}

export const plateArea = (p: Shape): number => plateRects(p).reduce((s, r) => s + (r[1] - r[0]) * (r[3] - r[2]), 0);

/** Centre of area, where an even load acts. */
export function plateCentre(p: Shape): Point2 {
  const total = plateArea(p);
  let x = 0;
  let y = 0;
  for (const r of plateRects(p)) {
    const a = (r[1] - r[0]) * (r[3] - r[2]);
    x += (a * (r[0] + r[1])) / 2;
    y += (a * (r[2] + r[3])) / 2;
  }
  return [x / total, y / total];
}

/** Spots for posts: every corner moved inwards by the given distances. */
export function plateCorners(p: Shape, dx: number, dy: number): Point2[] {
  const pts = plateOutline(p);
  return pts.map(([x, y], i): Point2 => {
    const prev = pts[(i + pts.length - 1) % pts.length];
    const next = pts[(i + 1) % pts.length];
    // Inward normals of the two edges that meet here (counter-clockwise outline).
    let nx = 0;
    let ny = 0;
    for (const [a, b] of [[prev, [x, y]], [[x, y], next]] as [Point2, Point2][]) {
      const ex = b[0] - a[0];
      const ey = b[1] - a[1];
      if (Math.abs(ex) > Math.abs(ey)) ny = Math.sign(ex);
      else nx = -Math.sign(ey);
    }
    return [x + nx * dx, y + ny * dy];
  });
}

/** Stretch along one outer side that has plate material behind it. */
export function sideRange(p: Shape, axis: 0 | 1, sign: 1 | -1): Point2 {
  const half = axis === 0 ? p.depth / 2 : p.width / 2;
  const n = notchRect(p);
  if (!n || cornerSigns(p.notchCorner)[axis] !== sign) return [-half, half];
  const [a, b] = axis === 0 ? [n[2], n[3]] : [n[0], n[1]];
  return b >= half - 1e-6 ? [-half, a] : [b, half];
}
