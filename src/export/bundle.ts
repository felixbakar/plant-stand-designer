import { strToU8, zipSync, type Zippable } from 'three/addons/libs/fflate.module.js';
import type { Project } from '../core/types';
import { printMatrix, type Item, type PrintGroup } from './inventory';
import type { Mesh } from '../geometry/kernel/mesh';
import { engrave } from './marks';
import { writeStl } from './stl';
import type { Specification } from './specification';
import { specificationCsv, specificationJson, specificationText } from './tables';

/** Every body in its assembled position. */
export const assembledStl = (items: Item[], title: string): Uint8Array =>
  writeStl(items.map((i) => ({ mesh: i.part.mesh, matrix: i.pose })), title);

/** The mesh that is actually printed: with its part number, when that is wanted. */
export function printMesh(g: PrintGroup, project: Project): Mesh {
  if (!project.printer.engrave || g.connector) return g.part.mesh;
  return engrave(g.part, project.components.find((c) => c.id === g.items[0].owner), g.number);
}

/** One body flat on the print bed. */
export const printStl = (g: PrintGroup, project: Project): Uint8Array =>
  writeStl([{ mesh: printMesh(g, project), matrix: printMatrix(g.part) }], g.file);

/** Zip with one STL per unique part, named with the number of copies to print. */
export function partsZip(groups: PrintGroup[], items: Item[], spec: Specification, project: Project): Uint8Array {
  const files: Zippable = {};
  for (const g of groups) {
    const folder = g.connector ? 'tappar-och-sprintar' : 'delar';
    files[`${folder}/nr${String(g.number).padStart(2, '0')}-${g.file}-${g.items.length}st.stl`] = printStl(g, project);
  }
  files['hela-stallet.stl'] = assembledStl(items, project.name);
  files['specifikation.json'] = strToU8(specificationJson(spec));
  files['specifikation.csv'] = strToU8(specificationCsv(spec));
  files['specifikation.txt'] = strToU8(specificationText(spec));
  files['projekt.plantstand.json'] = strToU8(JSON.stringify(project, null, 2));
  return zipSync(files, { level: 6 });
}
