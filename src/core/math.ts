/**
 * Small, dependency-free vector and matrix helpers shared by the geometry
 * kernel (which runs in a web worker) and the domain logic.
 *
 * Convention: millimetres, right-handed, Z up.
 */
export type Vec3 = [number, number, number];

/** Row-major 3x4 affine matrix: [r00 r01 r02 tx, r10 r11 r12 ty, r20 r21 r22 tz]. */
export type Mat4 = readonly [
  number, number, number, number,
  number, number, number, number,
  number, number, number, number,
];

export const IDENTITY: Mat4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];

export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const length = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);
export const distance = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const normalize = (a: Vec3): Vec3 => {
  const l = length(a);
  return l > 0 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0];
};
export const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
export const round = (v: number, decimals = 2): number => {
  const f = 10 ** decimals;
  const r = Math.round((v + Number.EPSILON) * f) / f;
  return Object.is(r, -0) ? 0 : r;
};

export const translation = (x: number, y: number, z: number): Mat4 => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z];

const EXACT = new Map<number, [number, number]>([
  [0, [1, 0]],
  [90, [0, 1]],
  [180, [-1, 0]],
  [270, [0, -1]],
]);

/** Cosine and sine of an angle in degrees, exact for quarter turns. */
export function cosSin(deg: number): [number, number] {
  const n = ((deg % 360) + 360) % 360;
  const exact = EXACT.get(n);
  if (exact) return exact;
  const r = (n * Math.PI) / 180;
  return [Math.cos(r), Math.sin(r)];
}

export function rotationX(deg: number): Mat4 {
  const [c, s] = cosSin(deg);
  return [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0];
}
export function rotationY(deg: number): Mat4 {
  const [c, s] = cosSin(deg);
  return [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0];
}
export function rotationZ(deg: number): Mat4 {
  const [c, s] = cosSin(deg);
  return [c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0];
}

/** Matrix product a * b (b is applied first). */
export function multiply(a: Mat4, b: Mat4): Mat4 {
  const out: number[] = new Array(12);
  for (let r = 0; r < 3; r++) {
    const i = r * 4;
    for (let c = 0; c < 4; c++) {
      out[i + c] = a[i] * b[c] + a[i + 1] * b[4 + c] + a[i + 2] * b[8 + c] + (c === 3 ? a[i + 3] : 0);
    }
  }
  return out as unknown as Mat4;
}

export const compose = (...ms: Mat4[]): Mat4 => ms.reduce((acc, m) => multiply(acc, m), IDENTITY);

/** Inverse of a rigid transform (rotation + translation only). */
export function invertRigid(m: Mat4): Mat4 {
  const tx = -(m[0] * m[3] + m[4] * m[7] + m[8] * m[11]);
  const ty = -(m[1] * m[3] + m[5] * m[7] + m[9] * m[11]);
  const tz = -(m[2] * m[3] + m[6] * m[7] + m[10] * m[11]);
  return [m[0], m[4], m[8], tx, m[1], m[5], m[9], ty, m[2], m[6], m[10], tz];
}

export const transformPoint = (m: Mat4, p: Vec3): Vec3 => [
  m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3],
  m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7],
  m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11],
];
export const transformDir = (m: Mat4, d: Vec3): Vec3 => [
  m[0] * d[0] + m[1] * d[1] + m[2] * d[2],
  m[4] * d[0] + m[5] * d[1] + m[6] * d[2],
  m[8] * d[0] + m[9] * d[1] + m[10] * d[2],
];

/** Component transform: rotation is applied as Rz * Ry * Rx (degrees). */
export function poseMatrix(position: Vec3, rotation: Vec3): Mat4 {
  return compose(
    translation(position[0], position[1], position[2]),
    rotationZ(rotation[2]),
    rotationY(rotation[1]),
    rotationX(rotation[0]),
  );
}

/** Orthonormal frame with the given origin, Z axis and an approximate X axis. */
export function frame(origin: Vec3, z: Vec3, xHint: Vec3): Mat4 {
  const w = normalize(z);
  let u = sub(xHint, scale(w, dot(xHint, w)));
  if (length(u) < 1e-6) {
    const alt: Vec3 = Math.abs(w[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    u = sub(alt, scale(w, dot(alt, w)));
  }
  u = normalize(u);
  const v = cross(w, u);
  return [u[0], v[0], w[0], origin[0], u[1], v[1], w[1], origin[1], u[2], v[2], w[2], origin[2]];
}

export interface Box3 {
  min: Vec3;
  max: Vec3;
}

export const emptyBox = (): Box3 => ({
  min: [Infinity, Infinity, Infinity],
  max: [-Infinity, -Infinity, -Infinity],
});

export function growBox(box: Box3, p: Vec3): Box3 {
  for (let i = 0; i < 3; i++) {
    if (p[i] < box.min[i]) box.min[i] = p[i];
    if (p[i] > box.max[i]) box.max[i] = p[i];
  }
  return box;
}

export const mergeBoxes = (boxes: Box3[]): Box3 =>
  boxes.reduce((acc, b) => growBox(growBox(acc, b.min), b.max), emptyBox());

export const boxSize = (b: Box3): Vec3 => [b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]];
export const boxCenter = (b: Box3): Vec3 => [
  (b.max[0] + b.min[0]) / 2,
  (b.max[1] + b.min[1]) / 2,
  (b.max[2] + b.min[2]) / 2,
];
export const boxValid = (b: Box3): boolean => b.min[0] <= b.max[0] && b.min[1] <= b.max[1] && b.min[2] <= b.max[2];

/** Axis-aligned bounds of a transformed box. */
export function transformBox(m: Mat4, b: Box3): Box3 {
  const out = emptyBox();
  for (let i = 0; i < 8; i++) {
    growBox(
      out,
      transformPoint(m, [i & 1 ? b.max[0] : b.min[0], i & 2 ? b.max[1] : b.min[1], i & 4 ? b.max[2] : b.min[2]]),
    );
  }
  return out;
}

/** Overlap of two boxes, shrunk by a margin. Touching boxes do not overlap. */
export function boxesOverlap(a: Box3, b: Box3, margin = 0): boolean {
  for (let i = 0; i < 3; i++) {
    if (a.min[i] + margin >= b.max[i] || b.min[i] + margin >= a.max[i]) return false;
  }
  return true;
}

/** Euler angles (degrees, Rz * Ry * Rx) of a rotation matrix. */
export function matrixRotation(m: Mat4): Vec3 {
  const deg = (r: number): number => round((r * 180) / Math.PI, 4);
  const sy = -m[8];
  if (Math.abs(sy) > 0.999999) {
    // Looking straight along Z: only the sum of X and Z rotation is defined.
    return [0, deg(Math.asin(Math.max(-1, Math.min(1, sy)))), deg(Math.atan2(-m[1], m[5]))];
  }
  return [deg(Math.atan2(m[9], m[10])), deg(Math.asin(sy)), deg(Math.atan2(m[4], m[0]))];
}
