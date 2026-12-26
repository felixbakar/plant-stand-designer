import { frame, type Box3 } from '../core/math';
import type { BraceParams, BracketParams, CableClipParams, LedMountParams } from '../core/types';
import { fromOrigin, centred } from './handles';
import type { ComponentDef } from './types';

/** Evenly spread hole positions with a margin at both ends. */
export function spread(from: number, to: number, maxGap: number): number[] {
  const len = to - from;
  if (len < 10) return [(from + to) / 2];
  const n = Math.max(1, Math.ceil(len / maxGap));
  if (n === 1 && len < 16) return [(from + to) / 2];
  return Array.from({ length: n + 1 }, (_, i) => from + (len * i) / n);
}

/** Bracket holes keep clear of the web in the middle. */
export function bracketHoles(leg: number, p: BracketParams): [number, number][] {
  const along = spread(p.thickness + 11, leg - 8, 40);
  if (p.web === 'center') {
    const side = p.width / 4 + p.webThickness / 4;
    return along.flatMap((x): [number, number][] => [[x, side], [x, -side]]);
  }
  return along.map((x): [number, number] => [x, 0]);
}

const bracketBox = (p: BracketParams): Box3 => ({ min: [0, -p.width / 2, 0], max: [p.legA, p.width / 2, p.legB] });

export const bracketDef: ComponentDef<'bracket'> = {
  type: 'bracket',
  label: 'Vinkelfäste',
  defaults: { legA: 45, legB: 45, width: 28, thickness: 5, web: 'none', webThickness: 4, wall: false },
  fields: [
    { key: 'legA', label: 'Vågrätt ben', kind: 'number', unit: 'mm', min: 20, max: 200, step: 1, group: 'Mått' },
    { key: 'legB', label: 'Lodrätt ben', kind: 'number', unit: 'mm', min: 20, max: 200, step: 1, group: 'Mått' },
    { key: 'width', label: 'Bredd', kind: 'number', unit: 'mm', min: 14, max: 120, step: 1, group: 'Mått' },
    { key: 'thickness', label: 'Tjocklek', kind: 'number', unit: 'mm', min: 3, max: 14, step: 0.4, group: 'Mått' },
    { key: 'web', label: 'Kil', kind: 'select', group: 'Uppbyggnad', options: [{ value: 'none', label: 'Ingen' }, { value: 'center', label: 'Mitt' }] },
    { key: 'wall', label: 'Mot vägg', kind: 'toggle', group: 'Uppbyggnad', hint: 'Det lodräta benet skruvas i väggen. Välj skruv och plugg efter väggens material.' },
    { key: 'webThickness', label: 'Kiltjocklek', kind: 'number', unit: 'mm', min: 2.4, max: 20, step: 0.4, group: 'Uppbyggnad', when: (p) => p.web !== 'none' },
  ],
  bounds: bracketBox,
  flanges: (p) => [
    { id: 'a', frame: frame([0, 0, 0], [0, 0, -1], [1, 0, 0]), holes: bracketHoles(p.legA, p).map(([x, y]) => [x, -y]), thickness: p.thickness },
    { id: 'b', frame: frame([0, 0, 0], [-1, 0, 0], [0, 0, 1]), holes: bracketHoles(p.legB, p), thickness: p.thickness },
  ],
  handles: (p) => {
    const b = bracketBox(p);
    return [fromOrigin(0, 'legA', b)[0], fromOrigin(2, 'legB', b)[0], ...centred(1, 'width', b)];
  },
};

const braceBox = (p: BraceParams): Box3 => ({ min: [0, -p.width / 2, -p.rise], max: [p.run, p.width / 2, 0] });

export const braceDef: ComponentDef<'brace'> = {
  type: 'brace',
  label: 'Snedstötta',
  defaults: { run: 90, rise: 90, width: 20, thickness: 10, pad: 34 },
  fields: [
    { key: 'run', label: 'Utstick', kind: 'number', unit: 'mm', min: 40, max: 400, step: 1, group: 'Mått' },
    { key: 'rise', label: 'Höjd', kind: 'number', unit: 'mm', min: 40, max: 400, step: 1, group: 'Mått' },
    { key: 'width', label: 'Bredd', kind: 'number', unit: 'mm', min: 14, max: 80, step: 1, group: 'Mått' },
    { key: 'thickness', label: 'Stagtjocklek', kind: 'number', unit: 'mm', min: 5, max: 30, step: 0.5, group: 'Mått' },
    { key: 'pad', label: 'Fästplatta', kind: 'number', unit: 'mm', min: 20, max: 80, step: 1, group: 'Uppbyggnad' },
  ],
  bounds: braceBox,
  flanges: (p) => [
    { id: 'top', frame: frame([0, 0, 0], [0, 0, 1], [1, 0, 0]), holes: [[p.run - 9, 0]], thickness: 6 },
    { id: 'side', frame: frame([0, 0, 0], [-1, 0, 0], [0, 0, 1]), holes: [[-p.rise + 9, 0]], thickness: 6 },
  ],
  handles: (p) => {
    const b = braceBox(p);
    return [fromOrigin(0, 'run', b)[0], { ...fromOrigin(2, 'rise', b)[1], shift: 0 }, ...centred(1, 'width', b)];
  },
};

