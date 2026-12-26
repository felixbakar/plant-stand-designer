import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildAssembly } from '../../src/connections/assembly';
import { boxesOverlap, IDENTITY, poseMatrix, type Mat4 } from '../../src/core/math';
import type { Component, JointChoice, Project } from '../../src/core/types';
import { buildParts } from '../../src/geometry/build';
import { intersect, solidBounds, transformSolid, type Solid } from '../../src/geometry/kernel/csg';
import { meshToSolid, toMesh } from '../../src/geometry/kernel/mesh';
import { validateMesh } from '../../src/geometry/kernel/validate';
import { assemblyRequests } from '../../src/geometry/requests';
import { catalogItem } from '../../src/library/catalog';
import { addBearer } from '../../src/model/bearer';
import { addConsoles } from '../../src/model/consoles';
import { createComponent, createProject, fromCatalog } from '../../src/model/factory';
import { projectFromTemplate } from '../../src/model/templates';
import { switchBuild } from '../../src/model/variants';
import { analyse } from '../../src/structure/analyse';

/** Volume shared by parts that should only touch. */
function clashes(project: Project): { a: string; b: string; volume: number }[] {
  const assembly = buildAssembly(project);
  const requests = assemblyRequests(project, assembly);
  const poses = new Map<string, Mat4>(project.components.map((c) => [c.id, poseMatrix(c.position, c.rotation)]));
  const names = new Map(project.components.map((c) => [c.id, c.name]));
  for (const p of assembly.connectors) {
    poses.set(p.id, p.pose);
    names.set(p.id, p.label);
  }
  const solids: { name: string; s: Solid }[] = [];
  for (const [id, { request }] of requests) {
    for (const part of buildParts(request)) {
      solids.push({ name: `${names.get(id)} ${part.label}`, s: transformSolid(meshToSolid(part.mesh), poses.get(id) ?? IDENTITY) });
    }
  }
  const out: { a: string; b: string; volume: number }[] = [];
  const bounds = solids.map((x) => solidBounds(x.s));
  for (let i = 0; i < solids.length; i++) {
    for (let j = i + 1; j < solids.length; j++) {
      if (!boxesOverlap(bounds[i], bounds[j], 1e-3)) continue;
      const common = intersect(solids[i].s, solids[j].s);
      if (common.length === 0) continue;
      const volume = validateMesh(toMesh(common)).volume;
      if (volume > 0.5) out.push({ a: solids[i].name, b: solids[j].name, volume });
    }
  }
  return out;
}

const joints: JointChoice[] = [
  { mount: 'press', style: 'tenon' },
  { mount: 'loose', style: 'dovetail' },
  { mount: 'screw', style: 'screw' },
  { mount: 'screw', style: 'insert' },
  { mount: 'lock', style: 'pin' },
  { mount: 'lock', style: 'snap' },
];

for (const joint of joints) {
  for (const looseTenons of [true, false]) {
    test(`assembled parts do not overlap: ${joint.style}, ${looseTenons ? 'loose' : 'integral'} tenons`, () => {
      const p = projectFromTemplate('three', 'x');
      p.defaultJoint = joint;
      p.printer = { ...p.printer, looseTenons };
      assert.deepEqual(clashes(p), []);
    });
  }
}

test('side by side plates, keys and split tiles do not overlap', () => {
  const p = projectFromTemplate('l-shape', 'x');
  p.defaultJoint = { mount: 'press', style: 'dovetail' };
  assert.deepEqual(clashes(p), []);
  const big = createProject('big', [createComponent('platform', { params: { width: 500, depth: 300 } }) as Component]);
  assert.deepEqual(clashes(big), []);
});

test('an L-shaped drip tray in pieces fits its posts and tiles', () => {
  assert.deepEqual(clashes(projectFromTemplate('l-tray', 'x')), []);
});

test('accessories screw onto posts and plates without overlap', () => {
  const plate = createComponent('platform', { name: 'plate', position: [0, 0, 200] });
  const post = createComponent('post', { name: 'post', position: [100, 0, 0], params: { length: 200 } });
  const items: Component[] = [
    plate,
    post,
    { ...fromCatalog(catalogItem('gusset')!, [], [85, 0, 200]), rotation: [180, 0, 180] },
    { ...fromCatalog(catalogItem('brace')!, [], [100, 15, 200]), rotation: [0, 0, 90] },
    fromCatalog(catalogItem('led-channel')!, [], [-60, 0, 200]),
    fromCatalog(catalogItem('led-t8')!, [], [-60, 60, 200]),
    { ...fromCatalog(catalogItem('cable-3')!, [], [115, 0, 60]), rotation: [0, 90, 0] },
    fromCatalog(catalogItem('foot')!, [], [-100, -100, 186]),
  ];
  const p = createProject('acc', items);
  const a = buildAssembly(p);
  const kinds = a.connections.map((c) => c.connection.key.split(':')[0]);
  assert.equal(kinds.filter((k) => k === 'flange').length, 8, a.connections.map((c) => c.connection.key).join('\n'));
  assert.deepEqual(clashes(p), []);
});

