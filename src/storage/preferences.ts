import type { Prices } from '../export/cost';

/** Small per-device settings. Losing them is harmless, so localStorage is fine. */
export interface Preferences {
  theme: 'auto' | 'light' | 'dark';
  grid: number;
  snap: boolean;
  showGrid: boolean;
  linked: boolean;
  introSeen: boolean;
  /** Prices that the user has changed, see export/cost.ts. */
  prices: Partial<Prices>;
}

const KEY = 'plant-stand-designer.preferences';

const DEFAULTS: Preferences = { theme: 'auto', grid: 5, snap: true, showGrid: true, linked: true, introSeen: false, prices: {} };

export function readPreferences(): Preferences {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return { ...DEFAULTS, ...(raw as Partial<Preferences>) };
  } catch {
    return DEFAULTS;
  }
}

export function writePreferences(p: Preferences): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // Private browsing: settings last for this visit only.
  }
}
