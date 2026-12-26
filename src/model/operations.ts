import { createId } from '../core/ids';
import { add, round, type Vec3 } from '../core/math';
import type { Component, ComponentOf, ParamValue, Project } from '../core/types';
import type { Assembly } from '../connections/types';
import { DEFINITIONS } from '../library/definitions';
import type { Field, ResizeHandle } from '../library/types';
import type { Fix } from '../structure/types';
import { cornerSigns } from '../library/plateShape';
import { createComponent, nextName, numbered } from './factory';
import { beamBetween, centrePost, cornerPosts, highBeamZ, onPlatform, topOf } from './generators';
import { sanitiseParam } from './migrate';
import { addConsoles } from './consoles';
import { addBearer } from './bearer';
import { insidePlates, isStanding, placeColumn } from './insidePlate';
import { straightenPosts } from './straighten';

type Platform = ComponentOf<'platform'>;
type Post = ComponentOf<'post'>;

export const isPlatform = (c: Component): c is Platform => c.type === 'platform';
export const isPost = (c: Component): c is Post => c.type === 'post';

const replace = (list: Component[], changed: Map<string, Component>): Component[] => list.map((c) => changed.get(c.id) ?? c);

export function fieldOf(c: Component, key: string): Field | undefined {
  return DEFINITIONS[c.type].fields.find((f) => f.key === key);
}

/** Sets a parameter on one component, inside the allowed range. */
export function withParam(c: Component, key: string, value: ParamValue): Component {
  const field = fieldOf(c, key);
  if (!field) return c;
  const params = c.params as unknown as Record<string, ParamValue>;
  const next = sanitiseParam(field, value, params[key]);
  return next === params[key] ? c : ({ ...c, params: { ...params, [key]: next } } as unknown as Component);
}

/**
 * Sets a dimension and keeps the stand together: an L grows along its arms
 * while its corner stays put, a thicker plate lifts what stands on it, and a
 * thicker post grows inwards from the edge of its plate.
 */
export function setDimension(components: Component[], ids: string[], key: string, value: ParamValue): Component[] {
  let list = components;
  for (const id of ids) {
    const c = list.find((x) => x.id === id);
    if (!c) continue;
    const next = withParam(c, key, value);
    if (next === c) continue;
    if (!isPlatform(c) || !isPlatform(next)) {
      if (isStanding(c) && isStanding(next) && (key === 'width' || key === 'depth')) {
        list = placeColumn(list, id, insidePlates(next, list, c), next);
        continue;
      }
      list = list.map((x) => (x.id === id ? next : x));
      continue;
    }
    let { position } = next;
    if (c.params.shape === 'l' && (key === 'width' || key === 'depth')) {
      const [sx, sy] = cornerSigns(c.params.notchCorner);
      const dx = key === 'width' ? (sx * (next.params.width - c.params.width)) / 2 : 0;
      const dy = key === 'depth' ? (sy * (next.params.depth - c.params.depth)) / 2 : 0;
      const [x, y] = onPlatform(c, dx, dy);
      position = [round(x, 4), round(y, 4), c.position[2]];
    }
    const lift = next.params.thickness - c.params.thickness;
    const top = topOf(c);
    list = list.map((x): Component => {
      if (x.id === id) return { ...next, position };
      return lift !== 0 && x.position[2] >= top - 1 ? { ...x, position: add(x.position, [0, 0, lift]) } : x;
    });
  }
  return list;
}

