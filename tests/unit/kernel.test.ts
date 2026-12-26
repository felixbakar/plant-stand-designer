import assert from 'node:assert/strict';
import { test } from 'node:test';
import { intersect, subtract, transformSolid, union, type Solid } from '../../src/geometry/kernel/csg';
import { simplify, toMesh } from '../../src/geometry/kernel/mesh';
import { validateMesh } from '../../src/geometry/kernel/validate';
import { box, chamferedBox, cone, cylinder, prism } from '../../src/geometry/primitives';
import { compose, rotationX, rotationY, rotationZ, translation } from '../../src/core/math';

const check = (s: Solid, volume?: number, label = ''): ReturnType<typeof validateMesh> => {
  const r = validateMesh(toMesh(s));
  assert.equal(r.openEdges, 0, `${label} open edges`);
  assert.equal(r.nonManifoldEdges, 0, `${label} non-manifold edges`);
  if (volume !== undefined) assert.ok(Math.abs(r.volume - volume) < 1e-3 * Math.max(1, volume), `${label} volume ${r.volume} ≠ ${volume}`);
  return r;
};

test('primitives are closed with the right volume', () => {
  assert.equal(check(box(0, 10, 0, 20, 0, 5), 1000).triangles, 12);
  check(prism([[0, 0], [10, 0], [10, 4], [4, 4], [4, 10], [0, 10]], 0, 3), 64 * 3);
  check(chamferedBox(-5, 5, -5, 5, 0, 10, 1));
  check(cone(2, 4, 0, 3));
  check(cylinder(5, 0, 10));
});

test('booleans on overlapping boxes', () => {
  const a = box(0, 10, 0, 10, 0, 10);
  const b = box(5, 15, 5, 15, 5, 15);
  check(union(a, b), 1875);
  check(subtract(a, b), 875);
  check(intersect(a, b), 125);
});

test('flush and touching faces merge cleanly', () => {
  const a = box(0, 10, 0, 10, 0, 10);
  assert.equal(check(union(a, box(10, 20, 0, 10, 0, 10)), 2000).triangles, 12);
  check(union(a, box(2, 8, 2, 8, 10, 15)), 1180);
  check(subtract(a, box(2, 8, 2, 8, 5, 10)), 820);
  check(subtract(a, box(2, 8, 2, 8, 0, 10)), 640);
  check(subtract(a, box(0, 5, 0, 5, 0, 10)), 750);
  assert.equal(subtract(a, a).length, 0);
  check(union(a, a), 1000);
  check(intersect(a, a), 1000);
});

test('contained and enclosing solids', () => {
  const a = box(0, 100, 0, 100, 0, 100);
  const small = box(40, 45, 40, 45, 40, 45);
  assert.equal(check(subtract(a, small), 1e6 - 125).shells, 2);
  check(union(a, small), 1e6);
  check(intersect(a, small), 125);
  assert.equal(subtract(small, a).length, 0);
});

test('crossing drill holes stay watertight', () => {
  let s: Solid = box(-15, 15, -15, 15, 0, 200);
  for (const z of [20, 60, 100, 140, 180]) {
    s = subtract(s, transformSolid(cylinder(2.25, -20, 20), compose(translation(0, 0, z), rotationY(90))));
    s = subtract(s, transformSolid(cylinder(2.25, -20, 20), compose(translation(0, 0, z + 0.7), rotationX(90))));
  }
  s = subtract(s, box(-9, 9, -9, 9, 170, 210));
  const r = check(s);
  assert.equal(r.shells, 1);
  check(simplify(s), r.volume);
});

test('random boolean chains stay watertight', () => {
  let seed = 7;
  const rnd = (): number => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let round = 0; round < 40; round++) {
    let s: Solid = box(0, 60, 0, 40, 0, 20);
    for (let i = 0; i < 6; i++) {
      const pos = translation(rnd() * 60, rnd() * 40, rnd() * 20);
      const rot = rnd() < 0.5 ? rotationZ(Math.round(rnd() * 3) * 90) : compose(rotationZ(rnd() * 360), rotationX(rnd() * 90));
      const shape = rnd() < 0.5 ? cylinder(1 + rnd() * 6, -12, 12) : box(-6, 6, -4, 4, -10, 10);
      const t = transformSolid(shape, compose(pos, rot));
      s = rnd() < 0.4 ? union(s, t) : subtract(s, t);
    }
    const r = validateMesh(toMesh(s));
    assert.equal(r.openEdges, 0, `round ${round}: open edges`);
  }
});
