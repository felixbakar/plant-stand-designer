import { multiply, rotationY, translation } from '../../core/math';
import { spread } from '../../library/accessories';
import { mm, type JointBuilder } from '../builder';
import type { EdgeConnection, FlangeConnection } from '../types';

/** Bow-tie outline of the key that pulls two plates together. */
const bowTie = (neck: number, wide: number, reach: number, grow: number): [number, number][] => [
  [0, -neck / 2 - grow],
  [reach + grow, -wide / 2 - grow],
  [reach + grow, wide / 2 + grow],
  [0, neck / 2 + grow],
  [-reach - grow, wide / 2 + grow],
  [-reach - grow, -wide / 2 - grow],
];

/** Two plates side by side: dovetail keys from below, or bolts through the rims. */
export function buildEdge(b: JointBuilder, c: EdgeConnection): void {
  const f = c.frame;
  const inset = Math.min(c.length * 0.28, 70);
  const at = spread(-c.length / 2 + inset, c.length / 2 - inset, 130);
  const bolt = b.joint.style === 'screw';
  const neck = 9;
  const wide = 17;
  const reach = 13;
  const depth = c.thickness - 3.4;
  at.forEach((y, i) => {
    const m = multiply(f, translation(0, y, 0));
    for (const id of [c.a, c.b]) {
      b.seat(id, m, bolt ? 8 : reach + 4, bolt ? 8 : wide / 2 + 4);
    }
    if (bolt) {
      const axis = multiply(multiply(f, translation(0, y, c.thickness * 0.42)), rotationY(90));
      for (const id of [c.a, c.b]) b.on(id).cut({ k: 'cyl', r: b.hole(b.screw.clear), z0: -30, z1: 30 }, axis);
    } else {
      for (const id of [c.a, c.b]) b.on(id).cut({ k: 'prism', p: bowTie(neck, wide, reach, b.c), z0: -1, z1: depth }, m);
      const key = b.connector('key', 'Laxkil', m, [0, 0, 1], `:${i}`);
      key.add({ k: 'prism', p: bowTie(neck, wide, reach, 0), z0: 0.2, z1: depth - 0.3 }, m);
    }
  });
  if (bolt) {
    b.addScrews(20, at.length);
    b.addPlain('nut', at.length);
    b.dim('Skruv genom kanterna', `${at.length} st ${b.screw.size}`);
  } else {
    b.dim('Laxkil', `${at.length} st, ${mm(neck)} / ${mm(wide)} × ${mm(2 * reach)} × ${mm(depth - 0.5)}`);
    b.note('Kilarna trycks in underifrån när plattorna ligger kant i kant.');
  }
}

/** Screw holes in the part that a bracket, clip or foot is mounted on. */
export function buildFlange(b: JointBuilder, c: FlangeConnection, mateIsPlatform: boolean): void {
  const mate = b.on(c.mate);
  if (b.inWood(c.mate)) {
    const grip = Math.min(c.mateDepth - 3, 25);
    for (const [x, y] of c.holes) mate.cut({ k: 'cyl', r: 1.25, z0: -1, z1: grip }, multiply(c.frame, translation(x, y, 0)));
    const length = b.addWoodScrews(4, c.flangeThickness + grip, c.holes.length);
    b.dim('Träskruv', `${c.holes.length} st 4 × ${length} mm`);
    return;
  }
  const max = c.mateDepth - 2.5;
  const thread = Math.min(max, b.joint.style === 'insert' ? b.screw.insertDepth + 3 : 13);
  for (const [x, y] of c.holes) {
    const m = multiply(multiply(c.frame, translation(x, y, 0)), [1, 0, 0, 0, 0, -1, 0, 0, 0, 0, -1, 0]);
    if (mateIsPlatform) b.seat(c.mate, m, 8, 8);
    b.threaded(mate, m, thread);
  }
  const len = b.addScrews(c.flangeThickness + thread, c.holes.length);
  if (b.joint.style === 'insert') b.addPlain('insert', c.holes.length);
  b.dim('Skruv', `${c.holes.length} st ${b.screw.size} × ${len}, försänkt`);
  b.dim('Gängdjup', mm(thread));
}
