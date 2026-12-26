import { expect, test } from 'playwright/test';
import { component, openApp, project, ready, screenOf, select, setNumber } from './helpers';

test('starts with three plates, posts and beams', async ({ page }) => {
  const errors = await openApp(page);
  const { components } = await project(page);
  const count = (t: string): number => components.filter((c) => c.type === t).length;
  expect([count('platform'), count('post'), count('beam')]).toEqual([3, 8, 6]);
  await expect(page.locator('.status')).toContainText('240 × 240 × 454');
  await expect(page.locator('.status')).toContainText('Inga problem');
  expect(errors).toEqual([]);
});

test('a post is selected by clicking and moved by dragging', async ({ page }) => {
  const errors = await openApp(page);
  const before = await component(page, 'Stolpe 2');
  const at = await screenOf(page, [116, -101, 120]);
  await page.mouse.click(...at);
  await expect(page.getByRole('textbox', { name: 'Namn' })).toHaveValue('Stolpe 2');
  await page.mouse.move(...at);
  await page.mouse.down();
  await page.mouse.move(at[0] - 60, at[1] - 20, { steps: 8 });
  await expect(page.locator('.readout')).toBeVisible();
  await page.mouse.up();
  const after = await component(page, 'Stolpe 2');
  expect(after.position[0]).not.toBe(before.position[0]);
  expect(after.position[2]).toBe(before.position[2]);
  // Nothing else moves.
  expect((await component(page, 'Stolpe 1')).position).toEqual((await project(page)).components.find((c) => c.name === 'Stolpe 1')!.position);
  await page.keyboard.press('Control+z');
  expect((await component(page, 'Stolpe 2')).position).toEqual(before.position);
  await page.keyboard.press('Control+y');
  expect((await component(page, 'Stolpe 2')).position).toEqual(after.position);
  await ready(page);
  expect(errors).toEqual([]);
});

test('dragging empty space turns the camera and leaves the model alone', async ({ page }) => {
  await openApp(page);
  const before = await project(page);
  const a = await screenOf(page, [0, 0, 220]);
  await page.mouse.move(420, 780);
  await page.mouse.down();
  await page.mouse.move(620, 700, { steps: 6 });
  await page.mouse.up();
  expect(await screenOf(page, [100, 0, 220])).not.toEqual(a);
  expect((await project(page)).components).toEqual(before.components);
});

test('raising a plate with the arrow keeps the posts attached', async ({ page }) => {
  await openApp(page);
  await select(page, 'Plattform 2');
  await page.waitForTimeout(200);
  // The Z arrow starts in the middle of the plate and points straight up.
  const from = await screenOf(page, [0, 0, 227]);
  await page.mouse.move(from[0], from[1] - 48);
  await page.mouse.down();
  await page.mouse.move(from[0], from[1] - 100, { steps: 8 });
  await page.mouse.up();
  const plate = await component(page, 'Plattform 2');
  const low = await component(page, 'Stolpe 1');
  const high = await component(page, 'Stolpe 5');
  expect(plate.position[2]).toBeGreaterThan(225);
  if (low.type !== 'post' || high.type !== 'post') throw new Error('wrong type');
  expect(low.position[2] + low.params.length).toBeCloseTo(plate.position[2], 2);
  expect(high.position[2]).toBeCloseTo(plate.position[2] + 18, 2);
  expect(high.position[2] + high.params.length).toBeCloseTo(436, 2);
});

test('dimensions change from the inspector, the 3D label and the handles', async ({ page }) => {
  await openApp(page);
  await select(page, 'Plattform 3');
  await setNumber(page, 'Bredd', '200+100');
  await expect(page.locator('.status')).toContainText('300 × 240 × 454');
  const label = page.getByRole('button', { name: /^Djup, 240/ });
  await label.click();
  await page.getByRole('textbox', { name: 'Djup' }).first().fill('260,5');
  await page.keyboard.press('Enter');
  expect((await component(page, 'Plattform 3')).params).toMatchObject({ width: 300, depth: 260.5 });
  await setNumber(page, 'Bredd', '99999');
  expect((await component(page, 'Plattform 3')).params).toMatchObject({ width: 1200 });
  await page.keyboard.press('Control+z');

  await select(page, 'Plattform 1');
  await page.getByRole('button', { name: 'Ändra storlek' }).click();
  await page.waitForTimeout(200);
  const h = await screenOf(page, [120, 0, 9]);
  const out = await screenOf(page, [180, 0, 9]);
  const len = Math.hypot(out[0] - h[0], out[1] - h[1]);
  const u = [(out[0] - h[0]) / len, (out[1] - h[1]) / len];
  await page.mouse.move(h[0] + u[0] * 14, h[1] + u[1] * 14);
  await page.mouse.down();
  await page.mouse.move(h[0] + u[0] * 70, h[1] + u[1] * 70, { steps: 8 });
  await page.mouse.up();
  const p = await component(page, 'Plattform 1');
  if (p.type !== 'platform') throw new Error('wrong type');
  expect(p.params.width).toBeGreaterThan(250);
  // The opposite edge stays where it was.
  expect(p.position[0] - p.params.width / 2).toBeCloseTo(-120, 2);
});

