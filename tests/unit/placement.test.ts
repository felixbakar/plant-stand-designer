import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildAssembly } from '../../src/connections/assembly';
import { buildParts } from '../../src/geometry/build';
import { pointInside } from '../../src/geometry/kernel/bsp';
import { meshToSolid } from '../../src/geometry/kernel/mesh';
import { assemblyRequests } from '../../src/geometry/requests';
import { CATALOG } from '../../src/library/catalog';
import { placeNew } from '../../src/model/placement';
import { projectFromTemplate } from '../../src/model/templates';
import { analyse } from '../../src/structure/analyse';

test('every accessory lands where it can be screwed on, more than once', () => {
  for (const item of CATALOG.filter((i) => ['bracket', 'brace', 'ledMount', 'cableClip', 'foot'].includes(i.type))) {
    const p = projectFromTemplate('three', 'x');
    for (let n = 0; n < 2; n++) p.components = placeNew(item, p.components, []).components;
    const loose = analyse(p, buildAssembly(p)).issues.filter((i) => i.id.startsWith('unattached') || i.id.startsWith('overlap'));
    assert.deepEqual(loose.map((i) => i.title), [], item.id);
  }
});

test('a removed post is put back in the same place', () => {
  const p = projectFromTemplate('three', 'x');
  const gone = p.components.find((c) => c.type === 'post')!;
  const g = placeNew(CATALOG.find((c) => c.id === 'post')!, p.components.filter((c) => c !== gone), []);
  const back = g.components.find((c) => c.id === g.added[0])!;
  assert.deepEqual([back.position, back.params], [gone.position, gone.params]);
});

test('the drip tray replaces the bottom plate and holds water around the posts', () => {
  const p = projectFromTemplate('three', 'x');
  const before = buildAssembly(p).connections.length;
  const base = CATALOG.find((c) => c.id === 'platform-base')!;
  const g = placeNew(base, p.components, []);
  p.components = g.components;
  const a = buildAssembly(p);
  assert.equal(p.components.filter((c) => c.type === 'platform').length, 3);
  assert.equal(a.connections.length, before);
  assert.deepEqual(analyse(p, a).issues.filter((i) => i.severity !== 'info').map((i) => i.title), []);
  assert.match(placeNew(base, p.components, []).reason ?? '', /redan droppkant/);

  const tray = p.components.find((c) => c.id === g.added[0])!;
  const [part] = buildParts(assemblyRequests(p, a).get(tray.id)!.request);
  assert.ok(part.report.manifold);
  // Flood the tray to just below the rim: water may reach every spot on the
  // deck but none of the openings through it.
  const solid = meshToSolid(part.mesh);
  const inside = (x: number, y: number, z: number): boolean => pointInside(solid, [x, y, z]);
  const step = 1.55;
  const n = Math.floor(118 / step);
  const seen = new Set<number>();
  const queue: [number, number][] = [[0, 0]];
  let leaks = 0;
  while (queue.length > 0) {
    const [i, j] = queue.pop()!;
    const key = (i + 200) * 1000 + j + 200;
    if (seen.has(key)) continue;
    seen.add(key);
    assert.ok(Math.abs(i) < n + 1 && Math.abs(j) < n + 1, 'water ran over the rim');
    if (!inside(i * step, j * step, 6)) leaks++;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!inside((i + di) * step, (j + dj) * step, 12 + 14)) queue.push([i + di, j + dj]);
  }
  assert.ok(seen.size > 10000, `${seen.size} wet cells`);
  assert.equal(leaks, 0);
});