export const footDef: ComponentDef<'foot'> = {
  type: 'foot',
  label: 'Ställfot',
  defaults: { diameter: 36, height: 14 },
  fields: [
    { key: 'diameter', label: 'Diameter', kind: 'number', unit: 'mm', min: 18, max: 100, step: 1, group: 'Mått' },
    { key: 'height', label: 'Höjd', kind: 'number', unit: 'mm', min: 8, max: 60, step: 1, group: 'Mått' },
  ],
  bounds: (p) => ({ min: [-p.diameter / 2, -p.diameter / 2, 0], max: [p.diameter / 2, p.diameter / 2, p.height] }),
  flanges: (p) => [{ id: 'top', frame: frame([0, 0, p.height], [0, 0, 1], [1, 0, 0]), holes: [[0, 0]], thickness: Math.min(6, p.height - 3) }],
  handles: (p) => {
    const r = p.diameter / 2;
    return [fromOrigin(2, 'height', { min: [-r, -r, 0], max: [r, r, p.height] })[0]];
  },
};

const clipPitch = (p: CableClipParams): number => p.cableDiameter + 2 * p.wall;
export const clipSpan = (p: CableClipParams): number => clipPitch(p) * p.count;
export const CLIP_TAB = 13;

const clipBox = (p: CableClipParams): Box3 => ({
  min: [-clipSpan(p) / 2, -p.width / 2, 0],
  max: [clipSpan(p) / 2 + CLIP_TAB, p.width / 2, p.wall * 2 + p.cableDiameter],
});

export const cableClipDef: ComponentDef<'cableClip'> = {
  type: 'cableClip',
  label: 'Kabelhållare',
  defaults: { cableDiameter: 6, count: 1, width: 12, wall: 2.4 },
  fields: [
    { key: 'cableDiameter', label: 'Kabeldiameter', kind: 'number', unit: 'mm', min: 2, max: 25, step: 0.5, group: 'Mått' },
    { key: 'count', label: 'Antal kablar', kind: 'number', unit: 'st', min: 1, max: 6, step: 1, group: 'Mått' },
    { key: 'width', label: 'Bredd', kind: 'number', unit: 'mm', min: 10, max: 40, step: 1, group: 'Mått' },
    { key: 'wall', label: 'Vägg', kind: 'number', unit: 'mm', min: 1.6, max: 6, step: 0.4, group: 'Uppbyggnad' },
  ],
  bounds: clipBox,
  flanges: (p) => [{ id: 'base', frame: frame([0, 0, 0], [0, 0, -1], [1, 0, 0]), holes: [[clipSpan(p) / 2 + 6.5, 0]], thickness: 3.2 }],
  handles: (p) => centred(1, 'width', clipBox(p)),
};

export const LED_WING = 13;
export const ledOuterWidth = (p: LedMountParams): number => p.size + 2 * p.wall;
const ledBox = (p: LedMountParams): Box3 => {
  const h = p.variant === 'channel' ? p.height + p.wall + 3 : p.size + p.wall + 3;
  const w = ledOuterWidth(p) / 2 + LED_WING;
  return { min: [-w, -p.length / 2, -h], max: [w, p.length / 2, 0] };
};

export const ledMountDef: ComponentDef<'ledMount'> = {
  type: 'ledMount',
  label: 'LED-fäste',
  defaults: { variant: 'channel', size: 17.5, height: 8, length: 16, wall: 2.4 },
  fields: [
    { key: 'variant', label: 'För', kind: 'select', group: 'Mått', options: [{ value: 'channel', label: 'LED-profil' }, { value: 'tube', label: 'Lysrör' }] },
    { key: 'size', label: 'Bredd / diameter', kind: 'number', unit: 'mm', min: 6, max: 60, step: 0.5, group: 'Mått', hint: 'T5-rör är 16 mm, T8-rör 26 mm. Vanliga aluminiumprofiler är 17–18 mm breda.' },
    { key: 'height', label: 'Profilhöjd', kind: 'number', unit: 'mm', min: 4, max: 40, step: 0.5, group: 'Mått', when: (p) => p.variant === 'channel' },
    { key: 'length', label: 'Längd', kind: 'number', unit: 'mm', min: 10, max: 80, step: 1, group: 'Mått' },
    { key: 'wall', label: 'Vägg', kind: 'number', unit: 'mm', min: 1.6, max: 6, step: 0.4, group: 'Uppbyggnad' },
  ],
  bounds: ledBox,
  flanges: (p) => {
    const x = ledOuterWidth(p) / 2 + 6.5;
    return [{ id: 'base', frame: frame([0, 0, 0], [0, 0, 1], [1, 0, 0]), holes: [[x, 0], [-x, 0]], thickness: 3.2 }];
  },
  handles: (p) => centred(1, 'length', ledBox(p)),
};
