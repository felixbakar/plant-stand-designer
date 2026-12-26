import type { Box3, Vec3 } from '../core/math';

export interface Guide {
  axis: 0 | 1 | 2;
  /** Coordinate of the shared plane. */
  at: number;
  /** Box that was snapped to. */
  target: Box3;
}

export interface SnapResult {
  delta: Vec3;
  guides: Guide[];
}

export interface SnapOptions {
  /** Axes that may move. */
  axes: [boolean, boolean, boolean];
  /** Distance within which faces attract, mm. */
  reach: number;
  /** Grid step, 0 = off. */
  grid: number;
  /** Boxes whose centre lines attract from any distance, such as other posts. */
  far?: Box3[];
  /** Snap to other parts. */
  parts: boolean;
}

/**
 * Snaps a moving box to the faces and centres of other boxes, axis by axis.
 * Falls back to the grid when nothing is near.
 */
export function snapMove(box: Box3, delta: Vec3, others: Box3[], o: SnapOptions): SnapResult {
  const out: Vec3 = [...delta];
  const guides: Guide[] = [];
  const moved = (axis: number): [number, number] => [box.min[axis] + out[axis], box.max[axis] + out[axis]];
  for (const axis of [2, 0, 1] as const) {
    if (!o.axes[axis]) {
      out[axis] = 0;
      continue;
    }
    let best: { d: number; cost: number; guide: Guide } | null = null;
    if (o.parts) {
      const [lo, hi] = moved(axis);
      const mid = (lo + hi) / 2;
      for (const t of others) {
        if (!relevant(box, out, t, axis, o.reach)) continue;
        const tm = (t.min[axis] + t.max[axis]) / 2;
        const pairs: [number, number, number][] = [
          // [own coordinate, target coordinate, preference]
          [lo, t.max[axis], 0],
          [hi, t.min[axis], 0],
          [lo, t.min[axis], 0.4],
          [hi, t.max[axis], 0.4],
          [mid, tm, 0.2],
        ];
        for (const [own, target, bias] of pairs) {
          const d = target - own;
          const cost = Math.abs(d) + bias;
          if (Math.abs(d) <= o.reach && (!best || cost < best.cost)) best = { d, cost, guide: { axis, at: target, target: t } };
        }
      }
    }
    if (o.parts && axis !== 2) {
      // Standing in line with another post beats every nearby face.
      const [lo, hi] = moved(axis);
      for (const t of o.far ?? []) {
        // Posts of another size can also be flush along one side.
        const mid = (t.min[axis] + t.max[axis]) / 2;
        for (const [own, at, bias] of [[(lo + hi) / 2, mid, 0], [lo, t.min[axis], 0.2], [hi, t.max[axis], 0.2]]) {
          const d = at - own;
          const cost = Math.abs(d) + bias - o.reach;
          if (Math.abs(d) <= o.reach * 1.3 && (!best || cost < best.cost)) best = { d, cost, guide: { axis, at, target: t } };
        }
      }
    }
    if (best) {
      out[axis] += best.d;
      guides.push(best.guide);
    } else if (o.grid > 0) {
      // Snap the box's centre in plan and its underside in height.
      const ref = axis === 2 ? box.min[2] : (box.min[axis] + box.max[axis]) / 2;
      out[axis] = Math.round((ref + out[axis]) / o.grid) * o.grid - ref;
    }
  }
  return { delta: out, guides };
}

/** Only parts that are close in the other two directions attract. */
function relevant(box: Box3, delta: Vec3, t: Box3, axis: number, reach: number): boolean {
  const slack = Math.max(reach * 2, 60);
  for (let i = 0; i < 3; i++) {
    if (i === axis) continue;
    if (box.min[i] + delta[i] > t.max[i] + slack || box.max[i] + delta[i] < t.min[i] - slack) return false;
  }
  return true;
}
