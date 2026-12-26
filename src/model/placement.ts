import { add, boxesOverlap, poseMatrix, round, transformBox, transformPoint, type Box3, type Vec3 } from '../core/math';
import type { Component, ComponentOf } from '../core/types';
import type { CatalogItem } from '../library/types';
import { componentBounds } from '../library/bounds';
import { HOOK_TOP, potRadius } from '../library/hooks';
import { couplingHub } from '../library/couplings';
import { cornerSigns, onPlate, plateArea, plateRects } from '../library/plateShape';
import { createComponent, fromCatalog, nextName } from './factory';
import { cornerOffsets, highBeamZ, beamBetween, onPlatform, topOf } from './generators';
import { insidePlates, isStanding } from './insidePlate';
import { addWallBrackets, isPlatform, isPost, levelsOf, plateBelow, withParam, type Generated } from './operations';

type Platform = ComponentOf<'platform'>;
type Post = ComponentOf<'post'>;

const at = <T extends Component>(c: T, position: Vec3, rotation: Vec3 = c.rotation): T => ({ ...c, position, rotation });

/** Right-hand side of everything, for parts that have no obvious place. */
function besideAll(components: Component[]): Vec3 {
  const plates = components.filter(isPlatform);
  const x = plates.length > 0 ? Math.max(...plates.map((p) => p.position[0] + p.params.width / 2)) : 0;
  return [x + 80, 0, 0];
}

/**
 * Adds a library part where it is most likely wanted: a post in the next free
 * corner, a beam between two posts, a bracket under a plate, and so on.
 */
export function placeNew(item: CatalogItem, components: Component[], selection: string[]): Generated {
  const fresh = fromCatalog(item, components, [0, 0, 0]);
  const selected = components.find((c) => c.id === selection[0]);
  const plates = components.filter(isPlatform).sort((a, b) => a.position[2] - b.position[2]);
  const one = (c: Component): Generated => ({ components: [...components, c], added: [c.id] });
  switch (fresh.type) {
    case 'platform':
      if (fresh.params.shape === 'l' && fresh.params.lip === 0) return placeShelfL(fresh, components, selected, plates);
      return fresh.params.lip > 0 && fresh.params.drainage === 'none' ? placeBase(fresh, components, plates) : one(placePlatform(fresh, components));
    case 'post':
      return one(placePost(fresh, components, selected, plates));
    case 'beam':
      return one(placeBeam(fresh, components, selected));
    case 'spacer': {
      const p = selected && isPlatform(selected) ? selected : plates[plates.length - 1];
      return one(at(fresh, p ? [p.position[0], p.position[1], topOf(p)] : [0, 0, 0]));
    }
    case 'coupling': {
      const post = selected && isPost(selected) ? selected : undefined;
      if (post) {
        const fitted = { ...fresh, params: { ...fresh.params, postWidth: post.params.width, postDepth: post.params.depth } };
        const hub = couplingHub(fitted.params)[2];
        return one(at(fitted, [post.position[0], post.position[1], post.position[2] + post.params.length + hub]));
      }
      const s = besideAll(components);
      return one(at(fresh, [s[0], s[1], couplingHub(fresh.params)[2] + fresh.params.reach]));
    }
    case 'bracket':
      if (fresh.params.wall) return addWallBrackets(components);
      return one(placeBracket(fresh, components, selected, plates));
    case 'brace':
      return one(placeBracket(fresh, components, selected, plates));
    case 'foot':
      return placeFeet(fresh, item, components, plates);
    case 'ledMount': {
      const hung = plates.filter((p) => plateBelow(components, p));
      const p = selected && isPlatform(selected) ? selected : hung[hung.length - 1] ?? plates[plates.length - 1];
      if (!p) return one(at(fresh, besideAll(components)));
      const taken = components.filter((c) => c.type === 'ledMount' && Math.abs(c.position[2] - p.position[2]) < 1).length;
      const y = [0, -60, 60][taken % 3];
      return one(at(fresh, [p.position[0] + (taken > 2 ? 40 : 0), p.position[1] + y, p.position[2]]));
    }
    case 'hook':
      return one(placeHook(fresh, components, selected));
    case 'cableClip': {
      const post = selected && isPost(selected) ? selected : components.filter(isPost).sort((a, b) => b.position[1] - a.position[1])[0];
      if (!post) return one(at(fresh, besideAll(components)));
      // Flat against the back of the post, clip pointing backwards.
      const z = post.position[2] + post.params.length * 0.5;
      return one(at(fresh, [post.position[0], post.position[1] + post.params.depth / 2, z], [0, -90, -90]));
    }
  }
}

