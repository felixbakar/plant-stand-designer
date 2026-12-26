import { useMemo, type JSX } from 'react';
import { poseMatrix, transformPoint, type Box3, type Vec3 } from '../core/math';
import { definitionOf } from '../library/definitions';
import { plateRects } from '../library/plateShape';
import type { Template } from '../model/templates';

/** Isometric line drawing of a template, from the actual component boxes. */
export function TemplatePreview({ template }: { template: Template }): JSX.Element {
  const drawing = useMemo(() => {
    const boxes = template.build().flatMap((c) => {
      const whole = definitionOf(c.type).bounds(c.params as never);
      if (c.type !== 'platform' || c.params.shape !== 'l') return [{ c, b: whole }];
      return plateRects(c.params).map((r): { c: typeof c; b: Box3 } => ({ c, b: { min: [r[0], r[2], 0], max: [r[1], r[3], whole.max[2]] } }));
    });
    const faces = boxes.flatMap(({ c, b }) => {
      const m = poseMatrix(c.position, c.rotation);
      const v = (x: 0 | 1, y: 0 | 1, z: 0 | 1): Vec3 =>
        transformPoint(m, [x ? b.max[0] : b.min[0], y ? b.max[1] : b.min[1], z ? b.max[2] : b.min[2]]);
      const all = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]].map((q) => v(q[0] as 0 | 1, q[1] as 0 | 1, q[2] as 0 | 1));
      const lo = [0, 1, 2].map((i) => Math.min(...all.map((p) => p[i])));
      const hi = [0, 1, 2].map((i) => Math.max(...all.map((p) => p[i])));
      // Seen from the front right, above: front (-Y), left/right (+X) and top.
      const depth = hi[2] * 1.2 + (hi[0] - lo[1]) * 0.5;
      const poly = (pts: Vec3[], tone: string) => ({ tone, depth, d: pts.map((p) => view(p)) });
      return [
        poly([[lo[0], lo[1], hi[2]], [hi[0], lo[1], hi[2]], [hi[0], hi[1], hi[2]], [lo[0], hi[1], hi[2]]], 'top'),
        poly([[lo[0], lo[1], lo[2]], [hi[0], lo[1], lo[2]], [hi[0], lo[1], hi[2]], [lo[0], lo[1], hi[2]]], 'front'),
        poly([[hi[0], lo[1], lo[2]], [hi[0], hi[1], lo[2]], [hi[0], hi[1], hi[2]], [hi[0], lo[1], hi[2]]], 'side'),
      ];
    });
    faces.sort((a, b) => a.depth - b.depth);
    const xs = faces.flatMap((f) => f.d.map((p) => p[0]));
    const ys = faces.flatMap((f) => f.d.map((p) => p[1]));
    const box = [Math.min(...xs) - 12, Math.min(...ys) - 12, Math.max(...xs) - Math.min(...xs) + 24, Math.max(...ys) - Math.min(...ys) + 24];
    return { faces, box };
  }, [template]);
  return (
    <svg className="preview" viewBox={drawing.box.join(' ')} aria-hidden="true">
      {drawing.faces.map((f, i) => <polygon key={i} className={f.tone} points={f.d.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ')} />)}
    </svg>
  );
}

/** Oblique view from the front right. */
function view(p: Vec3): [number, number] {
  return [p[0] * 0.87 + p[1] * 0.5, -(p[2] - p[0] * 0.24 + p[1] * 0.42)];
}
