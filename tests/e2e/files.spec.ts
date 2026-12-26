import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from 'playwright/test';
import { unzipSync, strFromU8 } from 'three/addons/libs/fflate.module.js';
import { component, openApp, project, ready, select, setNumber } from './helpers';

async function save(page: Page, click: () => Promise<void>): Promise<{ name: string; data: Buffer }> {
  const [d] = await Promise.all([page.waitForEvent('download'), click()]);
  return { name: d.suggestedFilename(), data: await readFile(await d.path()) };
}

const exportAs = (page: Page, name: string | RegExp): Promise<{ name: string; data: Buffer }> =>
  save(page, () => page.locator('.dialog').getByRole('button', { name }).first().click());

test('all export formats contain the right data', async ({ page, context }) => {
  const errors = await openApp(page);
  await page.getByRole('button', { name: 'Exportera' }).click();
  await expect(page.locator('.print-part')).not.toHaveCount(0);

  const zip = await exportAs(page, /Alla delar/);
  expect(zip.name).toBe('mitt-vaxtstall-stl.zip');
  const files = unzipSync(new Uint8Array(zip.data));
  const stl = Object.keys(files).filter((f) => f.endsWith('.stl'));
  expect(stl.length).toBeGreaterThan(8);
  for (const f of stl) {
    const view = new DataView(files[f].buffer, files[f].byteOffset);
    expect(files[f].length).toBe(84 + 50 * view.getUint32(80, true));
  }
  expect(JSON.parse(strFromU8(files['specifikation.json'])).counts.platforms).toBe(3);

  const whole = await exportAs(page, /Hela stället/);
  expect(whole.data.readUInt32LE(80)).toBeGreaterThan(5000);
  const json = JSON.parse((await exportAs(page, /Mått som JSON/)).data.toString('utf8'));
  expect(json.overall).toEqual({ width: 240, depth: 240, height: 454 });
  const csv = (await exportAs(page, /Mått till Excel/)).data.toString('utf8');
  expect(csv).toContain('Plattform 1;240;240;18');
  const pdf = await exportAs(page, /Ritning/);
  expect(pdf.data.subarray(0, 5).toString()).toBe('%PDF-');
  expect(pdf.data.length).toBeGreaterThan(20_000);
  const png = await exportAs(page, /Bild/);
  expect(png.data.subarray(1, 4).toString()).toBe('PNG');
  const one = await save(page, () => page.locator('.print-part').first().getByRole('button', { name: 'STL' }).click());
  expect(one.name).toMatch(/\.stl$/);
  const coupon = await save(page, () => page.getByRole('button', { name: 'Ladda ner provbiten' }).click());
  expect(coupon.data.readUInt32LE(80)).toBeGreaterThan(100);

  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.locator('.dialog').getByRole('button', { name: /Kopiera alla mått/ }).click();
  await expect(page.locator('.toast')).toContainText('kopierade');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('Total höjd: 454 mm');
  expect(errors).toEqual([]);
});

test('work survives a reload, and saving keeps versions with a specification', async ({ page }) => {
  await openApp(page);
  await select(page, 'Plattform 3');
  await setNumber(page, 'Bredd', '180');
  await page.waitForTimeout(900);
  await page.reload();
  await ready(page);
  expect((await component(page, 'Plattform 3')).params).toMatchObject({ width: 180 });

  await page.getByRole('button', { name: 'Spara', exact: true }).click();
  await expect(page.locator('.toast')).toContainText('Sparat med ny måttspecifikation');
  await page.getByRole('button', { name: 'Visa måtten' }).click();
  await expect(page.locator('.spec').first()).toContainText('454 mm');
  await page.getByRole('button', { name: 'Stäng' }).click();

  await select(page, 'Plattform 3');
  await setNumber(page, 'Bredd', '150');
  await page.locator('.project-button').click();
  await page.getByRole('button', { name: 'Återställ' }).first().click();
  expect((await component(page, 'Plattform 3')).params).toMatchObject({ width: 180 });
});