function placePlatform(p: Platform, components: Component[]): Platform {
  const levels = levelsOf(components);
  const top = levels[levels.length - 1];
  if (!top) return p;
  const base = top.plates[0];
  const last = levels.length > 1 ? levels[levels.length - 2].gap : null;
  return at(p, [base.position[0], base.position[1], topOf(base) + (last ?? 200)], base.rotation);
}

/** A post this close to a corner already holds it up. */
const HELD = 45;

function overlapsPlate(p: Platform, box: Box3): boolean {
  const m = poseMatrix(p.position, p.rotation);
  return plateRects(p.params).some((r) => boxesOverlap(transformBox(m, { min: [r[0], r[2], 0], max: [r[1], r[3], p.params.thickness] }), box, 0.5));
}

/**
 * An L-shaped shelf copies the L that the stand is built on. It takes the place
 * of a selected shelf, or becomes a new level on top. Corners without a post
 * get one that reaches down to the nearest plate.
 */
function placeShelfL(shelf: Platform, components: Component[], selected: Component | undefined, plates: Platform[]): Generated {
  const guide = selected && isPlatform(selected) && selected.params.shape === 'l' ? selected : plates.find((p) => p.params.shape === 'l');
  const old = guide && selected && isPlatform(selected) && selected.params.shape === 'rect' && selected.position[2] > topOf(guide) ? selected : null;
  let plate = placePlatform(shelf, components);
  if (guide) {
    const { width, depth, sideArm, backArm, notchCorner, cornerRadius } = guide.params;
    const thickness = old ? old.params.thickness : shelf.params.thickness;
    plate = { ...plate, position: [guide.position[0], guide.position[1], old ? old.position[2] : plate.position[2]], rotation: guide.rotation, params: { ...plate.params, width, depth, sideArm, backArm, notchCorner, cornerRadius, thickness } };
  }
  const levels = levelsOf(components);
  if (!guide && levels.length > 0) {
    const s = spanL(levels[levels.length - 1].plates);
    plate = { ...plate, position: [s.position[0], s.position[1], plate.position[2]], rotation: [0, 0, 0], params: { ...plate.params, ...s.params } };
  }
  const rest = old ? components.filter((c) => c !== old) : components;
  const list: Component[] = [...rest, plate];
  const below = plates.filter((p) => p !== old && topOf(p) < plate.position[2] - 20).sort((a, b) => topOf(b) - topOf(a));
  const posts = components.filter(isPost);
  const model = posts.find((p) => Math.abs(p.position[2] + p.params.length - (old ?? below[0] ?? plate).position[2]) < 1) ?? posts[0];
  const profile = { width: model?.params.width ?? 30, depth: model?.params.depth ?? 30 };
  const floor = Math.min(...plates.map((p) => p.position[2]));
  let added = 0;
  for (const [x, y] of below.length > 0 ? cornerOffsets(plate.params, profile) : []) {
    let [px, py] = onPlatform(plate, x, y);
    const close = posts.filter((p) => Math.hypot(p.position[0] - px, p.position[1] - py) < HELD);
    if (close.some((p) => Math.abs(p.position[2] + p.params.length - plate.position[2]) < 1)) continue;
    // Straight above the post of the level below, so that the two are joined.
    if (close.length > 0) [px, py] = close[0].position;
    const base = below.find((p) => {
      const a = (-p.rotation[2] * Math.PI) / 180;
      const [dx, dy] = [px - p.position[0], py - p.position[1]];
      return onPlate(p.params, dx * Math.cos(a) - dy * Math.sin(a), dx * Math.sin(a) + dy * Math.cos(a));
    });
    // Without a plate underneath it stands on the floor.
    const z = base ? topOf(base) : floor;
    const length = plate.position[2] - z;
    // Long posts have to be thicker not to buckle.
    const side = Math.max(profile.width, Math.ceil(length / 15));
    const post = createComponent('post', { name: nextName('Stolpe', list), position: [round(px, 4), round(py, 4), z], rotation: [0, 0, plate.rotation[2]], params: { width: side, depth: Math.max(profile.depth, side), length } });
    const placed = { ...post, position: insidePlates(post, list) } as Component;
    // Half over the edge of a lower plate it would cut through that plate.
    const box = componentBounds(placed);
    if (plates.some((p) => p !== old && overlapsPlate(p, box))) continue;
    list.push(placed);
    added++;
  }
  const what = old ? `${old.name} är utbytt mot en L-form` : 'L-formad plattform tillagd';
  return { components: list, added: [plate.id], note: added > 0 ? `${what} med ${added} ${added === 1 ? 'ny stolpe' : 'nya stolpar'}` : what };
}

