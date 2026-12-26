import { clamp, invertRigid, multiply, round, type Mat4, type Vec3 } from '../core/math';
import type { Component, Feature, FeatureSet, JointChoice, PrinterSettings, Seat, Shape } from '../core/types';
import { isWood } from '../library/stock';
import { SCREWS, screwLength, woodScrewLength, type ScrewSpec } from './fits';
import type { ConnectorPart, Hardware, JointDimension } from './types';

/** Receives shapes in world space and stores them in the owner's own space. */
export interface Sink {
  add: (s: Shape, world: Mat4) => void;
  cut: (s: Shape, world: Mat4) => void;
}

export const mm = (v: number, decimals = 1): string => `${round(v, decimals).toString().replace('.', ',')} mm`;

/** Values shared by all joints of a project. */
export interface JointEnv {
  printer: PrinterSettings;
  components: Map<string, Component>;
  inverses: Map<string, Mat4>;
  features: Map<string, FeatureSet>;
  /** World direction that a cross fastener in this bar should enter from. */
  entryDir: (barId: string, at: Vec3) => Vec3;
  /** Is the bar's face in this direction free from beams and brackets? */
  isFree: (barId: string, dir: Vec3) => boolean;
}

/** Collects the geometry, fasteners and dimensions of a single joint. */
export class JointBuilder {
  readonly connectors: ConnectorPart[] = [];
  readonly hardware: Hardware[] = [];
  readonly dimensions: JointDimension[] = [];
  readonly notes: string[] = [];
  readonly screw: ScrewSpec;

  constructor(
    readonly env: JointEnv,
    readonly key: string,
    readonly joint: JointChoice,
    /** Clearance per side. */
    readonly c: number,
  ) {
    this.screw = SCREWS[env.printer.screw];
  }

  private set(id: string): FeatureSet {
    let s = this.env.features.get(id);
    if (!s) {
      s = { features: [], seats: [] };
      this.env.features.set(id, s);
    }
    return s;
  }

  /** Sink for a component. */
  on(id: string): Sink {
    const inv = this.env.inverses.get(id)!;
    const put = (op: Feature['op']) => (s: Shape, world: Mat4): void => {
      this.set(id).features.push({ op, s, m: multiply(inv, world) });
    };
    return { add: put('add'), cut: put('cut') };
  }

  /** Makes a rectangle of a platform solid through its whole thickness. */
  seat(platform: string, world: Mat4, halfX: number, halfY: number): void {
    const m = multiply(this.env.inverses.get(platform)!, world);
    const ex = Math.abs(m[0]) * halfX + Math.abs(m[1]) * halfY;
    const ey = Math.abs(m[4]) * halfX + Math.abs(m[5]) * halfY;
    const s: Seat = [m[3] - ex, m[3] + ex, m[7] - ey, m[7] + ey];
    this.set(platform).seats.push(s);
  }

  /** Starts a separately printed connector. Its frame is the given world pose. */
  connector(role: ConnectorPart['role'], label: string, pose: Mat4, printUp: Vec3, suffix = ''): Sink {
    const part: ConnectorPart = { id: `${this.key}#${role}${suffix}`, role, label, pose, features: [], printUp };
    this.connectors.push(part);
    const inv = invertRigid(pose);
    const put = (op: Feature['op']) => (s: Shape, world: Mat4): void => {
      part.features.push({ op, s, m: multiply(inv, world) });
    };
    return { add: put('add'), cut: put('cut') };
  }

  dim(label: string, value: string): void {
    this.dimensions.push({ label, value });
  }

  note(text: string): void {
    if (!this.notes.includes(text)) this.notes.push(text);
  }

  addScrews(available: number, count: number): number {
    const length = screwLength(available);
    const same = this.hardware.find((h) => h.kind === 'screw' && h.length === length);
    if (same) same.count += count;
    else this.hardware.push({ kind: 'screw', size: this.screw.size, length, count });
    return length;
  }

  /** Wood screws come in fixed lengths; the longest that does not poke out is used. */
  addWoodScrews(size: 4 | 5, available: number, count: number): number {
    const length = woodScrewLength(available);
    this.push({ kind: 'woodscrew', size: String(size) as '4' | '5', length, count });
    return length;
  }

  addDowels(size: 8 | 10, length: number, count: number): void {
    this.push({ kind: 'dowel', size: String(size) as '8' | '10', length, count });
  }

  private push(h: Hardware): void {
    const same = this.hardware.find((x) => x.kind === h.kind && x.size === h.size && x.length === h.length);
    if (same) same.count += h.count;
    else this.hardware.push(h);
  }

  /** Clearance hole and countersink for a 5 mm wood screw. The head sits at z = surface, facing +Z. */
  woodCountersunk(sink: Sink, m: Mat4, surface: number): void {
    sink.cut({ k: 'cyl', r: 2.7, z0: -1, z1: surface + 1 }, m);
    sink.cut({ k: 'cone', r0: 2.7, r1: 5.2, z0: surface - 2.5, z1: surface + 0.2 }, m);
  }

  addPlain(kind: 'insert' | 'nut', count: number): void {
    const same = this.hardware.find((h) => h.kind === kind);
    if (same) same.count += count;
    else this.hardware.push({ kind, size: this.screw.size, count });
  }

  /** Radius of a printed hole for the wanted diameter. */
  hole(diameter: number): number {
    return (diameter + this.env.printer.holeCompensation) / 2;
  }

  /** Clearance hole with a 90° countersink. The head sits at z = surface, facing +Z. */
  countersunk(sink: Sink, m: Mat4, from: number, surface: number): void {
    const r = this.hole(this.screw.clear);
    const head = this.hole(this.screw.head);
    sink.cut({ k: 'cyl', r, z0: from, z1: surface + 1 }, m);
    sink.cut({ k: 'cone', r0: r, r1: head + 0.2, z0: surface - (head - r), z1: surface + 0.2 }, m);
  }

  /** Is this part cut from wood? Screws into it are then wood screws. */
  inWood(id: string): boolean {
    return isWood(this.env.components.get(id));
  }

  /** Threaded side of a screw joint: pilot hole or insert pocket opening at z = 0 towards +Z. */
  threaded(sink: Sink, m: Mat4, depth: number, overshoot = 1): void {
    if (this.joint.style === 'insert') {
      const pocket = Math.min(this.screw.insertDepth, depth - 1);
      sink.cut({ k: 'cyl', r: this.screw.insert / 2, z0: -pocket, z1: overshoot }, m);
      if (depth > pocket + 0.5) sink.cut({ k: 'cyl', r: this.hole(this.screw.clear), z0: -depth, z1: -pocket + 0.5 }, m);
    } else {
      sink.cut({ k: 'cyl', r: this.hole(this.screw.pilot), z0: -depth, z1: overshoot }, m);
    }
  }
}

/** Square tenon that leaves a sound wall around its socket. */
export function tenonSize(section: number): number {
  return round(Math.max(6, section - 2 * clamp(section * 0.2, 3.6, 10)), 1);
}

/** How deep a tenon goes into a bar. */
export function engagement(section: number, solid: number): number {
  return round(Math.min(clamp(section * 0.85, 14, 40), Math.max(8, solid * 0.45)), 1);
}
