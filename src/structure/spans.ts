import type { PlatformParams } from '../core/types';
import { plateOutline } from '../library/plateShape';
import { convexHull, insideDistance, type Point } from './reactions';

export interface Spans {
  /** Longest stretch between supports along each axis. */
  x: number;
  y: number;
  /** Longest stretch from an outer support to the plate's edge. */
  overX: number;
  overY: number;
  /** Largest distance from any point outside the supports to the support area. */
  overhang: number;
}

/** Free spans of a plate. Support points are given in the plate's own space. */
export function plateSpans(p: PlatformParams, supports: Point[]): Spans {
  const axis = (values: number[], half: number): [number, number] => {
    if (values.length === 0) return [2 * half, half];
    const v = values.slice().sort((a, b) => a - b);
    let gap = 0;
    for (let i = 0; i + 1 < v.length; i++) gap = Math.max(gap, v[i + 1] - v[i]);
    return [gap, Math.max(0, v[0] + half, half - v[v.length - 1])];
  };
  const [x, overX] = axis(supports.map((s) => s.x), p.width / 2);
  const [y, overY] = axis(supports.map((s) => s.y), p.depth / 2);
  const hull = convexHull(supports);
  const corners = plateOutline(p).map(([x, y]): Point => ({ x, y }));
  const overhang = Math.max(0, ...corners.map((c) => -insideDistance(c, hull)).filter(Number.isFinite));
  return { x, y, overX, overY, overhang };
}
