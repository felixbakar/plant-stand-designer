import type { Feature, Shape } from '../core/types';
import { subtract, transformSolid, union, type Solid } from './kernel/csg';
import { box, chamferedBox, cone, cylinder, prism } from './primitives';

export function shapeSolid(s: Shape): Solid {
  switch (s.k) {
    case 'box':
      return box(...s.b);
    case 'cbox':
      return chamferedBox(...s.b, s.c);
    case 'cyl':
      return cylinder(s.r, s.z0, s.z1);
    case 'cone':
      return cone(s.r0, s.r1, s.z0, s.z1);
    case 'prism':
      return prism(s.p, s.z0, s.z1);
  }
}

export const featureSolid = (f: Feature): Solid => transformSolid(shapeSolid(f.s), f.m);

/** Applies all additions first, then all cuts. */
export function applyFeatures(base: Solid, features: Feature[]): Solid {
  let s = base;
  for (const f of features) if (f.op === 'add') s = union(s, featureSolid(f));
  for (const f of features) if (f.op === 'cut') s = subtract(s, featureSolid(f));
  return s;
}
