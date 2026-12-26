import { frame, invertRigid, round, type Mat4 } from '../core/math';
import type { Component, FeatureSet, Project } from '../core/types';
import type { Assembly, ConnectorPart } from '../connections/types';
import { clearance } from '../connections/fits';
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
  c: Component, features: FeatureSet | undefined, project: Pick<Project, 'printer' | 'defaultJoint'>,
): KeyedRequest {
  const f = features ?? EMPTY;
  const { printer } = project;
  // Load does not change the shape; leaving it out avoids needless rebuilds.
  const params = c.type === 'platform' ? { ...c.params, load: 0 } : c.params;
  return keyed(
    tidy({
      kind: c.type,
      params,
      features: f.features,
      seats: f.seats,
      clearance: clearance(project.defaultJoint.mount, printer),
      holeCompensation: printer.holeCompensation,
      bed: printer.autoSplit ? printer.bed : null,
    }) as PartRequest,
  );
}

export function connectorRequest(p: ConnectorPart): KeyedRequest {
  const print: Mat4 = invertRigid(frame([0, 0, 0], p.printUp, [0, 0, 1]));
  return keyed(tidy<ConnectorRequest>({ kind: 'connector', features: p.features, print }));
}

export function assemblyRequests(project: Project, assembly: Assembly): Map<string, KeyedRequest> {
  const out = new Map<string, KeyedRequest>();
  for (const c of project.components) out.set(c.id, componentRequest(c, assembly.features.get(c.id), project));
  for (const p of assembly.connectors) out.set(p.id, connectorRequest(p));
  return out;
}

