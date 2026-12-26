import type { Hardware } from '../connections/types';
import type { Component, ComponentOf, PlatformParams } from '../core/types';
import { lipWidth, plateOutline } from './plateShape';
import { isWood } from './stock';

/**
 * A tray without a printer: a plywood floor, a strip of 21 × 43 mm on edge all
 * around it, and pond liner inside that keeps the water in.
 */
export const TRAY = { floor: 12, rimWidth: 21, rimHeight: 43 };
const SCREW_SPACING = 180;

export const isWoodTray = (c: Component | undefined): c is ComponentOf<'platform'> => c?.type === 'platform' && isWood(c) && c.params.lip > 0;

const signed = (v: number): number => (v > 0 ? 1 : -1);

/**
 * Lengths of the strips, butted together in the corners. Strips along the width
 * run the full length and those along the depth fit between them.
 */
export function rimPieces(p: PlatformParams): number[] {
  const w = lipWidth(p);
  const pts = plateOutline(p);
  const n = pts.length;
  const convex = pts.map((b, i) => {
    const a = pts[(i + n - 1) % n];
    const c = pts[(i + 1) % n];
    return signed((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) > 0;
  });
  return pts.map((a, i) => {
    const b = pts[(i + 1) % n];
    const along = Math.abs(b[0] - a[0]);
    const ends = [convex[i], convex[(i + 1) % n]];
    if (along > 1e-6) return along + ends.filter((c) => !c).length * w;
    return Math.abs(b[1] - a[1]) - ends.filter((c) => c).length * w;
  }).sort((a, b) => b - a);
}

/** Screws from below, through the floor and into the strips. */
export function trayHardware(components: Component[]): Hardware[] {
  const count = components.filter(isWoodTray).reduce((s, c) => s + rimPieces(c.params).reduce((n, l) => n + Math.max(2, Math.ceil(l / SCREW_SPACING)), 0), 0);
  return count > 0 ? [{ kind: 'woodscrew', size: '4', length: 40, count }] : [];
}

/** Liner for one tray, large enough to fold up over the rim, mm. */
export const linerSize = (p: PlatformParams): [number, number] => {
  const up = 2 * (p.lip + 40);
  return [Math.max(p.width, p.depth) + up, Math.min(p.width, p.depth) + up];
};
