import { frame, type Box3 } from '../core/math';
import type { HookParams } from '../core/types';
import { fromOrigin, centred } from './handles';
import type { ComponentDef } from './types';

/** The back plate reaches this far above the arm, where its upper screw sits. */
export const HOOK_TOP = 26;
/** The arm continues this far past the point where the plant hangs. */
export const HOOK_TIP = 15;
export const HOOK_PLATE = 7;

/** Rough size of the pot, for the picture and for finding a free spot. */
export const potRadius = (p: Pick<HookParams, 'reach' | 'load'>): number => Math.min(p.reach * 0.62, 42 + p.load * 9);

const hookBox = (p: HookParams): Box3 => ({ min: [0, -p.width / 2, -p.height], max: [p.reach + HOOK_TIP, p.width / 2, HOOK_TOP] });

/**
 * Arm for a hanging pot. Origin on the post's face, level with the top of the
 * arm; +X points out from the post.
 */
export const hookDef: ComponentDef<'hook'> = {
  type: 'hook',
  label: 'Växtkrok',
  defaults: { reach: 140, height: 90, width: 22, thickness: 14, load: 2 },
  fields: [
    { key: 'load', label: 'Växt med kruka', kind: 'number', unit: 'kg', min: 0, max: 15, step: 0.5, group: 'Last', hint: 'Väg krukan nyvattnad, blöt jord väger mycket.' },
    { key: 'reach', label: 'Utstick', kind: 'number', unit: 'mm', min: 50, max: 230, step: 1, group: 'Mått', hint: 'Från stolpen till där växten hänger. Räkna med halva krukans bredd och lite till.' },
    { key: 'height', label: 'Höjd', kind: 'number', unit: 'mm', min: 50, max: 220, step: 1, group: 'Mått', hint: 'En högre krok drar mindre i skruvarna.' },
    { key: 'width', label: 'Bredd', kind: 'number', unit: 'mm', min: 14, max: 60, step: 1, group: 'Mått' },
    { key: 'thickness', label: 'Armens tjocklek', kind: 'number', unit: 'mm', min: 9, max: 30, step: 0.5, group: 'Mått' },
  ],
  bounds: hookBox,
  flanges: (p) => [{ id: 'side', frame: frame([0, 0, 0], [-1, 0, 0], [0, 0, 1]), holes: [[HOOK_TOP - 11, 0], [-p.height + 10, 0]], thickness: HOOK_PLATE }],
  handles: (p) => {
    const b = hookBox(p);
    return [fromOrigin(0, 'reach', b)[0], { ...fromOrigin(2, 'height', b)[1], shift: 0 }, ...centred(1, 'width', b)];
  },
};
