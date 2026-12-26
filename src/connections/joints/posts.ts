import { onPlate } from '../../library/plateShape';
import { multiply, rotationX, transformPoint, translation, type Mat4 } from '../../core/math';
import type { Component } from '../../core/types';
import { engagement, mm, tenonSize, type JointBuilder, type Sink } from '../builder';
import type { EndRef, PostPlatformConnection, SpliceConnection, StackConnection, ThroughConnection } from '../types';
import { looseTenon, lockingPin, socketInBar } from './barEnd';

const FLIP: Mat4 = rotationX(180);
/**
 * Wall around a post that stands on a rimmed plate. It keeps collected water
 * away from the socket and the screw hole, and braces the post.
 */
export function collar(b: JointBuilder, plate: Component, onDeck: Mat4, w: number, d: number, extra = 0): void {
  if (b.inWood(plate.id)) return;
  if (plate.type !== 'platform' || plate.params.lip <= 0) return;
  const { lip } = plate.params;
  const gap = Math.max(b.c, 0.2) + 0.1 + extra;
  const wall = 3.2;
  const x = w / 2 + gap;
  const y = d / 2 + gap;
  const sink = b.on(plate.id);
  sink.add({ k: 'box', b: [-x - wall, x + wall, -y - wall, y + wall, -1, lip] }, onDeck);
  sink.cut({ k: 'box', b: [-x, x, -y, y, 0, lip + 1] }, onDeck);
  b.dim('Vägg runt stolpen', `${mm(wall)} tjock, ${mm(lip)} hög`);
}

const section = (e: EndRef): number => Math.min(e.end.w, e.end.d);

/** Post – platform – post. The posts meet shoulder to shoulder through the plate. */
export function buildStack(b: JointBuilder, c: StackConnection, plate: Component): void {
  collar(b, plate, multiply(c.frame, translation(0, 0, c.thickness)), c.upper.end.w, c.upper.end.d);
  const lo = section(c.lower);
  const hi = section(c.upper);
  const ts = tenonSize(Math.min(lo, hi));
  const engLo = engagement(lo, c.lower.end.solid);
  const engHi = engagement(hi, c.upper.end.solid);
  const h = ts / 2 + b.c;
  b.seat(c.platform, c.frame, Math.max(c.lower.end.w, c.upper.end.w) / 2 + 3, Math.max(c.lower.end.d, c.upper.end.d) / 2 + 3);
  b.on(c.platform).cut({ k: 'box', b: [-h, h, -h, h, -1, c.thickness + 1] }, c.frame);
  joinBars(b, c.frame, c.lower, c.upper, c.thickness, ts, engLo, engHi);
  b.dim('Hål i platta', `${mm(2 * h)} × ${mm(2 * h)}`);
}

export function buildSplice(b: JointBuilder, c: SpliceConnection): void {
  const lo = section(c.lower);
  const hi = section(c.upper);
  const ts = tenonSize(Math.min(lo, hi));
  joinBars(b, c.frame, c.lower, c.upper, 0, ts, engagement(lo, c.lower.end.solid), engagement(hi, c.upper.end.solid));
}

function joinBars(
  b: JointBuilder, f: Mat4, lower: EndRef, upper: EndRef, gap: number, ts: number, engLo: number, engHi: number,
): void {
  const intoLower = multiply(f, FLIP);
  const intoUpper = multiply(f, translation(0, 0, gap));
  let tenon: Sink;
  if (b.env.printer.looseTenons) {
    tenon = looseTenon(b, f, ts, engLo, gap + engHi);
    socketInBar(b, { barId: upper.id, into: intoUpper, section: section(upper), ts, eng: engHi, tenon });
    b.dim('Tapp i övre stolpe', mm(engHi));
  } else {
    tenon = b.on(upper.id);
    integralTenon(tenon, intoLower, ts, engLo, gap);
    b.dim('Fast tapp', `${mm(ts)} × ${mm(ts)} × ${mm(engLo + gap)}`);
  }
  socketInBar(b, { barId: lower.id, into: intoLower, section: section(lower), ts, eng: engLo, tenon });
  b.dim('Tapp i nedre stolpe', mm(engLo));
}

/** Tenon grown on a bar. `m` points in the tenon's direction. */
function integralTenon(bar: Sink, m: Mat4, ts: number, length: number, root: number): void {
  const h = ts / 2;
  bar.add({ k: 'cbox', b: [-h, h, -h, h, -root - 2, length], c: Math.min(1.2, ts / 8) }, m);
}

