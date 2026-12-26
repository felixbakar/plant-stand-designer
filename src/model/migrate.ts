import { clamp } from '../core/math';
import { createId } from '../core/ids';
import type { Component, ComponentType, JointChoice, ParamValue, Project, Variant } from '../core/types';
import { DEFINITIONS } from '../library/definitions';
import type { Field } from '../library/types';
import { STYLES_BY_MOUNT } from '../connections/fits';
import { MATERIALS } from '../structure/materials';
import { DEFAULT_APPEARANCE, DEFAULT_ENVIRONMENT, DEFAULT_JOINT, DEFAULT_PRINTER } from '../settings/defaults';
import { SCHEMA_VERSION } from './factory';

type Loose = Record<string, unknown>;
const isObject = (v: unknown): v is Loose => typeof v === 'object' && v !== null && !Array.isArray(v);
const finite = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const text = (v: unknown, fallback: string, max = 120): string => (typeof v === 'string' && v.trim() ? v.slice(0, max) : fallback);
const colour = (v: unknown): string | undefined => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : undefined);
const triple = (v: unknown, fallback: [number, number, number]): [number, number, number] =>
  Array.isArray(v) && v.length === 3 ? [finite(v[0], fallback[0]), finite(v[1], fallback[1]), finite(v[2], fallback[2])] : fallback;

/** Keeps a value inside the limits that the inspector allows. */
export function sanitiseParam(field: Field, value: unknown, fallback: ParamValue): ParamValue {
  if (field.kind === 'number') {
    return clamp(finite(value, fallback as number), field.min ?? -Infinity, field.max ?? Infinity);
  }
  if (field.kind === 'toggle') return typeof value === 'boolean' ? value : fallback;
  return field.options?.some((o) => o.value === value) ? (value as string) : fallback;
}

export function sanitiseParams(type: ComponentType, raw: unknown): Record<string, ParamValue> {
  const def = DEFINITIONS[type];
  const source: Loose = isObject(raw) ? { ...raw } : {};
  if (type === 'platform' && source.sideArm === undefined && typeof source.notchWidth === 'number' && typeof source.notchDepth === 'number') {
    // Versions 1.3 and 1.4 stored the opening instead of the arms.
    source.sideArm = finite(source.width, 0) - source.notchWidth;
    source.backArm = finite(source.depth, 0) - source.notchDepth;
  }
  const out: Record<string, ParamValue> = { ...(def.defaults as unknown as Record<string, ParamValue>) };
  for (const f of def.fields) out[f.key] = sanitiseParam(f, source[f.key], out[f.key]);
  return out;
}

function sanitiseComponent(raw: unknown, ids: Set<string>): Component | null {
  if (!isObject(raw) || typeof raw.type !== 'string' || !(raw.type in DEFINITIONS)) return null;
  const type = raw.type as ComponentType;
  let id = text(raw.id, createId(), 40);
  if (ids.has(id)) id = createId();
  ids.add(id);
  return {
    id,
    type,
    name: text(raw.name, DEFINITIONS[type].label, 80),
    position: triple(raw.position, [0, 0, 0]),
    rotation: triple(raw.rotation, [0, 0, 0]),
    params: sanitiseParams(type, raw.params),
    ...(typeof raw.material === 'string' && raw.material in MATERIALS ? { material: raw.material } : {}),
    ...(raw.make === 'wood' ? { make: 'wood' } : {}),
    ...(raw.hidden === true ? { hidden: true } : {}),
    ...(raw.locked === true ? { locked: true } : {}),
    ...(colour(raw.color) ? { color: colour(raw.color) } : {}),
  } as unknown as Component;
}

function sanitiseJoint(raw: unknown): JointChoice | null {
  if (!isObject(raw)) return null;
  const styles = STYLES_BY_MOUNT[raw.mount as keyof typeof STYLES_BY_MOUNT];
  return styles?.includes(raw.style as never) ? { mount: raw.mount, style: raw.style } as JointChoice : null;
}

/** Copies known keys whose type matches the default. */
function overlay<T extends object>(defaults: T, raw: unknown): T {
  const out = { ...defaults } as Loose;
  if (!isObject(raw)) return out as T;
  for (const [k, v] of Object.entries(defaults)) {
    const r = raw[k];
    if (Array.isArray(v)) out[k] = triple(r, v as [number, number, number]);
    else if (typeof v === 'number') out[k] = finite(r, v);
    else if (typeof r === typeof v) out[k] = r;
  }
  return out as T;
}

/** Raised when a file is not a project at all. The message is shown to the user. */
export class ProjectFormatError extends Error {}

function readVariant(raw: { components: unknown[]; joints: unknown }): Variant {
  const ids = new Set<string>();
  const components = raw.components.map((c) => sanitiseComponent(c, ids)).filter((c): c is Component => c !== null);
  const joints: Project['joints'] = {};
  if (isObject(raw.joints)) {
    for (const [k, v] of Object.entries(raw.joints)) {
      const j = sanitiseJoint(v);
      if (j) joints[k] = j;
    }
  }
  return { components, joints };
}

/**
 * Turns stored or imported data into a valid project. Unknown components are
 * dropped and out-of-range values are brought back, so that a damaged or
 * hand-edited file never breaks the editor.
 */
export function readProject(raw: unknown): Project {
  if (!isObject(raw) || !Array.isArray(raw.components)) {
    throw new ProjectFormatError('Filen är inte ett projekt från Plant Stand Designer.');
  }
  if (finite(raw.schema, 1) > SCHEMA_VERSION) {
    throw new ProjectFormatError('Projektet är sparat i en nyare version av appen. Ladda om sidan och försök igen.');
  }
  const { components, joints } = readVariant({ components: raw.components, joints: raw.joints });
  const other = isObject(raw.other) && Array.isArray(raw.other.components) ? readVariant({ components: raw.other.components, joints: raw.other.joints }) : null;
  const now = Date.now();
  const appearance = overlay(DEFAULT_APPEARANCE, raw.appearance);
  for (const k of ['platformColor', 'postColor', 'accentColor'] as const) appearance[k] = colour(appearance[k]) ?? DEFAULT_APPEARANCE[k];
  const printer = overlay(DEFAULT_PRINTER, raw.printer);
  printer.bed = printer.bed.map((v) => clamp(v, 80, 1000)) as typeof printer.bed;
  printer.tolerance = clamp(printer.tolerance, 0, 1);
  if (!['M3', 'M4', 'M5'].includes(printer.screw)) printer.screw = 'M4';
  return {
    schema: SCHEMA_VERSION,
    id: text(raw.id, createId('p-'), 40),
    name: text(raw.name, 'Namnlöst projekt'),
    createdAt: finite(raw.createdAt, now),
    updatedAt: finite(raw.updatedAt, now),
    components,
    joints,
    defaultJoint: sanitiseJoint(raw.defaultJoint) ?? { ...DEFAULT_JOINT },
    material: typeof raw.material === 'string' && raw.material in MATERIALS ? (raw.material as Project['material']) : 'petg',
    printer,
    environment: overlay(DEFAULT_ENVIRONMENT, raw.environment),
    appearance,
    notes: typeof raw.notes === 'string' ? raw.notes.slice(0, 5000) : '',
    build: raw.build === 'wood' ? 'wood' : 'plastic',
    ...(other ? { other } : {}),
  };
}
