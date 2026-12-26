import { frame, type Box3, type Vec3 } from '../core/math';
import type { CouplingParams, CouplingVariant } from '../core/types';
import type { ComponentDef, Socket } from './types';

/** Socket directions per coupling variant. */
export const COUPLING_ARMS: Record<CouplingVariant, Vec3[]> = {
  straight: [[0, 0, 1], [0, 0, -1]],
  elbow: [[0, 0, -1], [1, 0, 0]],
  tee: [[0, 0, 1], [0, 0, -1], [1, 0, 0]],
  cross: [[0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0]],
  corner: [[0, 0, -1], [1, 0, 0], [0, 1, 0]],
};

const ARM_IDS: Record<string, string> = {
  '0,0,1': 'up',
  '0,0,-1': 'down',
  '1,0,0': 'right',
  '-1,0,0': 'left',
  '0,1,0': 'back',
  '0,-1,0': 'front',
};

/** Half extents of the solid centre block. */
export function couplingHub(p: CouplingParams): Vec3 {
  const beams = COUPLING_ARMS[p.variant].some((a) => a[2] === 0);
  if (!beams) return [p.postWidth / 2 + p.wall, p.postDepth / 2 + p.wall, p.wall / 2];
  return [
    Math.max(p.postWidth, p.variant === 'corner' ? p.beamWidth : 0) / 2 + p.wall,
    Math.max(p.postDepth, p.beamWidth) / 2 + p.wall,
    p.beamHeight / 2 + p.wall,
  ];
}

export function couplingSockets(p: CouplingParams): Socket[] {
  const hub = couplingHub(p);
  return COUPLING_ARMS[p.variant].map((dir): Socket => {
    const id = ARM_IDS[dir.join(',')];
    const vertical = dir[2] !== 0;
    const axis = vertical ? 2 : dir[0] !== 0 ? 0 : 1;
    const origin: Vec3 = [dir[0] * hub[0], dir[1] * hub[1], dir[2] * hub[2]];
    // Beam sockets keep local Z as the frame's Y so that heights line up.
    const xHint: Vec3 = vertical ? [1, 0, 0] : axis === 0 ? [0, dir[0], 0] : [-dir[1], 0, 0];
    return {
      id,
      frame: frame(origin, dir, xHint),
      w: vertical ? p.postWidth : p.beamWidth,
      d: vertical ? p.postDepth : p.beamHeight,
      reach: p.reach,
      wall: p.wall,
    };
  });
}

function couplingBounds(p: CouplingParams): Box3 {
  const hub = couplingHub(p);
  const b: Box3 = { min: [-hub[0], -hub[1], -hub[2]], max: [...hub] };
  for (const dir of COUPLING_ARMS[p.variant]) {
    for (let i = 0; i < 3; i++) {
      if (dir[i] > 0) b.max[i] = hub[i] + p.reach;
      if (dir[i] < 0) b.min[i] = -hub[i] - p.reach;
    }
  }
  return b;
}

const hasBeam = (p: Record<string, unknown>): boolean => p.variant !== 'straight';

export const couplingDef: ComponentDef<'coupling'> = {
  type: 'coupling',
  label: 'Koppling',
  defaults: { variant: 'tee', postWidth: 30, postDepth: 30, beamWidth: 24, beamHeight: 30, wall: 5, reach: 32 },
  fields: [
    { key: 'variant', label: 'Form', kind: 'select', group: 'Mått', options: [{ value: 'straight', label: 'Rak skarv' }, { value: 'elbow', label: 'Vinkel' }, { value: 'tee', label: 'T-koppling' }, { value: 'cross', label: 'Kryss' }, { value: 'corner', label: 'Trevägshörn' }] },
    { key: 'postWidth', label: 'Stolpe, bredd', kind: 'number', unit: 'mm', min: 14, max: 80, step: 1, group: 'Mått' },
    { key: 'postDepth', label: 'Stolpe, djup', kind: 'number', unit: 'mm', min: 14, max: 80, step: 1, group: 'Mått' },
    { key: 'beamWidth', label: 'Regel, bredd', kind: 'number', unit: 'mm', min: 10, max: 80, step: 1, group: 'Mått', when: hasBeam },
    { key: 'beamHeight', label: 'Regel, höjd', kind: 'number', unit: 'mm', min: 14, max: 80, step: 1, group: 'Mått', when: hasBeam },
    { key: 'reach', label: 'Insticksdjup', kind: 'number', unit: 'mm', min: 15, max: 80, step: 1, group: 'Uppbyggnad' },
    { key: 'wall', label: 'Vägg', kind: 'number', unit: 'mm', min: 3, max: 12, step: 0.4, group: 'Uppbyggnad' },
  ],
  bounds: couplingBounds,
  sockets: couplingSockets,
  handles: () => [],
};
