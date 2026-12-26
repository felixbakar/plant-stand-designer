import { frame, type Box3 } from '../core/math';
import type { ComponentType } from '../core/types';
import { bracketDef, braceDef, cableClipDef, footDef, ledMountDef } from './accessories';
import { couplingDef } from './couplings';
import { centred, fromOrigin } from './handles';
import { hookDef } from './hooks';
import type { BarEnd, ComponentDef } from './types';

/** Ends of a bar standing along local Z. */
const uprightEnds = (w: number, d: number, length: number): BarEnd[] => [
  { id: 'bottom', frame: frame([0, 0, 0], [0, 0, -1], [1, 0, 0]), w, d, solid: length },
  { id: 'top', frame: frame([0, 0, length], [0, 0, 1], [1, 0, 0]), w, d, solid: length },
];

const block = (w: number, d: number, h: number): Box3 => ({ min: [-w / 2, -d / 2, 0], max: [w / 2, d / 2, h] });

const isL = (p: Record<string, unknown>): boolean => p.shape === 'l';

const platformDef: ComponentDef<'platform'> = {
  type: 'platform',
  label: 'Plattform',
  defaults: {
    shape: 'rect',
    sideArm: 120,
    backArm: 120,
    notchCorner: 'fr',
    width: 240,
    depth: 240,
    thickness: 18,
    deck: 3.2,
    ribbed: true,
    ribWidth: 3.2,
    ribSpacing: 48,
    cornerRadius: 6,
    lip: 0,
    rails: 0,
    drainage: 'holes',
    drainSize: 8,
    load: 5,
  },
  fields: [
    { key: 'shape', label: 'Form', kind: 'select', group: 'Mått', options: [{ value: 'rect', label: 'Fyrkantig' }, { value: 'l', label: 'L-form' }] },
    { key: 'width', label: 'Bredd', kind: 'number', unit: 'mm', min: 60, max: 1200, step: 1, group: 'Mått' },
    { key: 'depth', label: 'Djup', kind: 'number', unit: 'mm', min: 60, max: 1200, step: 1, group: 'Mått' },
    { key: 'notchCorner', label: 'Öppet hörn', kind: 'select', group: 'Mått', when: isL, options: [{ value: 'fr', label: 'Fram höger' }, { value: 'fl', label: 'Fram vänster' }, { value: 'br', label: 'Bak höger' }, { value: 'bl', label: 'Bak vänster' }] },
    { key: 'backArm', label: 'Armbredd, längs bredden', kind: 'number', unit: 'mm', min: 40, max: 1100, step: 1, group: 'Mått', when: isL },
    { key: 'sideArm', label: 'Armbredd, längs djupet', kind: 'number', unit: 'mm', min: 40, max: 1100, step: 1, group: 'Mått', when: isL },
    { key: 'thickness', label: 'Tjocklek', kind: 'number', unit: 'mm', min: 8, max: 60, step: 0.5, group: 'Mått', hint: 'Total höjd med ribbor. Dubbel tjocklek ger ungefär åtta gånger styvare platta.' },
    { key: 'cornerRadius', label: 'Hörnradie', kind: 'number', unit: 'mm', min: 0, max: 60, step: 1, group: 'Mått' },
    { key: 'load', label: 'Växter på plattan', kind: 'number', unit: 'kg', min: 0, max: 60, step: 0.5, group: 'Belastning', hint: 'Kruka, blöt jord och växt tillsammans. En 20 cm-kruka väger ofta 4–6 kg nyvattnad.' },
    { key: 'ribbed', label: 'Ribbor under', kind: 'toggle', group: 'Uppbyggnad' },
    { key: 'deck', label: 'Skiva', kind: 'number', unit: 'mm', min: 1.6, max: 20, step: 0.2, group: 'Uppbyggnad', when: (p) => p.ribbed === true },
    { key: 'ribWidth', label: 'Ribbredd', kind: 'number', unit: 'mm', min: 1.6, max: 12, step: 0.4, group: 'Uppbyggnad', when: (p) => p.ribbed === true },
    { key: 'ribSpacing', label: 'Ribbavstånd', kind: 'number', unit: 'mm', min: 20, max: 120, step: 1, group: 'Uppbyggnad', when: (p) => p.ribbed === true },
    { key: 'lip', label: 'Kantlist', kind: 'number', unit: 'mm', min: 0, max: 100, step: 1, group: 'Uppbyggnad', hint: 'Upphöjd kant runt plattan. Med tät botten samlar den upp vatten.' },
    { key: 'rails', label: 'Räfflor', kind: 'number', unit: 'mm', min: 0, max: 15, step: 0.5, group: 'Uppbyggnad', hint: 'Lyfter krukan så att den inte står i vattnet.' },
    { key: 'drainage', label: 'Dränering', kind: 'select', group: 'Uppbyggnad', options: [{ value: 'none', label: 'Tät' }, { value: 'holes', label: 'Hål' }, { value: 'slots', label: 'Spår' }] },
    { key: 'drainSize', label: 'Hålstorlek', kind: 'number', unit: 'mm', min: 3, max: 20, step: 0.5, group: 'Uppbyggnad', when: (p) => p.drainage !== 'none' },
  ],
  bounds: (p) => ({ min: [-p.width / 2, -p.depth / 2, 0], max: [p.width / 2, p.depth / 2, p.thickness + Math.max(p.lip, p.rails)] }),
  receiver: (p) => block(p.width, p.depth, p.thickness),
  handles: (p) => {
    const b = block(p.width, p.depth, p.thickness);
    return [...centred(0, 'width', b), ...centred(1, 'depth', b), ...fromOrigin(2, 'thickness', b)];
  },
};

