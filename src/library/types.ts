import type { Box3, Mat4, Vec3 } from '../core/math';
import type { Component, ComponentType, ParamsByType, ParamValue } from '../core/types';

/** Describes one editable parameter in the inspector. */
export interface Field {
  key: string;
  label: string;
  kind: 'number' | 'select' | 'toggle';
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  options?: { value: string; label: string }[];
  /** Section heading in the inspector. */
  group: string;
  hint?: string;
  /** Hides the field when it has no effect. */
  when?: (params: Record<string, ParamValue>) => boolean;
}

/** End of a bar. Frame: origin on the end face, +Z pointing out of the bar. */
export interface BarEnd {
  id: string;
  frame: Mat4;
  /** Section size along the frame's X and Y. */
  w: number;
  d: number;
  /** Length of solid material behind the end face. */
  solid: number;
}

/** Socket of a coupling. Frame: origin at the bottom of the socket, +Z out. */
export interface Socket {
  id: string;
  frame: Mat4;
  w: number;
  d: number;
  reach: number;
  wall: number;
}

/** Screwed contact face. Frame: origin on the face, +Z pointing into the mate. */
export interface Flange {
  id: string;
  frame: Mat4;
  holes: [number, number][];
  /** Material between the contact face and the screw head. */
  thickness: number;
}

/** Drag handle that changes a dimension while the opposite face stays put. */
export interface ResizeHandle {
  id: string;
  param: string;
  /** Outward direction in component space. */
  dir: Vec3;
  /** Position in component space. */
  at: Vec3;
  /** Fraction of the change by which the origin moves along `dir`. */
  shift: number;
}

export interface ComponentDef<T extends ComponentType = ComponentType> {
  type: T;
  label: string;
  defaults: ParamsByType[T];
  fields: Field[];
  /** Nominal bounds in component space, without joint features. */
  bounds: (p: ParamsByType[T]) => Box3;
  /** Solid block that other parts can be fastened to. */
  receiver?: (p: ParamsByType[T]) => Box3;
  ends?: (p: ParamsByType[T]) => BarEnd[];
  sockets?: (p: ParamsByType[T]) => Socket[];
  flanges?: (p: ParamsByType[T]) => Flange[];
  handles: (p: ParamsByType[T]) => ResizeHandle[];
}

export type Category =
  | 'platforms'
  | 'posts'
  | 'beams'
  | 'corners'
  | 'couplings'
  | 'braces'
  | 'hanging'
  | 'lighting'
  | 'cables';

/** Entry in the component library. */
export interface CatalogItem {
  id: string;
  type: ComponentType;
  category: Category;
  label: string;
  description: string;
  params?: Record<string, ParamValue>;
  rotation?: Vec3;
}

export type AnyComponent = Component;
