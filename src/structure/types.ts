import type { MaterialId } from '../core/types';

export type Severity = 'error' | 'warning' | 'info';

/** Change that the app can make to resolve an issue. */
export type Fix =
  | { type: 'corner-posts'; platform: string }
  | { type: 'centre-post'; platform: string }
  | { type: 'wall-brackets' }
  | { type: 'straighten' }
  | { type: 'consoles'; platform: string }
  | { type: 'bearer'; platform: string }
  | { type: 'move-beam'; beam: string; z: number }
  | { type: 'bring-in'; posts: string[] }
  | { type: 'thicken'; platform: string; thickness: number }
  | { type: 'side-beams'; axis: 'x' | 'y' }
  | { type: 'resize-post'; post: string; width: number }
  | { type: 'material'; material: MaterialId }
  | { type: 'select'; ids: string[] };

export interface Issue {
  id: string;
  severity: Severity;
  title: string;
  detail: string;
  components: string[];
  fix?: { label: string; action: Fix };
}

export interface SupportPoint {
  /** Component that carries the load, or 'ground'. */
  by: string;
  x: number;
  y: number;
  /** Newton. Negative means that the support would have to hold the plate down. */
  force: number;
}

export interface PlatformCheck {
  id: string;
  /** Plants on this plate, kg. */
  load: number;
  /** Everything the plate carries including posts standing on it, N. */
  total: number;
  supports: SupportPoint[];
  onGround: boolean;
  /** Longest unsupported stretch along each axis, mm. */
  spanX: number;
  spanY: number;
  overhang: number;
  stress: number;
  /** Stress relative to the long-term limit. */
  utilisation: number;
  /** Deflection when loaded, and after years of creep, mm. */
  deflection: number;
  deflectionLater: number;
}

export interface BarCheck {
  id: string;
  /** Axial force for posts, transverse for beams, N. */
  force: number;
  stress: number;
  /** Buckling resistance, N (posts only). */
  buckling?: number;
  utilisation: number;
  carries: boolean;
}

export interface Stability {
  /** Height of the combined centre of gravity, mm. */
  centre: [number, number, number];
  /** Tilt at which the stand tips over, degrees. */
  tipAngle: number;
  /** Sideways push at the top that tips the stand, N. */
  tipForce: number;
  height: number;
  baseWidth: number;
}

export interface Analysis {
  /** Plants, kg. */
  plantLoad: number;
  /** Printed parts, kg. */
  selfWeight: number;
  allowable: number;
  platforms: PlatformCheck[];
  posts: BarCheck[];
  beams: BarCheck[];
  stability: Stability | null;
  issues: Issue[];
  assumptions: string[];
}
