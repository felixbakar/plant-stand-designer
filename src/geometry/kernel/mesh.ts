import type { Vec3 } from '../../core/math';
import type { Solid } from './csg';
import type { Plane } from './polygon';
import { pointInLoop, signedArea, triangulate, type Point2 } from './triangulate';

/** Watertight indexed triangle mesh. */
export interface Mesh {
  /** xyz triplets in millimetres. */
  positions: Float64Array;
  /** Vertex index triplets, counter-clockwise from outside. */
  indices: Uint32Array;
  /** Face group per triangle; triangles of one flat face share a group. */
  groups: Uint32Array;
}

/** Vertices closer than this are the same vertex. */
export const WELD = 1e-4;

class Welder {
  readonly points: Vec3[] = [];
  private readonly cells = new Map<string, number[]>();
  private readonly size = WELD * 8;

  add(p: Vec3): number {
    const s = this.size;
    const cx = Math.floor(p[0] / s);
    const cy = Math.floor(p[1] / s);
    const cz = Math.floor(p[2] / s);
    const near = (v: number, c: number): number[] => {
      const f = v / s - c;
      return f < 0.13 ? [c, c - 1] : f > 0.87 ? [c, c + 1] : [c];
    };
    for (const x of near(p[0], cx)) {
      for (const y of near(p[1], cy)) {
        for (const z of near(p[2], cz)) {
          const cell = this.cells.get(`${x},${y},${z}`);
          if (!cell) continue;
          for (const i of cell) {
            const q = this.points[i];
            if (Math.abs(q[0] - p[0]) < WELD && Math.abs(q[1] - p[1]) < WELD && Math.abs(q[2] - p[2]) < WELD) return i;
          }
        }
      }
    }
    const id = this.points.length;
    this.points.push(p);
    const key = `${cx},${cy},${cz}`;
    const cell = this.cells.get(key);
    if (cell) cell.push(id);
    else this.cells.set(key, [id]);
    return id;
  }
}

/** Finds the welded vertices that lie on the interior of an edge. */
class EdgeSplitter {
  private readonly order: Uint32Array[];
  private readonly sorted: Float64Array[];
  private readonly cache = new Map<number, number[]>();

  constructor(private readonly pts: Vec3[]) {
    this.order = [0, 1, 2].map((axis) => {
      const idx = Uint32Array.from(pts, (_, i) => i);
      return idx.sort((a, b) => pts[a][axis] - pts[b][axis]);
    });
    this.sorted = this.order.map((o, axis) => Float64Array.from(o, (i) => pts[i][axis]));
  }

