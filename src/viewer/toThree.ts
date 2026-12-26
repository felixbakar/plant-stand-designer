import { BufferAttribute, BufferGeometry, Matrix4 } from 'three';
import type { Mat4 } from '../core/math';
import type { BuiltPart } from '../geometry/build';

export interface PartGeometry {
  surface: BufferGeometry;
  /** Sharp edges as line segments. */
  edges: BufferGeometry;
}

const cache = new WeakMap<BuiltPart, PartGeometry>();

/** Faces that meet at less than this angle are shaded smoothly. */
const SMOOTH = Math.cos((32 * Math.PI) / 180);

/** Converts exported geometry to display buffers. The shape itself is unchanged. */
export function partGeometry(part: BuiltPart): PartGeometry {
  const hit = cache.get(part);
  if (hit) return hit;
  const { positions: p, indices, groups } = part.mesh;
  const triangles = indices.length / 3;
  const faceN = new Float32Array(triangles * 3);
  const vertexFaces: number[][] = Array.from({ length: p.length / 3 }, () => []);
  for (let t = 0; t < triangles; t++) {
    const [a, b, c] = [indices[3 * t] * 3, indices[3 * t + 1] * 3, indices[3 * t + 2] * 3];
    const ux = p[b] - p[a];
    const uy = p[b + 1] - p[a + 1];
    const uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a];
    const vy = p[c + 1] - p[a + 1];
    const vz = p[c + 2] - p[a + 2];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    faceN.set([nx / l, ny / l, nz / l], 3 * t);
    for (let k = 0; k < 3; k++) vertexFaces[indices[3 * t + k]].push(t);
  }
  const pos = new Float32Array(indices.length * 3);
  const nor = new Float32Array(indices.length * 3);
  for (let t = 0; t < triangles; t++) {
    const n = [faceN[3 * t], faceN[3 * t + 1], faceN[3 * t + 2]];
    for (let k = 0; k < 3; k++) {
      const i = indices[3 * t + k];
      const sum = [0, 0, 0];
      const seen = new Set<number>();
      for (const f of vertexFaces[i]) {
        // One vote per flat face, however many triangles it has here.
        if (seen.has(groups[f])) continue;
        const d = n[0] * faceN[3 * f] + n[1] * faceN[3 * f + 1] + n[2] * faceN[3 * f + 2];
        if (d < SMOOTH) continue;
        seen.add(groups[f]);
        for (let q = 0; q < 3; q++) sum[q] += faceN[3 * f + q];
      }
      const l = Math.hypot(sum[0], sum[1], sum[2]) || 1;
      const o = (3 * t + k) * 3;
      for (let q = 0; q < 3; q++) {
        pos[o + q] = p[3 * i + q];
        nor[o + q] = sum[q] / l;
      }
    }
  }

  const n = p.length / 3;
  const owner = new Map<number, number>();
  const lines: number[] = [];
  for (let t = 0; t < triangles; t++) {
    for (let k = 0; k < 3; k++) {
      const a = indices[3 * t + k];
      const b = indices[3 * t + ((k + 1) % 3)];
      const other = owner.get(b * n + a);
      if (other === undefined) {
        owner.set(a * n + b, t);
        continue;
      }
      if (groups[other] === groups[t]) continue;
      const d = faceN[3 * t] * faceN[3 * other] + faceN[3 * t + 1] * faceN[3 * other + 1] + faceN[3 * t + 2] * faceN[3 * other + 2];
      if (d < SMOOTH) lines.push(p[3 * a], p[3 * a + 1], p[3 * a + 2], p[3 * b], p[3 * b + 1], p[3 * b + 2]);
    }
  }

  const surface = new BufferGeometry();
  surface.setAttribute('position', new BufferAttribute(pos, 3));
  surface.setAttribute('normal', new BufferAttribute(nor, 3));
  surface.computeBoundingSphere();
  surface.computeBoundingBox();
  const edges = new BufferGeometry();
  edges.setAttribute('position', new BufferAttribute(new Float32Array(lines), 3));
  edges.computeBoundingSphere();
  const out = { surface, edges };
  cache.set(part, out);
  return out;
}

/** Frees the display buffers of a part. They are built again if it returns. */
export function releaseGeometry(part: BuiltPart): void {
  const g = cache.get(part);
  if (!g) return;
  g.surface.dispose();
  g.edges.dispose();
  cache.delete(part);
}

export const toMatrix4 = (m: Mat4, target = new Matrix4()): Matrix4 =>
  target.set(m[0], m[1], m[2], m[3], m[4], m[5], m[6], m[7], m[8], m[9], m[10], m[11], 0, 0, 0, 1);