/** Post that ends against a plate with nothing on the other side. */
export function buildPostPlatform(b: JointBuilder, c: PostPlatformConnection, plate: Component): void {
  const s = section(c.bar);
  if (c.side === 'top') collar(b, plate, multiply(c.frame, FLIP), c.bar.end.w, c.bar.end.d);
  const ts = tenonSize(s);
  const eng = engagement(s, c.bar.end.solid);
  const screwed = b.joint.style === 'screw' || b.joint.style === 'insert';
  const deck = plate.type === 'platform' && plate.params.ribbed ? plate.params.deck : 3;
  // Leave the visible skin whole, or enough material for a screw head.
  const floor = Math.min(c.thickness * 0.5, screwed ? Math.max(deck, 4.6) : Math.max(deck, 2.4));
  const depth = c.thickness - floor;
  const h = ts / 2 + b.c;
  const platform = b.on(c.platform);
  b.seat(c.platform, c.frame, c.bar.end.w / 2 + 3, c.bar.end.d / 2 + 3);
  platform.cut({ k: 'box', b: [-h, h, -h, h, -1, depth] }, c.frame);

  const intoBar = multiply(c.frame, FLIP);
  const tip = depth - 0.4;
  let tenon: Sink;
  if (b.env.printer.looseTenons) {
    tenon = looseTenon(b, c.frame, ts, eng, tip);
    socketInBar(b, { barId: c.bar.id, into: intoBar, section: s, ts, eng, tenon });
    b.dim('Tapp i stolpe', mm(eng));
  } else {
    tenon = b.on(c.bar.id);
    integralTenon(tenon, c.frame, ts, tip, 0);
    b.dim('Fast tapp', `${mm(ts)} × ${mm(ts)} × ${mm(tip)}`);
  }
  if (screwed) {
    const at = multiply(c.frame, translation(0, 0, 0));
    b.countersunk(platform, at, depth - 1, c.thickness);
    const thread = Math.min(eng * 0.35 + tip, 22);
    b.threaded(tenon, multiply(c.frame, translation(0, 0, tip)), thread);
    const len = b.addScrews(floor + 0.4 + thread - 0.5, 1);
    if (b.joint.style === 'insert') b.addPlain('insert', 1);
    b.dim('Skruv genom platta', `${b.screw.size} × ${len}, försänkt`);
  } else if (b.joint.style === 'snap' || b.joint.style === 'pin') {
    b.note('Låset sitter i stolpen. Plattan hålls av tappen och tyngden.');
  }
  b.dim('Tapphål i platta', `${mm(2 * h)} × ${mm(2 * h)} × ${mm(depth)}`);
}

/** Post that passes through a plate; the plate rests on a cross pin or bolt. */
export const buildThrough = (b: JointBuilder, c: ThroughConnection, plate: Component): void => joinThrough(b, c, plate, 0);

/** `extra` is added to the gap around posts of wood, which vary in size. */
export function joinThrough(b: JointBuilder, c: ThroughConnection, plate: Component, extra: number): void {
  collar(b, plate, multiply(c.frame, translation(0, 0, c.thickness)), c.w, c.d, extra);
  const hx = c.w / 2 + b.c + extra;
  const hy = c.d / 2 + b.c + extra;
  b.seat(c.platform, c.frame, hx + 6, hy + 6);
  // A thin wall towards the edge of the plate would only break off.
  const local = multiply(b.env.inverses.get(c.platform)!, c.frame);
  const open = (x: number, y: number): number => {
    const p = transformPoint(local, [x, y, 0]);
    return plate.type === 'platform' && !onPlate(plate.params, p[0], p[1]) ? 60 : 0;
  };
  const cut: [number, number, number, number] = [-hx - open(-hx - 5, 0), hx + open(hx + 5, 0), -hy - open(0, -hy - 5), hy + open(0, hy + 5)];
  b.on(c.platform).cut({ k: 'box', b: [...cut, -1, c.thickness + 1] }, c.frame);
  const bolt = b.joint.style === 'screw' || b.inWood(c.bar);
  const d = bolt ? b.screw.clear : Math.max(5, Math.min(10, Math.round(c.w * 0.22)));
  const half = c.w / 2 + 9;
  // Local Z runs along the post's X, just below the plate, which rests on it.
  const m = multiply(multiply(c.frame, translation(0, 0, -d / 2)), [0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, 0]);
  b.on(c.bar).cut({ k: 'cyl', r: b.hole(d), z0: -half, z1: half }, m);
  if (bolt) {
    b.addScrews(2 * half, 1);
    b.addPlain('nut', 1);
    b.dim('Bärande skruv', `${b.screw.size}, tvärs genom stolpen under plattan`);
  } else {
    lockingPin(b, m, -half, half, d, '', false);
    b.dim('Bärande sprint', `Ø ${mm(d)} × ${mm(2 * half)}`);
  }
  b.dim('Hål i platta', `${mm(2 * hx)} × ${mm(2 * hy)}`);
  b.note('Hela plattans last går genom sprinten. Håll lasten låg eller dela stolpen vid plattan.');
}