const postDef: ComponentDef<'post'> = {
  type: 'post',
  label: 'Stolpe',
  defaults: { width: 30, depth: 30, length: 200, cableGroove: 'none', grooveSize: 8 },
  fields: [
    { key: 'width', label: 'Bredd', kind: 'number', unit: 'mm', min: 14, max: 120, step: 1, group: 'Mått' },
    { key: 'depth', label: 'Djup', kind: 'number', unit: 'mm', min: 14, max: 120, step: 1, group: 'Mått' },
    { key: 'length', label: 'Höjd', kind: 'number', unit: 'mm', min: 20, max: 2000, step: 1, group: 'Mått' },
    { key: 'cableGroove', label: 'Kabelspår', kind: 'select', group: 'Uppbyggnad', options: [{ value: 'none', label: 'Inget' }, { value: 'x+', label: 'Höger' }, { value: 'x-', label: 'Vänster' }, { value: 'y+', label: 'Bak' }, { value: 'y-', label: 'Fram' }] },
    { key: 'grooveSize', label: 'Spårbredd', kind: 'number', unit: 'mm', min: 4, max: 20, step: 0.5, group: 'Uppbyggnad', when: (p) => p.cableGroove !== 'none' },
  ],
  bounds: (p) => block(p.width, p.depth, p.length),
  receiver: (p) => block(p.width, p.depth, p.length),
  ends: (p) => uprightEnds(p.width, p.depth, p.length),
  handles: (p) => {
    const b = block(p.width, p.depth, p.length);
    return [...centred(0, 'width', b), ...centred(1, 'depth', b), ...fromOrigin(2, 'length', b)];
  },
};

const beamBox = (p: { width: number; height: number; length: number }): Box3 => ({
  min: [-p.length / 2, -p.width / 2, 0],
  max: [p.length / 2, p.width / 2, p.height],
});

const beamDef: ComponentDef<'beam'> = {
  type: 'beam',
  label: 'Regel',
  defaults: { width: 24, height: 30, length: 180 },
  fields: [
    { key: 'length', label: 'Längd', kind: 'number', unit: 'mm', min: 20, max: 2000, step: 1, group: 'Mått' },
    { key: 'width', label: 'Bredd', kind: 'number', unit: 'mm', min: 10, max: 120, step: 1, group: 'Mått' },
    { key: 'height', label: 'Höjd', kind: 'number', unit: 'mm', min: 14, max: 120, step: 1, group: 'Mått', hint: 'Höjden avgör styvheten. En dubbelt så hög regel böjer sig ungefär en åttondel.' },
  ],
  bounds: beamBox,
  receiver: beamBox,
  ends: (p) => [
    { id: 'left', frame: frame([-p.length / 2, 0, p.height / 2], [-1, 0, 0], [0, -1, 0]), w: p.width, d: p.height, solid: p.length },
    { id: 'right', frame: frame([p.length / 2, 0, p.height / 2], [1, 0, 0], [0, 1, 0]), w: p.width, d: p.height, solid: p.length },
  ],
  handles: (p) => {
    const b = beamBox(p);
    return [...centred(0, 'length', b), ...centred(1, 'width', b), ...fromOrigin(2, 'height', b)];
  },
};

const spacerDef: ComponentDef<'spacer'> = {
  type: 'spacer',
  label: 'Justerbar distans',
  defaults: { width: 34, height: 120, wall: 5, pitch: 10 },
  fields: [
    { key: 'height', label: 'Höjd', kind: 'number', unit: 'mm', min: 70, max: 500, step: 1, group: 'Mått' },
    { key: 'width', label: 'Bredd', kind: 'number', unit: 'mm', min: 28, max: 80, step: 1, group: 'Mått' },
    { key: 'wall', label: 'Vägg', kind: 'number', unit: 'mm', min: 3, max: 10, step: 0.4, group: 'Uppbyggnad' },
    { key: 'pitch', label: 'Hålsteg', kind: 'number', unit: 'mm', min: 9, max: 25, step: 1, group: 'Uppbyggnad', hint: 'Avståndet mellan lägena när du ändrar höjden på det färdiga stället.' },
  ],
  bounds: (p) => block(p.width, p.width, p.height),
  ends: (p) => uprightEnds(p.width, p.width, p.height).map((e) => ({ ...e, w: e.id === 'top' ? p.width - 2 * p.wall : p.width, d: e.id === 'top' ? p.width - 2 * p.wall : p.width, solid: 24 })),
  handles: (p) => fromOrigin(2, 'height', block(p.width, p.width, p.height)),
};

export const DEFINITIONS: { [T in ComponentType]: ComponentDef<T> } = {
  platform: platformDef,
  post: postDef,
  beam: beamDef,
  coupling: couplingDef,
  bracket: bracketDef,
  brace: braceDef,
  spacer: spacerDef,
  foot: footDef,
  cableClip: cableClipDef,
  ledMount: ledMountDef,
  hook: hookDef,
};

/** Type-erased lookup; params always belong to the matching definition. */
export const definitionOf = (type: ComponentType): ComponentDef<never> => DEFINITIONS[type] as unknown as ComponentDef<never>;