/**
 * The drip tray belongs on the floor. It takes over from the plates that lie
 * there, in the same place, so that posts and joints stay put.
 */
function placeBase(tray: Platform, components: Component[], plates: Platform[]): Generated {
  const first = plates[0];
  if (!first) return { components: [...components, tray], added: [tray.id] };
  const floor = plates.filter((p) => Math.abs(p.position[2] - first.position[2]) < 1);
  const same = floor.find((p) => p.params.lip > 0 && p.params.drainage === 'none' && p.params.shape === tray.params.shape);
  if (same) return { components, added: [], reason: `${same.name} har redan droppkant. Ändra måtten under Egenskaper.` };
  const old = tray.params.shape === 'l' ? floor : [first];
  const { position, params } = tray.params.shape === 'l' ? spanL(floor) : { position: first.position, params: { width: first.params.width, depth: first.params.depth } };
  const load = old.reduce((s, p) => s + p.params.load, 0);
  const base: Platform = {
    ...tray,
    position,
    rotation: tray.params.shape === 'l' ? [0, 0, 0] : first.rotation,
    params: { ...tray.params, ...params, cornerRadius: first.params.cornerRadius, load },
  };
  const drop = base.params.thickness - first.params.thickness;
  const gone = new Set(old.map((p) => p.id));
  const top = topOf(first);
  const rest = components.filter((c) => !gone.has(c.id)).map((c) => {
    // Only what stands on the replaced plates follows them down.
    const on = c.position[2] >= top - 1 && (tray.params.shape === 'l' || floor.length === 1);
    return on ? ({ ...c, position: add(c.position, [0, 0, drop]) } as Component) : c;
  });
  return { components: [base, ...rest], added: [base.id] };
}

/**
 * Finds an L that covers the plates on the floor. A single plate becomes the
 * corner, with one arm to the right and one towards the front.
 */
function spanL(floor: Platform[]): { position: Vec3; params: Partial<Platform['params']> } {
  const z = floor[0].position[2];
  const boxes = floor.map((p) => {
    const [x, y] = p.position;
    const quarter = Math.abs(Math.round(p.rotation[2] / 90)) % 2 === 1;
    const w = (quarter ? p.params.depth : p.params.width) / 2;
    const d = (quarter ? p.params.width : p.params.depth) / 2;
    return { x0: x - w, x1: x + w, y0: y - d, y1: y + d };
  });
  const x0 = Math.min(...boxes.map((b) => b.x0));
  const x1 = Math.max(...boxes.map((b) => b.x1));
  const y0 = Math.min(...boxes.map((b) => b.y0));
  const y1 = Math.max(...boxes.map((b) => b.y1));
  const centre: Vec3 = [(x0 + x1) / 2, (y0 + y1) / 2, z];
  for (const corner of ['fr', 'fl', 'br', 'bl'] as const) {
    const [sx, sy] = cornerSigns(corner);
    // Plates that reach the two outer sides next to this corner limit the opening.
    const alongX = boxes.filter((b) => (sy > 0 ? b.y1 > y1 - 5 : b.y0 < y0 + 5));
    const alongY = boxes.filter((b) => (sx > 0 ? b.x1 > x1 - 5 : b.x0 < x0 + 5));
    const notchWidth = Math.min(...alongX.map((b) => (sx > 0 ? x1 - b.x1 : b.x0 - x0)));
    const notchDepth = Math.min(...alongY.map((b) => (sy > 0 ? y1 - b.y1 : b.y0 - y0)));
    if (notchWidth > 30 && notchDepth > 30) {
      return { position: centre, params: { width: x1 - x0, depth: y1 - y0, sideArm: x1 - x0 - notchWidth, backArm: y1 - y0 - notchDepth, notchCorner: corner } };
    }
  }
  if (floor.length > 1) return { position: centre, params: { width: x1 - x0, depth: y1 - y0, sideArm: (x1 - x0) / 2, backArm: (y1 - y0) / 2, notchCorner: 'fr' } };
  const w = x1 - x0;
  const d = y1 - y0;
  return { position: [x0 + w, y1 - d, z], params: { width: 2 * w, depth: 2 * d, sideArm: w, backArm: d, notchCorner: 'fr' } };
}

