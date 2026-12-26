import type { BuiltPart } from '../build';
import type { AnyRequest } from '../parts/types';

export interface Job {
  key: string;
  request: AnyRequest;
}

export type Result = { key: string; parts: BuiltPart[] } | { key: string; error: string };
