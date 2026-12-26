import { Color, PerspectiveCamera, PMREMGenerator, Scene, Vector3, WebGLRenderer, PCFShadowMap, ACESFilmicToneMapping, type DirectionalLight } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { boxCenter, boxSize, boxValid, type Box3 } from '../core/math';
import { isPhone, simpleGraphics } from '../state/device';
import type { ViewPreset } from '../state/ui';
import { addLights } from './scenery';

const DIRECTIONS: Record<Exclude<ViewPreset, 'fit'>, [number, number, number]> = {
  iso: [0.62, -1, 0.52],
  front: [0, -1, 0.0001],
  back: [0, 1, 0.0001],
  left: [-1, 0, 0.0001],
  right: [1, 0, 0.0001],
  top: [0, -0.0001, 1],
  bottom: [0, -0.0001, -1],
};

/** Renderer, camera, lights and camera movement. Draws only when something changed. */
export class Stage {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(32, 1, 5, 20000);
  readonly controls: OrbitControls;
  private readonly sun: DirectionalLight;
  private frame = 0;
  private flight: { from: Vector3; to: Vector3; targetFrom: Vector3; targetTo: Vector3; start: number } | null = null;
  width = 1;
  height = 1;

  constructor(readonly container: HTMLElement, private readonly beforeRender: () => void) {
    const simple = simpleGraphics();
    this.renderer = new WebGLRenderer({ antialias: !simple, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(simple ? 1.5 : 2, window.devicePixelRatio || 1));
    this.renderer.shadowMap.enabled = !simple;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.setClearColor(new Color(0), 0);
    container.append(this.renderer.domElement);

    this.camera.up.set(0, 0, 1);
    this.camera.position.set(700, -1100, 700);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = false;
    this.controls.screenSpacePanning = true;
    this.controls.minDistance = 60;
    this.controls.maxDistance = 9000;
    this.controls.zoomToCursor = true;
    this.controls.addEventListener('change', () => this.invalidate());
    this.sun = addLights(this.scene, isPhone() ? 1024 : 2048);

    this.scene.environmentIntensity = 0.45;
    this.reflections();
    // Phones may take the graphics context away while the app is in the background.
    this.renderer.domElement.addEventListener('webglcontextrestored', () => {
      this.reflections();
      this.invalidate();
    });
    this.resize();
  }

  private reflections(): void {
    this.scene.environment?.dispose();
    const pmrem = new PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(room, 0.04).texture;
    room.dispose();
    pmrem.dispose();
  }

  invalidate = (): void => {
    if (this.frame === 0) this.frame = requestAnimationFrame(this.render);
  };

  private readonly render = (now: number): void => {
    this.frame = 0;
    if (this.flight) {
      const f = this.flight;
      const t = Math.min(1, (now - f.start) / 320);
      const e = 1 - (1 - t) ** 3;
      this.controls.target.lerpVectors(f.targetFrom, f.targetTo, e);
      // Interpolate direction and distance so that the camera swings around.
      const a = f.from.clone().sub(f.targetFrom);
      const b = f.to.clone().sub(f.targetTo);
      const r = a.length() + (b.length() - a.length()) * e;
      const d = a.normalize().lerp(b.normalize(), e);
      if (d.lengthSq() < 1e-4) d.set(0.01, -0.01, 1);
      this.camera.position.copy(this.controls.target).addScaledVector(d.normalize(), r);
      this.camera.lookAt(this.controls.target);
      if (t >= 1) {
        this.flight = null;
        this.controls.update();
      } else {
        this.invalidate();
      }
    }
    this.camera.updateMatrixWorld();
    this.beforeRender();
    this.renderer.render(this.scene, this.camera);
  };

  resize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.invalidate();
  }

  /** Moves the camera so that the box fills the view. */
  frameBox(box: Box3, preset: ViewPreset, animate: boolean): void {
    if (!boxValid(box)) return;
    const centre = new Vector3(...boxCenter(box));
    const size = boxSize(box);
    const dir =
      preset === 'fit' ? this.camera.position.clone().sub(this.controls.target).normalize() : new Vector3(...DIRECTIONS[preset]).normalize();
    const tan = Math.tan((this.camera.fov * Math.PI) / 360);
    // Fit the box corners as seen from the wanted direction.
    const right = new Vector3().crossVectors(new Vector3(0, 0, 1), dir);
    if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
    right.normalize();
    const up = new Vector3().crossVectors(dir, right);
    let distance = 0;
    for (let i = 0; i < 8; i++) {
      const c = new Vector3((i & 1 ? 0.5 : -0.5) * size[0], (i & 2 ? 0.5 : -0.5) * size[1], (i & 4 ? 0.5 : -0.5) * size[2]);
      const depth = c.dot(dir);
      distance = Math.max(distance, depth + Math.abs(c.dot(up)) / tan, depth + Math.abs(c.dot(right)) / (tan * this.camera.aspect));
    }
    const to = centre.clone().addScaledVector(dir, Math.max(120, distance * 1.18));
    if (!animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.controls.target.copy(centre);
      this.camera.position.copy(to);
      this.controls.update();
      this.invalidate();
      return;
    }
    this.flight = { from: this.camera.position.clone(), to, targetFrom: this.controls.target.clone(), targetTo: centre, start: performance.now() };
    this.invalidate();
  }

  stopFlight(): void {
    this.flight = null;
  }

  /** Fits the shadow camera to the stand. */
  aimSun(box: Box3): void {
    if (!boxValid(box)) return;
    const c = boxCenter(box);
    const s = boxSize(box);
    const r = Math.hypot(...s) / 2 + 120;
    this.sun.target.position.set(...c);
    this.sun.position.set(c[0] - r * 0.7, c[1] - r * 0.95, c[2] + r * 1.6);
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -r;
    cam.right = cam.top = r;
    cam.near = 1;
    cam.far = r * 4;
    cam.updateProjectionMatrix();
  }

  /** Renders the current scene to a PNG without the overlay. */
  snapshot(width: number, height: number, box: Box3): string {
    const camera = this.camera.clone();
    const target = this.controls.target.clone();
    const size = [this.width, this.height];
    const ratio = this.renderer.getPixelRatio();
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.frameBox(box, 'iso', false);
    this.camera.updateMatrixWorld();
    this.renderer.render(this.scene, this.camera);
    const url = this.renderer.domElement.toDataURL('image/png');
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(size[0], size[1]);
    this.camera.copy(camera);
    this.camera.aspect = size[0] / size[1];
    this.camera.updateProjectionMatrix();
    this.controls.target.copy(target);
    this.controls.update();
    this.invalidate();
    return url;
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
