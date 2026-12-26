import { LineBasicMaterial, LineSegments, BufferGeometry, BufferAttribute, Raycaster, Vector2, type Vector3 } from 'three';
import { boxCenter, mergeBoxes, poseMatrix, transformPoint, type Box3, type Vec3 } from '../core/math';
import type { Component } from '../core/types';
import { definitionOf } from '../library/definitions';
import { setLevelGap } from '../model/operations';
import { currentGuide, partNumbers } from '../state/guide';
import { useDerived } from '../state/derived';
import { selectedComponents, useProject } from '../state/project';
import { useUi } from '../state/ui';
import { Dimensions, type Measured } from './dimensions';
import { Drag } from './drag';
import { GizmoView, type Grip } from './gizmo';
import { Labels, type LabelSpec } from './labels';
import { MaterialSet } from './materials';
import { componentBounds } from '../library/bounds';
import { ModelView } from './model';
import { Floor, Plants } from './scenery';
import type { Guide } from './snapping';
import { Stage } from './stage';
import { ViewCube } from './viewCube';

export interface ViewportElements {
  canvas: HTMLElement;
  labels: HTMLElement;
  cube: HTMLElement;
  readout: HTMLElement;
}

/** Movement in pixels before a press counts as a drag. */
const SLOP = 5;

interface Press {
  id: number;
  x: number;
  y: number;
  touch: boolean;
  target: string | null;
  point: Vec3 | null;
  additive: boolean;
  moved: boolean;
  drag: Drag | null;
}

/**
 * The 3D editor view. Reads the stores, draws the stand and turns pointer
 * input into edits. Contains no domain rules of its own.
 */
export class Viewport {
  private readonly stage: Stage;
  private readonly materials = new MaterialSet();
  private readonly model = new ModelView(this.materials);
  private readonly gizmo = new GizmoView();
  private readonly floor = new Floor();
  private readonly plants = new Plants();
  private readonly dimensions = new Dimensions();
  private readonly guides = new LineSegments(new BufferGeometry(), new LineBasicMaterial({ color: '#c2410c', depthTest: false, transparent: true }));
  private readonly labels: Labels;
  private readonly cube: ViewCube;
  private readonly ray = new Raycaster();
  private readonly unsubscribe: (() => void)[] = [];
  private readonly observer: ResizeObserver;
  private press: Press | null = null;
  private pointers = new Set<number>();
  private hover: string | null = null;
  private measured: Measured | null = null;
  private dark = false;
  private framed = false;
  private zoom = 0;
  /** Guide step to draw instead of the one on screen, for pictures. */
  /** Guide step to draw while a picture is taken, 'all' for the finished stand. */
  private pictureStep: number | 'all' | null = null;

  constructor(private readonly el: ViewportElements) {
    this.stage = new Stage(el.canvas, () => this.beforeRender());
    this.labels = new Labels(el.labels, () => this.syncOverlay());
    this.cube = new ViewCube(el.cube, (p) => useUi.getState().goTo(p));
    this.guides.renderOrder = 9;
    this.guides.frustumCulled = false;
    this.stage.scene.add(this.floor.group, this.model.group, this.plants.group, this.dimensions.lines, ...this.dimensions.guides, this.guides, this.gizmo.group);

    this.observer = new ResizeObserver(() => {
      this.stage.resize();
      if (!this.framed && this.stage.width > 50) {
        this.framed = true;
        this.stage.frameBox(this.model.extent, 'iso', false);
      }
    });
    this.observer.observe(el.canvas);
    this.listen();
    this.stage.controls.addEventListener('end', () => this.zoomed());
    this.connect();
    this.syncAll();
  }

  /* ---------------------------------------------------------------- */
  /* Stores                                                            */
  /* ---------------------------------------------------------------- */

