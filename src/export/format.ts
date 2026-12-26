import { round } from '../core/math';

const decimal = (v: number, d: number): string => round(v, d).toString().replace('.', ',');

export const mm = (v: number, d = 1): string => `${decimal(v, d)} mm`;
export const num = (v: number, d = 1): string => decimal(v, d);
export const kilos = (v: number, d = 1): string => `${decimal(v, d)} kg`;
export const grams = (v: number): string => (v >= 1000 ? `${decimal(v / 1000, 2)} kg` : `${Math.round(v)} g`);
export const metres = (v: number): string => `${Math.round(v)} m`;
export const kronor = (v: number): string => `${Math.round(v)} kr`;

export function duration(minutes: number): string {
  const m = Math.round(minutes);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 48) return m % 60 >= 5 ? `${h} h ${Math.round((m % 60) / 5) * 5} min` : `${h} h`;
  return `${Math.floor(h / 24)} dygn ${h % 24} h`;
}