/** Changes a dimension while the face opposite the handle stays in place. */
export function resizeBy(c: Component, h: ResizeHandle, delta: number, snap: number): Component {
  const params = c.params as unknown as Record<string, number>;
  const old = params[h.param];
  const wanted = snap > 0 ? Math.round((old + delta) / snap) * snap : old + delta;
  const next = withParam(c, h.param, wanted);
  const change = (next.params as unknown as Record<string, number>)[h.param] - old;
  if (change === 0) return c;
  const a = (c.rotation as Vec3).map((r) => (r * Math.PI) / 180);
  // Rotate the handle direction into world space (Rz * Ry * Rx).
  let [x, y, z] = h.dir;
  [y, z] = [y * Math.cos(a[0]) - z * Math.sin(a[0]), y * Math.sin(a[0]) + z * Math.cos(a[0])];
  [x, z] = [x * Math.cos(a[1]) + z * Math.sin(a[1]), -x * Math.sin(a[1]) + z * Math.cos(a[1])];
  [x, y] = [x * Math.cos(a[2]) - y * Math.sin(a[2]), x * Math.sin(a[2]) + y * Math.cos(a[2])];
  const s = change * h.shift;
  return { ...next, position: add(c.position, [round(x * s, 4), round(y * s, 4), round(z * s, 4)]) };
}

/** Next plate below a given one that overlaps it when seen from above. */
export function plateBelow(components: Component[], plate: Platform): Platform | null {
  let best: Platform | null = null;
  for (const c of components) {
    if (!isPlatform(c) || c.id === plate.id || topOf(c) > plate.position[2] - 20) continue;
    const dx = Math.abs(c.position[0] - plate.position[0]);
    const dy = Math.abs(c.position[1] - plate.position[1]);
    if (dx > (c.params.width + plate.params.width) / 2 - 40 || dy > (c.params.depth + plate.params.depth) / 2 - 40) continue;
    if (!best || c.position[2] > best.position[2]) best = c;
  }
  return best;
}

/** Posts whose ends are joined to a plate, on each side of it. */
export function attachedPosts(assembly: Assembly, plate: string): { below: string[]; above: string[] } {
  const below = new Set<string>();
  const above = new Set<string>();
  for (const { connection: c } of assembly.connections) {
    if (c.kind === 'stack' && c.platform === plate) {
      below.add(c.lower.id);
      above.add(c.upper.id);
    } else if (c.kind === 'post-platform' && c.platform === plate) {
      (c.side === 'bottom' ? below : above).add(c.bar.id);
    }
  }
  return { below: [...below], above: [...above] };
}

const MIN_POST = 20;

/**
 * Moves a plate vertically and lets the posts follow: those below grow and
 * those above shrink by the same amount.
 */
export function movePlateLinked(components: Component[], assembly: Assembly, plate: string, dz: number): Component[] {
  const { below, above } = attachedPosts(assembly, plate);
  const byId = new Map(components.map((c) => [c.id, c]));
  const lengths = (ids: string[]): number[] => ids.map((i) => byId.get(i)).filter((c): c is Post => c?.type === 'post').map((c) => c.params.length);
  const d = Math.max(-(Math.min(Infinity, ...lengths(below)) - MIN_POST), Math.min(dz, Math.min(Infinity, ...lengths(above)) - MIN_POST));
  const delta = round(d, 3);
  if (!Number.isFinite(delta) || delta === 0) return components;
  const changed = new Map<string, Component>();
  const p = byId.get(plate)!;
  changed.set(plate, { ...p, position: add(p.position, [0, 0, delta]) });
  for (const id of below) {
    const c = byId.get(id);
    if (c?.type === 'post') changed.set(id, { ...c, params: { ...c.params, length: c.params.length + delta } });
  }
  for (const id of above) {
    const c = byId.get(id);
    if (c?.type === 'post') changed.set(id, { ...c, position: add(c.position, [0, 0, delta]), params: { ...c.params, length: c.params.length - delta } });
  }
  return replace(components, changed);
}

export interface Level {
  z: number;
  plates: Platform[];
  /** Clear height up to the next level. */
  gap: number | null;
}

/** Plates grouped by height, from the floor up. */
export function levelsOf(components: Component[]): Level[] {
  const levels: Level[] = [];
  for (const p of components.filter(isPlatform).sort((a, b) => a.position[2] - b.position[2])) {
    const last = levels[levels.length - 1];
    if (last && Math.abs(last.z - p.position[2]) < 1) last.plates.push(p);
    else levels.push({ z: p.position[2], plates: [p], gap: null });
  }
  for (let i = 0; i + 1 < levels.length; i++) {
    levels[i].gap = round(levels[i + 1].z - Math.max(...levels[i].plates.map(topOf)), 2);
  }
  return levels;
}

