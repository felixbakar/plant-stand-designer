import { create } from 'zustand';
import { buildAssembly } from '../connections/assembly';
import type { Assembly } from '../connections/types';
import type { Project } from '../core/types';
import { mergePrices } from '../export/cost';
import { planCuts, type CutPlan } from '../export/cuts';
import { groupItems, listItems, type Item, type PrintGroup } from '../export/inventory';
import { buildSpecification, type Specification } from '../export/specification';
import type { BuiltPart } from '../geometry/build';
import { assemblyRequests, type KeyedRequest } from '../geometry/requests';
import { GeometryClient } from '../geometry/worker/client';
import { analyse } from '../structure/analyse';
import { estimatePart } from '../structure/estimate';
import { isWood } from '../library/stock';
import { MATERIALS } from '../structure/materials';
import { stuffOf } from '../structure/stuff';
import type { Analysis } from '../structure/types';
import { workerCount } from './device';
import { useProject } from './project';
import { useUi } from './ui';

export interface DerivedState {
  assembly: Assembly;
  /** Finished geometry by component or connector id. May lag behind the project. */
  parts: Map<string, BuiltPart[]>;
  /** Number of parts still being generated. */
  pending: number;
  /** Ids whose geometry could not be generated. */
  failed: string[];
  analysis: Analysis;
}

const EMPTY: Assembly = { connections: [], features: new Map(), connectors: [] };

export const useDerived = create<DerivedState>()(() => {
  const project = useProject.getState().project;
  return { assembly: EMPTY, parts: new Map(), pending: 0, failed: [], analysis: analyse(project, EMPTY) };
});

let client: GeometryClient | null = null;
let requests = new Map<string, KeyedRequest>();
let scheduled = 0;

/** New shapes wait until a drag pauses this long. */
const PAUSE = 160;
let pause = 0;

/** Rebuilds everything that follows from the project. Runs at most once per frame. */
function refresh(): void {
  scheduled = 0;
  clearTimeout(pause);
  const { project, live } = useProject.getState();
  const assembly = buildAssembly(project);
  requests = assemblyRequests(project, assembly);
  useDerived.setState({ assembly });
  if (live) pause = window.setTimeout(evaluate, PAUSE);
  else evaluate();
}

function evaluate(): void {
  client?.want(requests.values());
  collect();
}

/** Picks up finished geometry and updates weights and checks. */
function collect(): void {
  if (!client) return;
  const old = useDerived.getState().parts;
  const parts = new Map<string, BuiltPart[]>();
  const failed: string[] = [];
  let pending = 0;
  for (const [id, r] of requests) {
    const hit = client.get(r.key);
    if (hit) parts.set(id, hit);
    else {
      if (client.error(r.key)) failed.push(id);
      else pending++;
      // Keep showing the previous shape until the new one is ready.
      const previous = old.get(id);
      if (previous) parts.set(id, previous);
    }
  }
  const { project } = useProject.getState();
  const { assembly } = useDerived.getState();
  useDerived.setState({ parts, pending, failed, analysis: analyse(project, assembly, weights(project, parts)) });
}

export function weights(project: Project, parts: Map<string, BuiltPart[]>): Map<string, number> {
  const out = new Map<string, number>();
  for (const c of project.components) {
    const list = parts.get(c.id);
    if (!list) continue;
    if (isWood(c)) {
      out.set(c.id, list.reduce((s, p) => s + p.report.volume, 0) / 1e6 * stuffOf(c, project).density);
      continue;
    }
    const m = MATERIALS[c.material ?? project.material];
    out.set(c.id, list.reduce((s, p) => s + estimatePart(p, project.printer, m).grams, 0) / 1000);
  }
  return out;
}

/** Starts the background geometry work. Call once from the app. */
export function startDerived(): void {
  if (client) return;
  client = new GeometryClient(() => collect(), workerCount());
  let last = useProject.getState().project;
  let dragging = false;
  useProject.subscribe((s) => {
    const p = s.project;
    const same = p === last || (p.components === last.components && p.joints === last.joints && p.defaultJoint === last.defaultJoint && p.printer === last.printer && p.material === last.material && p.environment === last.environment);
    last = p;
    const released = dragging && !s.live;
    dragging = s.live;
    if ((!same || released) && scheduled === 0) scheduled = requestAnimationFrame(refresh);
  });
  refresh();
}

/** Resolves when every part has been generated. Exports wait for this. */
export function whenReady(): Promise<void> {
  if (scheduled !== 0) {
    cancelAnimationFrame(scheduled);
    refresh();
  }
  if (useDerived.getState().pending === 0) return Promise.resolve();
  return new Promise((resolve) => {
    const stop = useDerived.subscribe((s) => {
      if (s.pending > 0) return;
      stop();
      resolve();
    });
  });
}

export interface Production {
  items: Item[];
  groups: PrintGroup[];
  specification: Specification;
  plan: CutPlan;
}

/** Everything the exports need, computed from the current geometry. */
export function production(): Production {
  const { project } = useProject.getState();
  const { assembly, parts, analysis } = useDerived.getState();
  const items = listItems(project, assembly, parts);
  const groups = groupItems(items, project);
  const prices = mergePrices(useUi.getState().prices);
  const plan = planCuts(project, assembly, prices.sheet);
  return { items, groups, plan, specification: buildSpecification(project, assembly, groups, analysis, plan, prices) };
}
