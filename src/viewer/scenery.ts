import {
  BufferAttribute, BufferGeometry, Color, CylinderGeometry, DirectionalLight, Group, HemisphereLight, InstancedMesh, LineBasicMaterial, LineSegments,
  Mesh, MeshStandardMaterial, Object3D, PlaneGeometry, ShadowMaterial, Shape, ShapeGeometry, Vector3, type Scene,
} from 'three';
import { poseMatrix, transformPoint } from '../core/math';
import type { Component, ComponentOf } from '../core/types';
import { potRadius } from '../library/hooks';
import { plateRects } from '../library/plateShape';

/** Floor grid with a fine and a coarse line spacing. */
export class Floor {
  readonly group = new Group();
  private readonly fine: LineSegments<BufferGeometry, LineBasicMaterial>;
  private readonly coarse: LineSegments<BufferGeometry, LineBasicMaterial>;
  private readonly shadow: Mesh;

  constructor() {
    const lines = (step: number, half: number, skip?: number): BufferGeometry => {
      const v: number[] = [];
      for (let i = -half; i <= half; i += step) {
        if (skip && i % skip === 0) continue;
        v.push(i, -half, 0, i, half, 0, -half, i, 0, half, i, 0);
      }
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(v), 3));
      return g;
    };
    this.fine = new LineSegments(lines(20, 600, 100), new LineBasicMaterial({ transparent: true }));
    this.coarse = new LineSegments(lines(100, 1000), new LineBasicMaterial({ transparent: true }));
    this.shadow = new Mesh(new PlaneGeometry(4000, 4000), new ShadowMaterial({ opacity: 0.16 }));
    this.shadow.receiveShadow = true;
    this.shadow.position.z = -0.6;
    this.fine.position.z = -0.4;
    this.coarse.position.z = -0.35;
    this.group.add(this.shadow, this.fine, this.coarse);
  }

  setTheme(dark: boolean): void {
    const c = new Color(dark ? '#9fb8b1' : '#3c6158');
    this.fine.material.color.copy(c);
    this.coarse.material.color.copy(c);
    this.fine.material.opacity = dark ? 0.07 : 0.1;
    this.coarse.material.opacity = dark ? 0.18 : 0.22;
    (this.shadow.material as ShadowMaterial).opacity = dark ? 0.4 : 0.16;
  }

  setGridVisible(v: boolean): void {
    this.fine.visible = v;
    this.coarse.visible = v;
  }

  setHeight(z: number): void {
    this.group.position.z = z;
  }
}

export function addLights(scene: Scene, shadowSize: number): DirectionalLight {
  scene.add(new HemisphereLight('#ffffff', '#b9c7c1', 1.15));
  const sun = new DirectionalLight('#fff6e8', 2.1);
  sun.position.set(-500, -700, 1100);
  sun.castShadow = true;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 1.2;
  const fill = new DirectionalLight('#dcebff', 0.55);
  fill.position.set(700, 500, 300);
  scene.add(sun, sun.target, fill);
  return sun;
}

/** Simple leaf outline with a notch at the stem. */
function leafGeometry(): ShapeGeometry {
  const s = new Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(0.42, -0.12, 0.62, 0.35, 0.34, 0.74);
  s.quadraticCurveTo(0.16, 0.95, 0, 1.08);
  s.quadraticCurveTo(-0.16, 0.95, -0.34, 0.74);
  s.bezierCurveTo(-0.62, 0.35, -0.42, -0.12, 0, 0);
  return new ShapeGeometry(s, 8);
}

/** Potted plants for judging scale. Purely decorative and never exported. */
export class Plants {
  readonly group = new Group();
  private readonly pot = new MeshStandardMaterial({ color: '#b5654a', roughness: 0.9 });
  private readonly soil = new MeshStandardMaterial({ color: '#3b2d25', roughness: 1 });
  private readonly leaf = new MeshStandardMaterial({ color: '#3f7d4d', roughness: 0.6, side: 2 });
  private readonly cord = new MeshStandardMaterial({ color: '#d8c9a3', roughness: 1 });
  private readonly leafShape = leafGeometry();

  private drawn = '';

