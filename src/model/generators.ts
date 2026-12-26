import type { Vec3 } from '../core/math';
import type { BeamParams, Component, ComponentOf, PlatformParams, PostParams } from '../core/types';
import { DEFINITIONS } from '../library/definitions';
import { engagement } from '../connections/builder';
import { plateArea, plateCorners, plateRects } from '../library/plateShape';
import { createComponent } from './factory';

type Platform = ComponentOf<'platform'>;
type Post = ComponentOf<'post'>;

/** Distance between a post and the plate's edge. */
export const EDGE_INSET = 4;

export const topOf = (p: Platform): number => p.position[2] + p.params.thickness;

/** Rotates an offset with the platform's rotation about Z. */
export function onPlatform(p: Platform, x: number, y: number): [number, number] {
  const a = (p.rotation[2] * Math.PI) / 180;
  return [p.position[0] + x * Math.cos(a) - y * Math.sin(a), p.position[1] + x * Math.sin(a) + y * Math.cos(a)];
}

export function cornerOffsets(p: PlatformParams, post: Pick<PostParams, 'width' | 'depth'>): [number, number][] {
  return plateCorners(p, post.width / 2 + EDGE_INSET, post.depth / 2 + EDGE_INSET);
}

const smaller = (a: Platform, b: Platform): Platform => (plateArea(a.params) <= plateArea(b.params) ? a : b);

function postBetween(lower: Platform, upper: Platform, at: [number, number], profile: Partial<PostParams>): Post {
  const z = topOf(lower);
  return createComponent('post', {
    position: [at[0], at[1], z],
    rotation: [0, 0, lower.rotation[2]],
    params: { ...profile, length: upper.position[2] - z },
  });
}

/** Four corner posts between two plates, following the smaller one. */
export function cornerPosts(lower: Platform, upper: Platform, profile: Partial<PostParams> = {}): Post[] {
  const ref = smaller(lower, upper);
  const size = { ...DEFINITIONS.post.defaults, ...profile };
  return cornerOffsets(ref.params, size).map(([x, y]) => postBetween(lower, upper, onPlatform(ref, x, y), profile));
}

/**
 * Post in the middle of a plate. On an L-shape it goes to the middle of an arm
 * or the corner between them, whichever is farthest from the posts there are.
 */
export function centrePost(lower: Platform, upper: Platform, profile: Partial<PostParams> = {}, posts: Post[] = []): Post {
  const ref = smaller(lower, upper);
  const rects = plateRects(ref.params);
  const spots = rects.length === 1 ? [[0, 0]] : rects.flatMap(([x0, x1, y0, y1]) => [0.5, 0.25, 0.75].map((t) => (x1 - x0 > y1 - y0 ? [x0 + (x1 - x0) * t, (y0 + y1) / 2] : [(x0 + x1) / 2, y0 + (y1 - y0) * t])));
  const free = ([x, y]: number[]): number => {
    const [wx, wy] = onPlatform(ref, x, y);
    return Math.min(1e6, ...posts.map((p) => Math.hypot(p.position[0] - wx, p.position[1] - wy)));
  };
  const [x, y] = spots.reduce((a, b) => (free(b) > free(a) + 1 ? b : a));
  return postBetween(lower, upper, onPlatform(ref, x, y), profile);
}

/** Beam between the facing sides of two upright posts that share an axis line. */
export function beamBetween(a: Post, b: Post, z: number, params: Partial<BeamParams> = {}): ComponentOf<'beam'> | null {
  const dx = b.position[0] - a.position[0];
  const dy = b.position[1] - a.position[1];
  const alongX = Math.abs(dy) < 0.5;
  const alongY = Math.abs(dx) < 0.5;
  if (alongX === alongY) return null;
  const size = (p: Post): number => {
    const quarter = Math.round(p.rotation[2] / 90) % 2 !== 0;
    return alongX !== quarter ? p.params.width : p.params.depth;
  };
  const span = Math.abs(alongX ? dx : dy) - size(a) / 2 - size(b) / 2;
  if (span < 20) return null;
  const from = (alongX ? Math.min(a.position[0], b.position[0]) : Math.min(a.position[1], b.position[1]));
  const first = (alongX ? a.position[0] < b.position[0] : a.position[1] < b.position[1]) ? a : b;
  const mid = from + size(first) / 2 + span / 2;
  const position: Vec3 = alongX ? [mid, a.position[1], z] : [a.position[0], mid, z];
  return createComponent('beam', { position, rotation: [0, 0, alongX ? 0 : 90], params: { ...params, length: span } });
}

/** Highest beam position that stays clear of the tenon socket at the post's top. */
export function highBeamZ(post: Post, beamHeight: number): number {
  const eng = engagement(Math.min(post.params.width, post.params.depth), post.params.length);
  return post.position[2] + post.params.length - eng - 7 - beamHeight;
}

export interface TierOptions {
  width: number;
  depth: number;
  /** Underside of every plate. */
  levels: number[];
  at?: [number, number];
  post?: Partial<PostParams>;
  platform?: Partial<PlatformParams>;
  /** Sides that get a stiffening beam in every bay. */
  beams?: ('left' | 'right' | 'front' | 'back')[];
}

/** Complete rectangular tower: plates, corner posts and side beams. */
export function tower(o: TierOptions): Component[] {
  const [x, y] = o.at ?? [0, 0];
  const plates = o.levels.map((z) =>
    createComponent('platform', { position: [x, y, z], params: { ...o.platform, width: o.width, depth: o.depth } }),
  );
  const out: Component[] = [...plates];
  for (let i = 0; i + 1 < plates.length; i++) {
    const posts = cornerPosts(plates[i], plates[i + 1], o.post);
    out.push(...posts);
    const [fl, fr, br, bl] = posts;
    const pairs = { left: [fl, bl], right: [fr, br], front: [fl, fr], back: [bl, br] } as const;
    for (const side of o.beams ?? []) {
      const [a, b] = pairs[side];
      const z = highBeamZ(a, DEFINITIONS.beam.defaults.height);
      const beam = z > a.position[2] + 20 ? beamBetween(a, b, z) : null;
      if (beam) out.push(beam);
    }
  }
  return out;
}
