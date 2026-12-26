import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildAssembly } from '../../src/connections/assembly';
import type { Component, Project } from '../../src/core/types';
import { createComponent, createProject } from '../../src/model/factory';
import { cornerPosts } from '../../src/model/generators';
import { applyFix } from '../../src/model/operations';
import { projectFromTemplate } from '../../src/model/templates';
import { analyse } from '../../src/structure/analyse';
import { convexHull, distribute, insideDistance } from '../../src/structure/reactions';
import { plateSection } from '../../src/structure/section';

const run = (p: Project): ReturnType<typeof analyse> => analyse(p, buildAssembly(p));

test('loads are distributed by statics', () => {
  const square = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }];
  assert.deepEqual(distribute(100, { x: 5, y: 5 }, square), [25, 25, 25, 25]);
  const off = distribute(100, { x: 8, y: 5 }, square);
  assert.ok(Math.abs(off.reduce((a, b) => a + b) - 100) < 1e-9);
  assert.ok(Math.abs(off[1] - 40) < 1e-9 && Math.abs(off[0] - 10) < 1e-9);
  const beam = distribute(100, { x: 2, y: 0 }, [{ x: 0, y: 0 }, { x: 10, y: 0 }]);
  assert.ok(Math.abs(beam[0] - 80) < 1e-9);
  assert.ok(distribute(100, { x: 20, y: 5 }, square)[0] < 0);
});

test('hull distance is signed', () => {
  const h = convexHull([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }, { x: 5, y: 5 }]);
  assert.equal(h.length, 4);
  assert.equal(insideDistance({ x: 5, y: 3 }, h), 3);
  assert.equal(insideDistance({ x: 12, y: 5 }, h), -2);
});

test('the default stand carries its load and all weight reaches the floor', () => {
  const p = projectFromTemplate('three', 'x');
  const a = run(p);
  assert.deepEqual(a.issues.filter((i) => i.severity !== 'info').map((i) => i.title), []);
  assert.equal(a.plantLoad, 15);
  const posts = p.components.filter((c) => c.type === 'post');
  const low = a.posts.filter((x) => posts.find((c) => c.id === x.id)!.position[2] < 100);
  const high = a.posts.filter((x) => !low.includes(x));
  const sum = (l: typeof low): number => l.reduce((s, x) => s + x.force, 0) / 9.81;
  assert.ok(sum(high) > 5 && sum(high) < 6.6, `upper ${sum(high)}`);
  assert.ok(sum(low) > 10 && sum(low) < 13, `lower ${sum(low)}`);
  assert.ok(a.stability!.tipAngle > 12, `tip ${a.stability!.tipAngle}`);
});

test('floating, tipping and overloaded plates are reported with a fix', () => {
  const plate = (z: number, load = 5, extra = {}): Component => createComponent('platform', { name: `P${z}`, position: [0, 0, z], params: { load, ...extra } });
  const floating = run(createProject('a', [plate(0), plate(300)]));
  assert.equal(floating.issues[0].id.split(':')[0], 'floating-plate');
  assert.equal(floating.issues[0].fix?.action.type, 'corner-posts');

  const posts = [[-80, -80], [-40, -80], [-60, 80]].map(([x, y]) => createComponent('post', { position: [x, y, 18], params: { length: 282 } }) as Component);
  const tipping = run(createProject('b', [plate(0), plate(300), ...posts]));
  assert.ok(tipping.issues.some((i) => i.id.startsWith('uplift')));

  const p = projectFromTemplate('three', 'x');
  p.components = p.components.map((c) => (c.type === 'platform' ? { ...c, params: { ...c.params, thickness: 8, deck: 1.6, load: 60 } } : c));
  assert.ok(run(p).issues.some((i) => i.id.startsWith('plate-')));
});

test('heat, PLA creep and overlaps are reported', () => {
  const p = projectFromTemplate('three', 'x');
  p.material = 'pla';
  assert.ok(run(p).issues.some((i) => i.id.startsWith('pla-creep')));
  p.environment = { ...p.environment, temperature: 50 };
  assert.ok(run(p).issues.some((i) => i.id.startsWith('heat')));
  const q = projectFromTemplate('three', 'x');
  q.components.push(createComponent('post', { name: 'X', position: [90, 95, 18], params: { length: 200 } }) as Component);
  assert.ok(run(q).issues.some((i) => i.id.startsWith('overlap')));
});

test('ribbed plates are stiffer per gram than thin solid ones', () => {
  const p = createComponent('platform').params;
  assert.ok(plateSection(p, 'x').inertia > plateSection({ ...p, ribbed: false, thickness: 8 }, 'x').inertia);
});

test('a tall stand is offered wall brackets, which settle the warning', () => {
  const plates = [0, 268, 536, 804].map((z) => createComponent('platform', { position: [0, 0, z], params: { width: 160, depth: 160 } }));
  const posts = plates.slice(1).flatMap((p, i) => cornerPosts(plates[i], p));
  const p = createProject('tall', [...plates, ...posts]);
  const issue = run(p).issues.find((i) => i.fix?.action.type === 'wall-brackets');
  assert.ok(issue, 'warns about tipping');
  Object.assign(p, applyFix(p, issue.fix!.action).project);
  assert.equal(p.components.filter((c) => c.type === 'bracket').length, 2);
  const after = run(p).issues.map((i) => i.id.split(':')[0]);
  assert.ok(!after.some((k) => ['tipping', 'tall', 'unattached', 'overlap'].includes(k)), after.join());
});
