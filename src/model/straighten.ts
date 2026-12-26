import { boxesOverlap, type Vec3 } from '../core/math';
import type { Component, ComponentOf } from '../core/types';
import { componentBounds } from '../library/bounds';
import { topOf } from './generators';
import { fitBetween } from './placement';

type Post = ComponentOf<'post'>;
type Platform = ComponentOf<'platform'>;

/** Offsets up to this are read as a slip of the hand, larger ones as a choice. */
export const SLIP = 12;
const SAME = 0.05;

const standing = (c: Component): c is Post => c.type === 'post' && c.rotation[0] === 0 && c.rotation[1] === 0;

/** Half the size across, along world X or Y. */
const half = (p: Post, axis: 0 | 1): number => {
  const quarter = Math.abs(Math.round(p.rotation[2] / 90)) % 2 === 1;
  return ((axis === 0) !== quarter ? p.params.width : p.params.depth) / 2;
};

/** The post and those stacked straight above and below it. */
const column = (posts: Post[], p: Post): Post[] => posts.filter((q) => Math.abs(q.position[0] - p.position[0]) < SAME && Math.abs(q.position[1] - p.position[1]) < SAME);

/**
 * The line a group should stand on: a locked post decides, then the line most
 * posts in the whole stand share, then the one that mirrors the other side.
 */
function lineOf(group: Post[], all: Post[], plates: Platform[], axis: 0 | 1): number {
  const locked = group.find((p) => p.locked);
  if (locked) return locked.position[axis];
  const shared = (at: number): number => all.filter((q) => Math.abs(q.position[axis] - at) < SAME).length;
  const score = (p: Post): number => {
    const at = p.position[axis];
    const plate = plates.find((x) => Math.abs(topOf(x) - p.position[2]) < 5 && boxesOverlap(componentBounds(x), componentBounds(p), -1));
    return shared(at) + (plate ? shared(2 * plate.position[axis] - at) * 0.5 : 0);
  };
  return group.reduce((best, p) => (score(p) > score(best) ? p : best)).position[axis];
}

/**
 * Moves posts that are a few millimetres off onto the line of the others in
 * their storey. Stacked posts move together, beams are refitted and
 * accessories follow the post they sit on.
 */
export function straightenPosts(components: Component[]): { components: Component[]; moved: string[] } {
  const posts = new Map(components.filter(standing).map((p) => [p.id, p]));
  const plates = components.filter((c): c is Platform => c.type === 'platform');
  const order = [...posts.keys()];
  const all = (): Post[] => order.map((id) => posts.get(id)!);
  const storeys = [...new Set(all().map((p) => Math.round(p.position[2])))].sort((a, b) => a - b);

  for (const storey of storeys) {
    for (const axis of [0, 1] as const) {
      const row = all().filter((p) => Math.abs(p.position[2] - storey) < 5).sort((a, b) => a.position[axis] - b.position[axis]);
      const groups: Post[][] = [];
      for (const p of row) {
        // Posts of another size may be flush along a face instead.
        const g = groups.find((x) => p.position[axis] - x[0].position[axis] <= SLIP && Math.abs(half(x[0], axis) - half(p, axis)) < SAME);
        if (g) g.push(p);
        else groups.push([p]);
      }
      for (const g of groups) {
        const line = lineOf(order.filter((id) => g.some((p) => p.id === id)).map((id) => posts.get(id)!), all(), plates, axis);
        for (const p of g) {
          if (Math.abs(p.position[axis] - line) < SAME) continue;
          const stack = column(all(), posts.get(p.id)!);
          if (stack.some((q) => q.locked || Math.abs(half(q, axis) - half(p, axis)) > SAME)) continue;
          for (const q of stack) {
            const position: Vec3 = [...q.position];
            position[axis] = line;
            posts.set(q.id, { ...q, position });
          }
        }
      }
    }
  }

  const shifts = components.filter(standing).flatMap((before) => {
    const after = posts.get(before.id)!;
    const d: Vec3 = [after.position[0] - before.position[0], after.position[1] - before.position[1], 0];
    return Math.hypot(d[0], d[1]) < SAME ? [] : [{ id: before.id, d, box: componentBounds(before) }];
  });
  if (shifts.length === 0) return { components, moved: [] };

  const beams: string[] = [];
  let next = components.map((c): Component => {
    if (posts.has(c.id)) return posts.get(c.id)!;
    if (c.type === 'platform' || c.type === 'post' || c.locked) return c;
    const host = shifts.find((s) => boxesOverlap(s.box, componentBounds(c), -0.6));
    if (!host) return c;
    if (c.type === 'beam') {
      beams.push(c.id);
      return c;
    }
    return { ...c, position: [c.position[0] + host.d[0], c.position[1] + host.d[1], c.position[2]] };
  });
  for (const id of beams) {
    const fitted = fitBetween(next, id);
    if (fitted) next = next.map((c) => (c.id === id ? fitted : c));
  }
  return { components: next, moved: shifts.map((s) => s.id) };
}