test('projects: new from template, save as, rename, duplicate, open, delete', async ({ page }) => {
  const errors = await openApp(page);
  await page.getByRole('button', { name: 'Nytt projekt' }).click();
  await page.getByRole('radio', { name: /Två armar/ }).click();
  await page.getByRole('textbox', { name: 'Namn' }).last().fill('Hörnet');
  await page.getByRole('button', { name: 'Skapa projekt' }).click();
  await ready(page);
  expect((await project(page)).name).toBe('Hörnet');
  expect((await project(page)).components.filter((c) => c.type === 'platform')).toHaveLength(7);

  await page.locator('.project-button').click();
  await expect(page.locator('.project')).toHaveCount(2);
  const mine = page.locator('.project', { hasText: 'Mitt växtställ' });
  await mine.getByRole('button', { name: 'Byt namn' }).click();
  await page.getByRole('textbox', { name: 'Nytt namn' }).fill('Fönstret');
  await page.locator('.project form').getByRole('button', { name: 'Byt namn' }).click();
  const renamed = page.locator('.project', { hasText: 'Fönstret' });
  await expect(renamed).toHaveCount(1);
  await renamed.getByRole('button', { name: 'Duplicera' }).click();
  await expect(page.locator('.project')).toHaveCount(3);
  await page.locator('.project', { hasText: 'Fönstret kopia' }).getByRole('button', { name: 'Ta bort' }).click();
  await page.locator('.confirm').getByRole('button', { name: 'Ta bort' }).click();
  await expect(page.locator('.project')).toHaveCount(2);
  await page.locator('.project', { hasText: 'Fönstret' }).locator('.project-open').click();
  await ready(page);
  expect((await project(page)).name).toBe('Fönstret');

  await page.locator('.project-button').click();
  await page.getByRole('button', { name: 'Spara som' }).click();
  await page.getByRole('textbox', { name: 'Namn på kopian' }).fill('Fönstret 2');
  await page.getByRole('button', { name: 'Spara kopian' }).click();
  await expect(page.locator('.project-button')).toContainText('Fönstret 2');
  expect(errors).toEqual([]);
});

test('project files can be exported and imported, and broken files are refused', async ({ page }) => {
  await openApp(page);
  await page.locator('.project-button').click();
  const file = await save(page, () => page.getByRole('button', { name: 'Exportera fil' }).click());
  expect(file.name).toBe('mitt-vaxtstall.plantstand.json');
  const data = JSON.parse(file.data.toString('utf8'));
  data.name = 'Importerat';
  const input = page.locator('input[type=file]');
  await input.setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)) });
  await expect(page.locator('.project-button')).toContainText('Importerat');
  await ready(page);
  await page.locator('.project-button').click();
  await expect(page.locator('.project')).toHaveCount(2);
  await input.setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"hello": 1}') });
  await expect(page.locator('.toast.error')).toContainText('inte ett projekt');
});

test('the visual mode never changes dimensions', async ({ page }) => {
  await openApp(page);
  const before = await project(page);
  await page.getByRole('tab', { name: 'Utseende' }).click();
  for (const t of ['Minimalistiskt svart', 'Vitt', 'Industriellt', 'Naturträ', 'Modern']) {
    await page.getByRole('radio', { name: t }).click();
  }
  await page.getByRole('switch', { name: 'Visa växter' }).click();
  await page.getByRole('switch', { name: 'Visa utskriftslager' }).click();
  await page.getByRole('slider', { name: 'Genomskinlighet' }).fill('50');
  const after = await project(page);
  expect(after.appearance.theme).toBe('modern');
  expect(after.appearance.opacity).toBeCloseTo(0.5);
  expect(after.components).toEqual(before.components);
});

test('the app opens offline after the first visit', async ({ page, context }) => {
  await openApp(page);
  // The service worker reports in and caches what the first visit loaded.
  await page.waitForFunction(async () => {
    const names = await caches.keys();
    const cache = await caches.open(names.find((n) => n.startsWith('plant-stand-designer-')) ?? 'none');
    const urls = (await cache.keys()).map((r) => r.url);
    return urls.some((u) => u.includes('worker')) && urls.some((u) => /assets\/index.*js/.test(u)) && urls.some((u) => /pdf/.test(u));
  }, null, { timeout: 30_000 });
  await context.setOffline(true);
  await page.reload();
  await ready(page);
  await expect(page.locator('.status')).toContainText('240 × 240 × 454');
  await page.getByRole('button', { name: 'Exportera' }).click();
  expect((await exportAs(page, /Ritning/)).data.length).toBeGreaterThan(10_000);
  await context.setOffline(false);
});
