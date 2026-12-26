import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildAssembly } from '../../src/connections/assembly';
import type { Component } from '../../src/core/types';
import { addBrackets, addSideBeams, applyFix } from '../../src/model/operations';
import { straightenPosts } from '../../src/model/straighten';
import { projectFromTemplate, TEMPLATES } from '../../src/model/templates';
import { analyse } from '../../src/structure/analyse';

const crooked = (p: ReturnType<typeof projectFromTemplate>) => analyse(p, buildAssembly(p)).issues.filter((i) => i.id.startsWith('crooked'));
const shift = (list: Component[], id: string, dx: number, dy: number): Component[] =>
  list.map((c) => (c.id === id ? { ...c, position: [c.position[0] + dx, c.position[1] + dy, c.position[2]] } : c));

test('no template is reported as crooked', () => {
  for (const t of TEMPLATES) assert.deepEqual(crooked(projectFromTemplate(t.id, 'x')), [], t.id);
});

test('a crooked post goes back in line and its beams and brackets follow', () => {
  const p = projectFromTemplate('three', 'x');
  p.components = addSideBeams(p.components, 'both').components;
  p.components = addBrackets(p.components, buildAssembly(p), p.components.filter((c) => c.type === 'platform')[1].id).components;
  const straight = structuredClone(p.components);
  const post = p.components.find((c) => c.type === 'post')!;
  p.components = shift(p.components, post.id, 6, -4);
  const [issue] = crooked(p);
  assert.equal(issue.components.length, 1);
  const fixed = { ...p, ...applyFix(p, issue.fix!.action).project };
  assert.equal(crooked(fixed).length, 0);
  for (const kind of ['post', 'platform', 'beam'] as const) {
    assert.deepEqual(fixed.components.filter((c) => c.type === kind).map((c) => [c.position, c.params]), straight.filter((c) => c.type === kind).map((c) => [c.position, c.params]), kind);
  }
});

test('stacked posts move together, locked ones decide and large offsets are kept', () => {
  const p = projectFromTemplate('three', 'x');
  const posts = p.components.filter((c) => c.type === 'post');
  const [a] = posts;
  const above = posts.find((c) => c !== a && c.position[0] === a.position[0] && c.position[1] === a.position[1])!;
  assert.ok(above);
  const both = shift(shift(p.components, a.id, 5, 0), above.id, 5, 0);
  const s = straightenPosts(both);
  assert.deepEqual(new Set(s.moved), new Set([a.id, above.id]));
  assert.deepEqual(s.components, p.components);

  const held = shift(p.components, a.id, 5, 0).map((c) => (c.id === a.id ? { ...c, locked: true } : c));
  assert.ok(!straightenPosts(held).moved.includes(a.id));

  assert.deepEqual(straightenPosts(shift(p.components, a.id, 25, 0)).moved, []);
});
