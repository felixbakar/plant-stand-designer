import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildAssembly } from '../../src/connections/assembly';
import type { Component } from '../../src/core/types';
import { buildParts } from '../../src/geometry/build';
import { assemblyRequests } from '../../src/geometry/requests';
import { createComponent } from '../../src/model/factory';
import { applyFix } from '../../src/model/operations';
import { projectFromTemplate } from '../../src/model/templates';
import { analyse } from '../../src/structure/analyse';

/** A 700 mm long shelf with a high beam right under the plate. */
function shelf() {
  const p = projectFromTemplate('empty', 'x');
  const plate = (z: number, thickness: number) => createComponent('platform', { position: [0, 0, z], params: { width: 200, depth: 700, thickness } }) as Component;
  const posts = [[-81, -331], [81, -331], [81, 331], [-81, 331]].map(([x, y]) => createComponent('post', { position: [x, y, 22], params: { length: 323 } }) as Component);
  const beam = createComponent('beam', { name: 'Regel', position: [-81, 0, 285], rotation: [0, 0, 90], params: { length: 632, width: 24, height: 60 } }) as Component;
  p.components = [plate(0, 22), plate(345, 35), ...posts, beam];
  return p;
}

const crowded = (p: ReturnType<typeof shelf>) => analyse(p, buildAssembly(p)).issues.filter((i) => i.id.startsWith('crowded'));

test('a beam in the way of the post tenons is moved clear', () => {
  const p = shelf();
  const found = crowded(p);
  assert.equal(found.length, 1);
  assert.match(found[0].fix!.label, /^Flytta regeln \d+ mm ner$/);
  const fixed = { ...p, ...applyFix(p, found[0].fix!.action).project };
  assert.equal(crowded(fixed).length, 0);
});

test('every piece fits the print bed as it is exported', () => {
  const [bx, by] = shelf().printer.bed;
  for (const length of [240, 270, 290, 323, 632, 700]) {
    const p = shelf();
    p.components.push(createComponent('post', { position: [500, 0, 0], params: { length } }) as Component, createComponent('beam', { position: [600, 0, 0], params: { length } }) as Component);
    for (const { request } of assemblyRequests(p, buildAssembly(p)).values()) {
      for (const part of buildParts(request)) {
        assert.ok(part.report.closed);
        assert.ok(part.printSize[0] <= bx && part.printSize[1] <= by, `${request.kind} ${length} ${part.label}: ${part.printSize}`);
      }
    }
  }
});
