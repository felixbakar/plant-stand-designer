import { boxesOverlap, invertRigid, poseMatrix, round, transformPoint, type Vec3 } from '../core/math';
import type { Component, ComponentOf } from '../core/types';
import { engagement } from '../connections/builder';
import { componentBounds } from '../library/bounds';
import { DEFINITIONS } from '../library/definitions';
import { grooveDepth } from '../library/groove';
import { onPlate } from '../library/plateShape';
import { createComponent, nextName } from './factory';
import { beamBetween } from './generators';
import { isStanding } from './insidePlate';
import { plateBelow, type Generated } from './operations';

type Post = ComponentOf<'post'>;
type Beam = ComponentOf<'beam'>;
type Platform = ComponentOf<'platform'>;

/** Beams with their top further below the plate than this are left alone. */
const REACH = 70;

/** Two neighbouring posts that a cross beam can sit between. */
interface Row {
  a: Post;
  b: Post;
  u: number;
  v: number;
}

interface Line {
  from: Row;
  to: Row;
  axis: 0 | 1;
}

/** Longest straight line under the plate that runs between two rows of posts. */
function findLine(plate: Platform, posts: Post[]): Line | null {
  const inv = invertRigid(poseMatrix(plate.position, plate.rotation));
  const local = posts.map((p) => ({ p, at: transformPoint(inv, p.position) }));
  let best: { line: Line; score: number } | null = null;
  for (const axis of [0, 1] as const) {
    const across = 1 - axis;
    const rows: Row[] = [];
    for (const x of local) {
      const next = local.filter((y) => Math.abs(y.at[axis] - x.at[axis]) < 1 && y.at[across] > x.at[across] + 60).sort((y, z) => y.at[across] - z.at[across])[0];
      if (next && next.at[across] - x.at[across] < 420) rows.push({ a: x.p, b: next.p, u: x.at[axis], v: (x.at[across] + next.at[across]) / 2 });
    }
    for (const from of rows) {
      for (const to of rows) {
        const length = to.u - from.u;
        if (length < 200 || Math.abs(to.v - from.v) > 1) continue;
        const steps = Math.ceil(length / 20);
        const held = Array.from({ length: steps + 1 }, (_, i) => from.u + (length * i) / steps).every((u) => onPlate(plate.params, axis === 0 ? u : from.v, axis === 0 ? from.v : u, 14));
        const score = length - Math.abs(from.v) * 0.1;
        if (held && (!best || score > best.score)) best = { line: { from, to, axis }, score };
      }
    }
  }
  return best?.line ?? null;
}

/**
 * Adds a bearer: a beam along the plate that lies in a groove in its underside
 * and rests on a cross beam at each end. It carries the plate across the glued
 * seams, where a plate that is printed in pieces is weakest.
 */
export function addBearer(components: Component[], plateId: string): Generated {
  const none = (reason: string): Generated => ({ components, added: [], reason });
  const plate = components.find((c) => c.id === plateId);
  if (plate?.type !== 'platform') return none('Markera en plattform först.');
  if (!plateBelow(components, plate)) return none('Plattan står på golvet och behöver ingen bärregel.');
  const under = components.filter(isStanding).filter((p) => Math.abs(p.position[2] + p.params.length - plate.position[2]) < 1);
  const line = findLine(plate, under);
  if (!line) return none('Bärregeln behöver två stolpar i varje ände av plattan att vila mellan.');

  // The cross beams have to stay clear of the tenons in the tops of the posts.
  const z = plate.position[2];
  const clear = Math.max(...[line.from, line.to].flatMap((r) => [r.a, r.b]).map((p) => engagement(Math.min(p.params.width, p.params.depth), p.params.length))) + 7;
  const between = (r: Row): Beam | undefined =>
    components.filter((c): c is Beam => c.type === 'beam')
      .filter((c) => Math.hypot(c.position[0] - (r.a.position[0] + r.b.position[0]) / 2, c.position[1] - (r.a.position[1] + r.b.position[1]) / 2) < 3)
      .filter((c) => c.position[2] + c.params.height > z - REACH && c.position[2] < z - 10)
      .sort((c, d) => d.position[2] - c.position[2])[0];
  const found = [between(line.from), between(line.to)];
  const depth = grooveDepth(plate.params);
  // Tall enough to do some good over the length: height is what makes it stiff.
  const tall = Math.min(60, Math.max(40, Math.round((line.to.u - line.from.u) / 12)));
  const top = Math.min(z - clear, z + depth - tall, ...found.map((c) => (c ? c.position[2] + c.params.height : Infinity)));

  let list = components;
  const fresh: Component[] = [];
  const crossing: Beam[] = [];
  for (const [i, r] of [line.from, line.to].entries()) {
    const old = found[i];
    if (old) {
      const moved: Beam = { ...old, position: [old.position[0], old.position[1], round(top - old.params.height, 3)] };
      list = list.map((c) => (c.id === old.id ? moved : c));
      crossing.push(moved);
      continue;
    }
    const beam = beamBetween(r.a, r.b, top - DEFINITIONS.beam.defaults.height);
    if (!beam) return none('Stolparna står inte mitt för varandra. Räta upp dem först.');
    const named = { ...beam, name: nextName('Regel', [...list, ...fresh]) } as Beam;
    fresh.push(named);
    crossing.push(named);
  }

  const width = DEFINITIONS.beam.defaults.width;
  const [p, q] = crossing.map((c) => c.position);
  const alongX = Math.abs(q[0] - p[0]) > Math.abs(q[1] - p[1]);
  const size = line.axis === 0 ? plate.params.width : plate.params.depth;
  const bearer = createComponent('beam', {
    name: nextName('Bärregel', list),
    position: [round((p[0] + q[0]) / 2, 4), round((p[1] + q[1]) / 2, 4), top],
    rotation: [0, 0, alongX ? 0 : 90],
    params: { width, height: round(z - top + depth, 1), length: round(Math.min(size - 12, Math.hypot(q[0] - p[0], q[1] - p[1]) + crossing[0].params.width), 1) },
  });
  const box = componentBounds(bearer as Component);
  const hit = list.filter((c) => c.id !== plate.id && !crossing.some((x) => x.id === c.id) && boxesOverlap(box, componentBounds(c), 0.5));
  if (hit.some((c) => c.type === 'beam' && Math.abs(c.position[2] + c.params.height - z) < 20 && Math.abs((c.rotation[2] - bearer.rotation[2]) % 180) < 1)) return none('Plattan har redan en bärregel.');
  // Posts in the middle are shortened, so that the bearer rests on them too.
  const middle = hit.filter((c): c is Post => under.some((x) => x.id === c.id));
  const other = hit.find((c) => !middle.some((m) => m.id === c.id));
  if (other) return none(`${other.name} är i vägen för bärregeln. Flytta den först.`);
  if (middle.some((c) => top - c.position[2] < 60)) return none('Det är för lågt under plattan för en bärregel.');
  list = list.map((c): Component => (c.type === 'post' && middle.some((m) => m.id === c.id) ? { ...c, params: { ...c.params, length: round(top - c.position[2], 3) } } : c));
  const position: Vec3 = bearer.position;
  return {
    components: [...list, ...fresh, { ...bearer, position } as Component],
    added: [bearer.id],
    note: `Bärregeln ligger i ett spår i ${plate.name}${fresh.length > 0 ? ` och vilar på ${fresh.length === 1 ? 'en ny kort regel' : 'två nya korta reglar'}` : ''}`,
  };
}