  private connect(): void {
    let projectId = useProject.getState().project.id;
    this.unsubscribe.push(
      useProject.subscribe((s, old) => {
        if (s.project !== old.project) {
          this.syncModel();
          if (s.project.appearance !== old.project.appearance) this.syncLook();
        }
        if (s.project !== old.project || s.selection !== old.selection) this.syncOverlay();
        if (s.project.id !== projectId) {
          projectId = s.project.id;
          this.measured = null;
          this.stage.frameBox(this.model.extent, 'iso', false);
        }
      }),
      useDerived.subscribe((s, old) => {
        if (s.parts !== old.parts || s.assembly !== old.assembly) this.syncModel();
        if (s.analysis !== old.analysis) this.syncHighlight();
      }),
      useUi.subscribe((s, old) => {
        if (s.view !== old.view) this.stage.frameBox(s.view.preset === 'fit' ? this.fitTarget() : this.drawn(), s.view.preset, true);
        if (s.explode !== old.explode) this.syncModel();
        if (s.explode > 0 !== old.explode > 0) this.stage.frameBox(this.drawn(), 'fit', true);
        if (s.xray !== old.xray) this.syncLook();
        if (s.showGrid !== old.showGrid) this.floor.setGridVisible(s.showGrid);
        if (s.measuring !== old.measuring) this.measured = null;
        if (s.guide !== old.guide) this.syncModel();
        if (s.guide !== old.guide || s.gizmo !== old.gizmo || s.measuring !== old.measuring || s.explode !== old.explode) this.syncOverlay();
        this.stage.invalidate();
      }),
    );
  }

  private fitTarget(): Box3 {
    const chosen = selectedComponents(useProject.getState());
    return chosen.length > 0 && useUi.getState().explode === 0 ? mergeBoxes(chosen.map(componentBounds)) : this.drawn();
  }

  private drawn(): Box3 {
    return this.model.drawnExtent(useProject.getState().project.components, useUi.getState().explode);
  }

  private syncAll(): void {
    this.floor.setGridVisible(useUi.getState().showGrid);
    this.syncModel();
    this.syncLook();
    this.syncOverlay();
  }

  private syncModel(): void {
    const { project } = useProject.getState();
    const { assembly, parts } = useDerived.getState();
    const { explode } = useUi.getState();
    const guide = this.guideParts();
    this.model.sync(project, assembly.connectors, parts, guide ? 0 : explode, guide?.shown ?? null);
    this.plants.update(project.components, project.appearance.showPlants && explode === 0 && !guide);
    this.floor.setHeight(this.model.extent.min[2]);
    this.stage.aimSun(this.model.extent);
    this.syncHighlight();
    this.stage.invalidate();
  }

  private syncLook(): void {
    this.materials.apply(useProject.getState().project.appearance, useUi.getState().xray, this.dark);
    this.syncModel();
  }

  private syncHighlight(): void {
    const { selection } = useProject.getState();
    const { analysis } = useDerived.getState();
    const bad = new Set(analysis.issues.filter((i) => i.severity === 'error').flatMap((i) => i.components));
    const guide = this.guideParts();
    if (guide) this.model.highlight(guide.current, null, new Set());
    else this.model.highlight(selection, this.hover, bad);
    this.stage.invalidate();
  }

  /** Parts that are in place at the current guide step, and those just added. */
  private guideParts(): { shown: Set<string>; current: string[] } | null {
    const step = this.pictureStep ?? useUi.getState().guide;
    if (step === null || step === 'all') return null;
    const steps = currentGuide();
    const i = Math.min(step, steps.length - 1);
    return { shown: new Set(steps.slice(0, i + 1).flatMap((s) => [...s.components, ...s.connectors])), current: steps[i]?.components ?? [] };
  }

  /** Part numbers floating on the parts that the guide step adds. */
  private guideLabels(current: string[]): LabelSpec[] {
    const numbers = partNumbers();
    const { project } = useProject.getState();
    return project.components
      .filter((c) => current.includes(c.id) && numbers.has(c.id))
      .map((c) => ({ id: `nr:${c.id}`, at: boxCenter(componentBounds(c)), text: typeof numbers.get(c.id)![0] === 'number' ? `nr ${numbers.get(c.id)!.join('+')}` : numbers.get(c.id)!.join('+'), tone: 'measure' as const }));
  }

