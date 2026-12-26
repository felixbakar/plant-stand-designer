import { multiply, poseMatrix, transformBox, translation, type Mat4 } from '../core/math';
import type { MaterialId, Project } from '../core/types';
import type { Assembly } from '../connections/types';
import type { BuiltPart } from '../geometry/build';
import type { PrintNote } from '../geometry/parts/types';
import { estimatePart, type PrintEstimate } from '../structure/estimate';
import { isWood } from '../library/stock';
import { MATERIALS } from '../structure/materials';
import { congruent } from './congruent';

/** One physical body in the finished stand. */
export interface Item {
  /** Component or connector id. */
  owner: string;
  name: string;
  part: BuiltPart;
  /** Component space to world. */
  pose: Mat4;
  material: MaterialId;
  connector: boolean;
  /** Sawn from wood instead of printed. */
  wood: boolean;
}

/** Identical bodies that are printed from the same file. */
export interface PrintGroup {
  id: string;
  /** Part number, engraved on the part and used in the building guide. */
  number: number;
  name: string;
  /** File name without extension, safe on every system. */
  file: string;
  items: Item[];
  part: BuiltPart;
  material: MaterialId;
  /** Per piece. */
  estimate: PrintEstimate;
  connector: boolean;
  fitsBed: boolean;
}

export const PRINT_NOTES: Record<PrintNote, string> = {
  'deck-down': 'Skivan mot bädden, ribborna uppåt. Inget stöd behövs.',
  'deck-down-lip': 'Kanten uppåt. Undersidan behöver stödmaterial mellan ribborna.',
  tray: 'Som den ligger, inget stöd. Minst fem bottenlager och fyra väggar för att hålla tätt. Provfyll med vatten.',
  lying: 'Liggande. Lagren följer längden, vilket ger mest styrka.',
  side: 'På sidan. Lagren följer vinkeln, så att den inte spricker isär.',
  upright: 'Stående, med minst fem väggar.',
  'as-is': 'Som den ligger. Inget stöd behövs.',
  'tenon-lying': 'Liggande med fyra väggar och minst 40 % fyllning.',
  'tenon-up': 'Stående med tappen uppåt. Svagare mellan lagren än lösa tappar.',
};

export const PRINT_NOTES_SHORT: Record<PrintNote, string> = {
  'deck-down': 'Upp och ner',
  'deck-down-lip': 'Med stöd',
  tray: 'Som den är',
  lying: 'Liggande',
  side: 'På sidan',
  upright: 'Stående',
  'as-is': 'Som den är',
  'tenon-lying': 'Liggande',
  'tenon-up': 'Stående',
};

/** Lists every body, in assembly position. Missing geometry is skipped. */
export function listItems(project: Project, assembly: Assembly, parts: Map<string, BuiltPart[]>): Item[] {
  const items: Item[] = [];
  for (const c of project.components) {
    const pose = poseMatrix(c.position, c.rotation);
    for (const part of parts.get(c.id) ?? []) {
      items.push({
        owner: c.id,
        name: part.label ? `${c.name}, ${part.label}` : c.name,
        part,
        pose,
        material: c.material ?? project.material,
        connector: false,
        wood: isWood(c),
      });
    }
  }
  for (const k of assembly.connectors) {
    for (const part of parts.get(k.id) ?? []) {
      items.push({ owner: k.id, name: k.label, part, pose: k.pose, material: project.material, connector: true, wood: false });
    }
  }
  return items;
}

/** Plain ASCII, so that names survive every slicer, zip tool and SD card. */
export const fileName = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[,()]/g, ' ')
    .replace(/[^A-Za-z0-9._ -]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .toLowerCase() || 'del';

/** Groups identical bodies so that each file is printed the right number of times. */
export function groupItems(items: Item[], project: Project): PrintGroup[] {
  const groups: PrintGroup[] = [];
  for (const item of items) {
    if (item.wood) continue;
    const same = groups.find(
      (g) => g.material === item.material && g.connector === item.connector && (g.part === item.part || congruent(g.part, item.part)),
    );
    if (same) {
      same.items.push(item);
      continue;
    }
    const [bx, by, bz] = project.printer.bed;
    const [sx, sy, sz] = item.part.printSize;
    const diagonal = Math.hypot(bx - 8, by - 8);
    const flat = (sx <= bx && sy <= by) || (sx <= by && sy <= bx) || Math.max(sx, sy) + Math.min(sx, sy) <= diagonal;
    groups.push({
      id: `${item.owner}:${item.part.label}`,
      number: 0,
      name: item.name,
      file: '',
      items: [item],
      part: item.part,
      material: item.material,
      estimate: estimatePart(item.part, project.printer, MATERIALS[item.material]),
      connector: item.connector,
      fitsBed: flat && sz <= bz,
    });
  }
  // Loose tenons and pins come last; they are told apart by their size.
  groups.sort((a, b) => Number(a.connector) - Number(b.connector));
  const used = new Set<string>();
  for (const [i, g] of groups.entries()) {
    g.number = i + 1;
    const base = fileName(g.items.length > 1 ? g.name.replace(/ \d+(?=,|$)/, '') : g.name);
    let f = base;
    for (let i = 2; used.has(f); i++) f = `${base}-${i}`;
    used.add(f);
    g.file = f;
  }
  return groups;
}

/** Part numbers by component and connector id. */
export function numbersByOwner(groups: PrintGroup[]): Map<string, number[]> {
  const out = new Map<string, number[]>();
  for (const g of groups) {
    for (const i of g.items) {
      const list = out.get(i.owner);
      if (!list) out.set(i.owner, [g.number]);
      else if (!list.includes(g.number)) list.push(g.number);
    }
  }
  return out;
}

/** Component space to a position flat on the print bed, starting at the origin. */
export function printMatrix(part: BuiltPart): Mat4 {
  const b = transformBox(part.print, part.bounds);
  return multiply(translation(-b.min[0], -b.min[1], -b.min[2]), part.print);
}