/**
 * Changes the clear height between two levels. Posts that cross the gap are
 * stretched and everything above moves along.
 */
export function setLevelGap(components: Component[], index: number, gap: number): Component[] {
  const levels = levelsOf(components);
  const lower = levels[index];
  const upper = levels[index + 1];
  if (!lower || !upper || lower.gap === null) return components;
  const delta = round(Math.max(MIN_POST, gap) - lower.gap, 3);
  if (delta === 0) return components;
  return components.map((c): Component => {
    if (c.position[2] >= upper.z - 1) return { ...c, position: add(c.position, [0, 0, delta]) };
    if (c.type === 'post' && c.rotation[0] === 0 && c.rotation[1] === 0) {
      const top = c.position[2] + c.params.length;
      if (top >= upper.z - 1) return withParam(c, 'length', c.params.length + delta);
    }
    // Things hanging near the upper level keep their distance to it.
    if (c.type !== 'platform' && c.position[2] > (lower.z + upper.z) / 2) return { ...c, position: add(c.position, [0, 0, delta]) };
    return c;
  });
}

export function duplicate(components: Component[], ids: string[], offset: Vec3): { components: Component[]; added: string[] } {
  const all = components.slice();
  const added: string[] = [];
  for (const id of ids) {
    const c = components.find((x) => x.id === id);
    if (!c) continue;
    const copy: Component = { ...c, id: createId(), name: nextName(c.name.replace(/ \d+$/, ''), all), position: add(c.position, offset) };
    all.push(copy);
    added.push(copy.id);
  }
  return { components: all, added };
}

/** Is there already a post close to this spot in the same storey? */
const occupied = (components: Component[], p: Post): boolean =>
  components.some(
    (c) =>
      c.type === 'post' &&
      Math.hypot(c.position[0] - p.position[0], c.position[1] - p.position[1]) < (c.params.width + p.params.width) / 2 &&
      c.position[2] < p.position[2] + p.params.length - 5 &&
      c.position[2] + c.params.length > p.position[2] + 5,
  );

export type Generated = {
  components: Component[];
  added: string[];
  /** Why nothing was added. */
  reason?: string;
  /** Something the user did not ask for in so many words. */
  note?: string;
};

const append = (components: Component[], fresh: Component[]): Generated => {
  const named = numbered(fresh, components);
  return { components: [...components, ...named], added: named.map((c) => c.id) };
};

export function addCornerPosts(components: Component[], plateId: string): Generated {
  const plate = components.find((c) => c.id === plateId);
  if (!plate || !isPlatform(plate)) return { components, added: [], reason: 'Markera en plattform först.' };
  const lower = plateBelow(components, plate);
  if (!lower) return { components, added: [], reason: 'Det finns ingen plattform under som stolparna kan stå på.' };
  const profile = profileBelow(components, lower, plate);
  const posts = cornerPosts(lower, plate, profile).filter((p) => !occupied(components, p));
  return posts.length > 0 ? append(components, posts) : { components, added: [], reason: 'Hörnen har redan stolpar.' };
}

export function addCentrePost(components: Component[], plateId: string): Generated {
  const plate = components.find((c) => c.id === plateId);
  if (!plate || !isPlatform(plate)) return { components, added: [], reason: 'Markera en plattform först.' };
  const lower = plateBelow(components, plate);
  if (!lower) return { components, added: [], reason: 'Det finns ingen plattform under som stolpen kan stå på.' };
  const under = components.filter(isPost).filter((p) => Math.abs(p.position[2] + p.params.length - plate.position[2]) < 1);
  const post = centrePost(lower, plate, profileBelow(components, lower, plate), under);
  return occupied(components, post) ? { components, added: [], reason: 'Det står redan en stolpe i mitten.' } : append(components, [post]);
}

