import type { Mat4, Vec3 } from './math';

/* ------------------------------------------------------------------ */
/* Components                                                          */
/* ------------------------------------------------------------------ */

export interface PlatformParams {
  shape: 'rect' | 'l';
  /** Arm widths of an L-shape: across the arm along the depth, and along the width. */
  sideArm: number;
  backArm: number;
  /** Which corner is missing: front/back, left/right. */
  notchCorner: 'fr' | 'fl' | 'br' | 'bl';
  width: number;
  depth: number;
  /** Total height of the plate including ribs. */
  thickness: number;
  /** Closed top skin. */
  deck: number;
  ribbed: boolean;
  ribWidth: number;
  ribSpacing: number;
  cornerRadius: number;
  /** Raised edge above the deck, 0 = none. */
  lip: number;
  /** Low ridges on the deck that lift pots out of collected water, 0 = none. */
  rails: number;
  drainage: 'none' | 'holes' | 'slots';
  drainSize: number;
  /** Expected plant load in kilograms (pot + wet soil + plant). */
  load: number;
}

export interface PostParams {
  width: number;
  depth: number;
  length: number;
  cableGroove: 'none' | 'x+' | 'x-' | 'y+' | 'y-';
  grooveSize: number;
}

export interface BeamParams {
  /** Horizontal thickness. */
  width: number;
  /** Vertical height. */
  height: number;
  length: number;
}

export type CouplingVariant = 'straight' | 'elbow' | 'tee' | 'cross' | 'corner';

export interface CouplingParams {
  variant: CouplingVariant;
  postWidth: number;
  postDepth: number;
  beamWidth: number;
  beamHeight: number;
  wall: number;
  /** Socket depth. */
  reach: number;
}

export interface BracketParams {
  /** Length of the horizontal flange. */
  legA: number;
  /** Length of the vertical flange. */
  legB: number;
  width: number;
  thickness: number;
  web: 'none' | 'center' | 'full';
  webThickness: number;
  /** The vertical flange is screwed to a wall instead of to a part. */
  wall: boolean;
}

export interface BraceParams {
  run: number;
  rise: number;
  width: number;
  thickness: number;
  /** Length of the mounting pads. */
  pad: number;
}

export interface SpacerParams {
  width: number;
  height: number;
  wall: number;
  pitch: number;
}

export interface FootParams {
  diameter: number;
  height: number;
}

export interface CableClipParams {
  cableDiameter: number;
  count: number;
  width: number;
  wall: number;
}

export interface LedMountParams {
  variant: 'channel' | 'tube';
  /** Channel: width of the LED profile. Tube: tube diameter. */
  size: number;
  /** Channel: height of the LED profile. */
  height: number;
  length: number;
  wall: number;
}

export interface HookParams {
  /** From the post to the point where the plant hangs. */
  reach: number;
  /** Length of the back plate below the arm. */
  height: number;
  width: number;
  /** Height of the arm. */
  thickness: number;
  /** Weight of the hanging plant in kilograms. */
  load: number;
}

export interface ParamsByType {
  platform: PlatformParams;
  post: PostParams;
  beam: BeamParams;
  coupling: CouplingParams;
  bracket: BracketParams;
  brace: BraceParams;
  spacer: SpacerParams;
  foot: FootParams;
  cableClip: CableClipParams;
  ledMount: LedMountParams;
  hook: HookParams;
}

export type ComponentType = keyof ParamsByType;

export interface ComponentOf<T extends ComponentType> {
  id: string;
  type: T;
  name: string;
  /** World position of the local origin, millimetres. */
  position: Vec3;
  /** Euler angles in degrees, applied X, then Y, then Z. */
  rotation: Vec3;
  params: ParamsByType[T];
  /** Overrides the project material when set. */
  material?: MaterialId;
  /** 'wood' for a part that is cut from timber or plywood instead of printed. */
  make?: 'wood';
  hidden?: boolean;
  locked?: boolean;
  /** Overrides the theme colour when set. */
  color?: string;
}

export type Component = { [T in ComponentType]: ComponentOf<T> }[ComponentType];

export type ParamValue = number | string | boolean;

/* ------------------------------------------------------------------ */
/* Connections                                                         */
/* ------------------------------------------------------------------ */

/** How firmly the joint should sit; decides the clearance. */
export type Mount = 'press' | 'loose' | 'screw' | 'lock';

