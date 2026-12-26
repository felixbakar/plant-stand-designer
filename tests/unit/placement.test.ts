import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildAssembly } from '../../src/connections/assembly';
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
