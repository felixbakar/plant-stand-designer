import { frame, invertRigid, multiply, poseMatrix, round, type Mat4 } from '../core/math';
import type { Component, FeatureSet, Project } from '../core/types';
import type { Assembly, ConnectorPart } from '../connections/types';
import { clearance } from '../connections/fits';
import { seamLines } from './split';
import { isWood } from '../library/stock';
import type { AnyRequest, ConnectorRequest, PartRequest } from './parts/types';

const EMPTY: FeatureSet = { features: [], seats: [] };

/**
 * Rounds numbers so that equal parts in different places share one cache key.
 * Poses keep more digits: with five, a turned hole ends up a few thousandths
 * of a millimetre off, which is enough to open a seam in the mesh.
 */
function tidy<T>(value: T, digits = 5): T {
  if (typeof value === 'number') return (round(value, digits) + 0) as T;
  if (Array.isArray(value)) return value.map((v: unknown) => tidy(v, digits)) as T;
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined).map(([k, v]) => [k, tidy(v, k === 'm' || k === 'print' ? 10 : digits)])) as T;
}

export interface KeyedRequest {
  key: string;
  request: AnyRequest;
}

const keyed = (request: AnyRequest): KeyedRequest => ({ key: JSON.stringify(request), request });

export function componentRequest(
  c: Component, features: FeatureSet | undefined, project: Pick<Project, 'printer' | 'defaultJoint'>, avoid?: number[],
): KeyedRequest {
  const f = features ?? EMPTY;
  const { printer } = project;
  // Load does not change the shape; leaving it out avoids needless rebuilds.
  const wood = isWood(c);
  const own = c.type === 'platform' || c.type === 'hook' ? { ...c.params, load: 0 } : c.params;
  // Sheet and timber are square cut and come in one piece.
  const params = wood && c.type === 'platform' ? { ...own, ribbed: false, rails: 0, cornerRadius: 0, drainage: 'none' as const } : own;
  return keyed(
    tidy({
      kind: c.type,
      params,
      features: f.features,
      seats: f.seats,
      clearance: clearance(project.defaultJoint.mount, printer),
      holeCompensation: printer.holeCompensation,
      avoid: avoid && avoid.length > 0 ? avoid : undefined,
      bed: printer.autoSplit && !wood ? printer.bed : null,
    }) as PartRequest,
  );
}

export function connectorRequest(p: ConnectorPart): KeyedRequest {
  const print: Mat4 = invertRigid(frame([0, 0, 0], p.printUp, [0, 0, 1]));
  return keyed(tidy<ConnectorRequest>({ kind: 'connector', features: p.features, print }));
}

/** Where the seams of a plate cross the beams under it, along each beam. */
function seamsAcross(project: Project, assembly: Assembly): Map<string, number[]> {
  const out = new Map<string, number[]>();
  if (!project.printer.autoSplit) return out;
  for (const { connection: c } of assembly.connections) {
    if (c.kind !== 'beam-platform') continue;
    const plate = project.components.find((x) => x.id === c.platform);
    const beam = project.components.find((x) => x.id === c.beam);
    if (plate?.type !== 'platform' || !beam || isWood(plate) || isWood(beam)) continue;
    const m = multiply(invertRigid(poseMatrix(plate.position, plate.rotation)), poseMatrix(beam.position, beam.rotation));
    const list = out.get(c.beam) ?? [];
    for (const { axis, at } of seamLines(plate.params, assembly.features.get(plate.id)?.seats ?? [], project.printer.bed)) {
      const slope = m[axis * 4];
      if (Math.abs(slope) > 0.5) list.push((at - m[axis * 4 + 3]) / slope);
    }
    out.set(c.beam, list);
  }
  return out;
}

export function assemblyRequests(project: Project, assembly: Assembly): Map<string, KeyedRequest> {
  const out = new Map<string, KeyedRequest>();
  const avoid = seamsAcross(project, assembly);
  for (const c of project.components) out.set(c.id, componentRequest(c, assembly.features.get(c.id), project, avoid.get(c.id)));
  for (const p of assembly.connectors) out.set(p.id, connectorRequest(p));
  return out;
}

