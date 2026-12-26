import type { BuiltPart } from '../build';
import type { KeyedRequest } from '../requests';
import type { Job, Result } from './protocol';

const CACHE_LIMIT = 600;

/**
 * Evaluates part geometry in background workers and caches the results.
 * Requests that were replaced before their turn are never computed.
 */
export class GeometryClient {
  private readonly cache = new Map<string, BuiltPart[]>();
  private readonly failed = new Map<string, string>();
  private readonly queue = new Map<string, KeyedRequest>();
  private readonly running = new Set<string>();
  private readonly workers: { worker: Worker; busy: boolean }[];

  constructor(private readonly onChange: () => void, count = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1))) {
    this.workers = Array.from({ length: count }, () => {
      const worker = new Worker(new URL('./geometry.worker.ts', import.meta.url), { type: 'module' });
      const slot = { worker, busy: false };
      worker.onmessage = (e: MessageEvent<Result>) => {
        slot.busy = false;
        this.store(e.data);
        this.pump();
      };
      return slot;
    });
  }

  get(key: string): BuiltPart[] | undefined {
    const hit = this.cache.get(key);
    if (hit) {
      // Refresh the entry's age.
      this.cache.delete(key);
      this.cache.set(key, hit);
    }
    return hit;
  }

  error(key: string): string | undefined {
    return this.failed.get(key);
  }

  /** Replaces the waiting work with what is needed now. Returns the number missing. */
  want(requests: Iterable<KeyedRequest>): number {
    this.queue.clear();
    let missing = 0;
    for (const r of requests) {
      if (this.cache.has(r.key) || this.failed.has(r.key)) continue;
      missing++;
      if (!this.running.has(r.key)) this.queue.set(r.key, r);
    }
    this.pump();
    return missing;
  }

  private pump(): void {
    for (const slot of this.workers) {
      if (slot.busy) continue;
      const next = this.queue.entries().next();
      if (next.done) return;
      const [key, { request }] = next.value;
      this.queue.delete(key);
      this.running.add(key);
      slot.busy = true;
      slot.worker.postMessage({ key, request } satisfies Job);
    }
  }

  private store(r: Result): void {
    this.running.delete(r.key);
    if ('parts' in r) {
      this.cache.set(r.key, r.parts);
      while (this.cache.size > CACHE_LIMIT) this.cache.delete(this.cache.keys().next().value as string);
    } else {
      this.failed.set(r.key, r.error);
      console.error('Geometry failed:', r.error);
    }
    this.onChange();
  }
}