/** Uses the same profile as the posts that already stand in the stand. */
function profileBelow(components: Component[], lower: Platform, upper: Platform): { width: number; depth: number } | undefined {
  const posts = components.filter(isPost);
  const same = posts.find((p) => Math.abs(p.position[2] - topOf(lower)) < 1 && Math.abs(p.position[2] + p.params.length - upper.position[2]) < 1);
  const ref = same ?? posts[0];
  return ref ? { width: ref.params.width, depth: ref.params.depth } : undefined;
}

/** Beams between neighbouring posts, along one axis or both. */
export function addSideBeams(components: Component[], axis: 'x' | 'y' | 'both'): Generated {
  const posts = components.filter(isPost).filter((p) => p.rotation[0] === 0 && p.rotation[1] === 0);
  const fresh: Component[] = [];
  const height = DEFINITIONS.beam.defaults.height;
  for (const a of posts) {
    for (const along of axis === 'both' ? (['x', 'y'] as const) : [axis]) {
      const i = along === 'x' ? 0 : 1;
      const o = 1 - i;
      const next = posts
        .filter((b) => b !== a && Math.abs(b.position[o] - a.position[o]) < 0.5 && b.position[i] > a.position[i] + 20 && Math.abs(b.position[2] - a.position[2]) < 1)
        .sort((p, q) => p.position[i] - q.position[i])[0];
      if (!next) continue;
      const z = Math.min(highBeamZ(a, height), highBeamZ(next, height));
      if (z < a.position[2] + 28) continue;
      const beam = beamBetween(a, next, z);
      if (!beam) continue;
      const taken = components.some(
        (c) => c.type === 'beam' && Math.hypot(c.position[0] - beam.position[0], c.position[1] - beam.position[1]) < 10 && Math.abs(c.position[2] - z) < height * 2,
      );
      if (!taken) fresh.push(beam as Component);
    }
  }
  return fresh.length > 0 ? append(components, fresh) : { components, added: [], reason: 'Det finns inga lediga par av stolpar att lägga reglar mellan.' };
}

/** Screwed brackets in the corners between a plate and the posts below it. */
export function addBrackets(components: Component[], assembly: Assembly, plateId: string): Generated {
  const plate = components.find((c) => c.id === plateId);
  if (!plate || !isPlatform(plate)) return { components, added: [], reason: 'Markera en plattform först.' };
  const { below } = attachedPosts(assembly, plateId);
  const fresh: Component[] = [];
  for (const id of below) {
    const post = components.find((c) => c.id === id);
    if (post?.type !== 'post') continue;
    const inward = post.position[0] > plate.position[0] ? -1 : 1;
    const x = post.position[0] + (inward * post.params.width) / 2;
    // Upside down against the plate's underside, long side towards the middle.
    const bracket = createComponent('bracket', {
      name: 'Vinkelfäste',
      position: [x, post.position[1], plate.position[2]],
      rotation: [180, 0, inward > 0 ? 0 : 180],
      params: { width: Math.min(28, post.params.depth) },
    });
    const exists = components.some((c) => c.type === 'bracket' && Math.hypot(c.position[0] - x, c.position[1] - post.position[1], c.position[2] - plate.position[2]) < 5);
    if (!exists) fresh.push(bracket as Component);
  }
  return fresh.length > 0 ? append(components, fresh) : { components, added: [], reason: 'Plattformen har inga stolpar under sig, eller redan fästen.' };
}

