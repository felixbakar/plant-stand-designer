import { buildParts } from '../build';
import type { Job, Result } from './protocol';

const scope = self as unknown as DedicatedWorkerGlobalScope;

scope.onmessage = (e: MessageEvent<Job>) => {
  const { key, request } = e.data;
  let result: Result;
  try {
    result = { key, parts: buildParts(request) };
  } catch (err) {
    result = { key, error: err instanceof Error ? err.message : String(err) };
  }
  const transfer = 'parts' in result ? result.parts.flatMap((p) => [p.mesh.positions.buffer, p.mesh.indices.buffer, p.mesh.groups.buffer]) : [];
  scope.postMessage(result, transfer);
};
