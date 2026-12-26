import type { BuiltPart } from '../build';
import type { KeyedRequest } from '../requests';
import type { Job, Result } from './protocol';

/** Shapes kept for undo and quick changes, on top of those in use. */
const CACHE_BYTES = 16e6;
/** Workers are closed after this long without work, which frees their memory. */
const IDLE = 5000;

const bytesOf = (parts: BuiltPart[]): number => parts.reduce((s, p) => s + p.mesh.positions.byteLength + p.mesh.indices.byteLength + p.mesh.groups.byteLength, 0);

/** A shape that takes longer than this is given up, so that it can not lock the device. */
const TIMEOUT = 45_000;

interface Slot {
  worker: Worker;
  busy: boolean;
  timer: number;
}

/**
 * Evaluates part geometry in background workers and caches the results.
 * Requests that were replaced before their turn are never computed.
 */
export class GeometryClient {
  private readonly cache = new Map<string, BuiltPart[]>();
  private readonly failed = new Map<string, string>();
  private readonly queue = new Map<string, KeyedRequest>();
  private readonly running = new Set<string>();
  private readonly workers: Slot[] = [];
  /** Keys of the shapes that the open project uses. */
  private readonly wanted = new Set<string>();
  private idle = 0;

  constructor(private readonly onChange: () => void, private readonly count: number) {}

  private open(): Slot {
    const worker = new Worker(new URL('./geometry.worker.ts', import.meta.url), { type: 'module' });
    const slot: Slot = { worker, busy: false, timer: 0 };
    worker.onmessage = (e: MessageEvent<Result>) => {
      clearTimeout(slot.timer);
      slot.busy = false;
      this.store(e.data);
      this.pump();
    };
    this.workers.push(slot);
    return slot;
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
    this.wanted.clear();
    let missing = 0;
    for (const r of requests) {
      this.wanted.add(r.key);
      if (this.cache.has(r.key) || this.failed.has(r.key)) continue;
      missing++;
      if (!this.running.has(r.key)) this.queue.set(r.key, r);
    }
    this.pump();
    return missing;
  }

  private pump(): void {
    clearTimeout(this.idle);
    while (this.queue.size > 0) {
      const slot = this.workers.find((w) => !w.busy) ?? (this.workers.length < this.count ? this.open() : null);
      if (!slot) return;
      const [key, { request }] = this.queue.entries().next().value!;
      this.queue.delete(key);
      this.running.add(key);
      slot.busy = true;
      slot.worker.postMessage({ key, request } satisfies Job);
      slot.timer = window.setTimeout(() => {
        slot.worker.terminate();
        this.workers.splice(this.workers.indexOf(slot), 1);
        this.store({ key, error: 'Beräkningen tog för lång tid.' });
        this.pump();
      }, TIMEOUT);
    }
    this.idle = window.setTimeout(() => {
      if (this.running.size > 0) return;
      for (const { worker } of this.workers.splice(0)) worker.terminate();
    }, IDLE);
  }

  /** Drops the shapes that were used longest ago, never those in use. */
  private trim(): void {
    let spare = 0;
    for (const [key, parts] of this.cache) if (!this.wanted.has(key)) spare += bytesOf(parts);
    for (const [key, parts] of this.cache) {
      if (spare <= CACHE_BYTES) return;
      if (this.wanted.has(key)) continue;
      this.cache.delete(key);
      spare -= bytesOf(parts);
    }
  }

  private store(r: Result): void {
    this.running.delete(r.key);
    if ('parts' in r) {
      this.cache.set(r.key, r.parts);
      this.trim();
    } else {
      this.failed.set(r.key, r.error);
      console.error('Geometry failed:', r.error);
    }
    this.onChange();
  }
}
