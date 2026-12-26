import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildAssembly } from '../../src/connections/assembly';
import type { Project } from '../../src/core/types';
import { costOf, DEFAULT_PRICES } from '../../src/export/cost';
import { planCuts } from '../../src/export/cuts';
import { groupItems, listItems } from '../../src/export/inventory';
import { allHardware } from '../../src/export/specification';
import { buildParts } from '../../src/geometry/build';
import { assemblyRequests } from '../../src/geometry/requests';
import { CATALOG } from '../../src/library/catalog';
import { rimPieces } from '../../src/library/tray';
import { isWood, sheetFor, SHELF_BOARDS, timberFor } from '../../src/library/stock';
import { readProject } from '../../src/model/migrate';
import { placeNew } from '../../src/model/placement';
import { projectFromTemplate, TEMPLATES } from '../../src/model/templates';
import { dress, switchBuild } from '../../src/model/variants';
import { analyse } from '../../src/structure/analyse';

const wooden = (p: Project): Project => ({ ...p, ...switchBuild(p) });

function price(p: Project, prices = DEFAULT_PRICES) {
  const assembly = buildAssembly(p);
  const parts = new Map([...assemblyRequests(p, assembly)].map(([id, r]) => [id, buildParts(r.request)]));
  const groups = groupItems(listItems(p, assembly, parts), p);
  return { groups, assembly, cost: costOf(p, groups, planCuts(p, assembly), allHardware(p, assembly), prices) };
}

for (const t of TEMPLATES.filter((x) => x.id !== 'empty')) {
  test(`${t.id} can be built from wood`, () => {
    const p = wooden(projectFromTemplate(t.id, 'x'));
    for (const c of p.components) {
      if (c.type === 'post') assert.ok(isWood(c) && timberFor(c.params.width, c.params.depth), c.name);
      if (c.type === 'beam') assert.ok(isWood(c) && timberFor(c.params.width, c.params.height), c.name);
      if (c.type === 'platform') assert.ok(isWood(c) && sheetFor(c.params.thickness), c.name);
    }
    const { assembly, groups } = price(p);
    const bad = analyse(p, assembly).issues.filter((i) => i.severity === 'error' || /^(overlap|crooked|outside|floating|crowded|half-held|unattached)/.test(i.id));
    assert.deepEqual(bad.map((i) => i.title), []);
    // Nothing that is sawn may turn up among the files to print.
    const wood = new Set(p.components.filter(isWood).map((c) => c.id));
    assert.ok(groups.every((g) => g.items.every((i) => !wood.has(i.owner))));
    assert.deepEqual(new Set(planCuts(p, assembly).cuts.flatMap((c) => c.owners)), wood);
  });
}

test('both versions keep their own changes and survive storage', () => {
  const plastic = projectFromTemplate('three', 'x');
  const wood = wooden(plastic);
  const [first] = wood.components;
  const edited = { ...wood, components: wood.components.map((c) => (c.id === first.id ? { ...c, name: 'Ändrad' } : c)) };
  const stored = readProject(JSON.parse(JSON.stringify(edited)));
  assert.equal(stored.build, 'wood');
  const back = wooden(stored);
  assert.equal(back.build, 'plastic');
  assert.deepEqual(back.components, plastic.components);
  assert.equal(wooden(back).components[0].name, 'Ändrad');
});

test('a part added to a wooden stand becomes wood in a size that is sold', () => {
  const before = wooden(projectFromTemplate('three', 'x'));
  const g = placeNew(CATALOG.find((c) => c.id === 'platform')!, before.components, []);
  const after = dress(before, { ...before, components: g.components });
  const added = after.components.find((c) => c.id === g.added[0])!;
  assert.ok(isWood(added) && added.type === 'platform' && sheetFor(added.params.thickness));
});

test('boards are packed into whole lengths and never cut short', () => {
  const p = wooden(projectFromTemplate('three', 'x'));
  const plan = planCuts(p, buildAssembly(p));
  for (const b of plan.boards) {
    for (const board of b.boards) assert.ok(board.reduce((s, x) => s + x.length + 3, -3) <= b.timber.length);
  }
  const pieces = plan.boards.flatMap((b) => b.boards.flat()).length;
  assert.equal(pieces, p.components.filter((c) => c.type === 'post' || c.type === 'beam').length);
});

test('the price counts whole rolls and lengths, and the parts add up', () => {
  const plastic = projectFromTemplate('three', 'x');
  const a = price(plastic).cost;
  const b = price(wooden(plastic)).cost;
  assert.ok(a.lines.some((l) => l.kind === 'print') && !a.lines.some((l) => l.kind === 'wood'));
  assert.ok(b.lines.some((l) => l.kind === 'wood') && !b.lines.some((l) => l.label.startsWith('Filament')));
  for (const c of [a, b]) {
    assert.ok(Math.abs(c.lines.reduce((s, l) => s + l.buy, 0) - c.buy) < 1e-6);
    assert.ok(c.lines.every((l) => l.buy >= l.used - 1e-6));
  }
  assert.equal(a.lines[0].buy % plastic.printer.filamentPrice, 0);
});

test('a few shelves are bought as shelf boards, and a dearer board is avoided', () => {
  const p = wooden(projectFromTemplate('three', 'x'));
  const a = buildAssembly(p);
  const total = (sheets: ReturnType<typeof planCuts>['sheets']): number => sheets.reduce((s, x) => s + x.count * x.price, 0);
  const plan = planCuts(p, a);
  const plywood = planCuts(p, a, Object.fromEntries(SHELF_BOARDS.map((s) => [s.id, 9999])));
  assert.ok(plan.sheets.length > 0 && total(plan.sheets) <= total(plywood.sheets));
  assert.ok(plywood.sheets.every((s) => s.sheet.label === 'Plywood'));
});

test('a service charges by weight and time instead of rolls and power', () => {
  const p = projectFromTemplate('three', 'x');
  const { cost } = price(p, { ...DEFAULT_PRICES, service: true });
  assert.deepEqual(cost.lines.filter((l) => l.kind === 'print').map((l) => l.label), ['Utskrift hos en tjänst']);
  const { serviceStart, serviceGram, serviceHour } = DEFAULT_PRICES;
  assert.ok(Math.abs(cost.lines[0].buy - (serviceStart + cost.grams * serviceGram + (cost.minutes / 60) * serviceHour)) < 1e-6);
  // Nothing is printed for a wooden stand, so it costs the same either way.
  assert.equal(price(wooden(p), { ...DEFAULT_PRICES, service: true }).cost.buy, price(wooden(p)).cost.buy);
});

test('a tray becomes plywood with a rim that closes in every corner', () => {
  const p = wooden(projectFromTemplate('l-tray', 'x'));
  const tray = p.components.find((c) => c.type === 'platform' && c.params.lip > 0)!;
  assert.ok(tray.type === 'platform' && isWood(tray));
  const pieces = rimPieces(tray.params);
  assert.equal(pieces.length, 6);
  // The strips laid out cover exactly the ring that the shape shows.
  const w = tray.params.ribWidth;
  const inner = { ...tray.params };
  const ring = 2 * (inner.width + inner.depth) * w - 4 * w * w;
  assert.ok(Math.abs(pieces.reduce((s, l) => s + l * w, 0) - ring) < 1e-6);
  const { cost, groups } = price(p);
  assert.equal(groups.length, 0);
  assert.ok(cost.lines.some((l) => l.label.startsWith('Dammduk')));
});
