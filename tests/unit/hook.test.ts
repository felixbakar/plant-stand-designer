import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildAssembly } from '../../src/connections/assembly';
import type { ComponentOf } from '../../src/core/types';
import { buildParts } from '../../src/geometry/build';
import { assemblyRequests } from '../../src/geometry/requests';
import { CATALOG } from '../../src/library/catalog';
import { withParam } from '../../src/model/operations';
import { placeNew } from '../../src/model/placement';
import { projectFromTemplate } from '../../src/model/templates';
import { analyse } from '../../src/structure/analyse';

const hooks = CATALOG.filter((c) => c.type === 'hook');

test('hooks land on posts with room for the pot, screwed on and watertight', () => {
  const p = projectFromTemplate('three', 'x');
  for (const item of [...hooks, ...hooks]) {
    const g = placeNew(item, p.components, []);
    p.components = g.components;
  }
  const assembly = buildAssembly(p);
  const own = p.components.filter((c) => c.type === 'hook');
  assert.equal(own.length, 6);
  for (const h of own) {
    const joint = assembly.connections.find((r) => r.connection.kind === 'flange' && r.connection.owner === h.id)!;
    assert.equal(joint.connection.kind === 'flange' && joint.connection.holes.length, 2, h.name);
    const parts = buildParts(assemblyRequests(p, assembly).get(h.id)!.request);
    assert.equal(parts.length, 1);
    assert.ok(parts[0].report.closed && parts[0].report.shells === 1);
  }
  const titles = analyse(p, assembly).issues.filter((i) => /^(hook|unattached|overlap)/.test(i.id)).map((i) => i.title);
  assert.deepEqual(titles, []);
});

test('the hanging weight counts, and too much of it is reported', () => {
  const p = projectFromTemplate('three', 'x');
  const before = analyse(p, buildAssembly(p));
  p.components = placeNew(hooks[0], p.components, []).components;
  const light = analyse(p, buildAssembly(p));
  assert.equal(light.plantLoad, before.plantLoad + 2);
  assert.ok(light.stability!.tipAngle < before.stability!.tipAngle);
  const hook = p.components.find((c) => c.type === 'hook') as ComponentOf<'hook'>;
  p.components = p.components.map((c) => (c.id === hook.id ? withParam(c, 'load', 8) : c));
  const heavy = analyse(p, buildAssembly(p));
  assert.ok(heavy.issues.some((i) => i.id.startsWith('hook') && i.severity === 'error'));
  assert.ok(Math.max(...heavy.posts.map((x) => x.utilisation)) > Math.max(...light.posts.map((x) => x.utilisation)));
});
