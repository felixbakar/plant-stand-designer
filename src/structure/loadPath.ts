import { invertRigid, multiply, poseMatrix, transformBox, transformPoint, type Mat4 } from '../core/math';
import type { Component } from '../core/types';
import type { Assembly, ResolvedConnection } from '../connections/types';
import { definitionOf } from '../library/definitions';
import { onPlate, plateCentre } from '../library/plateShape';
import { distribute, type Point } from './reactions';

export const GROUND = 'ground';
const G = 9.81;

export interface PlateSupport extends Point {
  by: string;
}

export interface LoadPath {
  /** Height of the floor. */
  floor: number;
  onGround: Set<string>;
  plates: Map<string, { supports: PlateSupport[]; forces: number[]; total: number }>;
  /** Vertical force carried by each bar, N. */
  bars: Map<string, number>;
  /** Transverse point loads on beams: position along the beam and force. */
  beamLoads: Map<string, { t: number; force: number }[]>;
  /** Components that nothing holds up. */
  floating: Set<string>;
}

/** An element hands its load to the elements below it. */
interface Link {
  to: string;
  at: Point;
}

const origin = (m: Mat4): Point => ({ x: m[3], y: m[7] });

/**
 * Follows the weight from the plates down to the floor. Plates are treated as
 * rigid, posts as pinned columns and beams as simply supported.
 */
export function traceLoads(components: Component[], assembly: Assembly, weight: (id: string) => number): LoadPath {
  const byId = new Map(components.map((c) => [c.id, c]));
  const matrices = new Map(components.map((c) => [c.id, poseMatrix(c.position, c.rotation)]));
  const bounds = new Map(
    components.map((c) => [c.id, transformBox(matrices.get(c.id)!, definitionOf(c.type).bounds(c.params as never))]),
  );
  const floor = Math.min(...[...bounds.values()].map((b) => b.min[2]), Infinity);
  const onGround = new Set<string>();
  for (const [id, b] of bounds) if (b.min[2] - floor < 1) onGround.add(id);

  const links = new Map<string, Link[]>(components.map((c) => [c.id, []]));
  const link = (from: string, to: string, at: Point): void => void links.get(from)?.push({ to, at });
  const lowerZ = (id: string): number => bounds.get(id)!.min[2];

  // Brackets, braces and feet carry load when they join a plate to a support.
  const flanges = new Map<string, ResolvedConnection[]>();
  const resting: { plate: string; beam: string; ends: Point[] }[] = [];
  for (const r of assembly.connections) {
    const c = r.connection;
    switch (c.kind) {
      case 'stack':
        link(c.platform, c.lower.id, origin(c.frame));
        link(c.upper.id, c.lower.id, origin(c.frame));
        break;
      case 'post-platform':
        if (c.side === 'bottom') link(c.platform, c.bar.id, origin(c.frame));
        else link(c.bar.id, c.platform, origin(c.frame));
        break;
      case 'through':
        link(c.platform, c.bar, origin(c.frame));
        break;
      case 'splice':
        link(c.upper.id, c.lower.id, origin(c.frame));
        break;
      case 'tee': {
        const beam = byId.get(c.bar.id)!;
        // An upright bar that ends on a beam's side stands on that beam.
        if (beam.type === 'beam' || lowerZ(c.bar.id) >= lowerZ(c.host)) link(c.bar.id, c.host, origin(c.frame));
        else link(c.host, c.bar.id, origin(c.frame));
        break;
      }
      case 'socket': {
        const down = lowerZ(c.bar.id) < lowerZ(c.coupling) - 1;
        if (down) link(c.coupling, c.bar.id, origin(c.frame));
        else link(c.bar.id, c.coupling, origin(c.frame));
        break;
      }
      case 'beam-platform': {
        const first = transformPoint(c.frame, [c.points[0], 0, 0]);
        const last = transformPoint(c.frame, [c.points[c.points.length - 1], 0, 0]);
        const into = c.frame[10] > 0;
        if (into) resting.push({ plate: c.platform, beam: c.beam, ends: [first, last].map((p) => ({ x: p[0], y: p[1] })) });
        if (into) break;
        for (const p of c.points.length > 1 ? [first, last] : [first]) {
          const at = { x: p[0], y: p[1] };
          link(c.beam, c.platform, at);
        }
        break;
      }
      case 'cross':
        link(c.upper, c.lower, origin(c.frame));
        break;
      case 'flange': {
        const list = flanges.get(c.owner);
        if (list) list.push(r);
        else flanges.set(c.owner, [r]);
        break;
      }
      case 'edge':
        break;
    }
  }
  for (const [owner, list] of flanges) {
    const o = byId.get(owner)!;
    const mates = list.map((r) => (r.connection.kind === 'flange' ? r.connection : null)!);
    if (o.type === 'hook') {
      link(owner, mates[0].mate, origin(mates[0].frame));
      continue;
    }
    const plate = mates.find((m) => byId.get(m.mate)?.type === 'platform' && m.frame[10] > 0.9);
    // A brace under a beam hands the beam's load to its post.
    const beam = mates.find((m) => byId.get(m.mate)?.type === 'beam' && m.frame[10] > 0.9);
    const foot = beam && mates.find((m) => m !== beam && byId.get(m.mate)?.type === 'post');
    if (beam && foot) link(beam.mate, foot.mate, origin(multiply(beam.frame, [1, 0, 0, beam.holes[0][0], 0, 1, 0, beam.holes[0][1], 0, 0, 1, 0])));
    if (!plate) continue;
    const at = origin(multiply(plate.frame, [1, 0, 0, plate.holes[0][0], 0, 1, 0, plate.holes[0][1], 0, 0, 1, 0]));
    if (o.type === 'foot') {
      link(plate.mate, owner, at);
    } else {
      const post = mates.find((m) => m !== plate && byId.get(m.mate)?.type !== 'platform');
      // A brace holds the plate at its outer end, even when the post itself does so further in.
      if (post && !links.get(plate.mate)!.some((l) => l.to === post.mate && Math.hypot(l.at.x - at.x, l.at.y - at.y) < 60)) link(plate.mate, post.mate, at);
    }
  }
  // A plate feels a beam where the beam itself is held up.
  for (const { plate, beam, ends } of resting) {
    const inv = invertRigid(matrices.get(plate)!);
    const c = byId.get(plate)!;
    const under = (p: Point): boolean => {
      const q = transformPoint(inv, [p.x, p.y, c.position[2]]);
      return c.type === 'platform' && onPlate(c.params, q[0], q[1]);
    };
    const near = (p: Point): Point => ends.reduce((a, b) => (Math.hypot(b.x - p.x, b.y - p.y) < Math.hypot(a.x - p.x, a.y - p.y) ? b : a));
    const held = links.get(beam)!.map((l) => (under(l.at) ? l.at : near(l.at)));
    for (const at of held.length >= 2 ? held : ends) link(plate, beam, at);
  }
  // Plates hung on a neighbour get help from the edge keys when they lack support.
  for (const r of assembly.connections) {
    const c = r.connection;
    if (c.kind !== 'edge') continue;
    for (const [from, to] of [[c.a, c.b], [c.b, c.a]]) {
      if (onGround.has(from) || links.get(from)!.length >= 3 || links.get(to)!.some((l) => l.to === from)) continue;
      for (const s of [-1, 1]) {
        const p = transformPoint(c.frame, [0, (s * c.length) / 3, 0]);
        link(from, to, { x: p[0], y: p[1] });
      }
    }
  }

  return solve(components, byId, matrices, links, onGround, floor, weight);
}