/** Two brackets under the back edge of the highest plate, against the wall. */
export function addWallBrackets(components: Component[]): Generated {
  const levels = levelsOf(components);
  const top = levels[levels.length - 1]?.plates.slice().sort((a, b) => b.position[1] + b.params.depth / 2 - a.position[1] - a.params.depth / 2)[0];
  if (!top) return { components, added: [], reason: 'Lägg till en plattform först.' };
  if (components.some((c) => c.type === 'bracket' && c.params.wall)) return { components, added: [], reason: 'Stället har redan väggfästen.' };
  const taken = components.filter(isPost).filter((p) => Math.abs(p.position[2] + p.params.length - top.position[2]) < 1);
  const free = (x: number): boolean => taken.every((p) => Math.abs(p.position[0] - x) > p.params.width / 2 + 17 || p.position[1] < top.position[1]);
  const w = top.params.width;
  const spot = [0.25, 0.2, 0.15, 0.1].find((f) => free(top.position[0] + w * f) && free(top.position[0] - w * f)) ?? 0.2;
  const fresh = [-1, 1].map((s) =>
    createComponent('bracket', {
      name: 'Väggfäste',
      position: [top.position[0] + s * w * spot, top.position[1] + top.params.depth / 2, top.position[2]],
      rotation: [180, 0, 270],
      params: { legA: 45, legB: 40, width: 30, wall: true },
    }) as Component,
  );
  return append(components, fresh);
}

/** A new plate above the topmost one, with posts in its corners. */
export function addLevel(components: Component[], gap = 200): Generated {
  const levels = levelsOf(components);
  const top = levels[levels.length - 1];
  if (!top) return append(components, [createComponent('platform') as Component]);
  const base = top.plates[0];
  const plate = createComponent('platform', { position: [base.position[0], base.position[1], topOf(base) + gap], rotation: base.rotation, params: base.params });
  const posts = cornerPosts(base, plate, profileBelow(components, base, plate));
  return append(components, [plate as Component, ...posts]);
}

export interface FixResult {
  project: Partial<Project>;
  select?: string[];
  reason?: string;
}

/** Carries out a suggestion from the structural check. */
export function applyFix(project: Project, fix: Fix): FixResult {
  const list = project.components;
  const from = (g: Generated): FixResult => ({ project: { components: g.components }, select: g.added, reason: g.reason });
  switch (fix.type) {
    case 'corner-posts':
      return from(addCornerPosts(list, fix.platform));
    case 'centre-post':
      return from(addCentrePost(list, fix.platform));
    case 'side-beams':
      return from(addSideBeams(list, fix.axis));
    case 'consoles':
      return from(addConsoles(list, fix.platform));
    case 'bearer':
      return from(addBearer(list, fix.platform));
    case 'wall-brackets':
      return from(addWallBrackets(list));
    case 'bring-in': {
      const next = fix.posts.reduce((l, id) => {
        const post = l.find((c) => c.id === id);
        return post && isStanding(post) ? placeColumn(l, id, insidePlates(post, l)) : l;
      }, list);
      return { project: { components: next }, select: fix.posts };
    }
    case 'move-beam':
      return { project: { components: list.map((c) => (c.id === fix.beam ? { ...c, position: [c.position[0], c.position[1], fix.z] } : c)) }, select: [fix.beam] };
    case 'straighten': {
      const s = straightenPosts(list);
      return { project: { components: s.components }, select: s.moved };
    }
    case 'thicken':
      return thicken(list, fix.platform, fix.thickness);
    case 'resize-post':
      return { project: { components: setDimension(setDimension(list, [fix.post], 'width', fix.width), [fix.post], 'depth', fix.width) }, select: [fix.post] };
    case 'material':
      return { project: { material: fix.material } };
    case 'select':
      return { project: {}, select: fix.ids };
  }
}

/** A thicker plate pushes everything above it upwards. */
function thicken(list: Component[], id: string, thickness: number): FixResult {
  const plate = list.find((c) => c.id === id);
  if (!plate || !isPlatform(plate)) return { project: {} };
  const next = withParam(plate, 'thickness', thickness) as Platform;
  const delta = next.params.thickness - plate.params.thickness;
  const top = topOf(plate);
  return {
    project: { components: list.map((c) => (c.id === id ? next : c.position[2] >= top - 1 ? { ...c, position: add(c.position, [0, 0, delta]) } : c)) },
    select: [id],
  };
}

