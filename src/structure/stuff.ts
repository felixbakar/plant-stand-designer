import type { Component, PrinterSettings, Project } from '../core/types';
import { isWood } from '../library/stock';
import { MATERIALS, type Material } from './materials';

/** Cautious values for ordinary building timber and spruce plywood, kept indoors. */
const SPRUCE: Omit<Material, 'id'> = {
  label: 'Trä', density: 0.47, modulus: 8000, strength: 28, layerBond: 1, longTerm: 0.6, creep: 1.6, softens: 400, water: 'fair', uv: 'fair', summary: 'Gran från bygghandeln.',
};
const PLYWOOD: Omit<Material, 'id'> = {
  label: 'Plywood', density: 0.48, modulus: 5000, strength: 22, layerBond: 1, longTerm: 0.55, creep: 1.7, softens: 400, water: 'fair', uv: 'fair', summary: 'Konstruktionsplywood av gran.',
};

export type Stuff = Omit<Material, 'id'>;

/** What a part is made of, as far as strength and weight are concerned. */
export function stuffOf(c: Component, project: Pick<Project, 'material'>): Stuff {
  if (isWood(c)) return c.type === 'platform' ? PLYWOOD : SPRUCE;
  return MATERIALS[c.material ?? project.material];
}

/** Printer settings that describe a solid bar, for the section of a wooden part. */
export const solidFor = (c: Component, p: PrinterSettings): PrinterSettings => (isWood(c) ? { ...p, walls: 1000 } : p);
