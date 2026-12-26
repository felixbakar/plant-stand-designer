import { boxesOverlap, transformDir, transformPoint, type Box3, type Mat4 } from '../../core/math';
import { buildBsp, classify, pointInside, Where, type BspNode, type Fragment } from './bsp';
import { flipPolygon, polygonBounds, Side, splitPolygon, type Plane, type Polygon } from './polygon';

/** A closed solid as a soup of convex polygons with outward normals. */
export type Solid = Polygon[];

const BOX_MARGIN = 1;

export function solidBounds(s: Solid): Box3 {
  const b: Box3 = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  for (const p of s) {
    for (const v of p.v) {
      for (let i = 0; i < 3; i++) {
        if (v[i] < b.min[i]) b.min[i] = v[i];
        if (v[i] > b.max[i]) b.max[i] = v[i];
      }
    }
  }
  return b;
}

export function transformSolid(s: Solid, m: Mat4): Solid {
  return s.map((p) => {
    const v = p.v.map((q) => transformPoint(m, q));
    const n = transformDir(m, p.plane.n);
    return { v, plane: { n, w: n[0] * v[0][0] + n[1] * v[0][1] + n[2] * v[0][2] } };
  });
}

function boxPlanes(b: Box3): Plane[] {
  return [
    { n: [1, 0, 0], w: b.max[0] },
    { n: [-1, 0, 0], w: -b.min[0] },
    { n: [0, 1, 0], w: b.max[1] },
    { n: [0, -1, 0], w: -b.min[1] },
    { n: [0, 0, 1], w: b.max[2] },
    { n: [0, 0, -1], w: -b.min[2] },
  ];
}

/**
 * Separates a solid's surface into the part inside a box and the rest. Boolean
 * operations only need to look at the local part, which keeps small features
 * on large parts fast.
 */
function localise(s: Solid, box: Box3): { local: Solid; rest: Solid } {
  const planes = boxPlanes(box);
  const local: Solid = [];
  const rest: Solid = [];
  for (const poly of s) {
    if (!boxesOverlap(polygonBounds(poly), box, -1e-6)) {
      rest.push(poly);
      continue;
    }
    let p: Polygon | undefined = poly;
    for (const plane of planes) {
      if (!p) break;
      const r = splitPolygon(plane, p);
      if (r.side === Side.Front) {
        rest.push(p);
        p = undefined;
      } else if (r.side === Side.Spanning) {
        if (r.front) rest.push(r.front);
        p = r.back;
      }
    }
    if (p) local.push(p);
  }
  return { local, rest };
}

function fragments(polys: Solid, tree: BspNode | null, fallback: Where): Fragment[] {
  const out: Fragment[] = [];
  for (const p of polys) {
    if (tree) classify(tree, p, Where.Outside, out);
    else out.push({ poly: p, where: fallback });
  }
  return out;
}

type Op = 'union' | 'subtract' | 'intersect';

function boolean(op: Op, a: Solid, b: Solid): Solid {
  if (b.length === 0) return op === 'intersect' ? [] : a;
  if (a.length === 0) return op === 'union' ? b : [];
  const boxB = solidBounds(b);
  if (!boxesOverlap(solidBounds(a), boxB, -1e-4)) {
    if (op === 'union') return a.concat(b);
    return op === 'subtract' ? a : [];
  }
  const grown: Box3 = {
    min: [boxB.min[0] - BOX_MARGIN, boxB.min[1] - BOX_MARGIN, boxB.min[2] - BOX_MARGIN],
    max: [boxB.max[0] + BOX_MARGIN, boxB.max[1] + BOX_MARGIN, boxB.max[2] + BOX_MARGIN],
  };
  const { local, rest } = localise(a, grown);
  const treeA = buildBsp(local);
  const treeB = buildBsp(b);
  // With no surface of A nearby, B lies entirely inside or outside A.
  const bInA = treeA ? Where.Outside : pointInside(a, b[0].v[0]) ? Where.Inside : Where.Outside;

  const fa = fragments(local, treeB, Where.Outside);
  const fb = fragments(b, treeA, bInA);
  const out: Solid = op === 'intersect' ? [] : rest;
  for (const { poly, where } of fa) {
    const keep =
      op === 'union'
        ? where === Where.Outside || where === Where.OnSame
        : op === 'subtract'
          ? where === Where.Outside || where === Where.OnOpposite
          : where === Where.Inside || where === Where.OnSame;
    if (keep) out.push(poly);
  }
  for (const { poly, where } of fb) {
    if (op === 'union') {
      if (where === Where.Outside) out.push(poly);
    } else if (where === Where.Inside) {
      out.push(op === 'subtract' ? flipPolygon(poly) : poly);
    }
  }
  return out;
}

export const union = (a: Solid, b: Solid): Solid => boolean('union', a, b);
export const subtract = (a: Solid, b: Solid): Solid => boolean('subtract', a, b);
export const intersect = (a: Solid, b: Solid): Solid => boolean('intersect', a, b);