  private syncOverlay(): void {
    const state = useProject.getState();
    const { project } = state;
    const ui = useUi.getState();
    const chosen = selectedComponents(state).filter((c) => !c.hidden);
    const pulled = ui.explode > 0;
    const guide = this.guideParts();
    if (guide) {
      this.gizmo.clear();
      this.dimensions.build([], [], false, null, { move: () => undefined, setParam: () => undefined, setGap: () => undefined });
      this.labels.set(this.guideLabels(guide.current));
      this.syncHighlight();
      return;
    }
    const centre: Vec3 = chosen.length > 0 ? boxCenter(mergeBoxes(chosen.map(componentBounds))) : [0, 0, 0];
    if (ui.measuring || pulled) this.gizmo.clear();
    else this.gizmo.show(ui.gizmo, centre, chosen, window.matchMedia('(pointer: coarse)').matches);
    const labels = this.dimensions.build(project.components, pulled || chosen.length !== 1 ? [] : chosen, ui.measuring && !pulled, this.measured, {
      move: (id, position) => useProject.getState().patchComponents([id], (c) => (c.locked ? c : { ...c, position })),
      setParam: (id, key, value) => useProject.getState().setParam([id], key, value),
      setGap: (index, value) => useProject.getState().change((p) => ({ components: setLevelGap(p.components, index, value) })),
    }, Math.min(90, Math.max(8, this.pixels(ui.gizmo === 'size' ? 58 : 34, this.stage.controls.target))));
    this.labels.set(labels);
    this.syncHighlight();
  }

  setDark(dark: boolean): void {
    this.dark = dark;
    this.floor.setTheme(dark);
    this.dimensions.lines.material.color.set(dark ? '#8fa8ff' : '#2146c7');
    this.syncLook();
  }

  /* ---------------------------------------------------------------- */
  /* Drawing                                                           */
  /* ---------------------------------------------------------------- */

  private beforeRender(): void {
    const { camera, height, width } = this.stage;
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    this.gizmo.rescale(camera.position, Math.tan((camera.fov * Math.PI) / 360), coarse ? 92 : 78, height);
    this.labels.position(camera, width, height);
    this.cube.update(camera);
  }

  /** Dimension lines keep a steady distance on screen after zooming. */
  private zoomed(): void {
    const d = this.stage.camera.position.distanceTo(this.stage.controls.target);
    if (Math.abs(d - this.zoom) < this.zoom * 0.12) return;
    this.zoom = d;
    this.syncOverlay();
  }

  private showGuides(guides: Guide[]): void {
    const v: number[] = [];
    const chosen = selectedComponents(useProject.getState());
    if (chosen.length > 0) {
      const own = mergeBoxes(chosen.map(componentBounds));
      for (const g of guides) {
        const box = mergeBoxes([own, g.target]);
        const [i, j] = g.axis === 0 ? [1, 2] : g.axis === 1 ? [0, 2] : [0, 1];
        const corner = (a: number, b: number): Vec3 => {
          const p: Vec3 = [0, 0, 0];
          p[g.axis] = g.at;
          p[i] = a;
          p[j] = b;
          return p;
        };
        const c = [corner(box.min[i], box.min[j]), corner(box.max[i], box.min[j]), corner(box.max[i], box.max[j]), corner(box.min[i], box.max[j])];
        c.forEach((p, k) => v.push(...p, ...c[(k + 1) % 4]));
      }
    }
    this.guides.geometry.dispose();
    this.guides.geometry = new BufferGeometry();
    this.guides.geometry.setAttribute('position', new BufferAttribute(new Float32Array(v), 3));
    this.stage.invalidate();
  }

  private readout(text: string | null, x = 0, y = 0): void {
    const el = this.el.readout;
    el.hidden = text === null;
    if (text === null) return;
    el.textContent = text;
    el.style.transform = `translate(${Math.min(this.stage.width - 130, x + 18)}px, ${Math.max(8, y - 46)}px)`;
  }

  /* ---------------------------------------------------------------- */
  /* Pointer input                                                     */
  /* ---------------------------------------------------------------- */

  private listen(): void {
    const c = this.el.canvas;
    const on = <K extends keyof HTMLElementEventMap>(type: K, f: (e: HTMLElementEventMap[K]) => void, capture = false): void => {
      c.addEventListener(type, f, { capture });
      this.unsubscribe.push(() => c.removeEventListener(type, f, { capture }));
    };
    // Capture runs before OrbitControls, which lives on the canvas itself.
    on('pointerdown', (e) => this.down(e), true);
    on('pointermove', (e) => this.move(e), true);
    on('pointerup', (e) => this.up(e), true);
    on('pointercancel', (e) => this.abort(e), true);
    on('pointerleave', () => this.setHover(null));
    on('dblclick', (e) => {
      const hit = this.pickAt(e);
      if (hit) useUi.getState().goTo('fit');
    });
    on('contextmenu', (e) => e.preventDefault());
  }

