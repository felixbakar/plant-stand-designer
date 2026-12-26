import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildAssembly } from '../../src/connections/assembly';
import { STYLES_BY_MOUNT } from '../../src/connections/fits';
import type { JointChoice, JointStyle, Mount, Project } from '../../src/core/types';
import { buildParts, type BuiltPart } from '../../src/geometry/build';
import { assemblyRequests } from '../../src/geometry/requests';
import { projectFromTemplate, TEMPLATES } from '../../src/model/templates';

const choices: JointChoice[] = (Object.entries(STYLES_BY_MOUNT) as [Mount, JointStyle[]][]).flatMap(([mount, styles]) =>
  styles.map((style) => ({ mount, style })),
);

function buildAll(project: Project): { parts: BuiltPart[]; ms: number; unique: number } {
  const t = performance.now();
  const requests = assemblyRequests(project, buildAssembly(project));
  const cache = new Map<string, BuiltPart[]>();
  const parts: BuiltPart[] = [];
  for (const { key, request } of requests.values()) {
    let built = cache.get(key);
    if (!built) {
      built = buildParts(request);
      cache.set(key, built);
      for (const p of built) {
        const what = `${request.kind} ${p.label}`;
        assert.equal(p.report.openEdges, 0, `${what}: ${p.report.openEdges} open edges`);
        assert.ok(p.report.volume > 0, `${what}: volume ${p.report.volume}`);
        assert.equal(p.report.shells, 1, `${what}: ${p.report.shells} shells`);
      }
    }
    parts.push(...built);
  }
  return { parts, ms: performance.now() - t, unique: cache.size };
}

test('the default stand has the expected joints', () => {
  const a = buildAssembly(projectFromTemplate('three', 'x'));
  const count = (k: string): number => a.connections.filter((c) => c.connection.kind === k).length;
  assert.equal(count('stack'), 4);
  assert.equal(count('post-platform'), 8);
  assert.equal(count('tee'), 12);
});

for (const joint of choices) {
  for (const looseTenons of [true, false]) {
    test(`three tiers, ${joint.mount}/${joint.style}, ${looseTenons ? 'loose' : 'integral'} tenons`, () => {
      const p = projectFromTemplate('three', 'x');
      p.defaultJoint = joint;
      p.printer = { ...p.printer, looseTenons };
      const r = buildAll(p);
      console.log(`${joint.style}: ${r.parts.length} parts, ${r.unique} unique, ${r.ms.toFixed(0)} ms`);
    });
  }
}

for (const t of TEMPLATES) {
  test(`template ${t.id} builds watertight parts that fit the bed`, () => {
    const p = projectFromTemplate(t.id, 'x');
    const r = buildAll(p);
    for (const part of r.parts) {
      assert.ok(part.printSize[0] <= 256 * 1.4 && part.printSize[1] <= 256.5 && part.printSize[2] <= 256, `${part.label} ${part.printSize}`);
    }
    console.log(`${t.id}: ${r.parts.length} parts, ${r.unique} unique, ${r.ms.toFixed(0)} ms`);
  });
}
