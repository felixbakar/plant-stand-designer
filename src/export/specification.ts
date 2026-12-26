import { boxSize, mergeBoxes, poseMatrix, round, transformBox } from '../core/math';
import type { Component, ComponentOf, Build, ConnectionKind, JointStyle, MaterialId, Mount, PrinterSettings, Project } from '../core/types';
import { KIND_LABELS, MOUNT_LABELS, STYLE_LABELS, type Assembly, type Hardware, type JointDimension } from '../connections/types';
import { definitionOf } from '../library/definitions';
import { sumEstimates, type PrintEstimate } from '../structure/estimate';
import { MATERIALS } from '../structure/materials';
import type { Analysis } from '../structure/types';
import { costOf, type Cost, type Prices } from './cost';
import { trayHardware } from '../library/tray';
import type { CutPlan } from './cuts';
import { num } from './format';
import { timberLabel } from '../library/stock';
import { PRINT_NOTES, type PrintGroup } from './inventory';

export interface SpecDimension {
  label: string;
  value: number;
  unit: string;
}

export interface SpecComponent {
  name: string;
  type: string;
  typeLabel: string;
  material: MaterialId;
  position: { x: number; y: number; z: number };
  rotation: { x: number; y: number; z: number };
  dimensions: SpecDimension[];
}

export interface SpecJoint {
  /** Identical joints are listed once with a count. */
  count: number;
  kind: ConnectionKind;
  kindLabel: string;
  mount: Mount;
  style: JointStyle;
  label: string;
  parts: string[];
  dimensions: JointDimension[];
  notes: string[];
}

export interface SpecPrintPart {
  number: number;
  name: string;
  file: string;
  count: number;
  material: MaterialId;
  size: { x: number; y: number; z: number };
  orientation: string;
  watertight: boolean;
  each: PrintEstimate;
}

export interface Specification {
  project: string;
  generatedAt: string;
  overall: { width: number; depth: number; height: number };
  counts: { platforms: number; posts: number; beams: number; other: number; connectors: number; printed: number };
  platforms: SpecComponent[];
  posts: SpecComponent[];
  beams: SpecComponent[];
  other: SpecComponent[];
  joints: SpecJoint[];
  hardware: Hardware[];
  material: { id: MaterialId; label: string };
  printer: PrinterSettings;
  parts: SpecPrintPart[];
  /** Pieces to saw, empty when everything is printed. */
  cuts: { mark: string; name: string; count: number; stock: string; length: number; width?: number; notes: string[] }[];
  boards: { stock: string; length: number; pieces: string }[];
  cost: Cost;
  build: Build;
  totals: PrintEstimate;
  loads: {
    plants: number;
    selfWeight: number;
    platforms: { name: string; plants: number; perSupport: number; span: number; deflection: number; deflectionLater: number }[];
    supports: { name: string; load: number }[];
    findings: { severity: string; title: string; detail: string }[];
    assumptions: string[];
  };
}

/** World size of all components, without screws and pins. */
export function overallSize(components: Component[]): [number, number, number] {
  if (components.length === 0) return [0, 0, 0];
  return boxSize(
    mergeBoxes(components.map((c) => transformBox(poseMatrix(c.position, c.rotation), definitionOf(c.type).bounds(c.params as never)))),
  );
}

function describe(c: Component, project: Project): SpecComponent {
  const def = definitionOf(c.type);
  const params = c.params as unknown as Record<string, number | string | boolean>;
  return {
    name: c.name,
    type: c.type,
    typeLabel: def.label,
    material: c.material ?? project.material,
    position: { x: round(c.position[0]), y: round(c.position[1]), z: round(c.position[2]) },
    rotation: { x: round(c.rotation[0]), y: round(c.rotation[1]), z: round(c.rotation[2]) },
    dimensions: def.fields
      .filter((f) => f.kind === 'number' && f.key !== 'load' && (!f.when || f.when(params)))
      .map((f) => ({ label: f.label, value: round(params[f.key] as number), unit: f.unit ?? '' })),
  };
}

export function mergeHardware(lists: Hardware[][]): Hardware[] {
  const out: Hardware[] = [];
  for (const h of lists.flat()) {
    const same = out.find((x) => x.kind === h.kind && x.size === h.size && x.length === h.length);
    if (same) same.count += h.count;
    else out.push({ ...h });
  }
  const rank = { woodscrew: 0, dowel: 1, screw: 2, insert: 3, nut: 4 };
  return out.sort((a, b) => rank[a.kind] - rank[b.kind] || (a.length ?? 0) - (b.length ?? 0));
}

/** Everything to screw, plug and glue with. */
export const allHardware = (project: Pick<Project, 'components'>, assembly: Assembly): Hardware[] => mergeHardware([...assembly.connections.map((c) => c.hardware), trayHardware(project.components)]);

