import type { Component } from '../core/types';

/** Planed timber that Swedish builders' merchants sell by the metre. */
export interface Timber {
  id: string;
  /** Narrow and wide side, mm. */
  a: number;
  b: number;
  /** Usual shop length, mm. */
  length: number;
  /** Kronor per metre. Rounded from shop prices in December 2026. */
  price: number;
}

export interface Sheet {
  id: string;
  label: string;
  thickness: number;
  width: number;
  length: number;
  /** Kronor per sheet. */
  price: number;
}

export const TIMBER: Timber[] = [
  { id: '45x45', a: 45, b: 45, length: 2500, price: 17.5 },
  { id: '45x70', a: 45, b: 70, length: 2500, price: 26.5 },
  { id: '28x70', a: 28, b: 70, length: 3600, price: 18.5 },
  { id: '33x33', a: 33, b: 33, length: 3300, price: 54 },
  { id: '21x43', a: 21, b: 43, length: 2400, price: 33 },
];

export const SHEETS: Sheet[] = [
  { id: '12', label: 'Plywood', thickness: 12, width: 1200, length: 2500, price: 399 },
  { id: '15', label: 'Plywood', thickness: 15, width: 900, length: 2500, price: 459 },
  { id: '18', label: 'Plywood', thickness: 18, width: 1200, length: 2500, price: 549 },
  { id: '21', label: 'Plywood', thickness: 21, width: 1200, length: 2500, price: 769 },
];

/** Shelf boards of laminated pine. For a few shelves they cost far less than a whole sheet. */
export const SHELF_BOARDS: Sheet[] = (
  [
    [200, 1200, 119],
    [200, 2000, 209],
    [300, 800, 139],
    [300, 1200, 159],
    [300, 2000, 349],
    [400, 1200, 199],
    [400, 2000, 329],
    [500, 1200, 359],
    [500, 2000, 549],
    [600, 800, 279],
    [600, 1200, 429],
    [600, 2000, 649],
    [600, 2400, 799],
  ] as const
).map(([width, length, price]) => ({ id: `18-${width}x${length}`, label: 'Limfogad furu', thickness: 18, width, length, price }));

/** Parts that are cut from wood. Everything else is printed. */
export const isWood = (c: Component | undefined): boolean => c?.make === 'wood' && (c.type === 'post' || c.type === 'beam' || c.type === 'platform');

export const canBeWood = (c: Component): boolean => c.type === 'post' || c.type === 'beam' || c.type === 'platform';

export const timberFor = (w: number, h: number): Timber | undefined => TIMBER.find((t) => (Math.abs(t.a - w) < 0.6 && Math.abs(t.b - h) < 0.6) || (Math.abs(t.a - h) < 0.6 && Math.abs(t.b - w) < 0.6));
export const sheetFor = (thickness: number): Sheet | undefined => SHEETS.find((s) => Math.abs(s.thickness - thickness) < 0.6);

export const timberLabel = (t: Timber): string => `${t.a} × ${t.b}`;
