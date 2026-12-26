import { BufferAttribute, BufferGeometry, LineBasicMaterial, LineSegments } from 'three';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { add, boxCenter, mergeBoxes, poseMatrix, round, scale, transformBox, transformPoint, type Box3, type Mat4, type Vec3 } from '../core/math';
import type { Component, ComponentOf } from '../core/types';
import { definitionOf } from '../library/definitions';
import { cornerSigns, lipWidth, notchRect } from '../library/plateShape';
import { levelsOf } from '../model/operations';
import { alignmentGuides } from './alignment';
import type { LabelSpec } from './labels';

export interface Measured {
  a: Vec3;
  b: Vec3 | null;
}

export interface DimensionEdits {
  move: (id: string, position: Vec3) => void;
  setParam: (id: string, key: string, value: number) => void;
  setGap: (index: number, value: number) => void;
}

const text = (v: number): string => round(v, 1).toString().replace('.', ',');

/** Dimension lines with extension lines and labels, in drawing style. */
export class Dimensions {
  readonly lines: LineSegments<BufferGeometry, LineBasicMaterial>;
  /** Alignment lines: faint cross, in line, slightly off. */
  readonly guides = [
    { color: '#5b7cfa', width: 1.5, opacity: 0.75 },
    { color: '#16a34a', width: 4, opacity: 1 },
    { color: '#f59e0b', width: 4, opacity: 1 },
  ].map(({ color, width, opacity }) => {
    // Wide lines: hairlines disappear on a light plate on a phone screen.
    const l = new LineSegments2(new LineSegmentsGeometry(), new LineMaterial({ color, linewidth: width, depthTest: false, transparent: true, opacity }));
    l.renderOrder = 7;
    l.frustumCulled = false;
    l.visible = false;
    return l;
  });
  private points: number[] = [];
  private labels: LabelSpec[] = [];
  /** Distance from a part to its dimension lines, mm. */
  private offset = 26;

  constructor() {
    this.lines = new LineSegments(new BufferGeometry(), new LineBasicMaterial({ color: '#2146c7', depthTest: false, transparent: true, opacity: 0.9 }));
    this.lines.renderOrder = 8;
    this.lines.frustumCulled = false;
  }

