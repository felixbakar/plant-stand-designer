import { Plane, Ray, Vector3 } from 'three';
import { add, boxCenter, compose, matrixRotation, mergeBoxes, poseMatrix, rotationX, rotationY, rotationZ, round, transformPoint, translation, type Box3, type Vec3 } from '../core/math';
import type { Component } from '../core/types';
import type { Assembly } from '../connections/types';
import { movePlateLinked, resizeBy } from '../model/operations';
import { insidePlates, isStanding } from '../model/insidePlate';
import { sameStorey } from './alignment';
import { axisVector, type Grip } from './gizmo';
import { componentBounds } from '../library/bounds';
import { grooveDepth } from '../library/groove';
import { snapMove, type Guide } from './snapping';

export interface DragSettings {
  snap: boolean;
  grid: number;
  linked: boolean;
  /** Millimetres that correspond to a comfortable snapping distance on screen. */
  reach: number;
}

export interface DragUpdate {
  components: Component[];
  guides: Guide[];
  /** Text shown next to the pointer. */
  readout: string;
}

const text = (v: number): string => round(v, 1).toString().replace('.', ',');

/** Parameter along a line that is closest to a ray. */
function along(origin: Vector3, dir: Vector3, ray: Ray): number {
  const w = origin.clone().sub(ray.origin);
  const b = dir.dot(ray.direction);
  const d = dir.dot(w);
  const e = ray.direction.dot(w);
  const den = 1 - b * b;
  return Math.abs(den) < 1e-5 ? 0 : (b * e - d) / den;
}

/** One drag of the selection, an arrow, a ring or a resize handle. */
export class Drag {
  private readonly before: Component[];
  private readonly moving: Component[];
  private readonly box: Box3;
  private readonly others: Box3[];
  /** Posts in the same storey as a moving post. */
  private readonly inLine: Box3[];
  private readonly centre: Vec3;
  private readonly plane: Plane | null = null;
  private readonly startPoint = new Vector3();
  private readonly startT: number = 0;

  constructor(
    components: Component[], selection: string[], private readonly assembly: Assembly,
    private readonly grip: Grip | { kind: 'plane'; point: Vec3 }, ray: Ray, private readonly s: DragSettings,
  ) {
    this.before = components;
    const ids = new Set(selection);
    this.moving = components.filter((c) => ids.has(c.id) && !c.locked);
    this.box = mergeBoxes(this.moving.map(componentBounds));
    this.others = components.filter((c) => !ids.has(c.id) && !c.hidden).map(componentBounds);
    const first = this.moving[0];
    // A beam that is pushed up into a plate stops at the depth of a normal groove.
    if (first?.type === 'beam' && this.moving.length === 1) {
      for (const c of components) {
        if (c.type !== 'platform' || c.hidden) continue;
        const b = componentBounds(c);
        const z = b.min[2] + grooveDepth(c.params);
        this.others.push({ min: [b.min[0], b.min[1], z], max: [b.max[0], b.max[1], z] });
      }
    }
    this.inLine = first && this.moving.every((c) => c.type === 'post') ? sameStorey(components, first).filter((p) => !ids.has(p.id)).map(componentBounds) : [];
    this.centre = boxCenter(this.box);
    const g = this.grip;
    if (g.kind === 'plane') {
      this.plane = new Plane(new Vector3(0, 0, 1), -g.point[2]);
      this.startPoint.set(...g.point);
    } else if (g.kind === 'axis') {
      this.startT = along(new Vector3(...this.centre), axisVector(g.axis), ray);
    } else if (g.kind === 'size') {
      this.startT = along(new Vector3(...g.at), new Vector3(...g.dir), ray);
    } else {
      this.plane = new Plane().setFromNormalAndCoplanarPoint(axisVector(g.axis), new Vector3(...this.centre));
      const p = ray.intersectPlane(this.plane, new Vector3());
      this.startT = p ? this.angle(g.axis, p) : 0;
    }
  }

  get usable(): boolean {
    return this.moving.length > 0;
  }

  private angle(axis: 0 | 1 | 2, p: Vector3): number {
    const d = [p.x - this.centre[0], p.y - this.centre[1], p.z - this.centre[2]];
    const [i, j] = axis === 0 ? [1, 2] : axis === 1 ? [2, 0] : [0, 1];
    return (Math.atan2(d[j], d[i]) * 180) / Math.PI;
  }

  update(ray: Ray, free: boolean): DragUpdate | null {
    const g = this.grip;
    if (g.kind === 'size') return this.resize(g, ray, free);
    if (g.kind === 'ring') return this.rotate(g.axis, ray, free);
    return this.move(g, ray, free);
  }

