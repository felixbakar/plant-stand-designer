import { strToU8, zipSync, type Zippable } from 'three/addons/libs/fflate.module.js';
import type { Project } from '../core/types';
import { printMatrix, type Item, type PrintGroup } from './inventory';
import { writeStl } from './stl';
import type { Specification } from './specification';
import { specificationCsv, specificationJson, specificationText } from './tables';

/** Every body in its assembled position. */
export const assembledStl = (items: Item[], title: string): Uint8Array =>
  writeStl(items.map((i) => ({ mesh: i.part.mesh, matrix: i.pose })), title);

/** One body flat on the print bed. */
export const printStl = (g: PrintGroup): Uint8Array => writeStl([{ mesh: g.part.mesh, matrix: printMatrix(g.part) }], g.file);

/** Zip with one STL per unique part, named with the number of copies to print. */
export function partsZip(groups: PrintGroup[], items: Item[], spec: Specification, project: Project): Uint8Array {
  const files: Zippable = {};
  for (const g of groups) {
    const folder = g.connector ? 'tappar-och-sprintar' : 'delar';
    files[`${folder}/${g.items.length}st-${g.file}.stl`] = printStl(g);
  }
  files['hela-stallet.stl'] = assembledStl(items, project.name);
  files['specifikation.json'] = strToU8(specificationJson(spec));
  files['specifikation.csv'] = strToU8(specificationCsv(spec));
  files['specifikation.txt'] = strToU8(specificationText(spec));
  files['projekt.plantstand.json'] = strToU8(JSON.stringify(project, null, 2));
  return zipSync(files, { level: 6 });
}
