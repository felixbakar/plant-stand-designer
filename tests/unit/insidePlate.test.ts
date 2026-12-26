import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildAssembly } from '../../src/connections/assembly';
import type { ComponentOf } from '../../src/core/types';
import { CATALOG } from '../../src/library/catalog';
import { sticksOut } from '../../src/model/insidePlate';
import { addSideBeams, applyFix, setDimension } from '../../src/model/operations';
import { placeNew } from '../../src/model/placement';
import { projectFromTemplate, TEMPLATES } from '../../src/model/templates';
import { analyse } from '../../src/structure/analyse';

type Post = ComponentOf<'post'>;
const issues = (p: ReturnType<typeof projectFromTemplate>, kind: string) => analyse(p, buildAssembly(p)).issues.filter((i) => i.id.startsWith(kind));
const item = (id: string) => CATALOG.find((c) => c.id === id)!;

function tray() {
  const p = projectFromTemplate('empty', 'x');
  p.components = placeNew(item('platform-base-l'), p.components, []).components;
  const id = p.components[0].id;
  for (const [key, value] of [['width', 700], ['depth', 800], ['sideArm', 406.4], ['backArm', 406.4]] as const) p.components = setDimension(p.components, [id], key, value);
  for (let i = 0; i < 6; i++) p.components = placeNew(item('post'), p.components, []).components;
  return p;
}

test('posts on an L-shaped tray grow inwards in every corner', () => {
  const p = tray();
  for (const id of p.components.filter((c) => c.type === 'post').map((c) => c.id)) {
    p.components = setDimension(setDimension(p.components, [id], 'width', 50), [id], 'depth', 50);
    const post = p.components.find((c) => c.id === id) as Post;
    assert.deepEqual([post.params.width, post.params.depth], [50, 50]);
    assert.equal(sticksOut(post, p.components), 0, post.name);
  }
  assert.equal(issues(p, 'outside').length, 0);
  assert.equal(issues(p, 'crooked').length, 0);
  assert.equal(buildAssembly(p).connections.filter((r) => r.connection.kind === 'post-platform').length, 6);
});

test('the outer side stays in place, and stacked posts and beams follow', () => {
  const p = projectFromTemplate('three', 'x');
  p.components = addSideBeams(p.components, 'both').components;
  const post = p.components.find((c) => c.type === 'post') as Post;
  const joints = buildAssembly(p).connections.length;
  p.components = setDimension(p.components, [post.id], 'width', 50);
  const next = p.components.find((c) => c.id === post.id) as Post;
  assert.equal(Math.abs(next.position[0]) + 25, Math.abs(post.position[0]) + post.params.width / 2);
  assert.equal(buildAssembly(p).connections.length, joints);
  assert.equal(issues(p, 'overlap').length, 0);
  assert.equal(issues(p, 'floating').length, 0);
});

test('posts that stick out are found and moved in', () => {
  for (const t of TEMPLATES) assert.equal(issues(projectFromTemplate(t.id, 'x'), 'outside').length, 0, t.id);
  const p = tray();
  p.components = p.components.map((c) => (c.type === 'post' ? { ...c, params: { ...c.params, width: 50, depth: 50 } } : c));
  const [issue] = issues(p, 'outside');
  assert.equal(issue.components.length, 6);
  const fixed = { ...p, ...applyFix(p, issue.fix!.action).project };
  assert.equal(issues(fixed, 'outside').length, 0);
  assert.equal(issues(fixed, 'crooked').length, 0);
});
