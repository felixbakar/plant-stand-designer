/** Browser side of render-icons.mjs: draws every catalogue part on one canvas. */
import { ACESFilmicToneMapping, Group, LineSegments, Mesh, OrthographicCamera, Scene, Vector3, WebGLRenderer } from 'three';
import { boxCenter, boxSize, mergeBoxes, transformBox, rotationX, rotationZ, multiply, IDENTITY, type Mat4 } from '../src/core/math';
import { buildParts } from '../src/geometry/build';
import { componentRequest } from '../src/geometry/requests';
import { CATALOG } from '../src/library/catalog';
import { createProject, fromCatalog } from '../src/model/factory';
import { MaterialSet } from '../src/viewer/materials';
import { addLights } from '../src/viewer/scenery';
import { partGeometry, toMatrix4 } from '../src/viewer/toThree';

const COLUMNS = 6;
const SIZE = 144;

/** A few parts read better from another side than the one they are used in. */
const POSE: Record<string, Mat4> = {
  ledMount: multiply(rotationZ(90), IDENTITY),
  brace: multiply(rotationZ(20), IDENTITY),
  cableClip: rotationZ(60),
  bracket: rotationZ(-20),
  foot: rotationX(180),
};

export function draw(): string {
  const rows = Math.ceil(CATALOG.length / COLUMNS);
  const sheet = document.createElement('canvas');
  sheet.width = COLUMNS * SIZE;
  sheet.height = rows * SIZE;
  const ctx = sheet.getContext('2d')!;
  const renderer = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(SIZE * 3, SIZE * 3);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.55;
  renderer.setClearColor(0x000000, 0);
  const project = createProject('icons');
  const materials = new MaterialSet();
  materials.apply(project.appearance, false, false);
  materials.edge.opacity = 0.75;
  CATALOG.forEach((item, i) => {
    const c = fromCatalog(item, [], [0, 0, 0]);
    // Shorter bars fill the picture better; the profile is what matters.
    if (c.type === 'post') c.params.length = 110;
    if (c.type === 'beam') c.params.length = 110;
    const parts = buildParts(componentRequest(c, undefined, { ...project, printer: { ...project.printer, autoSplit: false } }).request).filter((p) => p.label !== 'sprint');
    const pose = POSE[c.type] ?? IDENTITY;
    const scene = new Scene();
    addLights(scene, 2048);
    const group = new Group();
    for (const p of parts) {
      const g = partGeometry(p);
      const m = new Group();
      m.matrixAutoUpdate = false;
      toMatrix4(pose, m.matrix);
      m.add(new Mesh(g.surface, materials.for(c)), new LineSegments(g.edges, materials.edge));
      group.add(m);
    }
    scene.add(group);
    const box = mergeBoxes(parts.map((p) => transformBox(pose, p.bounds)));
    const centre = new Vector3(...boxCenter(box));
    const dir = new Vector3(0.62, -1, 0.62).normalize();
    const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 5000);
    camera.up.set(0, 0, 1);
    camera.position.copy(centre).addScaledVector(dir, 1500);
    camera.lookAt(centre);
    camera.updateMatrixWorld();
    const s = boxSize(box);
    let half = 0;
    for (let k = 0; k < 8; k++) {
      const v = new Vector3(centre.x + (k & 1 ? s[0] : -s[0]) / 2, centre.y + (k & 2 ? s[1] : -s[1]) / 2, centre.z + (k & 4 ? s[2] : -s[2]) / 2).applyMatrix4(camera.matrixWorldInverse);
      half = Math.max(half, Math.abs(v.x), Math.abs(v.y));
    }
    half *= 1.1;
    camera.left = camera.bottom = -half;
    camera.right = camera.top = half;
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(renderer.domElement, (i % COLUMNS) * SIZE, Math.floor(i / COLUMNS) * SIZE, SIZE, SIZE);
  });
  return sheet.toDataURL('image/webp', 0.86);
}

(window as unknown as { draw: typeof draw }).draw = draw;
