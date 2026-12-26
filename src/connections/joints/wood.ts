import { multiply, rotationX, translation, type Mat4 } from '../../core/math';
import { isWood } from '../../library/stock';
import { mm, type JointBuilder } from '../builder';
import type { BeamPlatformConnection, Connection, CrossConnection, PostPlatformConnection, SpliceConnection, StackConnection, TeeConnection } from '../types';
import { collar, joinThrough } from './posts';

const FLIP: Mat4 = rotationX(180);
const DOWEL = 10;
/** How far a screw should reach into the part it holds. */
const GRIP = 45;
/** Less through a shelf, so that plates of 12 and 18 mm share one box of screws. */
const PLATE_GRIP = 38;

/** Screws that share a joint sit on a diagonal, clear of the wood's edges. */
const spots = (w: number, d: number): [number, number][] => {
  if (Math.min(w, d) < 40) return [[0, 0]];
  const x = w / 2 - 13;
  const y = d / 2 - 13;
  return [[-x, -y], [x, y]];
};

/**
 * Joints for wood: square cuts, wood screws and dowels, which need nothing but
 * a saw and a drill. Returns false for joints that work the same as in plastic.
 */
export function buildWood(b: JointBuilder, c: Connection): boolean {
  if (!c.members.some((id) => isWood(b.env.components.get(id)))) return false;
  switch (c.kind) {
    case 'stack':
      stack(b, c);
      return true;
    case 'post-platform':
      postPlatform(b, c);
      return true;
    case 'through': {
      const plate = b.env.components.get(c.platform)!;
      joinThrough(b, c, plate, 0.6);
      return true;
    }
    case 'splice':
      splice(b, c);
      return true;
    case 'tee':
      tee(b, c);
      return true;
    case 'beam-platform':
      beamPlatform(b, c);
      return true;
    case 'cross':
      cross(b, c);
      return true;
    case 'edge':
      b.addDowels(8, 30, Math.max(2, Math.round(c.length / 200)));
      b.dim('Trädymling', `Ø 8 × 30 mm med lim i kanterna`);
      return true;
    default:
      return false;
  }
}

/** Screw through one part into the next. `m` points in the direction of the screw. */
function screwThrough(b: JointBuilder, through: string, into: string, m: Mat4, thickness: number, grip = GRIP): number {
  const back = multiply(multiply(m, translation(0, 0, thickness)), FLIP);
  b.woodCountersunk(b.on(through), back, thickness);
  const length = b.addWoodScrews(5, thickness + grip, 1);
  b.on(into).cut({ k: 'cyl', r: 1.5, z0: thickness - 1, z1: length + 2 }, m);
  return length;
}

function stack(b: JointBuilder, c: StackConnection): void {
  const plate = b.env.components.get(c.platform)!;
  collar(b, plate, multiply(c.frame, translation(0, 0, c.thickness)), c.upper.end.w, c.upper.end.d, 0.5);
  b.seat(c.platform, c.frame, Math.max(c.lower.end.w, c.upper.end.w) / 2 + 3, Math.max(c.lower.end.d, c.upper.end.d) / 2 + 3);
  const s = Math.min(c.lower.end.w, c.lower.end.d, c.upper.end.w, c.upper.end.d);
  const off = s < 40 ? s * 0.22 : 11;
  // Down into the lower post first; the upper post then hides the screw head.
  const down = multiply(multiply(c.frame, translation(-off, -off, c.thickness)), FLIP);
  const length = screwThrough(b, c.platform, c.lower.id, down, c.thickness, PLATE_GRIP);
  const at = multiply(c.frame, translation(off, off, 0));
  const r = DOWEL / 2;
  const deep = 30;
  b.on(c.platform).cut({ k: 'cyl', r: r + 0.1, z0: -1, z1: c.thickness + 1 }, at);
  b.on(c.lower.id).cut({ k: 'cyl', r, z0: -deep, z1: 1 }, at);
  b.on(c.upper.id).cut({ k: 'cyl', r, z0: c.thickness - 1, z1: c.thickness + deep }, at);
  b.addDowels(DOWEL, Math.round(2 * deep + c.thickness - 2), 1);
  b.dim('Skruv ner i nedre stolpen', `5 × ${length} mm`);
  b.dim('Trädymling genom plattan', `Ø ${DOWEL} mm, ${mm(deep)} ner i varje stolpe`);
  b.note('Limma dymlingen. Skruva nedre stolpen först, den övre döljer skruven.');
}

function postPlatform(b: JointBuilder, c: PostPlatformConnection): void {
  const plate = b.env.components.get(c.platform)!;
  const { w, d } = c.bar.end;
  if (c.side === 'top') collar(b, plate, multiply(c.frame, FLIP), w, d, 0.5);
  b.seat(c.platform, c.frame, w / 2 + 3, d / 2 + 3);
  let length = 0;
  for (const [x, y] of spots(w, d)) {
    // From the free side of the plate towards the post.
    const m = multiply(multiply(c.frame, translation(x, y, c.thickness)), FLIP);
    length = screwThrough(b, c.platform, c.bar.id, m, c.thickness, PLATE_GRIP);
  }
  b.dim(c.side === 'top' ? 'Skruv underifrån' : 'Skruv uppifrån', `${spots(w, d).length} st 5 × ${length} mm`);
}

function splice(b: JointBuilder, c: SpliceConnection): void {
  const deep = 40;
  for (const id of [c.lower.id, c.upper.id]) b.on(id).cut({ k: 'cyl', r: DOWEL / 2, z0: -deep, z1: deep }, c.frame);
  b.addDowels(DOWEL, 2 * deep - 2, 1);
  b.dim('Trädymling', `Ø ${DOWEL} × ${2 * deep - 2} mm med lim`);
}

function tee(b: JointBuilder, c: TeeConnection): void {
  const { d: h } = c.bar.end;
  // Screws from two neighbouring faces pass each other inside the post.
  const shift = c.slot >= 2 ? 3.5 : -3.5;
  const ys = h < 40 ? [shift] : [-h * 0.2 + shift, h * 0.2 + shift];
  let length = 0;
  for (const y of ys) {
    // The frame points into the host; the screw comes from its far side.
    const m = multiply(multiply(c.frame, translation(0, y, c.hostDepth)), FLIP);
    length = screwThrough(b, c.host, c.bar.id, m, c.hostDepth);
  }
  b.dim('Skruv genom stolpen', `${ys.length} st 5 × ${length} mm`);
  b.note('Förborra 3 mm, annars spricker ändträet.');
}

function beamPlatform(b: JointBuilder, c: BeamPlatformConnection): void {
  const grip = Math.min(PLATE_GRIP, c.beamHeight - 6);
  const [from, to] = [c.points[0], c.points[c.points.length - 1]];
  const n = Math.max(2, Math.ceil((to - from) / 220) + 1);
  let length = 0;
  for (let i = 0; i < n; i++) {
    const at = multiply(c.frame, translation(from + ((to - from) * i) / (n - 1), 0, c.thickness));
    b.seat(c.platform, at, 9, 9);
    length = screwThrough(b, c.platform, c.beam, multiply(at, FLIP), c.thickness, grip);
  }
  b.dim('Skruv genom plattan', `${n} st 5 × ${length} mm`);
}

function cross(b: JointBuilder, c: CrossConnection): void {
  const m = multiply(c.frame, translation(0, 0, -c.lowerHeight));
  const length = screwThrough(b, c.lower, c.upper, m, c.lowerHeight, Math.min(GRIP, c.upperHeight - 6));
  b.dim('Skruv underifrån', `5 × ${length} mm`);
}
