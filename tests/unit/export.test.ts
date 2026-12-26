import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { test } from 'node:test';
import { unzipSync, strFromU8 } from 'three/addons/libs/fflate.module.js';
import { buildAssembly } from '../../src/connections/assembly';
import type { Project } from '../../src/core/types';
import { buildParts, type BuiltPart } from '../../src/geometry/build';
import { assemblyRequests } from '../../src/geometry/requests';
import { assembledStl, partsZip, printStl } from '../../src/export/bundle';
import { groupItems, listItems } from '../../src/export/inventory';
import { specificationPdf } from '../../src/export/pdf';
import { DEFAULT_PRICES } from '../../src/export/cost';
import { planCuts } from '../../src/export/cuts';
import { buildSpecification } from '../../src/export/specification';
import { readStl } from '../../src/export/stl';
import { specificationCsv, specificationJson, specificationText } from '../../src/export/tables';
import { projectFromTemplate } from '../../src/model/templates';
import { analyse } from '../../src/structure/analyse';

function everything(project: Project) {
  const assembly = buildAssembly(project);
  const cache = new Map<string, BuiltPart[]>();
  const parts = new Map<string, BuiltPart[]>();
  for (const [id, { key, request }] of assemblyRequests(project, assembly)) {
    if (!cache.has(key)) cache.set(key, buildParts(request));
    parts.set(id, cache.get(key)!);
  }
  const items = listItems(project, assembly, parts);
  const groups = groupItems(items, project);
  const analysis = analyse(project, assembly);
  return { items, groups, spec: buildSpecification(project, assembly, groups, analysis, planCuts(project, assembly), DEFAULT_PRICES) };
}

/** Every directed edge of the float32 triangles must have its reverse. */
function openEdges(bytes: Uint8Array): number {
  const { triangles, count } = readStl(bytes);
  const edges = new Map<string, number>();
  const key = (i: number, k: number): string => `${triangles[i * 9 + k * 3]},${triangles[i * 9 + k * 3 + 1]},${triangles[i * 9 + k * 3 + 2]}`;
  for (let i = 0; i < count; i++) {
    const v = [key(i, 0), key(i, 1), key(i, 2)];
    for (let k = 0; k < 3; k++) {
      const a = v[k];
      const b = v[(k + 1) % 3];
      if (a === b) continue;
      edges.set(`${a}|${b}`, (edges.get(`${a}|${b}`) ?? 0) + 1);
      edges.set(`${b}|${a}`, (edges.get(`${b}|${a}`) ?? 0) - 1);
    }
  }
  return [...edges.values()].filter((v) => v !== 0).length;
}

const project = projectFromTemplate('three', 'Testställ åäö');
const all = everything(project);

test('identical parts are grouped', () => {
  const names = all.groups.map((g) => `${g.items.length} ${g.name}`);
  assert.ok(all.groups.length < 16, names.join('\n'));
  assert.equal(all.groups.reduce((s, g) => s + g.items.length, 0), all.items.length);
  assert.equal(new Set(all.groups.map((g) => g.file)).size, all.groups.length);
  assert.ok(all.groups.every((g) => g.fitsBed), 'every part fits the bed');
  console.log(names.join('; '));
});

test('exported STL files are closed after rounding to float32', () => {
  for (const g of all.groups) {
    const bytes = printStl(g, project);
    assert.equal(bytes.length, 84 + readStl(bytes).count * 50);
    assert.equal(openEdges(bytes), 0, g.name);
    const { triangles } = readStl(bytes);
    let min = Infinity;
    for (let i = 2; i < triangles.length; i += 3) min = Math.min(min, triangles[i]);
    assert.ok(Math.abs(min) < 1e-4, `${g.name} rests on the bed`);
  }
  assert.ok(readStl(assembledStl(all.items, 'x')).count > 1000);
});

test('specification covers the required figures', () => {
  const s = all.spec;
  assert.deepEqual(s.overall, { width: 240, depth: 240, height: 454 });
  assert.equal(s.counts.platforms, 3);
  assert.equal(s.counts.posts, 8);
  assert.equal(s.counts.beams, 6);
  assert.ok(s.totals.grams > 300 && s.totals.grams < 4000, `${s.totals.grams} g`);
  assert.ok(s.joints.length > 0 && s.hardware.length > 0);
  assert.equal(JSON.parse(specificationJson(s)).platforms[0].dimensions[0].value, 240);
  const csv = specificationCsv(s);
  assert.ok(csv.startsWith('\ufeffProjekt;Testställ åäö'));
  assert.ok(csv.includes('Plattform 1;240;240;18'));
  const text = specificationText(s);
  assert.ok(text.includes('Total höjd: 454 mm'));
  if (process.env.SHOW) console.log(text);
});

test('zip contains every part with its count', () => {
  const zip = unzipSync(partsZip(all.groups, all.items, all.spec, project));
  const stl = Object.keys(zip).filter((n) => n.endsWith('.stl'));
  assert.equal(stl.length, all.groups.length + 1);
  assert.equal(JSON.parse(strFromU8(zip['projekt.plantstand.json'])).name, 'Testställ åäö');
});

test('pdf is written with drawings and tables', async () => {
  const pdf = await specificationPdf(all.spec, project.components);
  assert.equal(new TextDecoder().decode(pdf.slice(0, 5)), '%PDF-');
  assert.ok(pdf.length > 6000);
  if (process.env.OUT) writeFileSync(process.env.OUT, pdf);
});
