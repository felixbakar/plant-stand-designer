import type { PlatformParams, PrinterSettings } from '../core/types';

export interface Section {
  /** Second moment of area, mm⁴. */
  inertia: number;
  /** Distance from the neutral axis to the most stressed fibre, mm. */
  edge: number;
}

/** Cross-section of a plate that bends along the given axis. */
export function plateSection(p: PlatformParams, along: 'x' | 'y'): Section {
  const width = along === 'x' ? p.depth : p.width;
  if (!p.ribbed) {
    return { inertia: (width * p.thickness ** 3) / 12, edge: p.thickness / 2 };
  }
  const rim = Math.max(4, p.ribWidth * 1.5);
  const bays = Math.max(1, Math.round((width - 2 * rim) / p.ribSpacing));
  const web = 2 * rim + (bays - 1) * p.ribWidth;
  const hw = p.thickness - p.deck;
  const drained = p.drainage === 'none' ? 1 : Math.max(0.6, 1 - p.drainSize / p.ribSpacing);
  const aDeck = width * p.deck * drained;
  const aWeb = web * hw;
  const zDeck = hw + p.deck / 2;
  const zWeb = hw / 2;
  const z = (aDeck * zDeck + aWeb * zWeb) / (aDeck + aWeb);
  const inertia =
    (width * drained * p.deck ** 3) / 12 + aDeck * (zDeck - z) ** 2 + (web * hw ** 3) / 12 + aWeb * (z - zWeb) ** 2;
  return { inertia, edge: Math.max(z, p.thickness - z) };
}

/** Solid-equivalent area and inertia of a printed bar with sparse infill. */
export function barSection(w: number, h: number, p: PrinterSettings): { area: number; inertia: number; edge: number } {
  const t = Math.min(p.walls * p.nozzle * 1.05, w / 2, h / 2);
  const iw = Math.max(0, w - 2 * t);
  const ih = Math.max(0, h - 2 * t);
  const core = Math.min(1, p.infill / 100) * 0.6;
  return {
    area: w * h - iw * ih * (1 - core),
    inertia: (w * h ** 3 - iw * ih ** 3 * (1 - core)) / 12,
    edge: h / 2,
  };
}
