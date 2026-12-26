import { frame, invertRigid, round, type Mat4 } from '../core/math';
import type { Component, FeatureSet, Project } from '../core/types';
import type { Assembly, ConnectorPart } from '../connections/types';
import { clearance } from '../connections/fits';
import type { AnyRequest, ConnectorRequest, PartRequest } from './parts/types';

const EMPTY: FeatureSet = { features: [], seats: [] };

/** Rounds numbers so that equal parts in different places share one cache key. */
const tidy = <T>(value: T): T =>
  JSON.parse(JSON.stringify(value, (_, v: unknown) => (typeof v === 'number' ? round(v, 5) : v))) as T;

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