test('couplings receive posts and beams', () => {
  for (const variant of ['straight', 'elbow', 'tee', 'cross', 'corner'] as const) {
    for (const joint of joints) {
      const k = createComponent('coupling', { name: 'coupling', position: [0, 0, 300], params: { variant } });
      const hubZ = variant === 'straight' ? 2.5 : 20;
      const parts: Component[] = [k, createComponent('post', { name: 'low', position: [0, 0, 300 - hubZ - 200], params: { length: 200 } })];
      if (variant !== 'elbow' && variant !== 'corner') parts.push(createComponent('post', { name: 'high', position: [0, 0, 300 + hubZ], params: { length: 120 } }));
      if (variant !== 'straight') parts.push(createComponent('beam', { name: 'beam', position: [20 + 90, 0, 285], params: { length: 180 } }));
      if (variant === 'corner') parts.push(createComponent('beam', { name: 'beam2', position: [0, 20 + 90, 285], rotation: [0, 0, 90], params: { length: 180 } }));
      const p = createProject('c', parts);
      p.defaultJoint = joint;
      const a = buildAssembly(p);
      assert.equal(a.connections.length, parts.length - 1, `${variant}: ${a.connections.map((c) => c.connection.key)}`);
      assert.deepEqual(clashes(p), [], `${variant} ${joint.style}`);
    }
  }
});

test('beams under a plate, a post through a plate and a spacer', () => {
  for (const joint of joints) {
    const plate = createComponent('platform', { name: 'plate', position: [0, 0, 200] });
    const p = createProject('m', [
      plate,
      createComponent('beam', { name: 'under', position: [0, 0, 170], params: { length: 200 } }),
      createComponent('post', { name: 'mast', position: [70, 70, 0], params: { length: 420 } }),
      createComponent('spacer', { name: 'spacer', position: [-90, -90, 80], params: { height: 120 } }),
      createComponent('post', { name: 'stub', position: [-90, -90, 0], params: { length: 80 } }),
    ]);
    p.defaultJoint = joint;
    const kinds = buildAssembly(p).connections.map((c) => c.connection.kind).sort();
    assert.deepEqual(kinds, ['beam-platform', 'post-platform', 'splice', 'through']);
    assert.deepEqual(clashes(p), [], joint.style);
  }
});

test('a bearer lies in its groove and on the cross beams without overlap', () => {
  for (const joint of joints) {
    const p = createProject('b', [
      createComponent('platform', { name: 'base', params: { width: 200, depth: 700 } }) as Component,
      createComponent('platform', { name: 'shelf', position: [0, 0, 341], params: { width: 200, depth: 700, thickness: 22 } }) as Component,
      ...[[-81, -331], [81, -331], [81, 331], [-81, 331]].map(([x, y]) => createComponent('post', { name: 'post', position: [x, y, 18], params: { length: 323 } }) as Component),
    ]);
    p.defaultJoint = joint;
    const g = addBearer(p.components, p.components[1].id);
    assert.equal(g.added.length, 1);
    p.components = g.components;
    const kinds = buildAssembly(p).connections.map((c) => c.connection.kind).filter((k) => k === 'cross' || k === 'beam-platform').sort();
    assert.deepEqual(kinds, ['beam-platform', 'cross', 'cross']);
    assert.deepEqual(clashes(p), [], joint.style);
  }
});

/** A shelf that posts pass through at its edge, sticking out to one side. */
function overhangingShelf(): Project {
  const post = (name: string, x: number, y: number, depth = 40) => createComponent('post', { name, position: [x, y, 18], params: { width: 40, depth, length: 482 } }) as Component;
  return createProject('o', [
    createComponent('platform', { name: 'base', position: [100, 0, 0], params: { width: 500, depth: 700 } }) as Component,
    createComponent('platform', { name: 'shelf', position: [54, 146, 225], params: { width: 300, depth: 400 } }) as Component,
    post('back left', -76, 326), post('back right', 76, 326), post('middle', 0, 0, 80),
    createComponent('beam', { name: 'back', position: [0, 326, 180], params: { length: 112 } }) as Component,
    createComponent('beam', { name: 'rail', position: [-76, 0, 128.5], rotation: [0, 0, 90], params: { length: 612, height: 60 } }) as Component,
    post('front left', -76, -326),
  ]);
}

test('an overhanging shelf is carried by the posts it has, without overlap', () => {
  for (const joint of joints) {
    const p = overhangingShelf();
    p.defaultJoint = joint;
    const before = p.components.filter((c) => c.type === 'post').length;
    const shelf = p.components[1];
    const g = addConsoles(p.components, shelf.id);
    assert.equal(g.added.length, 1, String(g.reason));
    p.components = g.components;
    assert.equal(p.components.filter((c) => c.type === 'post').length, before);
    const assembly = buildAssembly(p);
    assert.equal(assembly.connections.filter((c) => c.connection.kind === 'through').length, 3);
    const analysis = analyse(p, assembly);
    assert.deepEqual(analysis.issues.filter((i) => i.components.includes(shelf.id)).map((i) => i.title), []);
    assert.deepEqual(clashes(p), [], joint.style);
  }
});

test('the wooden versions do not overlap either', () => {
  for (const id of ['three', 'l-tray']) {
    const p = projectFromTemplate(id, 'x');
    assert.deepEqual(clashes({ ...p, ...switchBuild(p) }), [], id);
  }
  const shelf = overhangingShelf();
  shelf.components = addConsoles(shelf.components, shelf.components[1].id).components;
  assert.deepEqual(clashes({ ...shelf, ...switchBuild(shelf) }), []);
});
