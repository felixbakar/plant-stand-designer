import type { Appearance, Environment, JointChoice, PrinterSettings } from '../core/types';

export const DEFAULT_PRINTER: PrinterSettings = {
  bed: [256, 256, 256],
  tolerance: 0.2,
  pressFactor: 0.5,
  looseFactor: 1.75,
  holeCompensation: 0.2,
  nozzle: 0.4,
  layerHeight: 0.2,
  walls: 4,
  infill: 25,
  flow: 9,
  filamentDiameter: 1.75,
  filamentPrice: 250,
  looseTenons: true,
  autoSplit: true,
  engrave: true,
  screw: 'M4',
};

export const DEFAULT_JOINT: JointChoice = { mount: 'screw', style: 'screw' };

export const DEFAULT_ENVIRONMENT: Environment = { temperature: 30, humid: true, years: 5 };

export const DEFAULT_APPEARANCE: Appearance = {
  theme: 'greenhouse',
  platformColor: '#e9ece6',
  postColor: '#2f5d50',
  accentColor: '#d98a1f',
  finish: 'satin',
  opacity: 1,
  showLayers: false,
  showPlants: false,
};

/** Print volumes of common printers, for the printer settings dialog. */
export const PRINTER_PRESETS: { id: string; label: string; bed: [number, number, number] }[] = [
  { id: 'bambu-a1', label: 'Bambu Lab A1, P1, X1', bed: [256, 256, 256] },
  { id: 'bambu-mini', label: 'Bambu Lab A1 mini', bed: [180, 180, 180] },
  { id: 'prusa-mk4', label: 'Prusa MK4', bed: [250, 210, 220] },
  { id: 'prusa-mini', label: 'Prusa MINI', bed: [180, 180, 180] },
  { id: 'ender-3', label: 'Creality Ender 3', bed: [220, 220, 250] },
  { id: 'k1', label: 'Creality K1', bed: [220, 220, 250] },
  { id: 'k1-max', label: 'Creality K1 Max', bed: [300, 300, 300] },
  { id: 'cr-10', label: 'Creality CR-10', bed: [300, 300, 400] },
];
