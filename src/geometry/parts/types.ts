import type { Mat4 } from '../../core/math';
import type { ComponentType, Feature, ParamsByType, Seat } from '../../core/types';
import type { Solid } from '../kernel/csg';

/** Everything that decides the shape of one component. Also the cache key. */
export type PartRequest = {
  [T in ComponentType]: {
    kind: T;
    params: ParamsByType[T];
    features: Feature[];
    seats: Seat[];
    /** Clearance used by sliding parts inside the component. */
    clearance: number;
    holeCompensation: number;
    /** Positions along a bar where it should not be divided, such as seams in the plate above. */
    avoid?: number[];
    /** Usable print volume, or null when parts must not be divided. */
    bed: [number, number, number] | null;
  };
}[ComponentType];

export interface ConnectorRequest {
  kind: 'connector';
  features: Feature[];
  /** Print orientation as a rotation from part space to the bed. */
  print: Mat4;
}

export type AnyRequest = PartRequest | ConnectorRequest;

/** One printable body, in component space. */
export interface PartBody {
  /** Suffix such as "del A1"; empty when the component is a single body. */
  label: string;
  solid: Solid;
  /** Rotation from component space to the print bed. */
  print: Mat4;
  /** Why the part is oriented this way, and what to watch for. */
  note: PrintNote;
}

export type PrintNote =
  | 'deck-down'
  | 'deck-down-lip'
  | 'tray'
  | 'lying'
  | 'side'
  | 'upright'
  | 'as-is'
  | 'tenon-lying'
  | 'tenon-up';