export const hardwareLabel = (h: Hardware): string =>
  h.kind === 'woodscrew' ? `Träskruv ${h.size} × ${h.length} mm, försänkt` : h.kind === 'dowel' ? `Trädymling Ø ${h.size} × ${h.length} mm` : h.kind === 'screw' ? `Försänkt skruv ${h.size} × ${h.length} mm` : h.kind === 'insert' ? `Gängad insats ${h.size}` : `Mutter ${h.size}`;

export function buildSpecification(project: Project, assembly: Assembly, groups: PrintGroup[], analysis: Analysis, plan: CutPlan, prices: Prices): Specification {
  const hardware = allHardware(project, assembly);
  const names = new Map(project.components.map((c) => [c.id, c.name]));
  const [width, depth, height] = overallSize(project.components);
  const pick = (test: (c: Component) => boolean): SpecComponent[] => project.components.filter(test).map((c) => describe(c, project));
  const platforms = pick((c) => c.type === 'platform');
  const posts = pick((c) => c.type === 'post');
  const beams = pick((c) => c.type === 'beam');
  const other = pick((c) => c.type !== 'platform' && c.type !== 'post' && c.type !== 'beam');

  const joints = new Map<string, SpecJoint>();
  for (const r of assembly.connections) {
    const key = JSON.stringify([r.connection.kind, r.wood ? 'wood' : r.joint, r.dimensions]);
    const parts = r.connection.members.map((m) => names.get(m) ?? m).join(' + ');
    const same = joints.get(key);
    if (same) {
      same.count++;
      same.parts.push(parts);
    } else {
      joints.set(key, {
        count: 1,
        kind: r.connection.kind,
        kindLabel: KIND_LABELS[r.connection.kind],
        mount: r.joint.mount,
        style: r.joint.style,
        label: r.wood ? 'Träskruv' : `${MOUNT_LABELS[r.joint.mount]}, ${STYLE_LABELS[r.joint.style].toLowerCase()}`,
        parts: [parts],
        dimensions: r.dimensions,
        notes: r.notes,
      });
    }
  }

  const totals = sumEstimates(
    groups.flatMap((g) => Array.from({ length: g.items.length }, () => g.estimate)),
  );
  const plateOf = (id: string): ComponentOf<'platform'> => project.components.find((c) => c.id === id) as ComponentOf<'platform'>;
  return {
    project: project.name,
    generatedAt: new Date().toISOString(),
    overall: { width: round(width), depth: round(depth), height: round(height) },
    counts: {
      platforms: platforms.length,
      posts: posts.length,
      beams: beams.length,
      other: other.length,
      connectors: assembly.connectors.length,
      printed: groups.reduce((s, g) => s + g.items.length, 0),
    },
    platforms,
    posts,
    beams,
    other,
    joints: [...joints.values()],
    hardware,
    build: project.build,
    cuts: plan.cuts.map((c) => ({ mark: c.mark, name: c.name, count: c.owners.length, stock: c.stock, length: c.length, width: c.width, notes: c.notes })),
    boards: plan.boards.flatMap((b) => b.boards.map((list) => ({ stock: `Regel ${timberLabel(b.timber)}`, length: b.timber.length, pieces: list.map((p) => `${p.mark} ${num(p.length)}`).join(' + ') }))),
    cost: costOf(project, groups, plan, hardware, prices),
    material: { id: project.material, label: MATERIALS[project.material].label },
    printer: project.printer,
    parts: groups.map((g) => ({
      number: g.number,
      name: g.items.length > 1 ? g.name.replace(/ \d+(?=,|$)/, '') : g.name,
      file: `nr${String(g.number).padStart(2, '0')}-${g.file}.stl`,
      count: g.items.length,
      material: g.material,
      size: { x: round(g.part.printSize[0], 1), y: round(g.part.printSize[1], 1), z: round(g.part.printSize[2], 1) },
      orientation: PRINT_NOTES[g.part.note],
      watertight: g.part.report.closed,
      each: g.estimate,
    })),
    totals,
    loads: {
      plants: round(analysis.plantLoad),
      selfWeight: round(analysis.selfWeight, 2),
      platforms: analysis.platforms.map((p) => ({
        name: plateOf(p.id).name,
        plants: p.load,
        perSupport: p.supports.length > 0 && !p.onGround ? round(Math.max(...p.supports.map((s) => s.force)) / 9.81, 2) : 0,
        span: round(Math.max(p.spanX, p.spanY), 0),
        deflection: round(p.deflection, 2),
        deflectionLater: round(p.deflectionLater, 2),
      })),
      supports: analysis.posts.map((p) => ({ name: names.get(p.id) ?? p.id, load: round(p.force / 9.81, 2) })),
      findings: analysis.issues.map(({ severity, title, detail }) => ({ severity, title, detail })),
      assumptions: analysis.assumptions,
    },
  };
}
