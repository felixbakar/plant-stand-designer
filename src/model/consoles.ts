import { boxesOverlap, invertRigid, poseMatrix, round, transformBox, transformPoint, type Box3, type Vec3 } from '../core/math';
import type { Component, ComponentOf } from '../core/types';
import { componentBounds } from '../library/bounds';
import { grooveDepth } from '../library/groove';
import { onPlate } from '../library/plateShape';
import { createComponent, nextName } from './factory';
import { topOf } from './generators';
import { isStanding } from './insidePlate';
import type { Generated } from './operations';

type Post = ComponentOf<'post'>;
type Platform = ComponentOf<'platform'>;

/** Overhangs shorter than this carry themselves. */
const SHORT = 45;
/** Longest arm that a printed brace should have. */
const LONGEST = 260;
const WIDTH = 24;
const HEIGHT = 34;
const PAD_HOLE = 9;
/** Beams no farther below the shelf than this are lifted up to it. */
const LIFT = 45;

interface Arm {
  post: Post;
  /** Position along the edge, and the post's face towards it, in the plate's space. */
  v: number;
  face: number;
}

interface Side {
  axis: 0 | 1;
  sign: 1 | -1;
  /** Position of the plate's edge. */
  edge: number;
  arms: Arm[];
  overhang: number;
}

/** The side of the plate that sticks out farthest from the posts, with a post to carry each arm. */
function widestSide(plate: Platform, posts: Post[]): Side | null {
  const inv = invertRigid(poseMatrix(plate.position, plate.rotation));
  const boxes = posts.map((post) => ({ post, box: transformBox(inv, componentBounds(post)) }));
  let best: Side | null = null;
  for (const axis of [0, 1] as const) {
    const across = (1 - axis) as 0 | 1;
    for (const sign of [1, -1] as const) {
      const edge = (sign * (axis === 0 ? plate.params.width : plate.params.depth)) / 2;
      const arms: Arm[] = [];
      for (const { post, box } of boxes) {
        const v = (box.min[across] + box.max[across]) / 2;
        const face = sign > 0 ? box.max[axis] : box.min[axis];
        const same = arms.findIndex((a) => Math.abs(a.v - v) < 60);
        if (same < 0) arms.push({ post, v, face });
        else if ((face - arms[same].face) * sign > 0) arms[same] = { post, v, face };
      }
      if (arms.length < 2) continue;
      // The arm nearest the edge decides: a side with a post at its edge is held already.
      const overhang = Math.min(...arms.map((a) => (edge - a.face) * sign));
      if (overhang >= SHORT && (!best || overhang > best.overhang)) best = { axis, sign, edge, arms: arms.sort((a, b) => a.v - b.v), overhang };
    }
  }
  return best;
}

/**
 * Carries a shelf that sticks out without new posts: a beam in a groove near
 * the free edge, held up by a brace from each of the posts behind it.
 */
