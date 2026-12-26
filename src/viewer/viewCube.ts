import { Vector3, type Camera } from 'three';
import type { ViewPreset } from '../state/ui';

interface Face {
  preset: ViewPreset;
  label: string;
  n: Vector3;
  r: Vector3;
  u: Vector3;
}

const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

const FACES: Face[] = [
  { preset: 'front', label: 'Fram', n: v(0, -1, 0), r: v(1, 0, 0), u: v(0, 0, 1) },
  { preset: 'back', label: 'Bak', n: v(0, 1, 0), r: v(-1, 0, 0), u: v(0, 0, 1) },
  { preset: 'right', label: 'Höger', n: v(1, 0, 0), r: v(0, 1, 0), u: v(0, 0, 1) },
  { preset: 'left', label: 'Vänster', n: v(-1, 0, 0), r: v(0, -1, 0), u: v(0, 0, 1) },
  { preset: 'top', label: 'Ovan', n: v(0, 0, 1), r: v(1, 0, 0), u: v(0, 1, 0) },
  { preset: 'bottom', label: 'Under', n: v(0, 0, -1), r: v(1, 0, 0), u: v(0, -1, 0) },
];

/** Clickable cube that shows how the model is turned. */
export class ViewCube {
  private readonly els: { face: Face; el: HTMLButtonElement }[];
  private readonly half = 23;

  constructor(root: HTMLElement, go: (p: ViewPreset) => void) {
    this.els = FACES.map((face) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'cube-face';
      el.textContent = face.label;
      el.setAttribute('aria-label', `Visa från ${face.label.toLowerCase()}`);
      el.addEventListener('click', () => go(face.preset));
      root.append(el);
      return { face, el };
    });
  }

  update(camera: Camera): void {
    const m = camera.matrixWorldInverse;
    const dir = (d: Vector3, s = 1): number[] => {
      const t = d.clone().transformDirection(m).multiplyScalar(s);
      return [t.x, -t.y, t.z];
    };
    for (const { face, el } of this.els) {
      const n = dir(face.n);
      const r = dir(face.r);
      const down = dir(face.u, -1);
      const shown = n[2] > 0.04;
      el.style.visibility = shown ? 'visible' : 'hidden';
      el.tabIndex = shown ? 0 : -1;
      if (!shown) continue;
      const t = n.map((x) => x * this.half);
      const f = (x: number): string => x.toFixed(4);
      el.style.transform = `translate(-50%, -50%) matrix3d(${r.map(f)},0,${down.map(f)},0,${n.map(f)},0,${t.map(f)},1)`;
      el.style.zIndex = String(Math.round(n[2] * 100));
      el.style.setProperty('--lit', f(0.5 + 0.5 * n[2]));
    }
  }
}
