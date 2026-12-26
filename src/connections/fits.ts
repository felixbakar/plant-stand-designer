import type { ConnectionKind, JointChoice, JointStyle, Mount, PrinterSettings, ScrewSize } from '../core/types';

/** Joint styles that belong to each way of mounting. */
export const STYLES_BY_MOUNT: Record<Mount, JointStyle[]> = {
  press: ['tenon', 'dovetail'],
  loose: ['tenon', 'dovetail'],
  screw: ['screw', 'insert'],
  lock: ['pin', 'snap'],
};

/** Joint styles that can be built for each kind of connection. */
export const STYLES_BY_KIND: Record<ConnectionKind, JointStyle[]> = {
  stack: ['tenon', 'screw', 'insert', 'snap', 'pin'],
  'post-platform': ['tenon', 'screw', 'insert', 'snap', 'pin'],
  through: ['screw', 'pin'],
  splice: ['tenon', 'screw', 'insert', 'snap', 'pin'],
  tee: ['tenon', 'dovetail', 'screw', 'insert', 'pin'],
  socket: ['tenon', 'screw', 'insert', 'pin'],
  'beam-platform': ['tenon', 'screw', 'insert'],
  cross: ['tenon', 'screw', 'insert'],
  edge: ['dovetail', 'screw'],
  flange: ['screw', 'insert'],
};

export function stylesFor(kind: ConnectionKind, mount: Mount): JointStyle[] {
  return STYLES_BY_MOUNT[mount].filter((s) => STYLES_BY_KIND[kind].includes(s));
}

export const mountsFor = (kind: ConnectionKind): Mount[] =>
  (['press', 'loose', 'screw', 'lock'] as Mount[]).filter((m) => stylesFor(kind, m).length > 0);

/**
 * Resolves the wanted joint to one that the connection supports, staying as
 * close to the wish as possible.
 */
export function resolveJoint(kind: ConnectionKind, wish: JointChoice): JointChoice {
  const direct = stylesFor(kind, wish.mount);
  if (direct.includes(wish.style)) return wish;
  if (direct.length > 0) return { mount: wish.mount, style: direct[0] };
  const mount = mountsFor(kind).includes('screw') ? 'screw' : mountsFor(kind)[0];
  return { mount, style: stylesFor(kind, mount)[0] };
}

/** Clearance per side in millimetres. */
export function clearance(mount: Mount, p: PrinterSettings): number {
  if (mount === 'press') return p.tolerance * p.pressFactor;
  if (mount === 'loose') return p.tolerance * p.looseFactor;
  return p.tolerance;
}

export interface ScrewSpec {
  size: ScrewSize;
  /** Thread diameter. */
  d: number;
  /** Clearance hole diameter. */
  clear: number;
  /** Pilot hole for a screw that cuts its own thread in plastic. */
  pilot: number;
  /** Heat-set insert hole diameter and depth. */
  insert: number;
  insertDepth: number;
  /** Countersunk head diameter (ISO 10642, rounded up). */
  head: number;
}

export const SCREWS: Record<ScrewSize, ScrewSpec> = {
  M3: { size: 'M3', d: 3, clear: 3.4, pilot: 2.6, insert: 4.2, insertDepth: 6.5, head: 6.4 },
  M4: { size: 'M4', d: 4, clear: 4.5, pilot: 3.4, insert: 5.6, insertDepth: 8.5, head: 8.4 },
  M5: { size: 'M5', d: 5, clear: 5.5, pilot: 4.3, insert: 6.6, insertDepth: 10, head: 10.4 },
};

const STANDARD_LENGTHS = [8, 10, 12, 16, 20, 25, 30, 35, 40, 45, 50, 60, 70, 80, 90, 100];

const WOOD_LENGTHS = [20, 25, 30, 35, 40, 50, 60, 70, 80, 90, 100, 120, 140];

/** Longest wood screw from the shelf that stays inside the available length. */
export const woodScrewLength = (available: number): number => WOOD_LENGTHS.reduce((best, l) => (l <= available + 0.01 ? l : best), WOOD_LENGTHS[0]);

/** Longest standard screw that does not exceed the available length. */
export function screwLength(available: number): number {
  let best = STANDARD_LENGTHS[0];
  for (const l of STANDARD_LENGTHS) if (l <= available + 0.01) best = l;
  return best;
}