  private lowerBound(axis: number, value: number): number {
    const arr = this.sorted[axis];
    let lo = 0;
    let hi = arr.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (arr[mid] < value) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  /** Interior vertices ordered from a to b. */
  split(a: number, b: number): number[] {
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    const key = lo * this.pts.length + hi;
    let mid = this.cache.get(key);
    if (!mid) {
      mid = this.find(lo, hi);
      this.cache.set(key, mid);
    }
    return a < b ? mid : mid.slice().reverse();
  }

  private find(a: number, b: number): number[] {
    const p = this.pts[a];
    const q = this.pts[b];
    const d: Vec3 = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
    const len2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
    const len = Math.sqrt(len2);
    let from = 0;
    let to = Infinity;
    let axis = 0;
    for (let i = 0; i < 3; i++) {
      const s = this.lowerBound(i, Math.min(p[i], q[i]) - WELD);
      const e = this.lowerBound(i, Math.max(p[i], q[i]) + WELD);
      if (e - s < to - from) {
        from = s;
        to = e;
        axis = i;
      }
    }
    const hits: { t: number; i: number }[] = [];
    const order = this.order[axis];
    for (let k = from; k < to; k++) {
      const i = order[k];
      if (i === a || i === b) continue;
      const r = this.pts[i];
      const x = r[0] - p[0];
      const y = r[1] - p[1];
      const z = r[2] - p[2];
      const t = (x * d[0] + y * d[1] + z * d[2]) / len2;
      if (t <= 0 || t >= 1) continue;
      const ex = x - d[0] * t;
      const ey = y - d[1] * t;
      const ez = z - d[2] * t;
      if (ex * ex + ey * ey + ez * ez < WELD * WELD && t * len > WELD * 0.5 && (1 - t) * len > WELD * 0.5) {
        hits.push({ t, i });
      }
    }
    return hits.sort((x, y) => x.t - y.t).map((h) => h.i);
  }
}

interface FaceGroup {
  plane: Plane;
  /** Directed atomic edges that survive cancellation. */
  edges: Map<number, number>;
}

/** The offsets keep "round" plane values away from the rounding boundaries. */
const planeKey = (p: Plane): string =>
  `${Math.round(p.n[0] * 2e4 + 0.3137)}|${Math.round(p.n[1] * 2e4 + 0.3137)}|${Math.round(p.n[2] * 2e4 + 0.3137)}|${Math.round(p.w * 500 + 0.3137)}`;

/** Follows directed edges into closed loops, keeping the face on the left. */
function traceLoops(edges: [number, number][], pts: Point2[]): number[][] {
  const out = new Map<number, number[]>();
  for (const [a, b] of edges) {
    const list = out.get(a);
    if (list) list.push(b);
    else out.set(a, [b]);
  }
  const loops: number[][] = [];
  const take = (a: number, i: number): number => {
    const list = out.get(a)!;
    const b = list[i];
    list.splice(i, 1);
    if (list.length === 0) out.delete(a);
    return b;
  };
  while (out.size > 0) {
    const start = out.keys().next().value as number;
    const loop: number[] = [start];
    let from = start;
    let at = take(start, 0);
    while (at !== start) {
      loop.push(at);
      const list = out.get(at);
      if (!list) break; // open chain; reported by the validator
      let pick = 0;
      if (list.length > 1) {
        const back = Math.atan2(pts[from][1] - pts[at][1], pts[from][0] - pts[at][0]);
        let best = Infinity;
        for (let i = 0; i < list.length; i++) {
          const ang = Math.atan2(pts[list[i]][1] - pts[at][1], pts[list[i]][0] - pts[at][0]);
          let cw = back - ang;
          while (cw <= 1e-9) cw += Math.PI * 2;
          if (cw < best) {
            best = cw;
            pick = i;
          }
        }
      }
      const nextVertex = take(at, pick);
      from = at;
      at = nextVertex;
    }
    loops.push(loop);
  }
  // A loop that passes through the same vertex twice is really several loops.
  return loops.flatMap(splitAtRepeats);
}

function splitAtRepeats(loop: number[]): number[][] {
  const out: number[][] = [];
  const stack: number[] = [];
  const seen = new Map<number, number>();
  for (const v of loop) {
    const at = seen.get(v);
    if (at !== undefined) {
      const inner = stack.splice(at);
      for (const i of inner) seen.delete(i);
      out.push(inner);
    }
    seen.set(v, stack.length);
    stack.push(v);
  }
  if (stack.length > 0) out.push(stack);
  return out;
}

function projectionBasis(n: Vec3): [Vec3, Vec3] {
  const ref: Vec3 = Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  let u: Vec3 = [ref[1] * n[2] - ref[2] * n[1], ref[2] * n[0] - ref[0] * n[2], ref[0] * n[1] - ref[1] * n[0]];
  const l = Math.hypot(u[0], u[1], u[2]);
  u = [u[0] / l, u[1] / l, u[2] / l];
  const v: Vec3 = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
  return [u, v];
}

/**
 * Turns a polygon soup into a clean, watertight mesh:
 *
 * 1. Weld vertices.
 * 2. Split every edge at vertices that lie on it (removes T-junctions).
 * 3. Per plane, cancel edges shared by neighbouring fragments, which merges
 *    them into whole faces.
 * 4. Drop vertices that no longer mark a corner anywhere.
 * 5. Triangulate the faces using exactly the shared boundary vertices.
 */
export function toMesh(solid: Solid): Mesh {
  const welder = new Welder();
  const faces: { plane: Plane; ids: number[] }[] = [];
  for (const p of solid) {
    const ids: number[] = [];
    for (const v of p.v) {
      const id = welder.add(v);
      if (ids[ids.length - 1] !== id) ids.push(id);
    }
    while (ids.length > 1 && ids[0] === ids[ids.length - 1]) ids.pop();
    if (ids.length >= 3) faces.push({ plane: p.plane, ids });
  }
  const pts = welder.points;
  const n = pts.length;
  const splitter = new EdgeSplitter(pts);

  const groups = new Map<string, FaceGroup>();
  for (const f of faces) {
    const key = planeKey(f.plane);
    let g = groups.get(key);
    if (!g) {
      g = { plane: f.plane, edges: new Map() };
      groups.set(key, g);
    }
    for (let i = 0; i < f.ids.length; i++) {
      const a = f.ids[i];
      const b = f.ids[(i + 1) % f.ids.length];
      const chain = [a, ...splitter.split(a, b), b];
      for (let k = 0; k + 1 < chain.length; k++) {
        const fwd = chain[k] * n + chain[k + 1];
        const rev = chain[k + 1] * n + chain[k];
        const r = g.edges.get(rev);
        if (r !== undefined) {
          if (r === 1) g.edges.delete(rev);
          else g.edges.set(rev, r - 1);
        } else {
          g.edges.set(fwd, (g.edges.get(fwd) ?? 0) + 1);
        }
      }
    }
  }

  const neighbours: Set<number>[] = Array.from({ length: n }, () => new Set<number>());
  for (const g of groups.values()) {
    for (const e of g.edges.keys()) {
      const a = Math.floor(e / n);
      const b = e % n;
      neighbours[a].add(b);
      neighbours[b].add(a);
    }
  }
  const removable = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (neighbours[i].size !== 2) continue;
    const [a, b] = [...neighbours[i]].map((k) => pts[k]);
    const p = pts[i];
    const ux = p[0] - a[0];
    const uy = p[1] - a[1];
    const uz = p[2] - a[2];
    const vx = b[0] - p[0];
    const vy = b[1] - p[1];
    const vz = b[2] - p[2];
    const c = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    const lu = Math.hypot(ux, uy, uz);
    const lv = Math.hypot(vx, vy, vz);
    if (ux * vx + uy * vy + uz * vz > 0 && c <= 1e-6 * lu * lv + WELD * 0.05 * Math.min(lu, lv)) removable[i] = 1;
  }

