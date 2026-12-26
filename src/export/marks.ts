import { compose, rotationX, rotationY, rotationZ, translation, type Mat4 } from '../core/math';
import type { Component } from '../core/types';
import { tenonSize } from '../connections/builder';
import { onPlate } from '../library/plateShape';
import type { BuiltPart } from '../geometry/build';
import { subtract, transformSolid, type Solid } from '../geometry/kernel/csg';
import { meshToSolid, simplify, toMesh, type Mesh } from '../geometry/kernel/mesh';
import { validateMesh } from '../geometry/kernel/validate';
import { box } from '../geometry/primitives';

/** Seven-segment digits: they have no diagonals and stay legible at 4 mm. */
const SEGMENTS: Record<string, string> = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' };

/** Digits centred on the origin in the XY plane, cut from z = 0 down to -depth. */
function digits(text: string, height: number, depth: number): { solid: Solid[]; volume: number } {
  const w = height * 0.62;
  const s = Math.max(0.7, height * 0.16);
  const step = w + s * 1.4;
  const solid: Solid[] = [];
  let area = 0;
  [...text].forEach((ch, i) => {
    const x = (i - (text.length - 1) / 2) * step - w / 2;
    const y = -height / 2;
    const m = height / 2;
    const bars: Record<string, [number, number, number, number]> = {
      a: [0, w, height - s, height],
      b: [w - s, w, m - s / 2, height],
      c: [w - s, w, 0, m + s / 2],
      d: [0, w, 0, s],
      e: [0, s, 0, m + s / 2],
      f: [0, s, m - s / 2, height],
      g: [0, w, m - s / 2, m + s / 2],
    };
    const used = [...SEGMENTS[ch]].map((k) => bars[k]);
    for (const [x0, x1, y0, y1] of used) solid.push(box(x + x0, x + x1, y + y0, y + y1, -depth, 1));
    // Area of the union, sampled on a fine grid.
    const n = 60;
    let hit = 0;
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
      const px = ((a + 0.5) / n) * w;
      const py = ((b + 0.5) / n) * height;
      if (used.some(([x0, x1, y0, y1]) => px > x0 && px < x1 && py > y0 && py < y1)) hit++;
    }
    area += (hit / (n * n)) * w * height;
  });
  return { solid, volume: area * depth };
}

interface Spot {
  /** Digit plane: +Z points out of the material. */
  m: Mat4;
  height: number;
}

/** Hidden faces where a number may go, best first. */
function spots(c: Component): Spot[] {
  if (c.type === 'post') {
    const { width, depth, length } = c.params;
    const ts = tenonSize(Math.min(width, depth));
    const out: Spot[] = [];
    for (const [half, turn] of [[depth / 2, 0], [width / 2, 90]] as const) {
      const ring = half - ts / 2 - 0.4;
      const height = Math.min(4.6, ring - 1.2);
      if (height < 2.8) continue;
      for (const s of [-1, 1]) {
        const at = compose(rotationZ(turn), translation(0, (s * (half + ts / 2)) / 2, 0));
        out.push({ m: compose(at, rotationX(180)), height }, { m: compose(translation(0, 0, length), at), height });
      }
    }
    return out;
  }
  if (c.type === 'beam') {
    const { width, height: h, length } = c.params;
    const tw = Math.min(width * 0.55, 24);
    const ring = (width - tw) / 2;
    const height = Math.min(4.6, ring - 1);
    if (height < 2.8) return [];
    return [-1, 1].flatMap((end) => [-1, 1].map((s): Spot => ({
      // Digits run up the beam's end face, beside the tenon.
      m: compose(translation((end * length) / 2, (s * (width + tw)) / 4, h / 2), rotationY(end * 90), rotationZ(0)),
      height,
    })));
  }
  if (c.type === 'platform') {
    const p = c.params;
    const under = p.ribbed ? p.thickness - p.deck : 0;
    const height = p.ribbed ? Math.min(9, p.ribSpacing * 0.22) : 10;
    const out: Spot[] = [];
    const step = p.ribbed ? 6 : 20;
    for (let x = 0; x < p.width / 2 - 14; x += step) {
      for (const sx of x === 0 ? [1] : [1, -1]) {
        for (let y = 0; y < p.depth / 2 - 14; y += step) {
          for (const sy of y === 0 ? [1] : [1, -1]) if (onPlate(p, sx * x, sy * y, 12)) out.push({ m: compose(translation(sx * x, sy * y, under), rotationX(180)), height });
        }
      }
    }
    return out;
  }
  return [];
}

const DEPTH = 0.5;

/**
 * Engraves the part number on a face that is hidden once the stand is built.
 * A spot only counts if the digits land entirely in solid, flat material.
 */
export function engrave(part: BuiltPart, owner: Component | undefined, number: number): Mesh {
  if (!owner) return part.mesh;
  const hit = cache.get(part)?.get(number);
  if (hit) return hit;
  const mesh = cut(part, owner, number);
  const known = cache.get(part) ?? new Map<number, Mesh>();
  known.set(number, mesh);
  cache.set(part, known);
  return mesh;
}

const cache = new WeakMap<BuiltPart, Map<number, Mesh>>();

function cut(part: BuiltPart, owner: Component, number: number): Mesh {
  const base = meshToSolid(part.mesh);
  let tries = 0;
  for (const spot of spots(owner)) {
    if (++tries > 60) break;
    const d = digits(String(number), spot.height, DEPTH);
    let s = base;
    for (const bar of d.solid) s = subtract(s, transformSolid(bar, spot.m));
    if (s === base) continue;
    const mesh = toMesh(simplify(s));
    const r = validateMesh(mesh);
    const removed = part.report.volume - r.volume;
    if (r.closed && r.shells === part.report.shells && Math.abs(removed - d.volume) < d.volume * 0.06) return mesh;
  }
  return part.mesh;
}
