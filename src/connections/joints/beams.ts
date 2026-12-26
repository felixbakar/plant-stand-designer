import { clamp, multiply, rotationX, rotationY, round, translation, type Vec3 } from '../../core/math';
import { mm, tenonSize, type JointBuilder, type Sink } from '../builder';
import type { BeamPlatformConnection, CrossConnection, SocketConnection, TeeConnection } from '../types';
import { lockingPin } from './barEnd';

/** Vertical screw offsets per host face, as a fraction of the beam height. */
const SLOT_OFFSET = [0.3, -0.3, 0.08, -0.12];

/**
 * End of a beam against the side of a post or another beam. The tenon is flush
 * with the beam's underside so that the beam prints without support.
 */
export function buildTee(b: JointBuilder, c: TeeConnection): void {
  const beam = b.on(c.bar.id);
  const host = b.on(c.host);
  const { w, d: h } = c.bar.end;
  const tw = round(clamp(Math.min(w * 0.55, c.hostWidth * 0.4), 6, 24), 1);
  // Two beams can enter from neighbouring faces without meeting in the middle.
  const depth = round(clamp(Math.min(c.hostDepth * 0.42, c.hostDepth / 2 - tw / 2 - 0.8), 4, 16), 1);
  const f = c.frame;

  if (b.joint.style === 'dovetail') {
    const flare = Math.tan((15 * Math.PI) / 180);
    const core = Math.min(c.hostDepth, c.hostWidth) / 2;
    const base = round(Math.min(w * 0.6, c.hostWidth * 0.4), 1);
    // Tongues from two neighbouring faces must clear each other inside the post.
    const deep = round(Math.max(4, Math.min(depth, (core - 1 - base / 2) / (1 + flare))), 1);
    const tip = base + 2 * deep * flare;
    const tall = (h - 3) / 2;
    // Prism frame: X stays, Y points into the host, Z runs down the beam.
    const pm = multiply(f, rotationX(90));
    const outline = (grow: number): [number, number][] => [
      [-base / 2 - grow, -1.5],
      [base / 2 + grow, -1.5],
      [base / 2 + grow, 0],
      [tip / 2 + grow, deep + grow],
      [-tip / 2 - grow, deep + grow],
      [-base / 2 - grow, 0],
    ];
    beam.add({ k: 'prism', p: outline(0), z0: h / 2 - tall, z1: h / 2 }, pm);
    host.cut({ k: 'prism', p: outline(b.c), z0: h / 2 - tall - 0.5, z1: h / 2 + 0.05 }, pm);
    const entry = tip / 2 + b.c + 0.2;
    host.cut({ k: 'box', b: [-entry, entry, -h / 2 + tall + 0.2, -h / 2 + 2 * tall + 1, -1, deep + b.c] }, f);
    b.dim('Laxstjärt', `${mm(base)} / ${mm(tip)} bred, ${mm(deep)} djup, ${mm(tall)} hög`);
    b.dim('Vinkel', '15°');
    b.note(`Sätt in regeln ${mm(tall)} för högt och tryck den nedåt tills den låser.`);
    return;
  }

  const top = h / 2 - Math.max(3, h * 0.18);
  beam.add({ k: 'box', b: [-tw / 2, tw / 2, -h / 2, top, -2, depth - 0.3] }, f);
  host.cut({ k: 'box', b: [-tw / 2 - b.c, tw / 2 + b.c, -h / 2 - 0.05, top + b.c, -1, depth] }, f);
  b.dim('Tapp', `${mm(tw)} × ${mm(top + h / 2)} × ${mm(depth - 0.3)}`);

  const y = clamp(SLOT_OFFSET[c.slot] * h, -h / 2 + 5, top - 4);
  if (b.joint.style === 'screw' || b.joint.style === 'insert') {
    const at = multiply(f, translation(0, y, 0));
    b.countersunk(host, at, depth - 1, c.hostDepth);
    const thread = b.joint.style === 'insert' ? b.screw.insertDepth + 6 : 18;
    b.threaded(beam, multiply(at, translation(0, 0, depth - 0.3)), thread);
    const len = b.addScrews(c.hostDepth - depth + thread, 1);
    if (b.joint.style === 'insert') b.addPlain('insert', 1);
    b.dim('Skruv genom stolpen', `${b.screw.size} × ${len}, försänkt`);
  } else if (b.joint.style === 'pin') {
    const d = clamp(Math.round(depth * 0.45), 3, 5);
    const half = c.hostWidth / 2;
    // The pin enters from a side face without a beam and stops inside the post.
    const x: Vec3 = [f[0], f[4], f[8]];
    const back: Vec3 = [-x[0], -x[1], -x[2]];
    const turn = b.env.isFree(c.host, x) || !b.env.isFree(c.host, back) ? 90 : -90;
    const cross = multiply(multiply(f, translation(0, y, depth * 0.55)), rotationY(turn));
    const end = -tw / 2 - 3;
    const r = b.hole(d);
    host.cut({ k: 'cyl', r, z0: end - 0.5, z1: half + 1 }, cross);
    // Shifted towards the beam, so that driving the pin pulls the joint tight.
    beam.cut({ k: 'cyl', r, z0: -tw, z1: tw }, multiply(multiply(f, translation(0, y, depth * 0.55 - 0.15)), rotationY(turn)));
    lockingPin(b, cross, end, half, d, '');
    b.dim('Låssprint', `Ø ${mm(d)} × ${mm(half - end)}`);
  }
}