  build(components: Component[], selection: Component[], measuring: boolean, measured: Measured | null, edits: DimensionEdits, offset = 26): LabelSpec[] {
    this.offset = offset;
    this.points = [];
    this.labels = [];
    const visible = components.filter((c) => !c.hidden);
    if (measuring && visible.length > 0) {
      this.overall(visible);
      this.gaps(visible, edits);
    }
    if (selection.length === 1 && !measuring) this.component(selection[0], edits);
    const lines = selection.length === 1 && !measuring ? alignmentGuides(selection[0], components, edits.move) : null;
    if (lines) this.labels.push(...lines.labels);
    [lines?.cross, lines?.good, lines?.off].forEach((points, i) => {
      const l = this.guides[i];
      l.visible = !!points && points.length > 0;
      if (!points || points.length === 0) return;
      l.geometry.dispose();
      l.geometry = new LineSegmentsGeometry().setPositions(points);
    });
    if (measured) this.measurement(measured);
    this.lines.geometry.dispose();
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.points), 3));
    this.lines.geometry = g;
    return this.labels;
  }

  private segment(a: Vec3, b: Vec3): void {
    this.points.push(...a, ...b);
  }

  /** Line parallel to a-b at an offset, with extension lines and end ticks. */
  private dimension(a: Vec3, b: Vec3, off: Vec3, label: Omit<LabelSpec, 'at'>): void {
    const p = add(a, off);
    const q = add(b, off);
    this.segment(p, q);
    this.segment(add(a, scale(off, 0.18)), add(a, scale(off, 1.18)));
    this.segment(add(b, scale(off, 0.18)), add(b, scale(off, 1.18)));
    const len = Math.hypot(off[0], off[1], off[2]) || 1;
    const u = scale(off, 1 / len);
    const d: Vec3 = [(q[0] - p[0]), (q[1] - p[1]), (q[2] - p[2])];
    const dl = Math.hypot(d[0], d[1], d[2]) || 1;
    for (const e of [p, q]) {
      const t: Vec3 = [((u[0] + d[0] / dl) * 3), ((u[1] + d[1] / dl) * 3), ((u[2] + d[2] / dl) * 3)];
      this.segment(add(e, t), add(e, scale(t, -1)));
    }
    this.labels.push({ ...label, at: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2] });
  }

  private boxDimensions(b: Box3, m: Mat4, off: number, id: string, extra: (axis: 0 | 1 | 2) => Partial<LabelSpec>): void {
    const w = (p: Vec3): Vec3 => transformPoint(m, p);
    const dir = (d: Vec3): Vec3 => {
      const o = w([0, 0, 0]);
      const e = w(d);
      return [e[0] - o[0], e[1] - o[1], e[2] - o[2]];
    };
    const { min, max } = b;
    const label = (axis: 0 | 1 | 2): Omit<LabelSpec, 'at'> => ({ id: `${id}:${axis}`, text: text(max[axis] - min[axis]), ...extra(axis) });
    this.dimension(w([min[0], min[1], min[2]]), w([max[0], min[1], min[2]]), dir([0, -off, 0]), label(0));
    this.dimension(w([max[0], min[1], min[2]]), w([max[0], max[1], min[2]]), dir([off, 0, 0]), label(1));
    this.dimension(w([max[0], min[1], min[2]]), w([max[0], min[1], max[2]]), dir([off * 0.75, -off * 0.75, 0]), label(2));
  }

  private component(c: Component, edits: DimensionEdits): void {
    if (c.type === 'platform' && !c.locked) this.arms(c, edits);
    const def = definitionOf(c.type);
    const b = def.bounds(c.params as never);
    const handles = def.handles(c.params as never);
    const params = c.params as unknown as Record<string, number>;
    this.boxDimensions(b, poseMatrix(c.position, c.rotation), this.offset, `c:${c.id}`, (axis) => {
      const h = handles.find((x) => Math.abs(x.dir[axis]) > 0.9);
      const field = h && def.fields.find((f) => f.key === h.param);
      if (!h || !field || c.locked) return { tone: 'muted' };
      if (c.type === 'platform' && axis === 2 && c.params.lip > 0) {
        const { thickness, lip } = c.params;
        return { text: text(thickness + lip), edit: { value: thickness + lip, label: 'Höjd med kant', commit: (v) => edits.setParam(c.id, 'lip', v - thickness) } };
      }
      const value = params[h.param];
      return { text: text(value), edit: { value, label: field.label, commit: (v) => edits.setParam(c.id, h.param, v) } };
    });
  }

  /** Clear width of both arms of an L-shape, between the rims when it has one. */
  private arms(c: ComponentOf<'platform'>, edits: DimensionEdits): void {
    const p = c.params;
    const notch = notchRect(p);
    if (!notch) return;
    const m = poseMatrix(c.position, c.rotation);
    const [sx, sy] = cornerSigns(p.notchCorner);
    const rim = lipWidth(p);
    const z = p.thickness + p.lip;
    const at = (x: number, y: number): Vec3 => transformPoint(m, [x, y, z]);
    const edit = (key: 'sideArm' | 'backArm'): Omit<LabelSpec, 'at'> => {
      const value = p[key] - 2 * rim;
      return { id: `arm:${c.id}:${key}`, text: text(value), edit: { value, label: rim > 0 ? 'Innermått mellan kanterna' : 'Armbredd', commit: (v) => edits.setParam(c.id, key, v + 2 * rim) } };
    };
    // Drawn across each arm, close to its free end.
    const y = (sy * p.depth) / 2 - sy * (rim + 30);
    const x0 = sx > 0 ? -p.width / 2 + rim : notch[1] + rim;
    const x1 = sx > 0 ? notch[0] - rim : p.width / 2 - rim;
    this.dimension(at(x0, y), at(x1, y), [0, 0, 10], edit('sideArm'));
    const x = (sx * p.width) / 2 - sx * (rim + 30);
    const y0 = sy > 0 ? -p.depth / 2 + rim : notch[3] + rim;
    const y1 = sy > 0 ? notch[2] - rim : p.depth / 2 - rim;
    this.dimension(at(x, y0), at(x, y1), [0, 0, 10], edit('backArm'));
  }

  private overall(components: Component[]): void {
    const b = mergeBoxes(components.map((c) => transformBox(poseMatrix(c.position, c.rotation), definitionOf(c.type).bounds(c.params as never))));
    this.boxDimensions(b, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], 48, 'all', () => ({ tone: 'dimension' }));
  }

  private gaps(components: Component[], edits: DimensionEdits): void {
    const levels = levelsOf(components);
    levels.forEach((l, i) => {
      const next = levels[i + 1];
      if (l.gap === null || !next) return;
      const p = l.plates[0];
      if (p.type !== 'platform') return;
      const x = p.position[0] - p.params.width / 2;
      const y = p.position[1] - p.params.depth / 2;
      const z = next.z - l.gap;
      const value = l.gap;
      this.dimension([x, y, z], [x, y, next.z], [-20, -20, 0], {
        id: `gap:${i}`,
        text: text(value),
        edit: { value, label: `Fri höjd mellan nivå ${i + 1} och ${i + 2}`, commit: (v) => edits.setGap(i, v) },
      });
    });
  }

  private measurement(m: Measured): void {
    const s = 5;
    for (const p of [m.a, m.b]) {
      if (!p) continue;
      this.segment(add(p, [-s, 0, 0]), add(p, [s, 0, 0]));
      this.segment(add(p, [0, -s, 0]), add(p, [0, s, 0]));
      this.segment(add(p, [0, 0, -s]), add(p, [0, 0, s]));
    }
    if (!m.b) return;
    this.segment(m.a, m.b);
    const d = [0, 1, 2].map((i) => Math.abs(m.b![i] - m.a[i]));
    const direct = Math.hypot(d[0], d[1], d[2]);
    const parts = d.filter((v) => v > 0.05).length > 1 ? `  (X ${text(d[0])}  Y ${text(d[1])}  Z ${text(d[2])})` : '';
    this.labels.push({ id: 'measure', at: boxCenter({ min: m.a, max: m.b }), text: `${text(direct)} mm${parts}`, tone: 'measure' });
  }
}
