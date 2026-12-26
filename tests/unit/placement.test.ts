import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildAssembly } from '../../src/connections/assembly';
import { buildParts } from '../../src/geometry/build';
import { pointInside } from '../../src/geometry/kernel/bsp';
import { meshToSolid, type Mesh } from '../../src/geometry/kernel/mesh';
import { assemblyRequests } from '../../src/geometry/requests';
import { CATALOG } from '../../src/library/catalog';
import { placeNew } from '../../src/model/placement';
import { createComponent, createProject } from '../../src/model/factory';
import { cornerPosts } from '../../src/model/generators';
import { readProject } from '../../src/model/migrate';
import { setDimension } from '../../src/model/operations';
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
  flood(part.mesh, 118);
});

test('an L-shaped tray replaces one or three floor plates and has no leaks', () => {
  const base = CATALOG.find((c) => c.id === 'platform-base-l')!;
  for (const id of ['three', 'l-shape'] as const) {
    const p = projectFromTemplate(id, 'x');
    p.printer = { ...p.printer, autoSplit: false };
    const g = placeNew(base, p.components, []);
    p.components = g.components;
    const a = buildAssembly(p);
    const tray = p.components.find((c) => c.id === g.added[0])!;
    assert.ok(tray.type === 'platform');
    assert.deepEqual([tray.params.width, tray.params.depth, tray.params.sideArm, tray.params.backArm, tray.params.notchCorner], [480, 480, 240, 240, 'fr']);
    assert.deepEqual(tray.position, [120, -120, 0]);
    assert.equal(a.connections.filter((c) => c.connection.members.includes(tray.id)).length, id === 'three' ? 4 : 12);
    assert.deepEqual(analyse(p, a).issues.filter((i) => i.severity !== 'info').map((i) => i.title), []);
    const [part] = buildParts(assemblyRequests(p, a).get(tray.id)!.request);
    assert.ok(part.report.manifold);
    flood(part.mesh, 238, [-100, 100]);
  }
});

test('posts fit in all six corners of an L, for every open corner', () => {
  for (const notchCorner of ['fr', 'fl', 'br', 'bl'] as const) {
    const params = { shape: 'l' as const, width: 420, depth: 380, sideArm: 220, backArm: 220, notchCorner };
    const low = createComponent('platform', { params: { ...params, lip: 14, drainage: 'none', rails: 3 } });
    const high = createComponent('platform', { position: [0, 0, 218], params });
    const posts = cornerPosts(low, high);
    const p = createProject('x', [low, high, ...posts]);
    const a = buildAssembly(p);
    assert.equal(posts.length, 6);
    assert.equal(a.connections.filter((c) => c.connection.kind === 'post-platform').length, 12, notchCorner);
    assert.deepEqual(analyse(p, a).issues.filter((i) => i.severity === 'error').map((i) => i.title), []);
    for (const [key, { request }] of assemblyRequests(p, a)) for (const part of buildParts(request)) assert.ok(part.report.manifold, `${notchCorner} ${key} ${part.label}`);
  }
});

/** Walks over the tray just below the rim; no wet spot may have a hole under it. */
function flood(mesh: Mesh, reach: number, start: [number, number] = [0, 0]): void {
  // Flood the tray to just below the rim: water may reach every spot on the
  // deck but none of the openings through it.
  const solid = meshToSolid(mesh);
  const inside = (x: number, y: number, z: number): boolean => pointInside(solid, [x, y, z]);
  const step = reach > 200 ? 2.9 : 1.55;
  const n = Math.floor(reach / step);
  const seen = new Set<number>();
  const queue: [number, number][] = [[Math.round(start[0] / step), Math.round(start[1] / step)]];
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
}

