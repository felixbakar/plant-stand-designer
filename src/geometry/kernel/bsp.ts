import { dot, type Vec3 } from '../../core/math';
import { EPS, Side, splitPolygon, type Plane, type Polygon } from './polygon';

/**
 * Binary space partition of a closed solid. Leaves are either inside or
 * outside; polygons themselves are not stored, only their planes.
 */
export interface BspNode {
  plane: Plane;
  front: BspNode | null; // null = outside
  back: BspNode | null; // null = inside
}

export const enum Where {
  Outside,
  Inside,
  /** On the surface, facing the same way as the solid's own surface. */
  OnSame,
  /** On the surface, facing the opposite way. */
  OnOpposite,
}

export interface Fragment {
  poly: Polygon;
  where: Where;
}

/** Picks the candidate plane that splits the fewest polygons and balances best. */
function choosePlane(polys: Polygon[]): Plane {
  const samples = Math.min(7, polys.length);
  const step = polys.length / samples;
  let best = polys[0].plane;
  let bestScore = Infinity;
  for (let s = 0; s < samples; s++) {
    const plane = polys[Math.floor(s * step)].plane;
    let front = 0;
    let back = 0;
    let split = 0;
    const limit = Math.min(polys.length, 200);
    const stride = polys.length / limit;
    for (let i = 0; i < limit; i++) {
      const p = polys[Math.floor(i * stride)];
      let side = 0;
      for (const v of p.v) {
        const d = dot(plane.n, v) - plane.w;
        if (d > EPS) side |= Side.Front;
        else if (d < -EPS) side |= Side.Back;
      }
      if (side === Side.Spanning) split++;
      else if (side === Side.Front) front++;
      else if (side === Side.Back) back++;
    }
    const score = split * 8 + Math.abs(front - back);
    if (score < bestScore) {
      bestScore = score;
      best = plane;
    }
  }
  return best;
}

/** Far above any real part. Stops a runaway shape before it fills the memory. */
const MAX_NODES = 300_000;

export function buildBsp(polys: Polygon[]): BspNode | null {
  if (polys.length === 0) return null;
  const root: BspNode = { plane: choosePlane(polys), front: null, back: null };
  const stack: { node: BspNode; polys: Polygon[] }[] = [{ node: root, polys }];
  let nodes = 0;
  while (stack.length > 0) {
    if (++nodes > MAX_NODES) throw new Error('Formen är för komplicerad att räkna ut.');
    const { node, polys: list } = stack.pop()!;
    const front: Polygon[] = [];
    const back: Polygon[] = [];
    for (const p of list) {
      // Welding may leave a polygon slightly off its own plane. It still counts
      // as lying on it; otherwise it would be divided by that plane for ever.
      if (p.plane === node.plane) continue;
      const r = splitPolygon(node.plane, p);
      if (r.side === Side.Front) front.push(p);
      else if (r.side === Side.Back) back.push(p);
      else if (r.side === Side.Spanning) {
        if (r.front) front.push(r.front);
        if (r.back) back.push(r.back);
      }
    }
    if (front.length > 0) {
      node.front = { plane: choosePlane(front), front: null, back: null };
      stack.push({ node: node.front, polys: front });
    }
    if (back.length > 0) {
      node.back = { plane: choosePlane(back), front: null, back: null };
      stack.push({ node: node.back, polys: back });
    }
  }
  return root;
}

/** Splits a polygon into fragments that are each entirely in, out or on the solid. */
export function classify(node: BspNode | null, poly: Polygon, leaf: Where, out: Fragment[]): void {
  let current = node;
  let p = poly;
  let where = leaf;
  while (current) {
    const r = splitPolygon(current.plane, p);
    if (r.side === Side.Front) {
      where = Where.Outside;
      current = current.front;
    } else if (r.side === Side.Back) {
      where = Where.Inside;
      current = current.back;
    } else if (r.side === Side.Spanning) {
      if (r.front) classify(current.front, r.front, Where.Outside, out);
      if (!r.back) return;
      p = r.back;
      where = Where.Inside;
      current = current.back;
    } else {
      // Coplanar with the node: look at both sides. Where they differ the
      // fragment lies on the solid's surface.
      const sameWay = dot(current.plane.n, p.plane.n) > 0;
      const frontSide: Fragment[] = [];
      classify(current.front, p, Where.Outside, frontSide);
      for (const f of frontSide) {
        const backSide: Fragment[] = [];
        classify(current.back, f.poly, Where.Inside, backSide);
        for (const b of backSide) {
          if (f.where === Where.Outside && b.where === Where.Inside) {
            out.push({ poly: b.poly, where: sameWay ? Where.OnSame : Where.OnOpposite });
          } else if (f.where === Where.Inside && b.where === Where.Outside) {
            out.push({ poly: b.poly, where: sameWay ? Where.OnOpposite : Where.OnSame });
          } else if (f.where === b.where) {
            out.push({ poly: b.poly, where: b.where });
          } else {
            // One side already reports a surface: keep the more specific answer.
            out.push({ poly: b.poly, where: f.where >= Where.OnSame ? f.where : b.where });
          }
        }
      }
      return;
    }
  }
  out.push({ poly: p, where });
}

/** Ray-casting point-in-solid test for solids given as polygon soup. */
export function pointInside(polys: Polygon[], p: Vec3): boolean {
  // An irrational-looking direction avoids hitting edges in practice.
  const d: Vec3 = [0.8017837257372732, 0.2672612419124244 + 0.01337, 0.5345224838248488 - 0.00791];
  let crossings = 0;
  for (const poly of polys) {
    const { n, w } = poly.plane;
    const denom = dot(n, d);
    if (Math.abs(denom) < 1e-12) continue;
    const t = (w - dot(n, p)) / denom;
    if (t <= 0) continue;
    const q: Vec3 = [p[0] + d[0] * t, p[1] + d[1] * t, p[2] + d[2] * t];
    let inside = true;
    for (let i = 0; i < poly.v.length; i++) {
      const a = poly.v[i];
      const b = poly.v[(i + 1) % poly.v.length];
      const ex = b[0] - a[0];
      const ey = b[1] - a[1];
      const ez = b[2] - a[2];
      const px = q[0] - a[0];
      const py = q[1] - a[1];
      const pz = q[2] - a[2];
      const c = (ey * pz - ez * py) * n[0] + (ez * px - ex * pz) * n[1] + (ex * py - ey * px) * n[2];
      if (c < 0) {
        inside = false;
        break;
      }
    }
    if (inside) crossings++;
  }
  return crossings % 2 === 1;
}