/** Corners, then edge middles, then the centre. */
function postSpots(ref: Platform, post: Post): [number, number][] {
  const c = cornerOffsets(ref.params, post.params);
  const mids = c.map((p, i): [number, number] => {
    const q = c[(i + 1) % c.length];
    return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  });
  return [...c, ...mids, [0, 0] as [number, number]].filter(([x, y]) => onPlate(ref.params, x, y, 8)).map(([x, y]) => onPlatform(ref, x, y));
}

function placePost(post: Post, components: Component[], selected: Component | undefined, plates: Platform[]): Post {
  if (plates.length === 0) return post;
  const above = (p: Platform): Platform | undefined => plates.find((q) => plateBelow(components, q)?.id === p.id);
  const start = selected && isPlatform(selected) ? (above(selected) ? selected : plateBelow(components, selected) ?? selected) : undefined;
  const bases = [...(start ? [start] : []), ...plates.filter((p) => above(p)), plates[plates.length - 1]];
  for (const base of bases) {
    const top = above(base);
    const ref = top && plateArea(top.params) < plateArea(base.params) ? top : base;
    const z = topOf(base);
    for (const [x, y] of postSpots(ref, post)) {
      const busy = components.some((c) => c.type === 'post' && Math.abs(c.position[2] - z) < 5 && Math.hypot(c.position[0] - x, c.position[1] - y) < (c.params.width + post.params.width) / 2);
      if (busy) continue;
      const placed = at(post, [x, y, z], [0, 0, base.rotation[2]]);
      return top ? (withParam(placed, 'length', top.position[2] - z) as Post) : placed;
    }
  }
  return at(post, besideAll(components));
}

function placeBeam(beam: ComponentOf<'beam'>, components: Component[], selected: Component | undefined): ComponentOf<'beam'> {
  const posts = components.filter(isPost).filter((p) => p.rotation[0] === 0 && p.rotation[1] === 0);
  const ordered = selected && isPost(selected) ? [selected, ...posts.filter((p) => p !== selected)] : posts;
  for (const a of ordered) {
    for (const b of posts) {
      if (a === b || Math.abs(a.position[2] - b.position[2]) > 1) continue;
      const between = posts.some((c) => c !== a && c !== b && Math.abs(c.position[2] - a.position[2]) < 1 && onSegment(a, b, c));
      if (between) continue;
      const z = Math.min(highBeamZ(a, beam.params.height), highBeamZ(b, beam.params.height));
      const fit = z > a.position[2] + 28 ? beamBetween(a, b, z, beam.params) : null;
      if (!fit) continue;
      const taken = components.some((c) => c.type === 'beam' && Math.hypot(...([0, 1, 2] as const).map((i) => c.position[i] - fit.position[i])) < beam.params.height);
      if (!taken) return { ...beam, position: fit.position, rotation: fit.rotation, params: { ...beam.params, length: fit.params.length } };
    }
  }
  return at(beam, besideAll(components));
}

const onSegment = (a: Post, b: Post, c: Post): boolean => {
  for (const [i, o] of [[0, 1], [1, 0]]) {
    if (Math.abs(a.position[o] - b.position[o]) < 0.5 && Math.abs(c.position[o] - a.position[o]) < 0.5) {
      return c.position[i] > Math.min(a.position[i], b.position[i]) && c.position[i] < Math.max(a.position[i], b.position[i]);
    }
  }
  return false;
};