test('the L tray is divided into three pieces without thin strips, whichever corner is open', () => {
  for (const notchCorner of ['fr', 'fl', 'br', 'bl'] as const) {
    const tray = createComponent('platform', { params: { shape: 'l', width: 480, depth: 480, sideArm: 240, backArm: 240, notchCorner, thickness: 12, ribbed: false, drainage: 'none', lip: 16, rails: 4 } });
    const p = createProject('x', [tray]);
    const parts = buildParts(assemblyRequests(p, buildAssembly(p)).get(tray.id)!.request);
    assert.equal(parts.length, 3, notchCorner);
    for (const part of parts) {
      assert.ok(part.report.manifold && part.report.shells === 1);
      assert.ok(part.printSize[0] <= 248.5 && part.printSize[1] <= 248.5, `${part.printSize}`);
      assert.ok(part.report.volume > 5e5, `${part.label}: ${part.report.volume}`);
    }
  }
});

test('an L of 700 x 800 x 40 mm keeps its arms, corner and posts, and can be printed', () => {
  const base = CATALOG.find((c) => c.id === 'platform-base-l')!;
  const p = projectFromTemplate('three', 'x');
  const g = placeNew(base, p.components, []);
  const id = g.added[0];
  const joints = buildAssembly({ ...p, components: g.components }).connections.length;
  let list = setDimension(g.components, [id], 'width', 700);
  list = setDimension(list, [id], 'depth', 800);
  list = setDimension(list, [id], 'lip', 40 - 12);
  p.components = list;
  const tray = list.find((c) => c.id === id)!;
  assert.ok(tray.type === 'platform');
  assert.deepEqual([tray.params.width, tray.params.depth, tray.params.thickness + tray.params.lip], [700, 800, 40]);
  assert.deepEqual([tray.params.sideArm, tray.params.backArm], [240, 240]);
  // The closed corner has not moved.
  assert.deepEqual([tray.position[0] - 350, tray.position[1] + 400], [-120, 120]);
  const a = buildAssembly(p);
  assert.equal(a.connections.length, joints);
  const parts = buildParts(assemblyRequests(p, a).get(id)!.request);
  assert.ok(parts.length <= 6, `${parts.length} pieces`);
  p.components = setDimension(setDimension(list, [id], 'sideArm', 406.4), [id], 'backArm', 406.4);
  const wide = buildParts(assemblyRequests(p, buildAssembly(p)).get(id)!.request);
  assert.ok(wide.every((x) => x.report.manifold && Math.max(x.printSize[0], x.printSize[1]) <= 248.5));
  assert.ok(wide.length <= 11, `${wide.length} wide pieces`);
  for (const part of parts) {
    assert.ok(part.report.manifold && part.report.shells === 1, part.label);
    assert.ok(Math.max(part.printSize[0], part.printSize[1]) <= 248.5, `${part.printSize}`);
  }
});

test('divided L-shapes never get thin strips, whatever their size', () => {
  for (const arm of [150, 200, 226, 240, 250, 300]) {
    for (const size of [480, 560, 640, 700, 800]) {
      const tray = createComponent('platform', { params: { shape: 'l', width: size, depth: size + 60, sideArm: arm, backArm: arm, thickness: 12, ribbed: false, drainage: 'none', lip: 0, cornerRadius: 0 } });
      const p = createProject('x', [tray]);
      for (const part of buildParts(assemblyRequests(p, buildAssembly(p)).get(tray.id)!.request)) {
        assert.ok(part.report.manifold && part.report.shells === 1, `${size}/${arm} ${part.label}`);
        assert.ok(Math.max(part.printSize[0], part.printSize[1]) <= 248.5, `${size}/${arm} ${part.printSize}`);
      }
    }
  }
});

test('a thicker plate lifts what stands on it, and old L-shapes still open', () => {
  const p = projectFromTemplate('three', 'x');
  const joints = buildAssembly(p).connections.length;
  const bottom = p.components.find((c) => c.type === 'platform')!;
  p.components = setDimension(p.components, [bottom.id], 'thickness', 30);
  assert.equal(buildAssembly(p).connections.length, joints);
  assert.equal(Math.max(...p.components.map((c) => c.position[2])), 448);
  const old = readProject({ ...p, components: [{ type: 'platform', params: { shape: 'l', width: 700, depth: 800, notchWidth: 240, notchDepth: 300 } }] });
  const plate = old.components[0];
  assert.ok(plate.type === 'platform');
  assert.deepEqual([plate.params.sideArm, plate.params.backArm], [460, 500]);
});