  private move(g: { kind: 'axis'; axis: 0 | 1 | 2 } | { kind: 'plane'; point: Vec3 }, ray: Ray, free: boolean): DragUpdate | null {
    const delta: Vec3 = [0, 0, 0];
    const axes: [boolean, boolean, boolean] = [false, false, false];
    if (g.kind === 'axis') {
      delta[g.axis] = along(new Vector3(...this.centre), axisVector(g.axis), ray) - this.startT;
      axes[g.axis] = true;
    } else {
      const p = ray.intersectPlane(this.plane!, new Vector3());
      if (!p) return null;
      delta[0] = p.x - this.startPoint.x;
      delta[1] = p.y - this.startPoint.y;
      axes[0] = axes[1] = true;
      // Near the horizon a small finger movement would fling the part away.
      if (Math.hypot(delta[0], delta[1]) > 4000) return null;
    }
    const snapping = this.s.snap && !free;
    const r = snapMove(this.box, delta, this.others, { axes, far: this.moving.length === 1 ? this.inLine : [], reach: this.s.reach, grid: snapping ? this.s.grid : 0, parts: snapping });
    const d = r.delta.map((v) => round(v, 3)) as Vec3;
    const single = this.moving[0];
    let components: Component[];
    if (g.kind === 'axis' && g.axis === 2 && this.s.linked && this.moving.length === 1 && single.type === 'platform') {
      components = movePlateLinked(this.before, this.assembly, single.id, d[2]);
    } else {
      // A post stops at the edge of the plate, whatever it was snapped to.
      if (snapping && this.moving.length === 1 && isStanding(single)) {
        const to = insidePlates({ ...single, position: add(single.position, d) }, this.before);
        for (const i of [0, 1] as const) if (axes[i]) d[i] = round(to[i] - single.position[i], 3);
      }
      const ids = new Set(this.moving.map((c) => c.id));
      components = this.before.map((c) => (ids.has(c.id) ? { ...c, position: add(c.position, d) } : c));
    }
    const c = components.find((x) => x.id === single.id)!;
    const readout = g.kind === 'axis' ? `${'XYZ'[g.axis]} ${text(c.position[g.axis])}` : `X ${text(c.position[0])}  Y ${text(c.position[1])}`;
    return { components, guides: r.guides, readout };
  }

  private rotate(axis: 0 | 1 | 2, ray: Ray, free: boolean): DragUpdate | null {
    const p = ray.intersectPlane(this.plane!, new Vector3());
    if (!p) return null;
    let deg = this.angle(axis, p) - this.startT;
    deg = ((((deg + 180) % 360) + 360) % 360) - 180;
    if (!free) deg = Math.round(deg / 15) * 15;
    deg = round(deg, 1);
    const turn = compose(translation(...this.centre), [rotationX, rotationY, rotationZ][axis](deg), translation(-this.centre[0], -this.centre[1], -this.centre[2]));
    const ids = new Set(this.moving.map((c) => c.id));
    const components = this.before.map((c): Component => {
      if (!ids.has(c.id) || deg === 0) return c;
      const position = transformPoint(turn, c.position).map((v) => round(v, 3)) as Vec3;
      const rotation = matrixRotation(compose(turn, poseMatrix([0, 0, 0], c.rotation)));
      return { ...c, position, rotation };
    });
    return { components, guides: [], readout: `${text(deg)}°` };
  }

  private resize(g: Extract<Grip, { kind: 'size' }>, ray: Ray, free: boolean): DragUpdate | null {
    const c = this.moving[0];
    let delta = along(new Vector3(...g.at), new Vector3(...g.dir), ray) - this.startT;
    const guides: Guide[] = [];
    let grid = free || !this.s.snap ? 0.1 : Math.min(this.s.grid || 1, 5);
    const axis = ([0, 1, 2] as const).find((i) => Math.abs(g.dir[i]) > 0.999);
    if (this.s.snap && !free && axis !== undefined) {
      // Pull the face to nearby faces first, then to the grid.
      const face = g.at[axis] + delta * g.dir[axis];
      let best = this.s.reach;
      for (const t of this.others) {
        for (const at of [t.min[axis], t.max[axis]]) {
          const d = Math.abs(at - face);
          const near = [0, 1, 2].every((i) => i === axis || (this.box.min[i] <= t.max[i] + 40 && this.box.max[i] >= t.min[i] - 40));
          if (d < best && near) {
            best = d;
            delta = (at - g.at[axis]) / g.dir[axis];
            grid = 0;
            guides.splice(0, guides.length, { axis, at, target: t });
          }
        }
      }
    }
    const next = resizeBy(c, g.handle, delta, grid);
    const value = (next.params as unknown as Record<string, number>)[g.handle.param];
    return { components: this.before.map((x) => (x.id === c.id ? next : x)), guides, readout: `${text(value)} mm` };
  }
}
