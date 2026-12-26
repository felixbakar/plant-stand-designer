import type { Vec3 } from '../core/math';
import type { Component, ComponentOf } from '../core/types';
import type { LabelSpec } from './labels';

type Post = ComponentOf<'post'>;

/** Posts closer than this to a shared line count as standing on it. */
const EXACT = 0.05;
/** Offsets up to this are probably meant to be zero. */
const NEAR = 45;

export interface AlignmentLines {
  /** Faint cross through the selected post. */
  cross: number[];
  /** Lines to posts that stand exactly in line. */
  good: number[];
  /** Lines of posts that are slightly off. */
  off: number[];
  labels: LabelSpec[];
}

const upright = (c: Component): c is Post => c.type === 'post' && !c.hidden && Math.abs(c.rotation[0]) < 0.01 && Math.abs(c.rotation[1]) < 0.01;

const half = (p: Post, axis: 0 | 1): number => {
  const quarter = Math.abs(Math.round(p.rotation[2] / 90)) % 2 === 1;
  return ((axis === 0) !== quarter ? p.params.width : p.params.depth) / 2;
};

const mm = (v: number): string => (Math.round(v * 10) / 10).toString().replace('.', ',');

/** How far a post has to move to be in line: by its centre, or flush along a side. */
function offset(post: Post, other: Post, axis: 0 | 1): number {
  const centre = other.position[axis] - post.position[axis];
  const wider = half(other, axis) - half(post, axis);
  return [centre, centre - wider, centre + wider].reduce((a, b) => (Math.abs(b) < Math.abs(a) - 1e-6 ? b : a));
}

/** Posts that share the storey with the selected one. */
export function sameStorey(components: Component[], post: Component): Post[] {
  if (post.type !== 'post') return [];
  const top = post.position[2] + post.params.length;
  return components.filter(upright).filter((p) => p.id !== post.id && p.position[2] < top - 5 && p.position[2] + p.params.length > post.position[2] + 5);
}

/**
 * Guide lines for a selected post: a cross over the whole plate, green lines
 * to posts in line with it, and the error in millimetres to posts that nearly
 * are. Tapping an error corrects it.
 */
export function alignmentGuides(post: Component, components: Component[], move: (id: string, position: Vec3) => void): AlignmentLines {
  const out: AlignmentLines = { cross: [], good: [], off: [], labels: [] };
  if (!upright(post)) return out;
  const others = sameStorey(components, post);
  const [px, py, pz] = post.position;
  const z = pz + 1;
  // The cross reaches past the plate that the post stands on.
  const plates = components.filter((c) => c.type === 'platform');
  const reach = (axis: 0 | 1): [number, number] => {
    const at = post.position[axis];
    const ends = plates.flatMap((p) => {
      const r = Math.max(p.params.width, p.params.depth) / 2 + 20;
      return [p.position[axis] - r, p.position[axis] + r];
    });
    return [Math.min(at - 60, ...ends), Math.max(at + 60, ...ends)];
  };
  const [x0, x1] = reach(0);
  const [y0, y1] = reach(1);
  out.cross.push(x0, py, z, x1, py, z, px, y0, z, px, y1, z);

  const outline = (list: number[], p: Post, h: number): void => {
    const [x, y] = p.position;
    const a = half(p, 0);
    const b = half(p, 1);
    const c = [[x - a, y - b], [x + a, y - b], [x + a, y + b], [x - a, y + b]];
    c.forEach((q, i) => list.push(q[0], q[1], h, c[(i + 1) % 4][0], c[(i + 1) % 4][1], h));
  };

  for (const along of [0, 1] as const) {
    const across = (1 - along) as 0 | 1;
    const line = others.map((p) => ({ p, off: offset(post, p, across), far: p.position[along] - post.position[along] })).filter((o) => Math.abs(o.far) > 20);
    const exact = line.filter((o) => Math.abs(o.off) < EXACT);
    for (const side of [-1, 1]) {
      const row = exact.filter((o) => Math.sign(o.far) === side).sort((a, b) => Math.abs(a.far) - Math.abs(b.far));
      row.forEach((o, i) => {
        outline(out.good, o.p, o.p.position[2] + o.p.params.length);
        if (i !== row.length - 1) return;
        const end: Vec3 = [px, py, z];
        end[along] = o.p.position[along];
        out.good.push(px, py, z, ...end);
      });
      if (row.length > 0) {
        const { p, far } = row[0];
        outline(out.good, post, pz + post.params.length);
        const free = Math.abs(far) - half(post, along) - half(p, along);
        out.labels.push({ id: `line:${along}:${side}`, at: [(px + p.position[0]) / 2, (py + p.position[1]) / 2, z], text: `i linje, ${mm(free)} mm emellan`, tone: 'good' });
      }
    }
    if (exact.length > 0) continue;
    const nearest = line.filter((o) => Math.abs(o.off) <= NEAR).sort((a, b) => Math.abs(a.off) - Math.abs(b.off))[0];
    if (!nearest) continue;
    const { p, off } = nearest;
    const from: Vec3 = [p.position[0], p.position[1], z];
    const to: Vec3 = [...from];
    to[along] = post.position[along];
    out.off.push(...from, ...to);
    outline(out.off, p, p.position[2] + p.params.length);
    const target: Vec3 = [...post.position];
    target[across] += off;
    out.labels.push({
      id: `off:${along}`,
      // Closer to the other post, away from the selected post's own labels.
      at: [from[0] * 0.7 + to[0] * 0.3, from[1] * 0.7 + to[1] * 0.3, z],
      text: `${mm(Math.abs(off))} mm snett, rikta in`,
      tone: 'off',
      action: { label: `Rikta in med ${p.name}, ${mm(Math.abs(off))} mm`, run: () => move(post.id, target) },
    });
  }
  return out;
}