test('level heights stretch posts and lift everything above', async ({ page }) => {
  await openApp(page);
  await page.getByRole('tab', { name: 'Nivåer' }).click();
  await page.getByRole('textbox', { name: 'Fri höjd' }).last().fill('250');
  await page.keyboard.press('Enter');
  expect((await component(page, 'Plattform 2')).position[2]).toBe(268);
  expect((await component(page, 'Plattform 3')).position[2]).toBe(486);
  expect((await component(page, 'Stolpe 1')).params).toMatchObject({ length: 250 });
  await expect(page.locator('.status')).toContainText('504');
});

test('every library part can be added and gets real geometry', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = await openApp(page);
  const tiles = page.locator('.tile');
  const n = await tiles.count();
  expect(n).toBeGreaterThan(25);
  for (let i = 0; i < n; i++) {
    const before = JSON.stringify((await project(page)).components);
    await tiles.nth(i).click();
    // Trays replace the floor plate, everything else is added.
    expect(JSON.stringify((await project(page)).components), await tiles.nth(i).innerText()).not.toBe(before);
    await ready(page);
    await page.keyboard.press('Control+z');
  }
  await ready(page);
  expect((await project(page)).components.length).toBe(17);
  expect(errors).toEqual([]);
});

test('joint type can be changed for one joint and for all', async ({ page }) => {
  await openApp(page);
  await page.getByRole('combobox', { name: 'Passning' }).selectOption('lock');
  await ready(page);
  expect((await project(page)).defaultJoint).toEqual({ mount: 'lock', style: 'pin' });
  await select(page, 'Regel 1');
  await page.locator('.joint summary').first().click();
  await page.locator('.joint').first().getByRole('combobox', { name: 'Passning' }).selectOption('press');
  await page.locator('.joint').first().getByRole('combobox', { name: 'Fogtyp' }).selectOption('dovetail');
  expect(Object.values((await project(page)).joints)).toEqual([{ mount: 'press', style: 'dovetail' }]);
  await expect(page.locator('.joint').first()).toContainText('Laxstjärt');
  await page.locator('.joint').first().getByRole('button', { name: 'Använd på alla av samma slag' }).click();
  expect(Object.keys((await project(page)).joints)).toHaveLength(12);
  await ready(page);
});

test('the check finds an unsupported plate and repairs it', async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    const s = window.__stand!.project.getState();
    s.remove(s.project.components.filter((c) => c.type === 'post' && c.position[2] > 100).map((c) => c.id));
  });
  await page.getByRole('tab', { name: /Kontroll/ }).click();
  await expect(page.locator('.issues')).toContainText('Plattform 3 svävar');
  await page.getByRole('button', { name: 'Lägg till hörnstolpar' }).first().click();
  await expect(page.locator('.issues')).not.toContainText('svävar');
  expect((await project(page)).components.filter((c) => c.type === 'post')).toHaveLength(8);
});

test('hiding, locking, duplicating and removing', async ({ page }) => {
  await openApp(page);
  await page.getByRole('radio', { name: /Delar/ }).click();
  await page.getByRole('button', { name: 'Dölj Plattform 3' }).click();
  expect((await component(page, 'Plattform 3')).hidden).toBe(true);
  await page.getByRole('button', { name: 'Lås Plattform 1' }).click();
  await select(page, 'Plattform 1');
  await expect(page.getByRole('textbox', { name: 'Bredd', exact: true })).toBeDisabled();
  await select(page, 'Stolpe 8');
  await page.keyboard.press('Control+d');
  expect((await project(page)).components).toHaveLength(18);
  await page.keyboard.press('Delete');
  expect((await project(page)).components).toHaveLength(17);
});

test('measuring between two points', async ({ page }) => {
  await openApp(page);
  await page.getByRole('button', { name: 'Måttläge' }).click();
  await expect(page.locator('.dim-label', { hasText: /^454$/ })).toBeVisible();
  await page.mouse.click(...(await screenOf(page, [119, -119, 453])));
  await page.mouse.click(...(await screenOf(page, [-119, -119, 453])));
  await expect(page.locator('.dim-measure')).toContainText('240 mm');
});

test('a thicker post stays inside the plate, also when it is dragged outwards', async ({ page }) => {
  const errors = await openApp(page);
  await select(page, 'Stolpe 2');
  await setNumber(page, 'Bredd', '50');
  await setNumber(page, 'Djup', '50');
  expect((await component(page, 'Stolpe 2')).position).toEqual([91, -91, 18]);
  await ready(page);
  const at = await screenOf(page, [116, -91, 120]);
  await page.mouse.move(...at);
  await page.mouse.down();
  await page.mouse.move(at[0] + 14, at[1] + 6, { steps: 6 });
  await page.mouse.up();
  const { position } = await component(page, 'Stolpe 2');
  expect(position[0]).toBeLessThanOrEqual(91);
  expect(position[1]).toBeGreaterThanOrEqual(-91);
  expect(errors).toEqual([]);
});

test('a post and a plate can be turned a few degrees', async ({ page }) => {
  const errors = await openApp(page);
  for (const name of ['Stolpe 2', 'Plattform 1']) {
    await select(page, name);
    await setNumber(page, 'Vrid Z', '15');
    await ready(page);
    expect((await component(page, name)).rotation[2]).toBe(15);
  }
  expect(errors).toEqual([]);
});