/** Bar end inside a coupling. The socket itself belongs to the coupling. */
export function buildSocket(b: JointBuilder, c: SocketConnection): void {
  const bar = b.on(c.bar.id);
  const coupling = b.on(c.coupling);
  const { frame: f, socket: s } = c;
  const mid = s.reach - Math.min(c.inserted, s.reach) * 0.55;
  const half = s.w / 2;
  const across = multiply(multiply(f, translation(0, 0, mid)), rotationY(90));
  const outer = half + b.c + s.wall;
  b.dim('Insticksdjup', mm(c.inserted));
  if (b.inWood(c.bar.id)) {
    const grip = Math.min(s.w - 6, 25);
    b.countersunk(coupling, across, half - 1, outer);
    bar.cut({ k: 'cyl', r: 1.25, z0: half - grip, z1: half + 1 }, across);
    b.dim('Träskruv', `4 × ${b.addWoodScrews(4, s.wall + grip, 1)} mm`);
    return;
  }
  if (b.joint.style === 'screw' || b.joint.style === 'insert') {
    b.countersunk(coupling, across, half - 1, outer);
    const thread = Math.min(s.w - 4, 18);
    b.threaded(bar, multiply(across, translation(0, 0, half)), thread);
    const len = b.addScrews(s.wall + thread, 1);
    if (b.joint.style === 'insert') b.addPlain('insert', 1);
    b.dim('Skruv', `${b.screw.size} × ${len}, försänkt`);
  } else if (b.joint.style === 'pin') {
    const d = clamp(Math.round(s.w * 0.18), 4, 7);
    const r = b.hole(d);
    coupling.cut({ k: 'cyl', r, z0: -outer - 1, z1: outer + 1 }, across);
    bar.cut({ k: 'cyl', r, z0: -outer - 1, z1: outer + 1 }, multiply(across, translation(0.15, 0, 0)));
    lockingPin(b, across, -outer, outer, d, '');
    b.dim('Låssprint', `Ø ${mm(d)} × ${mm(2 * outer)}`);
  }
}

/** Beam lying against a plate, fastened from the deck or located with pegs. */
export function buildBeamPlatform(b: JointBuilder, c: BeamPlatformConnection): void {
  const beam: Sink = b.on(c.beam);
  const plate = b.on(c.platform);
  const screwed = b.joint.style !== 'tenon';
  if (c.sunk > 0) {
    const [from, to] = c.range;
    const half = c.beamWidth / 2;
    // Solid sides, so that the groove holds the beam and stiffens the plate.
    b.seat(c.platform, multiply(c.frame, translation((from + to) / 2, 0, 0)), (to - from) / 2 + c.beamWidth, half + b.c + 6);
    const end = c.beamLength / 2 + b.c + 0.3;
    plate.cut({ k: 'box', b: [-end, end, -half - b.c, half + b.c, -c.sunk - 1, 0] }, c.frame);
    b.dim('Spår i plattan', `${mm(2 * (half + b.c))} brett, ${mm(c.sunk)} djupt`);
  }
  for (const x of c.points) {
    const m = multiply(c.frame, translation(x, 0, 0));
    if (screwed) {
      b.seat(c.platform, m, 9, 9);
      b.countersunk(plate, m, -1, c.thickness);
      const thread = Math.min(c.beamHeight - 4, b.joint.style === 'insert' ? b.screw.insertDepth + 6 : 16);
      b.threaded(beam, m, thread);
      b.addScrews(c.thickness + thread, 1);
      if (b.joint.style === 'insert') b.addPlain('insert', 1);
    } else {
      const ps = Math.min(tenonSize(c.beamWidth), 14);
      const depth = Math.max(4, c.thickness - 4);
      b.seat(c.platform, m, ps / 2 + 4, ps / 2 + 4);
      const h = ps / 2 + b.c;
      plate.cut({ k: 'box', b: [-h, h, -h, h, -1, depth] }, m);
      beam.add({ k: 'cbox', b: [-ps / 2, ps / 2, -ps / 2, ps / 2, -2, depth - 0.4], c: 0.8 }, m);
    }
  }
  b.dim('Fästpunkter', `${c.points.length} st`);
  if (screwed) b.dim('Skruv', `${b.screw.size}, försänkt i plattan`);
}

/** Beam resting on another beam, fastened from below. */
export function buildCross(b: JointBuilder, c: CrossConnection): void {
  const lower = b.on(c.lower);
  const upper = b.on(c.upper);
  // Leaves room for the screws that come from the plate above.
  const deep = Math.min(16, c.upperHeight * 0.42);
  if (b.joint.style === 'tenon') {
    const ps = Math.min(tenonSize(c.width), 12);
    const depth = Math.min(8, deep);
    const h = ps / 2 + b.c;
    upper.cut({ k: 'box', b: [-h, h, -h, h, -1, depth] }, c.frame);
    lower.add({ k: 'cbox', b: [-ps / 2, ps / 2, -ps / 2, ps / 2, -2, depth - 0.4], c: 0.8 }, c.frame);
    b.dim('Styrtapp', `${mm(ps)} × ${mm(ps)} × ${mm(depth - 0.4)}`);
    return;
  }
  const down = multiply(c.frame, rotationX(180));
  b.countersunk(lower, down, -1, c.lowerHeight);
  const thread = b.joint.style === 'insert' ? Math.min(deep, b.screw.insertDepth + 6) : deep;
  b.threaded(upper, multiply(down, translation(0, 0, 0)), thread);
  const len = b.addScrews(c.lowerHeight + thread, 1);
  if (b.joint.style === 'insert') b.addPlain('insert', 1);
  b.dim('Skruv underifrån', `${b.screw.size} × ${len}, försänkt`);
}
