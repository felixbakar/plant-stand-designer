import { BoxGeometry, EdgesGeometry, Group, LineSegments, Mesh, type MeshStandardMaterial, type Raycaster } from 'three';
import { boxCenter, boxSize, mergeBoxes, poseMatrix, type Box3, type Vec3 } from '../core/math';
import type { Component, Project } from '../core/types';
import type { ConnectorPart } from '../connections/types';
import { componentBounds } from '../library/bounds';
import { definitionOf } from '../library/definitions';
import type { BuiltPart } from '../geometry/build';
import type { MaterialSet } from './materials';
import { partGeometry, releaseGeometry, toMatrix4 } from './toThree';

interface View {
  group: Group;
  meshes: Mesh[];
  edges: LineSegments[];
  parts: BuiltPart[] | null;
  material: MeshStandardMaterial;
}


/** Scene objects for all components and connectors, kept in step with the project. */
export class ModelView {
  readonly group = new Group();
  private readonly components = new Map<string, View>();
  private readonly connectors = new Map<string, View>();
  /** How many views draw each part. Equal parts share their buffers. */
  private readonly uses = new Map<BuiltPart, number>();
  private bounds: Box3 = { min: [0, 0, 0], max: [0, 0, 0] };

  constructor(private readonly materials: MaterialSet) {}

  sync(project: Project, connectors: ConnectorPart[], parts: Map<string, BuiltPart[]>, explode: number, only: Set<string> | null = null): void {
    this.bounds = this.measure(project.components);
    const seen = new Set<string>();
    for (const c of project.components) {
      seen.add(c.id);
      const v = this.view(this.components, c.id);
      v.group.visible = only ? only.has(c.id) : !c.hidden;
      this.place(v, poseMatrix(c.position, c.rotation), boxCenter(componentBounds(c)), explode);
      const list = parts.get(c.id) ?? null;
      if (list !== v.parts || v.meshes.length === 0) this.fill(v, list, c);
      v.material = this.materials.for(c);
    }
    this.prune(this.components, seen);

    const live = new Set<string>();
    const hidden = new Set(project.components.filter((c) => c.hidden).map((c) => c.id));
    for (const k of connectors) {
      live.add(k.id);
      const v = this.view(this.connectors, k.id);
      this.place(v, k.pose, [k.pose[3], k.pose[7], k.pose[11]], explode);
      const list = parts.get(k.id) ?? null;
      if (list && list !== v.parts) this.fill(v, list, null);
      // A tenon disappears together with the parts it joins.
      v.group.visible = only ? only.has(k.id) : hidden.size === 0 || !k.id.split(/[:.#]/).some((s) => hidden.has(s));
    }
    this.prune(this.connectors, live);
  }

  private view(map: Map<string, View>, id: string): View {
    let v = map.get(id);
    if (!v) {
      v = { group: new Group(), meshes: [], edges: [], parts: null, material: this.materials.accent };
      v.group.matrixAutoUpdate = false;
      this.group.add(v.group);
      map.set(id, v);
    }
    return v;
  }

  private place(v: View, pose: Parameters<typeof toMatrix4>[0], centre: Vec3, explode: number): void {
    toMatrix4(pose, v.group.matrix);
    if (explode > 0) {
      const d = this.shift(centre, explode);
      for (let i = 0; i < 3; i++) v.group.matrix.elements[12 + i] += d[i];
    }
    v.group.matrixWorldNeedsUpdate = true;
  }

  /** How far a part at this position moves in the exploded view. */
  private shift(centre: Vec3, explode: number): Vec3 {
    const c = boxCenter(this.bounds);
    return [(centre[0] - c[0]) * explode * 0.55, (centre[1] - c[1]) * explode * 0.55, (centre[2] - this.bounds.min[2]) * explode * 0.85];
  }

  /** Bounds as drawn, including the exploded view. */
  drawnExtent(components: Component[], explode: number): Box3 {
    const list = components.filter((c) => !c.hidden).map(componentBounds);
    if (explode === 0 || list.length === 0) return this.bounds;
    return mergeBoxes(list.map((b): Box3 => {
      const d = this.shift(boxCenter(b), explode);
      return { min: [b.min[0] + d[0], b.min[1] + d[1], b.min[2] + d[2]], max: [b.max[0] + d[0], b.max[1] + d[1], b.max[2] + d[2]] };
    }));
  }

  private fill(v: View, parts: BuiltPart[] | null, c: Component | null): void {
    // Taken before the old ones are released, so that shared buffers survive.
    for (const p of parts ?? []) this.uses.set(p, (this.uses.get(p) ?? 0) + 1);
    this.release(v);
    v.group.clear();
    v.meshes = [];
    v.edges = [];
    v.parts = parts;
    const material = this.materials.for(c);
    const put = (mesh: Mesh, edges: LineSegments): void => {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      if (c) mesh.userData.id = c.id;
      v.meshes.push(mesh);
      v.edges.push(edges);
      v.group.add(mesh, edges);
    };
    if (parts) {
      for (const p of parts) {
        const g = partGeometry(p);
        put(new Mesh(g.surface, material), new LineSegments(g.edges, this.materials.edge));
      }
    } else if (c) {
      // Placeholder block until the worker has finished the real shape.
      const b = definitionOf(c.type).bounds(c.params as never);
      const s = boxSize(b);
      const box = new BoxGeometry(s[0], s[1], s[2]).translate(...boxCenter(b));
      put(new Mesh(box, material), new LineSegments(new EdgesGeometry(box), this.materials.edge));
    }
  }

  /**
   * Graphics memory is not garbage collected in time: moving a post rebuilds
   * the plate under it at every step, which used to fill up a phone.
   */
  private release(v: View): void {
    if (!v.parts) {
      for (const o of [...v.meshes, ...v.edges]) o.geometry.dispose();
      return;
    }
    for (const p of v.parts) {
      const left = (this.uses.get(p) ?? 1) - 1;
      if (left > 0) this.uses.set(p, left);
      else {
        this.uses.delete(p);
        releaseGeometry(p);
      }
    }
  }

  private prune(map: Map<string, View>, keep: Set<string>): void {
    for (const [id, v] of map) {
      if (keep.has(id)) continue;
      this.release(v);
      this.group.remove(v.group);
      map.delete(id);
    }
  }

  highlight(selection: string[], hover: string | null, bad: Set<string>): void {
    const chosen = new Set(selection);
    for (const [id, v] of this.components) {
      const m = chosen.has(id) ? this.materials.edgeSelected : bad.has(id) ? this.materials.edgeBad : id === hover ? this.materials.edgeHover : this.materials.edge;
      const surface = chosen.has(id) ? this.materials.tinted(v.material) : v.material;
      for (const mesh of v.meshes) mesh.material = surface;
      for (const e of v.edges) {
        e.material = m;
        e.renderOrder = m === this.materials.edge ? 0 : 2;
      }
    }
  }

  measure(components: Component[]): Box3 {
    const list = components.filter((c) => !c.hidden);
    return list.length > 0 ? mergeBoxes(list.map(componentBounds)) : { min: [-150, -150, 0], max: [150, 150, 300] };
  }

  get extent(): Box3 {
    return this.bounds;
  }

  pick(ray: Raycaster): { id: string; point: Vec3 } | null {
    const targets = [...this.components.values()].filter((v) => v.group.visible).flatMap((v) => v.meshes);
    const hit = ray.intersectObjects(targets, false)[0];
    return hit ? { id: hit.object.userData.id as string, point: [hit.point.x, hit.point.y, hit.point.z] } : null;
  }
}
