import type { Mat4, Vec3 } from '../core/math';
import type { ConnectionKind, Feature, FeatureSet, JointChoice, ScrewSize } from '../core/types';
import type { BarEnd, Socket } from '../library/types';

export interface EndRef {
  id: string;
  end: BarEnd;
}

interface Base<K extends ConnectionKind> {
  /** Stable key used to store joint overrides. */
  key: string;
  kind: K;
  /** Component ids that take part. */
  members: string[];
  /** World frame of the joint; its meaning depends on the kind. */
  frame: Mat4;
}

/** Frame: origin on the lower bar's end, +Z up through the platform. */
export interface StackConnection extends Base<'stack'> {
  platform: string;
  lower: EndRef;
  upper: EndRef;
  thickness: number;
}
/** Frame: origin on the contact face, +Z into the plate. */
export interface PostPlatformConnection extends Base<'post-platform'> {
  platform: string;
  bar: EndRef;
  side: 'top' | 'bottom';
  thickness: number;
}
/** Frame: origin where the bar leaves the platform's underside, +Z up. */
export interface ThroughConnection extends Base<'through'> {
  platform: string;
  bar: string;
  w: number;
  d: number;
  thickness: number;
}
/** Frame: origin on the shared end face, +Z from lower into upper. */
export interface SpliceConnection extends Base<'splice'> {
  lower: EndRef;
  upper: EndRef;
}
/** Frame: origin on the host's face, +Z into the host. */
export interface TeeConnection extends Base<'tee'> {
  bar: EndRef;
  host: string;
  hostDepth: number;
  hostWidth: number;
  /** Distinct offset per host face so that screws do not cross. */
  slot: number;
}
/** Frame: the socket's frame. */
export interface SocketConnection extends Base<'socket'> {
  bar: EndRef;
  coupling: string;
  socket: Socket;
  /** How far the bar reaches into the socket. */
  inserted: number;
}
/** Frame: origin on the contact plane, +Z into the plate, X along the beam. */
export interface BeamPlatformConnection extends Base<'beam-platform'> {
  beam: string;
  platform: string;
  beamHeight: number;
  beamWidth: number;
  thickness: number;
  /** How far the beam lies in a groove in the plate, 0 when it only touches. */
  sunk: number;
  beamLength: number;
  /** Stretch along the frame's X with plate against the beam. */
  range: [number, number];
  /** Fastener positions along the frame's X. */
  points: number[];
}
/** Beam lying across another. Frame: origin on the contact face, +Z up, X along the lower beam. */
export interface CrossConnection extends Base<'cross'> {
  lower: string;
  upper: string;
  lowerHeight: number;
  upperHeight: number;
  /** Narrowest of the two beams. */
  width: number;
}
/** Frame: origin mid-edge at the underside, X from a to b, Y along the edge. */
export interface EdgeConnection extends Base<'edge'> {
  a: string;
  b: string;
  length: number;
  thickness: number;
}
/** Frame: the flange's frame, +Z into the mate. */
export interface FlangeConnection extends Base<'flange'> {
  owner: string;
  flange: string;
  mate: string;
  holes: [number, number][];
  flangeThickness: number;
  /** Material available behind the contact face. */
  mateDepth: number;
}

export type Connection =
  | StackConnection
  | PostPlatformConnection
  | ThroughConnection
  | SpliceConnection
  | TeeConnection
  | SocketConnection
  | BeamPlatformConnection
  | CrossConnection
  | EdgeConnection
  | FlangeConnection;

export interface Hardware {
  kind: 'screw' | 'insert' | 'nut' | 'woodscrew' | 'dowel';
  /** Thread size, or the diameter in millimetres for wood screws and dowels. */
  size: ScrewSize | '4' | '5' | '8' | '10';
  /** Screw length in millimetres. */
  length?: number;
  count: number;
}

/** Printed part that belongs to a joint, such as a tenon or locking pin. */
export interface ConnectorPart {
  id: string;
  role: 'tenon' | 'pin' | 'key';
  label: string;
  /** Part frame to world. */
  pose: Mat4;
  features: Feature[];
  /** Local direction that points up on the print bed. */
  printUp: Vec3;
}

export interface JointDimension {
  label: string;
  value: string;
}

export interface ResolvedConnection {
  connection: Connection;
  joint: JointChoice;
  /** Joined with wood screws and dowels; the joint style does not apply. */
  wood: boolean;
  /** True when the user picked this joint for this particular connection. */
  overridden: boolean;
  clearance: number;
  dimensions: JointDimension[];
  hardware: Hardware[];
  notes: string[];
}

export interface Assembly {
  connections: ResolvedConnection[];
  features: Map<string, FeatureSet>;
  connectors: ConnectorPart[];
}

export const KIND_LABELS: Record<ConnectionKind, string> = {
  stack: 'Stolpe – platta – stolpe',
  'post-platform': 'Stolpe mot platta',
  through: 'Genomgående stolpe',
  splice: 'Skarv',
  tee: 'Regel mot sida',
  socket: 'Instick i koppling',
  'beam-platform': 'Regel under platta',
  cross: 'Regel på regel',
  edge: 'Platta mot platta',
  flange: 'Skruvat fäste',
};

export const MOUNT_LABELS = {
  press: 'Presspassning',
  loose: 'Lös passning',
  screw: 'Skruvmontering',
  lock: 'Låsbar',
} as const;

export const STYLE_LABELS = {
  tenon: 'Tapp och hål',
  dovetail: 'Laxstjärt',
  screw: 'Skruv i plast',
  insert: 'Gängad insats',
  snap: 'Klickfäste',
  pin: 'Låssprint',
} as const;
