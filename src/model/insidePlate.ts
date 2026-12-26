import { boxesOverlap, round, type Vec3 } from '../core/math';
import type { Component, ComponentOf } from '../core/types';
import { componentBounds } from '../library/bounds';
import { lipWidth, plateOutline } from '../library/plateShape';
import { isWoodTray } from '../library/tray';
import { EDGE_INSET, topOf } from './generators';
import { fitBetween } from './placement';

type Post = ComponentOf<'post'>;
type Platform = ComponentOf<'platform'>;

/** A post this close to an edge is meant to stand along it. */
const ALONG = 15;
/** Lets a post just outside the end of an edge, as in the inner corner of an L, count too. */
const SLACK = 8;

export const isStanding = (c: Component): c is Post => c.type === 'post' && c.rotation[0] === 0 && c.rotation[1] === 0;

/** The plates that a post stands on or carries. */
function platesOf(post: Post, components: Component[]): Platform[] {
  const z0 = post.position[2];
  const z1 = z0 + post.params.length;
  return components.filter((c): c is Platform => c.type === 'platform' && c.rotation[0] === 0 && c.rotation[1] === 0 && (Math.abs(topOf(c) - z0) < 1 || Math.abs(c.position[2] - z1) < 1));
}

interface EdgeGap {
  /** Inward direction in world space. */
  n: [number, number];
  /** From the post's face to the edge. Negative when the post sticks out. */
  gap: number;
}

/** Distance from each side of a post to the plate edges next to it. */
function edgeGaps(post: Post, plate: Platform): EdgeGap[] {
  const a = (plate.rotation[2] * Math.PI) / 180;
  const [cos, sin] = [Math.cos(a), Math.sin(a)];
  const dx = post.position[0] - plate.position[0];
  const dy = post.position[1] - plate.position[1];
  const c = [dx * cos + dy * sin, dy * cos - dx * sin];
  const t = ((post.rotation[2] - plate.rotation[2]) * Math.PI) / 180;
  const { width: w, depth: d } = post.params;
  const half = [(Math.abs(Math.cos(t)) * w + Math.abs(Math.sin(t)) * d) / 2, (Math.abs(Math.sin(t)) * w + Math.abs(Math.cos(t)) * d) / 2];
  const pts = plateOutline(plate.params);
  const out: EdgeGap[] = [];
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length];
    const along = Math.abs(q[0] - p[0]) > Math.abs(q[1] - p[1]) ? 0 : 1;
    const across = 1 - along;
    // The outline runs counter-clockwise, so the plate is on the left.
    const inward = along === 0 ? Math.sign(q[0] - p[0]) : -Math.sign(q[1] - p[1]);
    const centre = (c[across] - p[across]) * inward;
    if (centre <= 0) return;
    if (c[along] + half[along] < Math.min(p[along], q[along]) - SLACK || c[along] - half[along] > Math.max(p[along], q[along]) + SLACK) return;
    const local = across === 0 ? [inward, 0] : [0, inward];
    out.push({ n: [local[0] * cos - local[1] * sin, local[0] * sin + local[1] * cos], gap: centre - half[across] });
  });
  return out;
}

/** Room that a wooden rim takes from the posts standing on the plate. Printed rims join up with the post's wall. */
const rimOf = (post: Post, plate: Platform): number => (isWoodTray(plate) && Math.abs(topOf(plate) - post.position[2]) < 1 ? lipWidth(plate.params) + 1 : 0);

/** Largest distance that a post sticks out over the edge of its plates, or into a wooden rim. */
export function sticksOut(post: Post, components: Component[]): number {
  return Math.max(0, ...platesOf(post, components).flatMap((p) => edgeGaps(post, p).map((e) => rimOf(post, p) - e.gap)));
}

/**
 * Where a post has to stand to be inside its plates. When a post grows,
 * `before` keeps the side along an edge in place, so that it grows inwards.
 */
export function insidePlates(post: Post, components: Component[], before?: Post): Vec3 {
  let p = post;
  for (const plate of platesOf(post, components)) {
    const rim = rimOf(post, plate);
    const old = before ? edgeGaps(before, plate) : [];
    for (let i = 0; i < 8; i++) {
      const e = edgeGaps(p, plate)[i];
      if (!e) break;
      const was = old.find((o) => Math.abs(o.n[0] - e.n[0]) + Math.abs(o.n[1] - e.n[1]) < 1e-6 && o.gap <= ALONG);
      const want = Math.max(rim, was && was.gap >= 0 ? was.gap : EDGE_INSET);
      if (e.gap >= want - 1e-6) continue;
      const d = want - e.gap;
      p = { ...p, position: [round(p.position[0] + e.n[0] * d, 4), round(p.position[1] + e.n[1] * d, 4), p.position[2]] };
    }
  }
  return p.position;
}

/** Moves a post, now shaped as `next`, with those stacked on it, and refits its beams. */
export function placeColumn(components: Component[], id: string, to: Vec3, next?: Post): Component[] {
  const post = components.find((c) => c.id === id);
  if (post?.type !== 'post') return components;
  const d = [to[0] - post.position[0], to[1] - post.position[1]];
  const stacked = (c: Component): boolean => c.type === 'post' && Math.abs(c.position[0] - post.position[0]) < 0.05 && Math.abs(c.position[1] - post.position[1]) < 0.05;
  const boxes = components.filter(stacked).map(componentBounds);
  const beams = components.filter((c) => c.type === 'beam' && !c.locked && boxes.some((b) => boxesOverlap(b, componentBounds(c), -0.6)));
  let list = components.map((c): Component => {
    if (c.id === id) return { ...(next ?? post), position: to };
    return stacked(c) && !c.locked ? { ...c, position: [round(c.position[0] + d[0], 4), round(c.position[1] + d[1], 4), c.position[2]] } : c;
  });
  for (const beam of beams) {
    const fitted = fitBetween(list, beam.id);
    if (fitted) list = list.map((c) => (c.id === beam.id ? fitted : c));
  }
  return list;
}