function placeBracket<T extends ComponentOf<'bracket'> | ComponentOf<'brace'>>(c: T, components: Component[], selected: Component | undefined, plates: Platform[]): T {
  const order = selected && isPlatform(selected) ? [selected, ...plates] : [...plates].reverse();
  for (const plate of order) {
    const posts = components.filter(isPost).filter((p) => Math.abs(p.position[2] + p.params.length - plate.position[2]) < 1);
    for (const post of posts) {
      const inward = post.position[0] > plate.position[0] ? -1 : 1;
      const x = post.position[0] + (inward * post.params.width) / 2;
      const position: Vec3 = [x, post.position[1], plate.position[2]];
      const taken = components.some((o) => (o.type === 'bracket' || o.type === 'brace') && Math.hypot(o.position[0] - x, o.position[1] - position[1], o.position[2] - position[2]) < 5);
      if (taken) continue;
      // Brackets are drawn standing on their long side; hang them upside down.
      const rotation: Vec3 = c.type === 'bracket' ? [180, 0, inward > 0 ? 0 : 180] : [0, 0, inward > 0 ? 0 : 180];
      const fitted = c.params.width > post.params.depth ? { ...c, params: { ...c.params, width: post.params.depth } } : c;
      return at(fitted as T, position, rotation);
    }
  }
  return at(c, besideAll(components));
}

/**
 * A hook goes high up on the selected post, or the next one, on the side that
 * has the most room for a hanging pot and points away from the stand.
 */
function placeHook(hook: ComponentOf<'hook'>, components: Component[], selected: Component | undefined): ComponentOf<'hook'> {
  const posts = components.filter(isStanding).sort((a, b) => b.position[2] + b.params.length - a.position[2] - a.params.length);
  const order = selected && isPost(selected) ? [selected, ...posts.filter((p) => p !== selected)] : posts;
  const plates = components.filter(isPlatform);
  const count = Math.max(1, posts.length);
  const cx = posts.reduce((s, p) => s + p.position[0], 0) / count;
  const cy = posts.reduce((s, p) => s + p.position[1], 0) / count;
  const pot = potRadius(hook.params);
  const hanging = components.flatMap((c): Box3[] => {
    if (c.type !== 'hook') return [];
    const [x, y, z] = transformPoint(poseMatrix(c.position, c.rotation), [c.params.reach, 0, 0]);
    const r = potRadius(c.params);
    return [{ min: [x - r, y - r, z - r * 3.4], max: [x + r, y + r, z] }];
  });
  let best: { at: ComponentOf<'hook'>; score: number } | null = null;
  order.forEach((post, rank) => {
    const width = Math.min(hook.params.width, post.params.width, post.params.depth);
    for (const side of [0, 90, 180, 270]) {
      const angle = ((post.rotation[2] + side) * Math.PI) / 180;
      const [ux, uy] = [Math.cos(angle), Math.sin(angle)];
      const half = (side % 180 === 0 ? post.params.width : post.params.depth) / 2;
      const away = ux * (post.position[0] - cx) + uy * (post.position[1] - cy);
      const start = post.position[2] + post.params.length - HOOK_TOP - 34;
      // Both screws stay clear of the tenons in the ends of the post.
      const height = Math.min(hook.params.height, start - post.position[2] - 20);
      if (height < 50) continue;
      for (let z = start; z >= post.position[2] + height + 20; z -= 20) {
        const placed: ComponentOf<'hook'> = { ...hook, position: [round(post.position[0] + ux * half, 4), round(post.position[1] + uy * half, 4), round(z, 1)], rotation: [0, 0, (post.rotation[2] + side) % 360], params: { ...hook.params, width, height } };
        const box = componentBounds(placed);
        const others = components.filter((c) => c.id !== post.id);
        if (others.some((c) => boxesOverlap(box, componentBounds(c), 0.5))) continue;
        const [hx, hy] = [placed.position[0] + ux * hook.params.reach, placed.position[1] + uy * hook.params.reach];
        const room: Box3 = { min: [hx - pot, hy - pot, z - pot * 3.4], max: [hx + pot, hy + pot, z] };
        const clash = hanging.some((b) => boxesOverlap(room, b)) || plates.some((c) => overlapsPlate(c, room)) || others.some((c) => c.type !== 'platform' && boxesOverlap(room, componentBounds(c)));
        const score = away * 0.5 - (clash ? 1000 : 0) - (selected && isPost(selected) ? rank * 5000 : 0) - (post.position[2] + post.params.length - z) * 0.2;
        if (!best || score > best.score) best = { at: placed, score };
      }
    }
  });
  return (best as { at: ComponentOf<'hook'> } | null)?.at ?? at(hook, besideAll(components));
}

