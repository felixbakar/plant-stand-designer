import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildAssembly } from '../../src/connections/assembly';
import type { ComponentOf, Project } from '../../src/core/types';
import { CATALOG } from '../../src/library/catalog';
import { addCornerPosts, setDimension } from '../../src/model/operations';
import { placeNew } from '../../src/model/placement';
import { projectFromTemplate, TEMPLATES } from '../../src/model/templates';
import { analyse } from '../../src/structure/analyse';

const item = (id: string) => CATALOG.find((c) => c.id === id)!;
const add = (p: Project, id: string, selection: string[] = []) => {
  const g = placeNew(item(id), p.components, selection);
  p.components = g.components;
  return p.components.find((c) => c.id === g.added[0])!;
};
const errors = (p: Project) => analyse(p, buildAssembly(p)).issues.filter((i) => i.severity === 'error' || /^(overlap|outside|crooked|floating)/.test(i.id)).map((i) => i.title);

test('an L-shaped shelf copies the base and takes the place of a selected shelf', () => {
  const p = projectFromTemplate('empty', 'x');
  const base = add(p, 'platform-base-l');
  for (const [key, value] of [['width', 800], ['depth', 700], ['sideArm', 306.4], ['backArm', 306.4]] as const) p.components = setDimension(p.components, [base.id], key, value);
  const tray = p.components.find((c) => c.id === base.id) as ComponentOf<'platform'>;
  const shelf = add(p, 'platform-wide') as ComponentOf<'platform'>;
  const [x, y] = [tray.position[0] - 296, tray.position[1]];
  p.components = p.components.map((c) => (c.id === shelf.id ? { ...shelf, position: [x, y, shelf.position[2]], rotation: [0, 0, 90], params: { ...shelf.params, width: 700 } } : c));
  p.components = addCornerPosts(p.components, shelf.id).components;
  const kept = p.components.filter((c) => c.type === 'post');
  assert.equal(kept.length, 4);

  const l = add(p, 'platform-l', [shelf.id]) as ComponentOf<'platform'>;
  assert.deepEqual([l.params.width, l.params.depth, l.params.sideArm, l.params.backArm, l.params.thickness], [800, 700, 306.4, 306.4, shelf.params.thickness]);
  assert.equal(l.position[2], shelf.position[2]);
  assert.ok(!p.components.some((c) => c.id === shelf.id));
  assert.ok(kept.every((k) => p.components.includes(k)));
  assert.deepEqual(errors(p), []);
});

test('an L-shaped shelf stands on every template', () => {
  for (const t of TEMPLATES) {
    const p = projectFromTemplate(t.id, 'x');
    const before = p.components.length;
    add(p, 'platform-l');
    assert.ok(p.components.length > before, t.id);
    // On stepped stands the check asks for more posts; nothing may collide.
    const found = errors(p).filter((x) => !(['steps', 'corner'].includes(t.id) && /vill tippa|har bara/.test(x)));
    assert.deepEqual(found, [], t.id);
  }
});
