import { invertRigid, poseMatrix, round, transformPoint, type Vec3 } from '../core/math';
import type { Component, ComponentOf, Project, Variant } from '../core/types';
import { detectConnections } from '../connections/detect';
import { componentBounds } from '../library/bounds';
import { canBeWood, isWood, sheetFor, timberFor } from '../library/stock';
import { definitionOf } from '../library/definitions';
import { lipWidth } from '../library/plateShape';
import { TRAY } from '../library/tray';
import { topOf } from './generators';
import { insidePlates, isStanding, placeColumn } from './insidePlate';
import { fitBetween } from './placement';
import { isPlatform, isPost, setDimension } from './operations';

type Post = ComponentOf<'post'>;
type Beam = ComponentOf<'beam'>;

/** Timber for a post: ordinary 45 × 45, or wider when it was meant to be. */
function postSize(p: Post): [number, number] {
  const { width: w, depth: d } = p.params;
  if (timberFor(w, d)) return [w, d];
  if (Math.max(w, d) >= 58) return w > d ? [70, 45] : [45, 70];
  return [45, 45];
}

/** Low beams become 45 × 45 as well, tall ones 28 × 70. */
function beamSize(b: Beam): [number, number] {
  if (timberFor(b.params.width, b.params.height)) return [b.params.width, b.params.height];
  return b.params.height > 50 ? [28, 70] : [45, 45];
}

const sheetSize = (c: ComponentOf<'platform'>): number => {
  if (sheetFor(c.params.thickness)) return c.params.thickness;
  return Math.max(c.params.width, c.params.depth) > 350 ? 18 : 12;
};

/** The plate cut from a sheet. A tray gets a rim of timber, and keeps the room between its rims. */
function sawPlate(list: Component[], c: ComponentOf<'platform'>): Component[] {
  const { params: p } = c;
  const tray = p.lip > 0;
  const more = tray ? 2 * (TRAY.rimWidth - lipWidth(p)) : 0;
  const arm = (size: number, whole: number): number => (p.shape === 'l' ? Math.min(whole - 20, size + more) : size);
  const params = {
    ribbed: false, rails: 0, cornerRadius: 0, drainage: 'none' as const,
    ...(tray ? { lip: TRAY.rimHeight, ribWidth: TRAY.rimWidth, sideArm: arm(p.sideArm, p.width), backArm: arm(p.backArm, p.depth) } : {}),
  };
  // A tray that carries itself on the floor needs no stiff bottom.
  const lowest = Math.min(...list.filter(isPlatform).map((x) => x.position[2]));
  const thickness = tray && c.position[2] < lowest + 1 ? TRAY.floor : sheetSize(c);
  return setDimension(list, [c.id], 'thickness', thickness).map((x): Component => (x.id === c.id && x.type === 'platform' ? { ...x, make: 'wood', params: { ...x.params, ...params } } : x));
}

/** The plate as it is printed. */
function printPlate(c: ComponentOf<'platform'>): Component {
  const { make: _wood, ...rest } = c;
  const { params: p } = c;
  if (p.lip <= 0) return { ...rest, params: { ...p, ribbed: true, drainage: 'holes', cornerRadius: 6 } };
  const { ribWidth } = definitionOf('platform').defaults as { ribWidth: number };
  const less = 2 * (lipWidth(p) - ribWidth);
  const arm = (size: number): number => (p.shape === 'l' ? Math.max(40, size - less) : size);
  return { ...rest, params: { ...p, lip: 16, rails: 4, ribWidth, sideArm: arm(p.sideArm), backArm: arm(p.backArm), cornerRadius: 6 } };
}

interface Mounted {
  id: string;
  post: string;
  /** The accessory's origin in the post's space, before anything changed. */
  at: Vec3;
  half: [number, number];
}

/** Accessories that are screwed to the side of a post. */
function mounted(components: Component[]): Mounted[] {
  const out: Mounted[] = [];
  for (const c of detectConnections(components)) {
    if (c.kind !== 'flange') continue;
    const post = components.find((x) => x.id === c.mate);
    const own = components.find((x) => x.id === c.owner);
    if (!post || !isPost(post) || !own) continue;
    out.push({ id: own.id, post: post.id, at: transformPoint(invertRigid(poseMatrix(post.position, post.rotation)), own.position), half: [post.params.width / 2, post.params.depth / 2] });
  }
  return out;
}