  const tris: number[] = [];
  const triGroup: number[] = [];
  let groupId = 0;
  for (const g of groups.values()) {
    if (g.edges.size === 0) continue;
    const [u, v] = projectionBasis(g.plane.n);
    const local = new Map<number, number>();
    const ids: number[] = [];
    const flat: Point2[] = [];
    const localId = (i: number): number => {
      let l = local.get(i);
      if (l === undefined) {
        l = ids.length;
        local.set(i, l);
        ids.push(i);
        const p = pts[i];
        flat.push([u[0] * p[0] + u[1] * p[1] + u[2] * p[2], v[0] * p[0] + v[1] * p[1] + v[2] * p[2]]);
      }
      return l;
    };
    const edges: [number, number][] = [];
    for (const [e, count] of g.edges) {
      const a = localId(Math.floor(e / n));
      const b = localId(e % n);
      for (let c = 0; c < count; c++) edges.push([a, b]);
    }
    const loops = traceLoops(edges, flat)
      .map((l) => l.filter((i) => !removable[ids[i]]))
      .filter((l) => l.length >= 3);
    const outers: { loop: number[]; area: number; holes: number[][] }[] = [];
    const holes: number[][] = [];
    for (const l of loops) {
      const area = signedArea(l, flat);
      if (area > 0) outers.push({ loop: l, area, holes: [] });
      else holes.push(l);
    }
    for (const h of holes) {
      const a = flat[h[0]];
      const b = flat[h[1]];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const probe: Point2 = [
        (a[0] + b[0]) / 2 - ((b[1] - a[1]) / len) * 1e-3,
        (a[1] + b[1]) / 2 + ((b[0] - a[0]) / len) * 1e-3,
      ];
      let owner: (typeof outers)[number] | undefined;
      for (const o of outers) {
        if ((!owner || o.area < owner.area) && pointInLoop(probe, o.loop, flat)) owner = o;
      }
      if (owner) owner.holes.push(h);
    }
    for (const o of outers) {
      const t = triangulate(o.loop, o.holes, flat);
      for (let i = 0; i < t.length; i += 3) {
        tris.push(ids[t[i]], ids[t[i + 1]], ids[t[i + 2]]);
        triGroup.push(groupId);
      }
    }
    groupId++;
  }

  // Compact: keep only referenced vertices.
  const remap = new Int32Array(n).fill(-1);
  const positions: number[] = [];
  const indices = new Uint32Array(tris.length);
  for (let i = 0; i < tris.length; i++) {
    const o = tris[i];
    if (remap[o] < 0) {
      remap[o] = positions.length / 3;
      positions.push(pts[o][0], pts[o][1], pts[o][2]);
    }
    indices[i] = remap[o];
  }
  return { positions: Float64Array.from(positions), indices, groups: Uint32Array.from(triGroup) };
}

/** Converts a mesh back to polygons so that it can take part in further booleans. */
export function meshToSolid(mesh: Mesh): Solid {
  const out: Solid = [];
  const p = mesh.positions;
  const planes = new Map<number, Plane>();
  /** The largest triangle of a face gives the most exact plane. */
  const sizes = new Map<number, number>();
  for (let t = 0; t < mesh.indices.length; t += 3) {
    const v = [0, 1, 2].map((k): Vec3 => {
      const i = mesh.indices[t + k] * 3;
      return [p[i], p[i + 1], p[i + 2]];
    });
    const ax = v[1][0] - v[0][0];
    const ay = v[1][1] - v[0][1];
    const az = v[1][2] - v[0][2];
    const bx = v[2][0] - v[0][0];
    const by = v[2][1] - v[0][1];
    const bz = v[2][2] - v[0][2];
    let nx = ay * bz - az * by;
    let ny = az * bx - ax * bz;
    let nz = ax * by - ay * bx;
    const l = Math.hypot(nx, ny, nz);
    const g = mesh.groups[t / 3];
    if (l < 1e-9) continue;
    let plane = planes.get(g);
    if (!plane) {
      plane = { n: [0, 0, 0], w: 0 };
      planes.set(g, plane);
    }
    if (l > (sizes.get(g) ?? 0)) {
      sizes.set(g, l);
      nx /= l;
      ny /= l;
      nz /= l;
      plane.n = [nx, ny, nz];
      plane.w = nx * v[0][0] + ny * v[0][1] + nz * v[0][2];
    }
    out.push({ v, plane });
  }
  return out;
}

/** Merges the fragments left behind by boolean operations. */
export const simplify = (solid: Solid): Solid => meshToSolid(toMesh(solid));
