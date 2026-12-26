import type { Mesh } from '../geometry/kernel/mesh';
import type { MeshReport } from '../geometry/kernel/validate';

/** The 24 rotations that map the axes onto each other. */
const ROTATIONS: number[][] = (() => {
  const out: number[][] = [];
  for (const [a, b, c] of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) {
    for (let s = 0; s < 8; s++) {
      const m = new Array<number>(9).fill(0);
      m[a] = s & 1 ? -1 : 1;
      m[3 + b] = s & 2 ? -1 : 1;
      m[6 + c] = s & 4 ? -1 : 1;
      const det =
        m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]);
      if (det > 0) out.push(m);
    }
  }
  return out;
})();

export interface Shape3 {
  mesh: Mesh;
  report: MeshReport;
}

function centredPoints(mesh: Mesh): Float64Array {
  const p = mesh.positions;
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i++) {
    lo[i % 3] = Math.min(lo[i % 3], p[i]);
    hi[i % 3] = Math.max(hi[i % 3], p[i]);
  }
  return p.map((v, i) => v - (lo[i % 3] + hi[i % 3]) / 2);
}

/** Same shape apart from a quarter-turn rotation? Mirror images do not count. */
export function congruent(a: Shape3, b: Shape3): boolean {
  if (a.mesh.positions.length !== b.mesh.positions.length) return false;
  if (Math.abs(a.report.volume - b.report.volume) > 0.05 || Math.abs(a.report.area - b.report.area) > 0.05) return false;
  const pa = centredPoints(a.mesh);
  const pb = centredPoints(b.mesh);
  const grid = 0.02;
  const key = (x: number, y: number, z: number): string => `${Math.floor(x / grid + 0.31)},${Math.floor(y / grid + 0.31)},${Math.floor(z / grid + 0.31)}`;
  const set = new Set<string>();
  for (let i = 0; i < pb.length; i += 3) set.add(key(pb[i], pb[i + 1], pb[i + 2]));
  const has = (x: number, y: number, z: number): boolean => {
    if (set.has(key(x, y, z))) return true;
    const e = grid / 3;
    for (const dx of [-e, e]) for (const dy of [-e, e]) for (const dz of [-e, e]) if (set.has(key(x + dx, y + dy, z + dz))) return true;
    return false;
  };
  return ROTATIONS.some((m) => {
    for (let i = 0; i < pa.length; i += 3) {
      const [x, y, z] = [pa[i], pa[i + 1], pa[i + 2]];
      if (!has(m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z)) return false;
    }
    return true;
  });
}
