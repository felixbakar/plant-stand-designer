import { clamp, frame, multiply, round, rotationY, translation, type Mat4, type Vec3 } from '../../core/math';
import { mm, type JointBuilder, type Sink } from '../builder';

export interface BarEndJoint {
  barId: string;
  /** Origin on the bar's end face, +Z into the bar. */
  into: Mat4;
  /** Smallest cross-section of the bar. */
  section: number;
  /** Tenon width. */
  ts: number;
  /** Tenon depth in the bar. */
  eng: number;
  /** Where the tenon's holes and bumps go. */
  tenon: Sink;
}

const col = (m: Mat4, i: 0 | 1 | 2): Vec3 => [m[i], m[4 + i], m[8 + i]];

/** Cuts the socket in a bar and locks the tenon with the chosen joint style. */
export function socketInBar(b: JointBuilder, j: BarEndJoint): void {
  const bar = b.on(j.barId);
  const h = j.ts / 2 + b.c;
  bar.cut({ k: 'box', b: [-h, h, -h, h, -1, j.eng + 0.8] }, j.into);

  const origin: Vec3 = [j.into[3], j.into[7], j.into[11]];
  const side = b.env.entryDir(j.barId, origin);
  // +X of this frame points out through the face that the fastener enters.
  const f = frame(origin, col(j.into, 2), side);
  const across = (z: number): Mat4 => multiply(multiply(f, translation(0, 0, z)), rotationY(90));
  const half = j.section / 2;
  const wall = half - j.ts / 2;

  switch (b.joint.style) {
    case 'screw':
    case 'insert': {
      const m = across(j.eng * 0.5);
      b.countersunk(bar, m, 0, half);
      b.threaded(j.tenon, multiply(m, translation(0, 0, j.ts / 2)), j.ts - 2);
      const len = b.addScrews(wall + j.ts - 2.5, 1);
      if (b.joint.style === 'insert') b.addPlain('insert', 1);
      b.dim('Tvärskruv', `${b.screw.size} × ${len}, försänkt`);
      break;
    }
    case 'pin': {
      const d = clamp(Math.round(j.ts * 0.3), 4, 8);
      const z = j.eng * 0.5;
      const r = b.hole(d);
      bar.cut({ k: 'cyl', r, z0: -half - 1, z1: half + 1 }, across(z));
      // The tenon's hole sits slightly closer to the shoulder, so driving the
      // pin pulls the joint tight.
      const draw = 0.2;
      j.tenon.cut({ k: 'cyl', r, z0: -half - 1, z1: half + 1 }, across(z - draw));
      lockingPin(b, across(z), -half, half, d, `:${j.barId}`);
      b.dim('Låssprint', `Ø ${mm(d)} × ${mm(2 * half)}`);
      b.dim('Dragförskjutning', mm(draw));
      break;
    }
    case 'snap': {
      const bump = round(clamp(b.c * 3, 0.5, 0.9), 2);
      const slot = j.eng * 0.85;
      // Finger thickness follows from a 1.2 % strain limit for repeated use.
      const finger = clamp((0.012 * slot * slot) / (1.5 * bump), 1.6, j.ts / 2 - 0.8);
      const gap = j.ts - 2 * finger;
      j.tenon.cut({ k: 'box', b: [-j.ts, j.ts, -gap / 2, gap / 2, j.eng - slot, j.eng + 1] }, f);
      const w = j.ts * 0.3;
      const zc = j.eng - 5;
      for (const s of [1, -1] as const) {
        const y = (v: number): number => s * v;
        const profile = (grow: number): [number, number][] => [
          [zc - 1 - grow, y(j.ts / 2 - 0.4)],
          [zc + 3.2 + grow, y(j.ts / 2 - 0.4)],
          [zc + 0.6 + grow, y(j.ts / 2 + bump + grow)],
          [zc - grow, y(j.ts / 2 + bump + grow)],
        ];
        // Prism frame: X along the tenon, Y across, Z along the bump.
        const pm = multiply(f, [0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, 0]);
        const mirrored = (p: [number, number][]): [number, number][] => p.map(([u, v]): [number, number] => [-u, v]);
        j.tenon.add({ k: 'prism', p: mirrored(profile(0)), z0: -w, z1: w }, pm);
        bar.cut({ k: 'prism', p: mirrored(profile(b.c)), z0: -w - b.c - 0.3, z1: w + b.c + 0.3 }, pm);
      }
      b.dim('Snäpphake', `${mm(bump)} hög, finger ${mm(finger)}`);
      b.note('Klickfästet är svårt att ta isär utan att skada hakarna.');
      break;
    }
    default:
      break;
  }
}

/** D-shaped pin that prints lying on its flat, for full strength across layers. */
export function lockingPin(b: JointBuilder, m: Mat4, from: number, to: number, d: number, suffix: string, head = true): void {
  const r = d / 2 - b.c * 0.5;
  const flat = r * 0.72;
  const pin = b.connector('pin', 'Låssprint', m, [0, 1, 0], suffix);
  const headR = r + 1.8;
  pin.add({ k: 'cyl', r, z0: from, z1: to + 0.5 }, m);
  if (head) pin.add({ k: 'cyl', r: headR, z0: to + 0.1, z1: to + 2.4 }, m);
  pin.cut({ k: 'box', b: [-headR - 1, headR + 1, -headR - 1, -flat, from - 1, to + 4] }, m);
}

/** Tenon that is printed separately, chamfered at both ends. */
export function looseTenon(b: JointBuilder, pose: Mat4, ts: number, below: number, above: number): Sink {
  const t = b.connector('tenon', 'Lös tapp', pose, [1, 0, 0]);
  const h = ts / 2;
  const mid = (above - below) / 2;
  const chamfer = Math.min(1.2, ts / 8);
  t.add({ k: 'cbox', b: [-h, h, -h, h, mid, above], c: chamfer }, pose);
  // Same half, turned over: x stays, y and z change sign.
  t.add({ k: 'cbox', b: [-h, h, -h, h, -mid, below], c: chamfer }, multiply(pose, [1, 0, 0, 0, 0, -1, 0, 0, 0, 0, -1, 0]));
  b.dim('Lös tapp', `${mm(ts)} × ${mm(ts)} × ${mm(above + below)}`);
  return t;
}