/** Joint geometry. */
export type JointStyle = 'tenon' | 'dovetail' | 'screw' | 'insert' | 'snap' | 'pin';

export interface JointChoice {
  mount: Mount;
  style: JointStyle;
}

export type ConnectionKind =
  /** Post – platform – post, clamped around a common tenon. */
  | 'stack'
  /** Post end against a platform. */
  | 'post-platform'
  /** Post passing all the way through a platform. */
  | 'through'
  /** Two bar ends against each other. */
  | 'splice'
  /** Bar end against the side of another bar. */
  | 'tee'
  /** Bar end in a coupling socket. */
  | 'socket'
  /** Beam lying against a platform. */
  | 'beam-platform'
  | 'cross'
  /** Two platforms side by side. */
  | 'edge'
  /** Screwed flange (bracket, clip, foot...) against a face. */
  | 'flange';

/* ------------------------------------------------------------------ */
/* Printer, material, appearance                                       */
/* ------------------------------------------------------------------ */

export type MaterialId = 'pla' | 'petg' | 'asa' | 'abs' | 'pa' | 'pc';

export interface PrinterSettings {
  bed: Vec3;
  /** Base clearance per side for a sliding fit. */
  tolerance: number;
  /** Multipliers on the base tolerance. */
  pressFactor: number;
  looseFactor: number;
  /** Added to the diameter of round holes, which print undersized. */
  holeCompensation: number;
  nozzle: number;
  layerHeight: number;
  walls: number;
  /** Percent. */
  infill: number;
  /** Volumetric flow in mm³/s used for time estimates. */
  flow: number;
  filamentDiameter: number;
  /** Price per kilogram in SEK. */
  filamentPrice: number;
  /** Print connecting tenons as separate parts, lying down. */
  looseTenons: boolean;
  /** Divide parts that do not fit the bed. */
  autoSplit: boolean;
  /** Engrave part numbers on hidden faces of exported parts. */
  engrave: boolean;
  /** Screw size. */
  screw: ScrewSize;
}

export type ScrewSize = 'M3' | 'M4' | 'M5';

export type Finish = 'matte' | 'satin' | 'gloss' | 'wood' | 'metal';

export interface Appearance {
  theme: string;
  platformColor: string;
  postColor: string;
  accentColor: string;
  finish: Finish;
  /** 0.15 – 1. */
  opacity: number;
  showLayers: boolean;
  showPlants: boolean;
}

/* ------------------------------------------------------------------ */
/* Project                                                             */
/* ------------------------------------------------------------------ */

export interface Environment {
  /** Highest expected temperature near the parts (°C). */
  temperature: number;
  humid: boolean;
  /** Years the stand should carry its load. */
  years: number;
}

export interface Project {
  schema: number;
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  components: Component[];
  /** Joint overrides by connection key. */
  joints: Record<string, JointChoice>;
  defaultJoint: JointChoice;
  material: MaterialId;
  printer: PrinterSettings;
  environment: Environment;
  appearance: Appearance;
  notes: string;
  /** What the version on screen is mainly built from. */
  build: Build;
  /** The same stand in the other kind of material, as it was last left. */
  other?: Variant;
}

export type Build = 'plastic' | 'wood';

export interface Variant {
  components: Component[];
  joints: Record<string, JointChoice>;
}

/* ------------------------------------------------------------------ */
/* Declarative geometry features                                       */
/* ------------------------------------------------------------------ */

/** Serialisable shape in its own frame; evaluated by the geometry worker. */
export type Shape =
  | { k: 'box'; b: [number, number, number, number, number, number] }
  /** Box chamfered at its +Z end. */
  | { k: 'cbox'; b: [number, number, number, number, number, number]; c: number }
  | { k: 'cyl'; r: number; z0: number; z1: number }
  | { k: 'cone'; r0: number; r1: number; z0: number; z1: number }
  | { k: 'prism'; p: [number, number][]; z0: number; z1: number };

export interface Feature {
  op: 'add' | 'cut';
  s: Shape;
  /** Shape frame to component frame. */
  m: Mat4;
}

/** Area of a platform that must be solid through its full thickness. */
export type Seat = [x0: number, x1: number, y0: number, y1: number];

export interface FeatureSet {
  features: Feature[];
  seats: Seat[];
}
