import { clamp, multiply, rotationX, rotationY, round, translation } from '../../core/math';
import { mm, tenonSize, type JointBuilder, type Sink } from '../builder';
import type { BeamPlatformConnection, SocketConnection, TeeConnection } from '../types';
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
    const base = Math.min(w * 0.6, c.hostWidth * 0.45);
    const tip = base + 2 * depth * Math.tan((15 * Math.PI) / 180);
    const tall = (h - 3) / 2;
    // Prism frame: X stays, Y points into the host, Z runs down the beam.
    const pm = multiply(f, rotationX(90));
    const outline = (grow: number): [number, number][] => [
      [-base / 2 - grow, -1.5],
      [base / 2 + grow, -1.5],
      [base / 2 + grow, 0],
      [tip / 2 + grow, depth + grow],
      [-tip / 2 - grow, depth + grow],
      [-base / 2 - grow, 0],
    ];
    beam.add({ k: 'prism', p: outline(0), z0: h / 2 - tall, z1: h / 2 }, pm);
    host.cut({ k: 'prism', p: outline(b.c), z0: h / 2 - tall - 0.5, z1: h / 2 + 0.05 }, pm);
    const entry = tip / 2 + b.c + 0.2;
    host.cut({ k: 'box', b: [-entry, entry, -h / 2 + tall + 0.2, -h / 2 + 2 * tall + 1, -1, depth + b.c] }, f);
    b.dim('Laxstjärt', `${mm(base)} / ${mm(tip)} bred, ${mm(depth)} djup, ${mm(tall)} hög`);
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
    const cross = multiply(multiply(f, translation(0, y, depth * 0.55)), rotationY(90));
    const r = b.hole(d);
    host.cut({ k: 'cyl', r, z0: -half - 1, z1: half + 1 }, cross);
    beam.cut({ k: 'cyl', r, z0: -tw, z1: tw }, multiply(cross, translation(0.15, 0, 0)));
    lockingPin(b, cross, half, d, '');
    b.dim('Låssprint', `Ø ${mm(d)} × ${mm(2 * half)}`);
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
    lockingPin(b, across, outer, d, '');
    b.dim('Låssprint', `Ø ${mm(d)} × ${mm(2 * outer)}`);
  }
}

/** Beam lying against a plate, fastened from the deck or located with pegs. */
export function buildBeamPlatform(b: JointBuilder, c: BeamPlatformConnection): void {
  const beam: Sink = b.on(c.beam);
  const plate = b.on(c.platform);
  const screwed = b.joint.style !== 'tenon';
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