/** Moves accessories along with the faces of the posts they sit on. */
function remount(components: Component[], list: Mounted[]): Component[] {
  return components.map((c) => {
    const m = list.find((x) => x.id === c.id);
    const post = m && components.find((x) => x.id === m.post);
    if (!m || !post || !isPost(post)) return c;
    const now = [post.params.width / 2, post.params.depth / 2];
    const at: Vec3 = [...m.at];
    for (const i of [0, 1] as const) if (Math.abs(Math.abs(at[i]) - m.half[i]) < 1) at[i] = Math.sign(at[i]) * now[i];
    const [x, y] = transformPoint(poseMatrix(post.position, post.rotation), at);
    return { ...c, position: [round(x, 4), round(y, 4), c.position[2]] };
  });
}

/** Gives all posts a new section at once. Stacked posts stay in line, along the edges of their plates. */
function resizePosts(components: Component[], size: (p: Post) => [number, number], finish: (p: Post) => Post): Component[] {
  const place = (p: Post): Vec3 => {
    const [width, depth] = size(p);
    const { position } = p;
    return isStanding(p) ? insidePlates({ ...p, params: { ...p.params, width, depth } }, components, p) : position;
  };
  const posts = components.filter(isPost).map((p) => ({ p, to: place(p) }));
  return components.map((c) => {
    if (c.type !== 'post') return c;
    // The post in the stack that has to move the most decides for all of them.
    const stack = posts.filter((x) => Math.hypot(x.p.position[0] - c.position[0], x.p.position[1] - c.position[1]) < 0.05);
    const [x, y] = [0, 1].map((i) => stack.map((s) => s.to[i] - c.position[i]).reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), 0));
    const [width, depth] = size(c);
    return finish({ ...c, position: [round(c.position[0] + x, 4), round(c.position[1] + y, 4), c.position[2]], params: { ...c.params, width, depth } });
  });
}

const refit = (components: Component[]): Component[] =>
  components.filter((x) => x.type === 'beam').reduce((list, c) => {
    const fitted = fitBetween(list, c.id);
    return fitted ? list.map((x) => (x.id === c.id ? fitted : x)) : list;
  }, components);

/** Beams keep their top edge, so that shelves go on resting on them. */
function resizeBeam(components: Component[], id: string, width: number, height: number): Component[] {
  return components.map((c) => (c.id === id && c.type === 'beam' ? { ...c, position: [c.position[0], c.position[1], round(c.position[2] + c.params.height - height, 3)], params: { ...c.params, width, height } } : c));
}

/**
 * The same stand for a saw instead of a printer. Posts and beams get the size
 * of ordinary timber, shelves become plywood, and what only a printer needs is
 * taken away: seams, ribs, grooves and the beams that carried them. Hooks and
 * brackets are still printed.
 */
export function toWood(components: Component[]): Component[] {
  let list = components.map((c) => ({ ...c }) as Component);
  const accessories = mounted(list);

  // Beams in grooves carried the seams of printed shelves; plywood has none.
  for (const plate of list.filter(isPlatform)) {
    if (plate.params.lip > 0) continue;
    const sunk = list.filter((c): c is Beam => {
      if (c.type !== 'beam' || c.position[2] >= plate.position[2] || c.position[2] + c.params.height <= plate.position[2] + 0.7) return false;
      const a = componentBounds(c);
      const b = componentBounds(plate);
      return a.min[0] < b.max[0] && a.max[0] > b.min[0] && a.min[1] < b.max[1] && a.max[1] > b.min[1];
    });
    for (const beam of sunk) {
      const bottom = beam.position[2];
      const box = componentBounds(beam);
      list = list.filter((c) => c.id !== beam.id).map((c) => {
        const b = componentBounds(c);
        const below = b.min[0] < box.max[0] + 1 && b.max[0] > box.min[0] - 1 && b.min[1] < box.max[1] + 1 && b.max[1] > box.min[1] - 1;
        // Braces and posts that held the beam reach up to the shelf instead.
        if (c.type === 'brace' && below && Math.abs(c.position[2] - bottom) < 1) return { ...c, position: [c.position[0], c.position[1], plate.position[2]] };
        if (c.type === 'post' && below && Math.abs(c.position[2] + c.params.length - bottom) < 1) return { ...c, params: { ...c.params, length: round(plate.position[2] - c.position[2], 3) } };
        return c;
      });
    }
  }

  for (const c of list.filter(canBeWood)) {
    if (c.type === 'platform') {
      list = sawPlate(list, c);
    } else if (c.type === 'beam') {
      const [w, h] = beamSize(c);
      list = resizeBeam(list, c.id, w, h).map((x) => (x.id === c.id ? ({ ...x, make: 'wood' } as Component) : x));
    }
  }
  list = resizePosts(list, postSize, (p) => ({ ...p, make: 'wood', params: { ...p.params, cableGroove: 'none' } }));
  return remount(refit(list), accessories);
}

