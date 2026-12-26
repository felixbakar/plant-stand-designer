import { definitionOf } from '../library/definitions';
import { poseMatrix, transformPoint, type Vec3 } from '../core/math';
import type { Component } from '../core/types';
import { plateOutline } from '../library/plateShape';
import { convexHull, type Point } from '../structure/reactions';

export type ViewName = 'front' | 'side' | 'top';

export interface DrawnShape {
  id: string;
  type: Component['type'];
  outline: Point[];
}

export interface Dimension {
  from: Point;
  to: Point;
  /** Offset of the dimension line from the measured points, outwards. */
  offset: number;
  text: string;
}

export interface Drawing {
  title: string;
  shapes: DrawnShape[];
  dimensions: Dimension[];
  min: Point;
  max: Point;
}

const PROJECT: Record<ViewName, (p: Vec3) => [number, number, number]> = {
  // [horizontal, vertical, depth towards the viewer]
  front: (p) => [p[0], p[2], -p[1]],
  side: (p) => [p[1], p[2], p[0]],
  top: (p) => [p[0], p[1], p[2]],
};

const TITLES: Record<ViewName, string> = { front: 'Framifrån', side: 'Från höger', top: 'Ovanifrån' };

/** Orthographic view with shapes sorted back to front, plus main dimensions. */
export function drawView(components: Component[], view: ViewName): Drawing {
  const project = PROJECT[view];
  const items = components
    .filter((c) => !c.hidden)
    .map((c) => {
      const m = poseMatrix(c.position, c.rotation);
      const b = definitionOf(c.type).bounds(c.params as never);
      const pts: Point[] = [];
      let near = -Infinity;
      for (let i = 0; i < 8; i++) {
        const [x, y, d] = project(transformPoint(m, [i & 1 ? b.max[0] : b.min[0], i & 2 ? b.max[1] : b.min[1], i & 4 ? b.max[2] : b.min[2]]));
        pts.push({ x, y });
        near = Math.max(near, d);
      }
      // Seen from above an L-shape must show its cut-out.
      const outline =
        view === 'top' && c.type === 'platform' && Math.abs(m[10]) > 0.99
          ? plateOutline(c.params).map(([x, y]): Point => {
              const [u, w] = project(transformPoint(m, [x, y, 0]));
              return { x: u, y: w };
            })
          : convexHull(pts);
      return { id: c.id, type: c.type, outline, near };
    })
    .sort((a, b) => a.near - b.near);

  const all = items.flatMap((i) => i.outline);
  const min = { x: Math.min(...all.map((p) => p.x)), y: Math.min(...all.map((p) => p.y)) };
  const max = { x: Math.max(...all.map((p) => p.x)), y: Math.max(...all.map((p) => p.y)) };
  const text = (v: number): string => (Math.round(v * 10) / 10).toString().replace('.', ',');
  const dimensions: Dimension[] = [
    { from: { x: min.x, y: min.y }, to: { x: max.x, y: min.y }, offset: -1, text: text(max.x - min.x) },
    { from: { x: max.x, y: min.y }, to: { x: max.x, y: max.y }, offset: 1, text: text(max.y - min.y) },
  ];
  if (view !== 'top') {
    // Height of every plate, chained along the left side.
    const levels = [...new Set(components.filter((c) => c.type === 'platform').flatMap((c) => [c.position[2]]))].sort((a, b) => a - b);
    for (let i = 0; i + 1 < levels.length && i < 12; i++) {
      if (levels[i + 1] - levels[i] < 15) continue;
      dimensions.push({ from: { x: min.x, y: levels[i] }, to: { x: min.x, y: levels[i + 1] }, offset: -1, text: text(levels[i + 1] - levels[i]) });
    }
  }
  return { title: TITLES[view], shapes: items, dimensions, min, max };
}
