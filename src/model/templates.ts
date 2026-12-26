import type { Component, Project } from '../core/types';
import { createComponent, createProject, numbered } from './factory';
import { cornerPosts, tower } from './generators';

export interface Template {
  id: string;
  label: string;
  description: string;
  build: () => Component[];
}

const T = 18;
const TRAY = 12;
const LEVELS = [0, 218, 436];

export const TEMPLATES: Template[] = [
  {
    id: 'three',
    label: 'Tre plan',
    description: 'Tre plattformar rakt ovanför varandra, med stolpar i hörnen.',
    build: () => tower({ width: 240, depth: 240, levels: LEVELS, beams: ['left', 'right', 'back'] }),
  },
  {
    id: 'steps',
    label: 'Trappa',
    description: 'Tre höjder i rad, så att alla växter får ljus.',
    build: () => [
      ...tower({ width: 200, depth: 220, levels: [0, 150], at: [-200, 0] }),
      ...tower({ width: 200, depth: 220, levels: [0, 260], at: [0, 0] }),
      ...tower({ width: 200, depth: 220, levels: [0, 218, 390], at: [200, 0] }),
    ],
  },
  {
    id: 'l-shape',
    label: 'L-form',
    description: 'Två armar som möts i ett hörn.',
    build: () => [
      ...tower({ width: 240, depth: 240, levels: LEVELS }),
      ...tower({ width: 240, depth: 240, levels: [0, 218], at: [240, 0] }),
      ...tower({ width: 240, depth: 240, levels: [0, 218], at: [0, -240] }),
    ],
  },
  {
    id: 'l-tray',
    label: 'L-form med droppkant',
    description: 'En sammanhängande L-botten som samlar upp vatten.',
    build: () => {
      const low = 200 + TRAY;
      const tray = createComponent('platform', {
        name: 'L-botten med droppkant',
        position: [120, -120, 0],
        params: { shape: 'l', width: 480, depth: 480, notchWidth: 240, notchDepth: 240, notchCorner: 'fr', thickness: TRAY, ribbed: false, drainage: 'none', lip: 16, rails: 4, load: 15 },
      });
      const plates = [[0, 0, low], [240, 0, low], [0, -240, low], [0, 0, low + 218]].map((p) => createComponent('platform', { position: p as [number, number, number] }));
      return [tray, ...plates, ...plates.slice(0, 3).flatMap((p) => cornerPosts(tray, p)), ...cornerPosts(plates[0], plates[3])];
    },
  },
  {
    id: 'u-shape',
    label: 'U-form',
    description: 'Högt bak med en låg flygel på var sida.',
    build: () => [
      ...tower({ width: 240, depth: 240, levels: LEVELS }),
      ...tower({ width: 240, depth: 240, levels: [0, 218], at: [-240, 0] }),
      ...tower({ width: 240, depth: 240, levels: [0, 218], at: [240, 0] }),
      ...tower({ width: 240, depth: 240, levels: [0], at: [-240, -240] }),
      ...tower({ width: 240, depth: 240, levels: [0], at: [240, -240] }),
    ],
  },
  {
    id: 'corner',
    label: 'Hörnställ',
    description: 'Smalnar av uppåt och står in i ett hörn.',
    build: () => {
      const base = createComponent('platform', { position: [0, 0, 0], params: { width: 240, depth: 240 } });
      const mid = createComponent('platform', { position: [-25, 25, 218], params: { width: 190, depth: 190, ribSpacing: 42, load: 4 } });
      const top = createComponent('platform', { position: [-50, 50, 416], params: { width: 140, depth: 140, ribSpacing: 40, load: 2 } });
      return [base, mid, top, ...cornerPosts(base, mid), ...cornerPosts(mid, top, { width: 26, depth: 26 })];
    },
  },
  {
    id: 'empty',
    label: 'Tomt',
    description: 'Börja med en enda plattform.',
    build: () => [createComponent('platform', { position: [0, 0, 0], params: { thickness: T } })],
  },
];

export function projectFromTemplate(id: string, name: string): Project {
  const t = TEMPLATES.find((x) => x.id === id) ?? TEMPLATES[0];
  return createProject(name, numbered(t.build()));
}
