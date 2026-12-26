import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildAssembly } from '../../src/connections/assembly';
import { engrave } from '../../src/export/marks';
import { buildParts } from '../../src/geometry/build';
import { validateMesh } from '../../src/geometry/kernel/validate';
import { assemblyRequests } from '../../src/geometry/requests';
import { buildGuide } from '../../src/model/guide';
import { projectFromTemplate, TEMPLATES } from '../../src/model/templates';

test('numbers are engraved in plates, posts and beams without opening the mesh', () => {
  for (const looseTenons of [true, false]) {
    const p = projectFromTemplate('three', 'x');
    p.printer = { ...p.printer, looseTenons };
    const requests = assemblyRequests(p, buildAssembly(p));
    let n = 7;
    for (const c of p.components) {
      const [part] = buildParts(requests.get(c.id)!.request);
      const t = performance.now();
      const mesh = engrave(part, c, ++n);
      const r = validateMesh(mesh);
      assert.ok(r.manifold, `${c.name} is closed`);
      assert.ok(part.report.volume - r.volume > 1, `${c.name} got a number`);
      assert.ok(performance.now() - t < 1500, `${c.name} took ${performance.now() - t} ms`);
    }
  }
});

test('the guide uses every part and connector exactly once, from the floor up', () => {
  for (const t of TEMPLATES) {
    const p = projectFromTemplate(t.id, 'x');
    const a = buildAssembly(p);
    const steps = buildGuide(p.components, a);
    assert.deepEqual(steps.flatMap((s) => s.components).sort(), p.components.map((c) => c.id).sort());
    assert.deepEqual(steps.flatMap((s) => s.connectors).sort(), a.connectors.map((c) => c.id).sort());
    const screws = (l: { count: number }[]): number => l.reduce((s, h) => s + h.count, 0);
    assert.equal(screws(steps.flatMap((s) => s.hardware)), screws(a.connections.flatMap((c) => c.hardware)));
    if (process.env.SHOW) for (const s of steps) console.log(t.id, '|', s.title, '|', s.text.join(' '), s.components.length, s.connectors.length);
  }
});