  private aim(e: { clientX: number; clientY: number }): void {
    const r = this.el.canvas.getBoundingClientRect();
    const p = new Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.stage.camera.updateMatrixWorld();
    this.ray.setFromCamera(p, this.stage.camera);
  }

  private pickAt(e: { clientX: number; clientY: number }): ReturnType<ModelView['pick']> {
    this.aim(e);
    return this.model.pick(this.ray);
  }

  /** Millimetres on the model covered by a number of screen pixels. */
  private pixels(count: number, at: Vector3): number {
    const { camera, height } = this.stage;
    return (2 * camera.position.distanceTo(at) * Math.tan((camera.fov * Math.PI) / 360) * count) / height;
  }

  private startDrag(grip: Grip | { kind: 'plane'; point: Vec3 }, touch: boolean): Drag | null {
    const { project, selection } = useProject.getState();
    const { snap, grid, linked } = useUi.getState();
    const reach = Math.min(20, this.pixels(touch ? 14 : 9, this.stage.controls.target));
    const drag = new Drag(project.components, selection, useDerived.getState().assembly, grip, this.ray.ray, { snap, grid, linked, reach });
    if (!drag.usable) return null;
    this.stage.controls.enabled = false;
    return drag;
  }

  private down(e: PointerEvent): void {
    this.pointers.add(e.pointerId);
    this.stage.stopFlight();
    if (this.pointers.size > 1) {
      // A second finger always means zoom or pan.
      if (this.press?.drag && !this.press.moved) this.release();
      if (this.press && !this.press.drag) this.press = null;
      return;
    }
    if (e.button !== 0) return;
    (document.activeElement as HTMLElement | null)?.blur?.();
    const touch = e.pointerType !== 'mouse';
    const ui = useUi.getState();
    this.aim(e);
    if (ui.guide !== null) return;
    const grip = ui.measuring || ui.explode > 0 ? null : this.gizmo.pick(this.ray);
    const hit = this.model.pick(this.ray);
    const { selection } = useProject.getState();
    const press: Press = {
      id: e.pointerId, x: e.clientX, y: e.clientY, touch, target: hit?.id ?? null, point: hit?.point ?? null,
      additive: e.shiftKey || e.ctrlKey || e.metaKey || ui.multi, moved: false, drag: null,
    };
    if (grip) press.drag = this.startDrag(grip, touch);
    else if (hit && !ui.measuring && ui.explode === 0 && !press.additive && selection.includes(hit.id)) {
      press.drag = this.startDrag({ kind: 'plane', point: hit.point }, touch);
    }
    this.press = press;
    if (press.drag) this.el.canvas.setPointerCapture(e.pointerId);
  }

  private move(e: PointerEvent): void {
    const p = this.press;
    if (!p) {
      if (e.pointerType === 'mouse' && e.buttons === 0) this.hoverAt(e);
      return;
    }
    if (p.id !== e.pointerId) return;
    if (!p.moved && Math.hypot(e.clientX - p.x, e.clientY - p.y) < (p.touch ? SLOP * 1.6 : SLOP)) return;
    if (!p.moved) {
      p.moved = true;
      if (p.drag) useProject.getState().begin();
    }
    if (!p.drag) return;
    this.aim(e);
    const u = p.drag.update(this.ray.ray, e.altKey);
    if (!u) return;
    useProject.getState().update(u.components);
    this.showGuides(u.guides);
    const r = this.el.canvas.getBoundingClientRect();
    this.readout(u.readout, e.clientX - r.left, e.clientY - r.top);
  }

  private up(e: PointerEvent): void {
    this.pointers.delete(e.pointerId);
    const p = this.press;
    if (!p || p.id !== e.pointerId) return;
    if (p.drag && p.moved) useProject.getState().commit();
    this.release();
    if (!p.moved) this.tap(p, e);
  }

  private abort(e: PointerEvent): void {
    this.pointers.delete(e.pointerId);
    if (this.press?.drag && this.press.moved) useProject.getState().cancel();
    this.release();
  }

  private release(): void {
    this.press = null;
    this.stage.controls.enabled = true;
    this.showGuides([]);
    this.readout(null);
  }