function solve(
  components: Component[], byId: Map<string, Component>, matrices: Map<string, Mat4>, links: Map<string, Link[]>,
  onGround: Set<string>, floor: number, weight: (id: string) => number,
): LoadPath {
  const incoming = new Map<string, number>(components.map((c) => [c.id, 0]));
  for (const [from, list] of links) {
    if (onGround.has(from)) continue;
    for (const l of list) incoming.set(l.to, (incoming.get(l.to) ?? 0) + 1);
  }
  const loads = new Map<string, { at: Point; force: number }[]>(components.map((c) => [c.id, []]));
  for (const c of components) {
    const own = loads.get(c.id)!;
    const m = matrices.get(c.id)!;
    const local = definitionOf(c.type).bounds(c.params as never);
    const [cx, cy] = c.type === 'platform' ? plateCentre(c.params) : [(local.min[0] + local.max[0]) / 2, (local.min[1] + local.max[1]) / 2];
    const mid = transformPoint(m, [cx, cy, (local.min[2] + local.max[2]) / 2]);
    own.push({ at: { x: mid[0], y: mid[1] }, force: weight(c.id) * G });
    if (c.type === 'platform') own.push({ at: { x: mid[0], y: mid[1] }, force: c.params.load * G });
    if (c.type === 'hook') own.push({ at: { x: mid[0], y: mid[1] }, force: c.params.load * G });
  }

  const plates: LoadPath['plates'] = new Map();
  const bars: LoadPath['bars'] = new Map();
  const beamLoads: LoadPath['beamLoads'] = new Map();
  const floating = new Set<string>();
  const queue = components.filter((c) => incoming.get(c.id) === 0).map((c) => c.id);
  const done = new Set<string>();

  const process = (id: string): void => {
    if (done.has(id)) return;
    done.add(id);
    const c = byId.get(id)!;
    const list = loads.get(id)!;
    const total = list.reduce((s, l) => s + l.force, 0);
    const at = {
      x: list.reduce((s, l) => s + l.at.x * l.force, 0) / (total || 1),
      y: list.reduce((s, l) => s + l.at.y * l.force, 0) / (total || 1),
    };
    const down = links.get(id)!;
    const ground = onGround.has(id);
    if (c.type === 'platform') {
      const supports = down.map((l): PlateSupport => ({ by: l.to, ...l.at }));
      const forces = ground ? supports.map(() => 0) : distribute(total, at, supports);
      plates.set(id, { supports, forces, total });
    } else {
      bars.set(id, total);
      if (c.type === 'beam') {
        const inv = invertRigid(matrices.get(id)!);
        beamLoads.set(id, list.map((l) => ({ t: transformPoint(inv, [l.at.x, l.at.y, c.position[2]])[0], force: l.force })));
      }
    }
    if (ground) return;
    if (down.length === 0) {
      floating.add(id);
      return;
    }
    const split = distribute(total, at, down.map((l) => l.at));
    down.forEach((l, i) => {
      loads.get(l.to)!.push({ at: l.at, force: split[i] });
      incoming.set(l.to, incoming.get(l.to)! - 1);
      if (incoming.get(l.to) === 0) queue.push(l.to);
    });
  };
  while (queue.length > 0) process(queue.shift()!);
  // Circular support (plates leaning on each other): evaluate from the top.
  for (const c of components.slice().sort((a, b) => b.position[2] - a.position[2])) {
    process(c.id);
    while (queue.length > 0) process(queue.shift()!);
  }
  return { floor, onGround, plates, bars, beamLoads, floating };
}