export function addConsoles(components: Component[], plateId: string): Generated {
  const none = (reason: string): Generated => ({ components, added: [], reason });
  const plate = components.find((c) => c.id === plateId);
  if (plate?.type !== 'platform') return none('Markera en plattform först.');
  const z = plate.position[2];
  const footprint = componentBounds(plate);
  // Posts that end under the plate, or pass through it or along its edge.
  const posts = components.filter(isStanding).filter((p) => {
    const b = componentBounds(p);
    return p.position[2] < z - 60 && p.position[2] + p.params.length > z - 1 && boxesOverlap({ min: [b.min[0], b.min[1], 0], max: [b.max[0], b.max[1], 1] }, { min: [footprint.min[0], footprint.min[1], 0], max: [footprint.max[0], footprint.max[1], 1] }, -1);
  });
  const side = widestSide(plate, posts);
  if (!side) return none('Hyllan behöver minst två stolpar bakom kanten att fästa snedstöttorna i, och ett utstick på minst 45 mm.');

  const m = poseMatrix(plate.position, plate.rotation);
  const { axis, sign } = side;
  const half = (axis === 0 ? plate.params.depth : plate.params.width) / 2;
  // Near the edge, but no farther out than a brace can reach.
  const nearest = Math.min(...side.arms.map((a) => a.face * sign));
  const line = Math.min(side.edge * sign - 30, nearest + LONGEST - PAD_HOLE) * sign;
  const depth = grooveDepth(plate.params);
  const underside = z + depth - HEIGHT;
  const place = (u: number, v: number, h: number): Vec3 => transformPoint(m, axis === 0 ? [u, v, h - z] : [v, u, h - z]);
  const turn = (((plate.rotation[2] + (axis === 0 ? (sign > 0 ? 0 : 180) : sign > 0 ? 90 : 270)) % 360) + 360) % 360;

  const list = components.slice();
  const fresh: Component[] = [];
  const held: number[] = [];
  let blocked: string | null = null;
  for (const a of side.arms) {
    const run = Math.round((line - a.face) * sign + PAD_HOLE);
    if (run < 40 || run > LONGEST) continue;
    const at = place(a.face, a.v, underside);
    const width = Math.min(WIDTH, a.post.params.width, a.post.params.depth);
    // As steep as there is room for: down to the plate below or the foot of the post.
    const floor = Math.max(a.post.position[2], ...components.filter((c) => c.type === 'platform' && topOf(c) < z - 40).map((c) => (c.type === 'platform' ? topOf(c) + c.params.lip : 0))) + 12;
    let brace: Component | null = null;
    for (const share of [1, 0.85, 0.7, 0.55]) {
      const rise = Math.round(Math.min(run * share, underside - floor));
      if (rise < Math.max(40, run * 0.5)) break;
      const c = createComponent('brace', { name: nextName('Snedstötta', [...list, ...fresh]), position: at.map((n) => round(n, 4)) as Vec3, rotation: [0, 0, turn], params: { run, rise, width, thickness: 14, pad: Math.min(40, rise - 6, run - 6) } }) as Component;
      const box = componentBounds(c);
      const hit = components.find((x) => x.id !== plate.id && x.id !== a.post.id && boxesOverlap(shrink(box), componentBounds(x)));
      if (!hit) {
        brace = c;
        break;
      }
      blocked = hit.name;
    }
    if (!brace) continue;
    fresh.push(brace);
    held.push(a.v);
  }
  if (held.length < 2) return none(blocked ? `${blocked} är i vägen för snedstöttorna.` : 'Det är för lite plats under hyllan för snedstöttor.');

  // The beam covers the braces and as much of the edge as there is plate above it.
  const reach = (dir: 1 | -1): number => {
    let v = dir > 0 ? Math.max(...held) : Math.min(...held);
    while (Math.abs(v + dir * 2) < half - 8 && onPlate(plate.params, axis === 0 ? line : v + dir * 2, axis === 0 ? v + dir * 2 : line, 8)) v += dir * 2;
    return v;
  };
  const [from, to] = [reach(-1), reach(1)];
  const beam = createComponent('beam', {
    name: nextName('Bärregel', list),
    position: place(line, (from + to) / 2, underside).map((n) => round(n, 4)) as Vec3,
    rotation: [0, 0, (((plate.rotation[2] + (axis === 0 ? 90 : 0)) % 360) + 360) % 360],
    params: { width: WIDTH, height: HEIGHT, length: round(to - from, 1) },
  }) as Component;
  const box = shrink(componentBounds(beam));
  const hit = components.find((c) => c.id !== plate.id && boxesOverlap(box, componentBounds(c)));
  if (hit) return none(hit.type === 'beam' && hit.name.startsWith('Bärregel') ? 'Kanten bärs redan av en bärregel.' : `${hit.name} är i vägen för bärregeln under kanten.`);
  const raised = raiseBeams([...list, beam, ...fresh], plate);
  const extra = raised.names.length > 0 ? `. ${raised.names.join(' och ')} är höjd så att hyllan vilar på den` : '';
  return { components: raised.components, added: [beam.id], note: `${plate.name} bärs nu av ${held.length} snedstöttor och en bärregel, utan nya stolpar${extra}` };
}

/** Beams that pass a little below the shelf are lifted, so that it rests on them. */
function raiseBeams(components: Component[], plate: Platform): { components: Component[]; names: string[] } {
  const names: string[] = [];
  let list = components;
  const z = plate.position[2];
  const area = componentBounds(plate);
  for (const c of components) {
    if (c.type !== 'beam' || c.locked || c.rotation[0] !== 0 || c.rotation[1] !== 0) continue;
    const gap = z - c.position[2] - c.params.height;
    if (gap < 1 || gap > LIFT) continue;
    const box = componentBounds(c);
    const shared = [0, 1].map((i) => Math.min(box.max[i], area.max[i]) - Math.max(box.min[i], area.min[i]));
    if (Math.min(...shared) < c.params.width - 1 || Math.max(...shared) < 100) continue;
    // Bolts through the posts run along their X, just below the plate.
    const inTheWay = components.some((p) => {
      if (!isStanding(p) || topOfPost(p) < z + 1 || !boxesOverlap(componentBounds(p), box, -1)) return false;
      const quarter = Math.abs(Math.round((c.rotation[2] - p.rotation[2]) / 90)) % 2;
      return quarter === 0;
    });
    if (inTheWay) continue;
    const next = { ...c, position: [c.position[0], c.position[1], c.position[2] + gap] as Vec3 };
    const lifted = shrink(componentBounds(next));
    if (list.some((o) => o.id !== c.id && o.id !== plate.id && boxesOverlap(lifted, componentBounds(o)))) continue;
    list = list.map((o) => (o.id === c.id ? next : o));
    names.push(c.name);
  }
  return { components: list, names };
}

const topOfPost = (p: Post): number => p.position[2] + p.params.length;

const shrink = (b: Box3): Box3 => ({ min: b.min.map((v) => v + 0.6) as Vec3, max: b.max.map((v) => v - 0.6) as Vec3 });
