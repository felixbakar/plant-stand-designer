import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Vec3 } from '../../src/core/math';
import { createComponent } from '../../src/model/factory';
import { alignmentGuides } from '../../src/viewer/alignment';
import { snapMove } from '../../src/viewer/snapping';

const post = (x: number, y: number, z = 18): ReturnType<typeof createComponent<'post'>> => createComponent('post', { position: [x, y, z] });

test('posts in line are marked, small errors are measured and corrected', () => {
  const plate = createComponent('platform', { params: { width: 700, depth: 800 } });
  const a = post(0, 0);
  const opposite = post(300, 0);
  const crooked = post(8, 350);
  const upstairs = post(5, -200, 400);
  let moved: Vec3 | null = null;
  const g = alignmentGuides(a, [plate, a, opposite, crooked, upstairs], (_, p) => (moved = p));
  assert.deepEqual(g.labels.map((l) => l.text), ['i linje, 270 mm emellan', '8 mm snett, rikta in']);
  g.labels[1].action!.run();
  assert.deepEqual(moved, [8, 0, 18]);
  assert.equal(alignmentGuides(plate, [plate, a], () => undefined).labels.length, 0);
});

test('a dragged post snaps in line with a post far away', () => {
  const box = (x: number, y: number) => ({ min: [x - 15, y - 15, 0] as Vec3, max: [x + 15, y + 15, 200] as Vec3 });
  const far = [box(371, 600)];
  const o = { axes: [true, true, false] as [boolean, boolean, boolean], reach: 10, grid: 5, parts: true };
  assert.equal(snapMove(box(0, 0), [366, 3, 0], far, { ...o, far }).delta[0], 371);
  assert.equal(snapMove(box(0, 0), [366, 3, 0], far, o).delta[0], 365);
  assert.equal(snapMove(box(0, 0), [340, 3, 0], far, { ...o, far }).delta[0], 340);
});
