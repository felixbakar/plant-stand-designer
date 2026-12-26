import type { PrinterSettings } from '../core/types';
import type { BuiltPart } from '../geometry/build';
import type { Material } from './materials';

export interface PrintEstimate {
  /** Extruded plastic, cm³. */
  volume: number;
  grams: number;
  /** Filament length, metres. */
  metres: number;
  minutes: number;
  cost: number;
}

/**
 * Splits the part into a shell of solid walls and a core filled with infill.
 * Good to roughly ±20 % compared with a slicer.
 */
export function estimatePart(part: Pick<BuiltPart, 'report' | 'printSize'>, p: PrinterSettings, m: Material): PrintEstimate {
  const { volume, area } = part.report;
  const wall = p.walls * p.nozzle * 1.05;
  const shell = Math.min(volume, area * wall * 0.85);
  const plastic = shell + (volume - shell) * (p.infill / 100);
  const cm3 = plastic / 1000;
  const grams = cm3 * m.density;
  const layers = part.printSize[2] / p.layerHeight;
  const seconds = plastic / p.flow + layers * 2.2 + 240;
  return {
    volume: cm3,
    grams,
    metres: plastic / (Math.PI * (p.filamentDiameter / 2) ** 2) / 1000,
    minutes: seconds / 60,
    cost: (grams / 1000) * p.filamentPrice,
  };
}

export const sumEstimates = (list: PrintEstimate[]): PrintEstimate =>
  list.reduce(
    (a, b) => ({
      volume: a.volume + b.volume,
      grams: a.grams + b.grams,
      metres: a.metres + b.metres,
      minutes: a.minutes + b.minutes,
      cost: a.cost + b.cost,
    }),
    { volume: 0, grams: 0, metres: 0, minutes: 0, cost: 0 },
  );
