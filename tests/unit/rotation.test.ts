import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildAssembly } from '../../src/connections/assembly';
import type { Vec3 } from '../../src/core/math';
import { buildParts } from '../../src/geometry/build';
import { assemblyRequests } from '../../src/geometry/requests';
import { CATALOG } from '../../src/library/catalog';
import { setDimension } from '../../src/model/operations';
import { placeNew } from '../../src/model/placement';
import { projectFromTemplate } from '../../src/model/templates';

const item = (id: string) => CATALOG.find((c) => c.id === id)!;

/** The tray that made phones run out of memory: 700 × 800 mm with six posts. */
function largeTray() {
  const p = projectFromTemplate('empty', 'x');
  p.components = placeNew(item('platform-base-l'), p.components, []).components;
  const [tray] = p.components;
  for (const [key, value] of [['width', 700], ['depth', 800], ['sideArm', 406.4], ['backArm', 406.4]] as const) p.components = setDimension(p.components, [tray.id], key, value);
  for (let i = 0; i < 6; i++) p.components = placeNew(item('post'), p.components, []).components;
  return p;
}

for (const [who, index] of [['tray', 0], ['post', 3]] as const) {
  test(`a ${who} can be turned to any angle`, { timeout: 120_000 }, () => {
    const p = largeTray();
    const straight = p.components;
    for (const angle of [1, 5, 15, 33.3, 45, 90, 137, 180, 345]) {
      for (const axis of who === 'tray' ? [2] : [0, 1, 2]) {
        const rotation: Vec3 = [0, 0, 0];
        rotation[axis] = angle;
        p.components = straight.map((c, i) => (i === index ? { ...c, rotation } : c));
        for (const { request } of assemblyRequests(p, buildAssembly(p)).values()) {
          for (const part of buildParts(request)) assert.ok(part.report.closed, `${request.kind} ${part.label} at ${'xyz'[axis]} ${angle}`);
        }
      }
    }
  });
}
