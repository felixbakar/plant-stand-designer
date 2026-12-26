import type { Mesh } from './mesh';

export interface MeshReport {
  /** Every edge is used equally often in both directions. */
  closed: boolean;
  /** Closed, and every edge belongs to exactly two triangles. */
  manifold: boolean;
  openEdges: number;
  nonManifoldEdges: number;
  degenerateTriangles: number;
  /** Enclosed volume in mm³. Positive when the triangles face outwards. */
  volume: number;
  /** Surface area in mm². */
  area: number;
  triangles: number;
  /** Number of disconnected shells. */
  shells: number;
}

/** Checks an exported mesh for the errors that make slicers fail. */
export function validateMesh(mesh: Mesh): MeshReport {
  const { positions: p, indices } = mesh;
  const n = p.length / 3;
  const directed = new Map<number, number>();
  let volume = 0;
  let area = 0;
  let degenerate = 0;
  const parent = Int32Array.from({ length: n }, (_, i) => i);
  const root = (i: number): number => {
    let r = i;
    while (parent[r] !== r) {
      parent[r] = parent[parent[r]];
      r = parent[r];
    }
    return r;
  };
  for (let t = 0; t < indices.length; t += 3) {
    const tri = [indices[t], indices[t + 1], indices[t + 2]];
    for (let k = 0; k < 3; k++) {
      const key = tri[k] * n + tri[(k + 1) % 3];
      directed.set(key, (directed.get(key) ?? 0) + 1);
      parent[root(tri[k])] = root(tri[(k + 1) % 3]);
    }
    const [a, b, c] = tri.map((i) => i * 3);
    const ux = p[b] - p[a];
    const uy = p[b + 1] - p[a + 1];
    const uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a];
    const vy = p[c + 1] - p[a + 1];
    const vz = p[c + 2] - p[a + 2];
    const cx = uy * vz - uz * vy;
    const cy = uz * vx - ux * vz;
    const cz = ux * vy - uy * vx;
    const twice = Math.hypot(cx, cy, cz);
    if (twice < 1e-9) degenerate++;
    area += twice / 2;
    volume += (p[a] * cx + p[a + 1] * cy + p[a + 2] * cz) / 6;
  }
  let open = 0;
  let nonManifold = 0;
  for (const [key, count] of directed) {
    const rev = directed.get((key % n) * n + Math.floor(key / n)) ?? 0;
    if (rev !== count) open += Math.abs(count - rev);
    else if (count > 1) nonManifold++;
  }
  const shells = new Set<number>();
  for (const i of indices) shells.add(root(i));
  return {
    closed: open === 0 && indices.length > 0,
    manifold: open === 0 && nonManifold === 0 && indices.length > 0,
    openEdges: open,
    nonManifoldEdges: nonManifold / 2,
    degenerateTriangles: degenerate,
    volume,
    area,
    triangles: indices.length / 3,
    shells: shells.size,
  };
}
