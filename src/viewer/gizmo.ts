import {
  BoxGeometry, ConeGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial, TorusGeometry, Vector3, type Object3D, type Raycaster,
} from 'three';
import { poseMatrix, transformDir, transformPoint, type Vec3 } from '../core/math';
import type { Component } from '../core/types';
import { definitionOf } from '../library/definitions';
import type { ResizeHandle } from '../library/types';
import type { Gizmo as Mode } from '../state/ui';

export type Grip =
  | { kind: 'axis'; axis: 0 | 1 | 2 }
  | { kind: 'ring'; axis: 0 | 1 | 2 }
  | { kind: 'size'; handle: ResizeHandle; dir: Vec3; at: Vec3 };

const COLORS = ['#c8452e', '#3b8f3e', '#2c63d6'];
const AXES = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)];
const UP = new Vector3(0, 1, 0);

const material = (color: string): MeshBasicMaterial => new MeshBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.95 });
const HIT = new MeshBasicMaterial({ visible: false });

/** Move arrows, rotation rings and resize handles. Drawn on top at constant size. */
export class GizmoView {
  readonly group = new Group();
  private readonly hits: Object3D[] = [];
  private readonly scaled: Object3D[] = [];
  private readonly normal = COLORS.map(material);
  private readonly active = material('#f0a020');
  private hovered: Object3D | null = null;

  constructor() {
    this.group.renderOrder = 10;
  }

  clear(): void {
    this.group.traverse((o) => {
      if (o instanceof Mesh) o.geometry.dispose();
    });
    this.group.clear();
    this.hits.length = 0;
    this.scaled.length = 0;
    this.hovered = null;
  }

  /** Rebuilds the gizmo for the current selection. */
  show(mode: Mode, centre: Vec3, selection: Component[], coarse: boolean): void {
    this.clear();
    if (selection.length === 0 || selection.every((c) => c.locked)) return;
    const fat = coarse ? 2 : 1;
    if (mode === 'move') this.arrows(centre, fat);
    else if (mode === 'rotate') this.rings(centre, fat, selection.length === 1);
    else if (selection.length === 1) this.handles(selection[0], fat);
    this.group.traverse((o) => (o.renderOrder = 10));
  }

  private grip(root: Object3D, hit: Mesh, grip: Grip): void {
    hit.userData.grip = grip;
    root.add(hit);
    this.hits.push(hit);
  }

  private arrows(centre: Vec3, fat: number): void {
    const root = new Group();
    root.position.set(...centre);
    AXES.forEach((dir, i) => {
      const g = new Group();
      g.quaternion.setFromUnitVectors(UP, dir);
      const shaft = new Mesh(new CylinderGeometry(0.012, 0.012, 0.72, 8), this.normal[i]);
      shaft.position.y = 0.5;
      const head = new Mesh(new ConeGeometry(0.055, 0.2, 20), this.normal[i]);
      head.position.y = 0.95;
      g.add(shaft, head);
      const hit = new Mesh(new CylinderGeometry(0.075 * fat, 0.075 * fat, 0.95, 8), HIT);
      hit.position.y = 0.66;
      this.grip(g, hit, { kind: 'axis', axis: i as 0 | 1 | 2 });
      root.add(g);
    });
    this.group.add(root);
    this.scaled.push(root);
  }

  private rings(centre: Vec3, fat: number, all: boolean): void {
    const root = new Group();
    root.position.set(...centre);
    AXES.forEach((dir, i) => {
      if (!all && i !== 2) return;
      const g = new Group();
      g.quaternion.setFromUnitVectors(AXES[2], dir);
      g.add(new Mesh(new TorusGeometry(0.85, 0.013, 8, 72), this.normal[i]));
      this.grip(g, new Mesh(new TorusGeometry(0.85, 0.06 * fat, 6, 40), HIT), { kind: 'ring', axis: i as 0 | 1 | 2 });
      root.add(g);
    });
    this.group.add(root);
    this.scaled.push(root);
  }

  private handles(c: Component, fat: number): void {
    const m = poseMatrix(c.position, c.rotation);
    for (const handle of definitionOf(c.type).handles(c.params as never)) {
      const dir = transformDir(m, handle.dir);
      const at = transformPoint(m, handle.at);
      const axis = Math.abs(dir[2]) > 0.7 ? 2 : Math.abs(dir[1]) > 0.7 ? 1 : 0;
      const g = new Group();
      g.position.set(...at);
      g.quaternion.setFromUnitVectors(UP, new Vector3(...dir));
      const stem = new Mesh(new CylinderGeometry(0.01, 0.01, 0.16, 6), this.normal[axis]);
      stem.position.y = 0.08;
      const knob = new Mesh(new BoxGeometry(0.1, 0.1, 0.1), this.normal[axis]);
      knob.position.y = 0.2;
      g.add(stem, knob);
      const hit = new Mesh(new BoxGeometry(0.16 * fat, 0.3 * fat, 0.16 * fat), HIT);
      hit.position.y = 0.16;
      this.grip(g, hit, { kind: 'size', handle, dir, at });
      this.group.add(g);
      this.scaled.push(g);
    }
  }

  /** Keeps the gizmo the same size on screen. */
  rescale(camera: Vector3, tanHalfFov: number, pixels: number, height: number): void {
    for (const o of this.scaled) {
      const d = camera.distanceTo(o.position);
      o.scale.setScalar((2 * d * tanHalfFov * pixels) / height);
    }
    this.group.updateMatrixWorld(true);
  }

  pick(ray: Raycaster): Grip | null {
    if (this.hits.length === 0) return null;
    const hit = ray.intersectObjects(this.hits, false)[0];
    this.highlight(hit?.object ?? null);
    return (hit?.object.userData.grip as Grip | undefined) ?? null;
  }

  private highlight(hit: Object3D | null): void {
    if (hit === this.hovered) return;
    const paint = (h: Object3D | null, on: boolean): void => {
      const grip = h?.userData.grip as Grip | undefined;
      h?.parent?.children.forEach((x) => {
        if (x === h || !(x instanceof Mesh)) return;
        const axis = grip && grip.kind !== 'size' ? grip.axis : this.normal.indexOf((x.userData.base ?? x.material) as MeshBasicMaterial);
        x.userData.base ??= x.material;
        x.material = on ? this.active : this.normal[Math.max(0, axis)];
      });
    };
    paint(this.hovered, false);
    paint(hit, true);
    this.hovered = hit;
  }

  get highlighted(): boolean {
    return this.hovered !== null;
  }
}

export const axisVector = (axis: 0 | 1 | 2): Vector3 => AXES[axis].clone();
