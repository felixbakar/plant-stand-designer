import type { Box3 } from '../core/math';
import type { ResizeHandle } from './types';

/** Handles on both faces of an axis whose parameter is centred on the origin. */
export function centred(axis: 0 | 1 | 2, param: string, b: Box3): ResizeHandle[] {
  return [1, -1].map((s): ResizeHandle => {
    const dir: [number, number, number] = [0, 0, 0];
    dir[axis] = s;
    const at: [number, number, number] = [
      (b.min[0] + b.max[0]) / 2,
      (b.min[1] + b.max[1]) / 2,
      (b.min[2] + b.max[2]) / 2,
    ];
    at[axis] = s > 0 ? b.max[axis] : b.min[axis];
    return { id: `${param}${s > 0 ? '+' : '-'}`, param, dir, at, shift: 0.5 };
  });
}

/** Handles for a parameter measured from the origin along +axis. */
export function fromOrigin(axis: 0 | 1 | 2, param: string, b: Box3): ResizeHandle[] {
  const [hi, lo] = centred(axis, param, b);
  return [{ ...hi, shift: 0 }, { ...lo, shift: 1 }];
}
