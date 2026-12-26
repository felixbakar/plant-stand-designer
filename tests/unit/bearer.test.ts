import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildAssembly } from '../../src/connections/assembly';
import type { Component, ComponentOf } from '../../src/core/types';
import { buildParts } from '../../src/geometry/build';
import { assemblyRequests } from '../../src/geometry/requests';
import { seamLines } from '../../src/geometry/split';
import { addBearer } from '../../src/model/bearer';
import { createComponent, createProject } from '../../src/model/factory';
import { applyFix } from '../../src/model/operations';
import { analyse } from '../../src/structure/analyse';

/** A shelf in three pieces, optionally with a post in the middle. */
function shelf(middle = false) {
  const plate = (z: number) => createComponent('platform', { name: `Plattform ${z}`, position: [0, 0, z], params: { width: 200, depth: 700, thickness: 22 } }) as Component;
  const spots = [[-81, -331], [81, -331], [81, 331], [-81, 331], ...(middle ? [[0, 0]] : [])];
  return createProject('x', [plate(0), plate(262), ...spots.map(([x, y], i) => createComponent('post', { name: `Stolpe ${i + 1}`, position: [x, y, 22], params: { length: 240 } }) as Component)]);
}
const check = (p: ReturnType<typeof shelf>) => analyse(p, buildAssembly(p));

test('free seams are found, and a bearer carries them and stiffens the plate', () => {
  const p = shelf();
  const before = check(p);
  const issue = before.issues.find((i) => i.id.startsWith('seams'))!;
  assert.equal(issue.fix!.label, 'Lägg till bärregel');
  const fixed = { ...p, ...applyFix(p, issue.fix!.action).project };
  const after = check(fixed);
  assert.equal(after.issues.filter((i) => /^(seams|overlap|floating|crowded|half-held)/.test(i.id)).length, 0);
  assert.ok(after.platforms[1].deflectionLater < before.platforms[1].deflectionLater * 0.5);
  assert.equal(addBearer(fixed.components, p.components[1].id).reason, 'Plattan har redan en bärregel.');
});

test('the joints of a bearer keep clear of the seams of the plate', () => {
  const p = shelf();
  const plate = p.components[1] as ComponentOf<'platform'>;
  const g = addBearer(p.components, plate.id);
  p.components = g.components;
  const assembly = buildAssembly(p);
  const bearer = p.components.find((c) => c.id === g.added[0])!;
  const seams = seamLines(plate.params, assembly.features.get(plate.id)!.seats, p.printer.bed).map((s) => s.at);
  const parts = buildParts(assemblyRequests(p, assembly).get(bearer.id)!.request).filter((x) => x.label.startsWith('del'));
  const cuts = parts.slice(1).map((x) => x.bounds.min[0]);
  assert.equal(seams.length, 2);
  assert.equal(cuts.length, 2);
  for (const c of cuts) for (const s of seams) assert.ok(Math.abs(Math.abs(c) - Math.abs(s)) > 30, `${c} and ${s}`);
});

test('a post in the middle is shortened and carries the bearer', () => {
  const p = shelf(true);
  p.components = addBearer(p.components, p.components[1].id).components;
  const bearer = p.components.find((c) => c.name.startsWith('Bärregel'))!;
  const post = p.components.find((c) => c.name === 'Stolpe 5') as ComponentOf<'post'>;
  assert.equal(post.position[2] + post.params.length, bearer.position[2]);
  const a = check(p);
  assert.ok(a.posts.find((x) => x.id === post.id)!.force > 5);
  assert.equal(a.issues.filter((i) => /^(seams|overlap|floating|long-span)/.test(i.id)).length, 0);
});
