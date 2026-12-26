import { createId } from '../core/ids';
import type { Vec3 } from '../core/math';
import type { Component, ComponentOf, ComponentType, ParamsByType, Project } from '../core/types';
import { DEFINITIONS } from '../library/definitions';
import type { CatalogItem } from '../library/types';
import { DEFAULT_APPEARANCE, DEFAULT_ENVIRONMENT, DEFAULT_JOINT, DEFAULT_PRINTER } from '../settings/defaults';

export const SCHEMA_VERSION = 1;

export function nextName(label: string, existing: Component[]): string {
  let n = 1;
  const taken = new Set(existing.map((c) => c.name));
  while (taken.has(`${label} ${n}`)) n++;
  return `${label} ${n}`;
}

export function createComponent<T extends ComponentType>(
  type: T,
  options: { name?: string; position?: Vec3; rotation?: Vec3; params?: Partial<ParamsByType[T]> } = {},
): ComponentOf<T> {
  const def = DEFINITIONS[type];
  return {
    id: createId(),
    type,
    name: options.name ?? def.label,
    position: options.position ?? [0, 0, 0],
    rotation: options.rotation ?? [0, 0, 0],
    params: { ...def.defaults, ...options.params },
  } as ComponentOf<T>;
}

export function fromCatalog(item: CatalogItem, existing: Component[], position: Vec3): Component {
  return createComponent(item.type, {
    name: nextName(item.label, existing),
    position,
    rotation: item.rotation,
    params: item.params as never,
  }) as Component;
}

export function createProject(name: string, components: Component[] = []): Project {
  const now = Date.now();
  return {
    schema: SCHEMA_VERSION,
    id: createId('p-'),
    name,
    createdAt: now,
    updatedAt: now,
    components,
    joints: {},
    defaultJoint: { ...DEFAULT_JOINT },
    material: 'petg',
    printer: { ...DEFAULT_PRINTER },
    environment: { ...DEFAULT_ENVIRONMENT },
    appearance: { ...DEFAULT_APPEARANCE },
    notes: '',
    build: 'plastic',
  };
}

/** Gives numbered names to a freshly generated set of components. */
export function numbered(components: Component[], existing: Component[] = []): Component[] {
  const all = existing.slice();
  return components.map((c) => {
    const named = { ...c, name: nextName(c.name, all) };
    all.push(named);
    return named;
  });
}
