import type { Appearance, Finish } from '../core/types';

export interface Theme {
  id: string;
  label: string;
  values: Pick<Appearance, 'platformColor' | 'postColor' | 'accentColor' | 'finish'>;
}

export const THEMES: Theme[] = [
  { id: 'greenhouse', label: 'Växthus', values: { platformColor: '#e9ece6', postColor: '#2f5d50', accentColor: '#d98a1f', finish: 'satin' } },
  { id: 'black', label: 'Minimalistiskt svart', values: { platformColor: '#2a2c2e', postColor: '#1c1d1f', accentColor: '#6d7478', finish: 'matte' } },
  { id: 'white', label: 'Vitt', values: { platformColor: '#f4f4f1', postColor: '#e6e6e1', accentColor: '#b9beb9', finish: 'satin' } },
  { id: 'industrial', label: 'Industriellt', values: { platformColor: '#8b9196', postColor: '#4a4f54', accentColor: '#d9a441', finish: 'metal' } },
  { id: 'wood', label: 'Naturträ', values: { platformColor: '#c79a63', postColor: '#a87848', accentColor: '#5d4630', finish: 'wood' } },
  { id: 'modern', label: 'Modern', values: { platformColor: '#d8dfe6', postColor: '#e2694f', accentColor: '#27364a', finish: 'gloss' } },
];

export const FINISHES: { id: Finish; label: string; roughness: number; metalness: number }[] = [
  { id: 'matte', label: 'Matt', roughness: 0.92, metalness: 0 },
  { id: 'satin', label: 'Halvblank', roughness: 0.58, metalness: 0 },
  { id: 'gloss', label: 'Blank', roughness: 0.22, metalness: 0 },
  { id: 'wood', label: 'Trä', roughness: 0.78, metalness: 0 },
  { id: 'metal', label: 'Metall', roughness: 0.38, metalness: 0.75 },
];
