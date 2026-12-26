import { transformPoint, type Mat4, type Vec3 } from '../core/math';
import type { Mesh } from '../geometry/kernel/mesh';

export interface StlPart {
  mesh: Mesh;
  /** Applied to every vertex before writing. */
  matrix: Mat4;
}

/** Writes one binary STL file with all given parts. Units are millimetres. */
export function writeStl(parts: StlPart[], title = 'Plant Stand Designer'): Uint8Array {
  const total = parts.reduce((s, p) => s + p.mesh.indices.length / 3, 0);
  const bytes = new Uint8Array(84 + total * 50);
  const view = new DataView(bytes.buffer);
  // The header must not start with "solid", which marks ASCII files.
  const header = `Binary STL, mm. ${title}`.replace(/[^\x20-\x7e]/g, '?').slice(0, 80);
  for (let i = 0; i < header.length; i++) bytes[i] = header.charCodeAt(i);
  view.setUint32(80, total, true);
  let o = 84;
  for (const { mesh, matrix } of parts) {
    const n = mesh.positions.length / 3;
    const pts = new Float32Array(mesh.positions.length);
    for (let i = 0; i < n; i++) {
      const q = transformPoint(matrix, [mesh.positions[3 * i], mesh.positions[3 * i + 1], mesh.positions[3 * i + 2]]);
      pts.set(q, 3 * i);
    }
    for (let t = 0; t < mesh.indices.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k): Vec3 => {
        const i = mesh.indices[t + k] * 3;
        return [pts[i], pts[i + 1], pts[i + 2]];
      });
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const nx = u[1] * v[2] - u[2] * v[1];
      const ny = u[2] * v[0] - u[0] * v[2];
      const nz = u[0] * v[1] - u[1] * v[0];
      const l = Math.hypot(nx, ny, nz) || 1;
      for (const x of [nx / l, ny / l, nz / l, ...a, ...b, ...c]) {
        view.setFloat32(o, x, true);
        o += 4;
      }
      o += 2;
    }
  }
  return bytes;
}

/** Reads a binary STL. Used to verify our own output. */
export function readStl(bytes: Uint8Array): { triangles: Float32Array; count: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = view.getUint32(80, true);
  const out = new Float32Array(count * 9);
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < 9; k++) out[i * 9 + k] = view.getFloat32(84 + i * 50 + 12 + k * 4, true);
  }
  return { triangles: out, count };
}
