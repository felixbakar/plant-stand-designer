import type { MaterialId } from '../core/types';

/**
 * Typical data for common filaments. Values vary between brands; they are
 * rounded towards the cautious side and only used for comparisons.
 */
export interface Material {
  id: MaterialId;
  label: string;
  /** g/cm³ */
  density: number;
  /** Short-term stiffness of a printed part, MPa. */
  modulus: number;
  /** Tensile strength along the layers, MPa. */
  strength: number;
  /** Strength across layers relative to along them. */
  layerBond: number;
  /** Share of the strength that may be used for years without creep failure. */
  longTerm: number;
  /** How many times the initial deflection grows over years. */
  creep: number;
  /** Softening temperature, °C. */
  softens: number;
  water: 'good' | 'fair' | 'poor';
  uv: 'good' | 'fair' | 'poor';
  summary: string;
}

export const MATERIALS: Record<MaterialId, Material> = {
  pla: {
    id: 'pla', label: 'PLA', density: 1.24, modulus: 2600, strength: 45, layerBond: 0.55, longTerm: 0.2, creep: 3.2, softens: 57, water: 'fair', uv: 'fair',
    summary: 'Styvt och lätt att skriva ut, men kryper under ständig last och mjuknar redan vid 55–60 °C.',
  },
  petg: {
    id: 'petg', label: 'PETG', density: 1.27, modulus: 1700, strength: 40, layerBond: 0.65, longTerm: 0.28, creep: 2.4, softens: 78, water: 'good', uv: 'fair',
    summary: 'Segt, tål vatten och varm belysning. Bra förstahandsval för växtställ.',
  },
  asa: {
    id: 'asa', label: 'ASA', density: 1.07, modulus: 1800, strength: 38, layerBond: 0.5, longTerm: 0.32, creep: 2, softens: 98, water: 'good', uv: 'good',
    summary: 'Tål sol och värme bäst. Kräver varm, inbyggd skrivare och god ventilation.',
  },
  abs: {
    id: 'abs', label: 'ABS', density: 1.04, modulus: 1800, strength: 36, layerBond: 0.45, longTerm: 0.3, creep: 2.1, softens: 100, water: 'good', uv: 'poor',
    summary: 'Tål värme men gulnar i sol. Kräver inbyggd skrivare och god ventilation.',
  },
  pa: {
    id: 'pa', label: 'Nylon', density: 1.13, modulus: 1200, strength: 45, layerBond: 0.7, longTerm: 0.25, creep: 3, softens: 70, water: 'poor', uv: 'fair',
    summary: 'Mycket segt men suger åt sig fukt och blir då mjukare. Sällan rätt val intill blöt jord.',
  },
  pc: {
    id: 'pc', label: 'Polykarbonat', density: 1.2, modulus: 2100, strength: 55, layerBond: 0.55, longTerm: 0.35, creep: 1.8, softens: 110, water: 'good', uv: 'fair',
    summary: 'Starkast och värmetåligast. Svårt att skriva ut utan varm kammare.',
  },
};

export const SAFETY = 2;

/** Lowers strength and stiffness as the temperature nears the softening point. */
export function temperatureFactor(m: Pick<Material, 'softens'>, celsius: number): number {
  const f = (m.softens - 8 - celsius) / (m.softens - 8 - 20);
  return Math.min(1, Math.max(0.05, f));
}

/** Stress that the part may carry for years, MPa. Includes the safety factor. */
export const allowableStress = (m: Omit<Material, 'id'>, celsius: number): number =>
  (m.strength * 0.7 * m.longTerm * temperatureFactor(m, celsius)) / SAFETY;

/** Creep multiplier for the planned lifetime. */
export const creepFactor = (m: Omit<Material, 'id'>, celsius: number, years: number): number =>
  1 + ((m.creep - 1) * Math.min(1.3, 0.6 + 0.08 * years)) / Math.sqrt(temperatureFactor(m, celsius));
