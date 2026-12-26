import { IDENTITY, multiply, rotationY, translation } from '../core/math';
import type { PrinterSettings } from '../core/types';
import { subtract, transformSolid, type Solid } from '../geometry/kernel/csg';
import { toMesh, type Mesh } from '../geometry/kernel/mesh';
import { box, chamferedBox, cylinder } from '../geometry/primitives';
import { writeStl } from './stl';

const TENON = 14;
const PITCH = 21;

/** Clearances on the test piece, from tight to loose. */
export const couponClearances = (p: PrinterSettings): number[] =>
  [-0.1, -0.05, 0, 0.05, 0.1, 0.15].map((d) => Math.max(0, Math.round((p.tolerance + d) * 100) / 100));

/**
 * Small test print: one tenon and a bar with sockets of increasing clearance.
 * The number of notches on the edge tells which socket is which.
 */
export function couponMeshes(p: PrinterSettings): Mesh[] {
  const list = couponClearances(p);
  const length = list.length * PITCH + 4;
  let bar: Solid = box(0, length, 0, 22, 0, 16);
  list.forEach((c, i) => {
    const x = 2 + PITCH * (i + 0.5);
    const h = TENON / 2 + c;
    bar = subtract(bar, box(x - h, x + h, 11 - h, 11 + h, 3, 17));
    for (let n = 0; n <= i; n++) bar = subtract(bar, box(x - 7.5 + n * 2.6, x - 6.3 + n * 2.6, -1, 0.8, 9, 17));
  });
  const h = TENON / 2;
  let tenon: Solid = chamferedBox(-h, h, -h, h, 0, 34, 1.2);
  tenon = subtract(tenon, transformSolid(cylinder(1.75, -20, 20), multiply(translation(0, 0, 26), rotationY(90))));
  return [toMesh(bar), toMesh(transformSolid(tenon, multiply(translation(0, 40, h), rotationY(90))))];
}

export const couponStl = (p: PrinterSettings): Uint8Array => writeStl(couponMeshes(p).map((mesh) => ({ mesh, matrix: IDENTITY })), 'fit test');