/** Back to a stand that is printed, for projects that were started in wood. */
export function toPlastic(components: Component[]): Component[] {
  const accessories = mounted(components);
  let list = components;
  for (const c of components) {
    if (!isWood(c)) continue;
    if (c.type === 'post') continue;
    if (c.type === 'beam') list = resizeBeam(list, c.id, 24, c.params.height > 45 ? 45 : 30);
    list = list.map((x): Component => {
      if (x.id !== c.id) return x;
      if (x.type === 'platform') return printPlate(x);
      const { make: _wood, ...rest } = x;
      return rest as Component;
    });
  }
  list = resizePosts(list, (p) => (isWood(p) ? [p.params.width > 45 ? 60 : 30, p.params.depth > 45 ? 60 : 30] : [p.params.width, p.params.depth]), ({ make: _wood, ...p }) => p);
  return remount(refit(list), accessories);
}

/** The version of the project that is not on screen, made on the spot if there is none. */
export function otherVariant(p: Project): Variant {
  return p.other ?? { components: p.build === 'wood' ? toPlastic(p.components) : toWood(p.components), joints: {} };
}

/** Swaps the two versions. Each keeps its own changes. */
export function switchBuild(p: Project): Partial<Project> {
  const next = otherVariant(p);
  return { build: p.build === 'wood' ? 'plastic' : 'wood', components: next.components, joints: next.joints, other: { components: p.components, joints: p.joints } };
}

/** One part cut from wood instead of printed, in a size that can be bought. */
export function sawPart(components: Component[], id: string): Component[] {
  const c = components.find((x) => x.id === id);
  if (!c || !canBeWood(c)) return components;
  if (c.type === 'platform') {
    const list = sawPlate(components, c);
    const top = topOf(list.find((x) => x.id === id) as ComponentOf<'platform'>);
    return list.filter((x): x is Post => isStanding(x) && Math.abs(x.position[2] - top) < 1).reduce((l, p) => placeColumn(l, p.id, insidePlates(p, l, p)), list);
  }
  if (c.type === 'beam') return resizeBeam(components, id, ...beamSize(c)).map((x) => (x.id === id ? ({ ...x, make: 'wood' } as Component) : x));
  if (c.type !== 'post') return components;
  const [width, depth] = postSize(c);
  const next: Post = { ...c, make: 'wood', params: { ...c.params, width, depth, cableGroove: 'none' } };
  return isStanding(c) ? placeColumn(components, id, insidePlates(next, components, c), next) : components.map((x) => (x.id === id ? next : x));
}

/** One part printed again. It keeps its size, except for what only wood needs. */
export function printPart(components: Component[], id: string): Component[] {
  return components.map((x): Component => {
    if (x.id !== id) return x;
    if (x.type === 'platform') return printPlate(x);
    const { make: _wood, ...rest } = x;
    return rest as Component;
  });
}

/** New parts in a wooden stand are wood too, in sizes that can be bought. */
export function dress(before: Project, after: Project): Project {
  if (after.build !== 'wood' || before.build !== 'wood' || before.components === after.components) return after;
  const known = new Set(before.components.map((c) => c.id));
  const fresh = after.components.filter((c) => !known.has(c.id) && c.make !== 'wood' && canBeWood(c));
  if (fresh.length === 0) return after;
  return { ...after, components: fresh.reduce((list, c) => sawPart(list, c.id), after.components) };
}