/** Feet come in fours, and the whole stand is lifted onto them. */
function placeFeet(foot: ComponentOf<'foot'>, item: CatalogItem, components: Component[], plates: Platform[]): Generated {
  if (components.some((c) => c.type === 'foot')) return { components, added: [], reason: 'Stället har redan fötter. Duplicera en av dem om du vill ha fler.' };
  const base = plates[0];
  const onFloor = base && Math.abs(base.position[2] - Math.min(...components.map((c) => c.position[2]))) < 1;
  if (!base || !onFloor) return { components: [...components, at(foot, besideAll(components))], added: [foot.id] };
  const lift = foot.params.height;
  const lowest = plates.filter((p) => Math.abs(p.position[2] - base.position[2]) < 1);
  const raised = components.map((c) => ({ ...c, position: add(c.position, [0, 0, lift]) }) as Component);
  const all = raised.slice();
  const added: string[] = [];
  for (const p of lowest) {
    // Between the corner posts, so that the screws do not meet.
    const x = p.params.width / 2 - foot.params.diameter / 2 - 6;
    const y = p.params.depth / 2 - foot.params.diameter / 2 - 6;
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const inset = 34;
      const spot = onPlatform(p, sx * (x - inset), sy * y);
      const f = at(fromCatalog(item, all, [0, 0, 0]) as ComponentOf<'foot'>, [spot[0], spot[1], base.position[2]]);
      all.push(f);
      added.push(f.id);
    }
  }
  return { components: all, added };
}

/** Stretches a post or beam until both ends meet something. */
export function fitBetween(components: Component[], id: string): Component | null {
  const c = components.find((x) => x.id === id);
  if (c?.type === 'post' && c.rotation[0] === 0 && c.rotation[1] === 0) {
    const inside = components.filter(isPlatform).filter((p) => Math.abs(p.position[0] - c.position[0]) < p.params.width / 2 - 8 && Math.abs(p.position[1] - c.position[1]) < p.params.depth / 2 - 8);
    const mid = c.position[2] + c.params.length / 2;
    const below = inside.filter((p) => topOf(p) <= mid).sort((a, b) => topOf(b) - topOf(a))[0];
    const above = inside.filter((p) => p.position[2] >= mid).sort((a, b) => a.position[2] - b.position[2])[0];
    if (!below && !above) return null;
    const z = below ? topOf(below) : c.position[2];
    const top = above ? above.position[2] : z + c.params.length;
    return withParam(at(c, [c.position[0], c.position[1], z]), 'length', top - z);
  }
  if (c?.type === 'beam' && c.rotation[0] === 0 && c.rotation[1] === 0 && Math.abs(c.rotation[2] % 90) < 0.01) {
    const i = Math.abs(Math.round(c.rotation[2] / 90)) % 2 === 0 ? 0 : 1;
    const o = 1 - i;
    const mid = c.position[2] + c.params.height / 2;
    const hosts = components.filter(isPost).filter((p) => {
      const half = (o === 0 ? p.params.width : p.params.depth) / 2;
      return Math.abs(p.position[o] - c.position[o]) < half && mid > p.position[2] && mid < p.position[2] + p.params.length;
    });
    const half = (p: Post): number => (i === 0 ? p.params.width : p.params.depth) / 2;
    const left = hosts.filter((p) => p.position[i] < c.position[i]).sort((a, b) => b.position[i] - a.position[i])[0];
    const right = hosts.filter((p) => p.position[i] > c.position[i]).sort((a, b) => a.position[i] - b.position[i])[0];
    if (!left || !right) return null;
    const from = left.position[i] + half(left);
    const to = right.position[i] - half(right);
    const position: Vec3 = [...c.position];
    position[i] = (from + to) / 2;
    position[o] = (left.position[o] + right.position[o]) / 2;
    return withParam(at(c, position), 'length', to - from);
  }
  return null;
}