  private tap(p: Press, e: PointerEvent): void {
    if (useUi.getState().measuring) {
      this.measureAt(e);
      return;
    }
    const { select, selection } = useProject.getState();
    if (p.target === null) {
      if (!p.additive) select([]);
    } else if (p.additive) {
      select([p.target], true);
    } else if (!(selection.length === 1 && selection[0] === p.target)) {
      select([p.target]);
    }
  }

  private hoverAt(e: PointerEvent): void {
    if (useUi.getState().guide !== null) return;
    this.aim(e);
    const measuring = useUi.getState().measuring;
    const before = this.gizmo.highlighted;
    const grip = measuring ? null : this.gizmo.pick(this.ray);
    if (before !== this.gizmo.highlighted || grip) this.stage.invalidate();
    const hit = grip ? null : this.model.pick(this.ray);
    this.setHover(hit?.id ?? null);
    const selected = hit !== null && useProject.getState().selection.includes(hit.id);
    this.el.canvas.style.cursor = measuring ? 'crosshair' : grip ? 'grab' : selected ? 'move' : hit ? 'pointer' : '';
  }

  private setHover(id: string | null): void {
    if (id === this.hover) return;
    this.hover = id;
    this.syncHighlight();
  }

  /* ---------------------------------------------------------------- */
  /* Measuring                                                         */
  /* ---------------------------------------------------------------- */

  private measureAt(e: PointerEvent): void {
    const hit = this.pickAt(e);
    const at = this.cornerNear(e, hit ? hit.point : null) ?? hit?.point ?? null;
    if (!at) this.measured = null;
    else this.measured = this.measured && !this.measured.b ? { a: this.measured.a, b: at } : { a: at, b: null };
    this.syncOverlay();
  }

  /** Closest part corner on screen. Corners hidden behind the hit surface do not count. */
  private cornerNear(e: PointerEvent, surface: Vec3 | null): Vec3 | null {
    const eye = this.stage.camera.position;
    const away = (p: Vec3): number => Math.hypot(p[0] - eye.x, p[1] - eye.y, p[2] - eye.z);
    const limit = surface ? away(surface) + 45 : Infinity;
    let best = e.pointerType === 'mouse' ? 14 : 26;
    let found: Vec3 | null = null;
    for (const c of useProject.getState().project.components) {
      if (c.hidden) continue;
      for (const v of boxCorners(c)) {
        if (away(v) > limit) continue;
        const [x, y] = this.toScreen(v);
        const d = Math.hypot(x - e.clientX, y - e.clientY);
        if (d < best) {
          best = d;
          found = v;
        }
      }
    }
    return found;
  }

  /* ---------------------------------------------------------------- */
  /* Services                                                          */
  /* ---------------------------------------------------------------- */

  /** PNG of the stand without selection, grid or handles, optionally at a guide step. */
  picture(width: number, height: number, step: number | null = null): string {
    this.pictureStep = step ?? 'all';
    const rebuild = step !== null || useUi.getState().guide !== null;
    if (rebuild) this.syncModel();
    const hidden = [this.gizmo.group, this.dimensions.lines, ...this.dimensions.guides, this.guides].filter((o) => o.visible);
    const grid = useUi.getState().showGrid;
    hidden.forEach((o) => (o.visible = false));
    this.floor.setGridVisible(false);
    this.model.highlight(this.guideParts()?.current ?? [], null, new Set());
    const url = this.stage.snapshot(width, height, this.model.extent);
    this.pictureStep = null;
    hidden.forEach((o) => (o.visible = true));
    this.floor.setGridVisible(grid);
    if (rebuild) this.syncModel();
    else this.syncHighlight();
    return url;
  }

  /** Screen position of a world point. */
  toScreen(p: Vec3): [number, number] {
    const v = this.stage.camera.position.clone().set(...p).project(this.stage.camera);
    const r = this.el.canvas.getBoundingClientRect();
    return [r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height];
  }

  dispose(): void {
    this.unsubscribe.forEach((f) => f());
    this.observer.disconnect();
    this.labels.dispose();
    this.el.cube.replaceChildren();
    this.stage.dispose();
  }
}

function boxCorners(c: Component): Vec3[] {
  const b = definitionOf(c.type).bounds(c.params as never);
  const m = poseMatrix(c.position, c.rotation);
  return Array.from({ length: 8 }, (_, i) => transformPoint(m, [i & 1 ? b.max[0] : b.min[0], i & 2 ? b.max[1] : b.min[1], i & 4 ? b.max[2] : b.min[2]]));
}
