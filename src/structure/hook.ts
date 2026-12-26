import type { HookParams } from '../core/types';
import { HOOK_TOP } from '../library/hooks';

/** Lasting pull that a screw in printed plastic should get, N. Well below what tears it out at once. */
const SCREW_PULL = 90;

/** Heaviest plant for a hook, in kilograms. */
export function hookLimit(p: HookParams, allowable: number): number {
  // The strut meets the arm two thirds out; the rest is a free cantilever.
  const free = p.reach * 0.32 + 6;
  const depth = p.thickness - 4;
  const arm = (allowable * p.width * depth ** 2) / 6 / free;
  // The upper screw holds against the tilt around the lower end of the plate.
  const screw = (SCREW_PULL * (p.height + HOOK_TOP - 11)) / p.reach;
  return Math.round((Math.min(arm, screw) / 9.81) * 10) / 10;
}