  update(components: Component[], visible: boolean): void {
    const key = visible ? JSON.stringify(components.filter((c) => c.type === 'platform' || c.type === 'hook').map((c) => [c.position, c.rotation, c.params, c.hidden])) : '';
    if (key === this.drawn) return;
    this.drawn = key;
    this.group.traverse((o) => {
      if (o instanceof InstancedMesh) o.dispose();
      else if (o instanceof Mesh) o.geometry.dispose();
    });
    this.group.clear();
    if (!visible) return;
    const plates = components.filter((c) => c.type === 'platform' && !c.hidden);
    for (const c of components) if (c.type === 'hook' && !c.hidden && c.params.load > 0) this.group.add(this.hanging(c));
    for (const c of plates) {
      if (c.type !== 'platform' || c.params.load <= 0) continue;
      const above = plates.filter((p) => p.position[2] > c.position[2] + 20 && Math.abs(p.position[0] - c.position[0]) < 80 && Math.abs(p.position[1] - c.position[1]) < 80);
      const clear = Math.min(320, ...above.map((p) => p.position[2] - c.position[2] - c.params.thickness - 12));
      const m = poseMatrix(c.position, c.rotation);
      for (const [x0, x1, y0, y1] of plateRects(c.params)) {
        const size = Math.min(x1 - x0, y1 - y0);
        const r = Math.min(size * 0.27, clear * 0.3, 80);
        if (r < 15) continue;
        // Long stretches get more than one pot.
        const alongX = x1 - x0 > y1 - y0;
        const count = Math.max(1, Math.floor(Math.max(x1 - x0, y1 - y0) / (size * 0.95)));
        for (let i = 0; i < count; i++) {
          const t = (i + 0.5) / count;
          const x = alongX ? x0 + (x1 - x0) * t : (x0 + x1) / 2;
          const y = alongX ? (y0 + y1) / 2 : y0 + (y1 - y0) * t;
          const g = this.plant(r, clear);
          g.position.set(...transformPoint(m, [x, y, c.params.thickness + c.params.rails]));
          this.group.add(g);
        }
      }
    }
  }

  /** Pot in three cords below a hook. */
  private hanging(c: ComponentOf<'hook'>): Group {
    const g = new Group();
    const r = potRadius(c.params);
    const drop = r * 1.9;
    const plant = this.plant(r, r * 2.6);
    plant.position.z = -drop - r * 1.5;
    g.add(plant);
    for (let i = 0; i < 3; i++) {
      const a = (i * 2 * Math.PI) / 3 + 0.5;
      const from = new Vector3(0, 0, 2);
      const to = new Vector3(Math.cos(a) * r * 0.96, Math.sin(a) * r * 0.96, -drop);
      const cord = new Mesh(new CylinderGeometry(0.9, 0.9, from.distanceTo(to), 6), this.cord);
      cord.position.copy(from).add(to).multiplyScalar(0.5);
      cord.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), to.sub(from).normalize());
      g.add(cord);
    }
    g.position.set(...transformPoint(poseMatrix(c.position, c.rotation), [c.params.reach, 0, 0]));
    return g;
  }

  private plant(r: number, clear: number): Group {
    const g = new Group();
    const h = Math.min(r * 1.5, clear * 0.45);
    const pot = new Mesh(new CylinderGeometry(r, r * 0.74, h, 32), this.pot);
    pot.rotation.x = Math.PI / 2;
    pot.position.z = h / 2;
    const soil = new Mesh(new CylinderGeometry(r * 0.94, r * 0.94, 2, 32), this.soil);
    soil.rotation.x = Math.PI / 2;
    soil.position.z = h + 0.2;
    const count = 11;
    const leaves = new InstancedMesh(this.leafShape, this.leaf, count);
    const o = new Object3D();
    const room = clear - h;
    for (let i = 0; i < count; i++) {
      const a = i * 2.39996;
      const t = i / (count - 1);
      const len = Math.min(r * 1.05, room * 0.75) * (0.7 + 0.35 * (1 - t));
      o.position.set(Math.cos(a) * r * 0.2, Math.sin(a) * r * 0.2, h + t * room * 0.32);
      o.rotation.set(0, 0, 0);
      o.rotateZ(a - Math.PI / 2);
      o.rotateX(0.35 + t * 0.75);
      o.scale.set(len * 0.75, len, 1);
      o.updateMatrix();
      leaves.setMatrixAt(i, o.matrix);
    }
    g.add(pot, soil, leaves);
    g.traverse((x) => {
      x.castShadow = true;
      x.receiveShadow = true;
    });
    return g;
  }
}
