import { readFile } from 'node:fs/promises';
import { expect, test } from 'playwright/test';
import { component, openApp, project, ready, select } from './helpers';

test('the stand can be switched between plastic and wood, with a price for each', async ({ page }) => {
  const errors = await openApp(page);
  const plastic = (await project(page)).components;
  await page.locator('.status-price').click();
  const dialog = page.locator('.dialog');
  const cards = dialog.locator('.price-card');
  await expect(cards.nth(0).locator('strong')).toHaveText(/\d kr/);
  await expect(cards.nth(1).locator('strong')).toHaveText(/\d kr/);
  await expect(dialog.locator('.price-lines')).toContainText('Filament PETG');

  await cards.nth(1).click();
  await expect(dialog.locator('.price-lines')).toContainText('Regel 45 × 45 mm');
  await expect(dialog.locator('.price-lines')).not.toContainText('Filament');
  const wood = await cards.nth(1).locator('strong').textContent();
  expect((await project(page)).build).toBe('wood');

  // A price that is changed counts straight away and is remembered.
  await dialog.getByText('Ändra priserna').click();
  const field = dialog.getByRole('textbox', { name: 'Regel 45 × 45', exact: true });
  await field.fill('100');
  await field.press('Enter');
  await expect(cards.nth(1).locator('strong')).not.toHaveText(wood!);
  await dialog.getByRole('button', { name: 'Återställ priserna' }).click();
  await expect(cards.nth(1).locator('strong')).toHaveText(wood!);

  await dialog.getByRole('button', { name: 'Stäng' }).first().click();
  await ready(page);
  await expect(page.locator('.status-price')).toHaveText(`Trä ${wood}`);
  await expect(page.locator('.status')).toContainText('Inga problem');

  // The printed version is still there, untouched.
  await page.locator('.status-price').click();
  await cards.nth(0).click();
  expect((await project(page)).components).toEqual(plastic);
  expect(errors).toEqual([]);
});

test('a wooden stand gets a cut list, and nothing to print', async ({ page }) => {
  const errors = await openApp(page);
  await page.locator('.status-price').click();
  await page.locator('.price-card').nth(1).click();
  await page.locator('.dialog').getByRole('button', { name: 'Stäng' }).first().click();
  await ready(page);
  await page.getByRole('button', { name: 'Exportera' }).click();
  const dialog = page.locator('.dialog');
  await expect(dialog).toContainText('Att såga (17 bitar)');
  await expect(dialog.getByRole('button', { name: /Alla delar|skriva ut/ })).toHaveCount(0);
  const [d] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: /Kaplista/ }).click()]);
  expect((await readFile(await d.path())).subarray(0, 5).toString()).toBe('%PDF-');
  const [csv] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: /Mått till Excel/ }).click()]);
  expect((await readFile(await csv.path())).toString('utf8')).toContain('Kaplista');
  expect(errors).toEqual([]);
});

test('wood is chosen among sizes that are sold', async ({ page, isMobile }) => {
  test.skip(Boolean(isMobile), 'the inspector is the same on phones');
  await openApp(page);
  await page.locator('.status-price').click();
  await page.locator('.price-card').nth(1).click();
  await page.locator('.dialog').getByRole('button', { name: 'Stäng' }).first().click();
  await ready(page);
  await select(page, 'Stolpe 1');
  await page.getByLabel('Regel', { exact: true }).selectOption('45x70');
  await ready(page);
  expect(((await component(page, 'Stolpe 1')).params as { depth: number }).depth).toBe(70);
  await page.getByLabel('Tillverkas av').selectOption('print');
  expect((await component(page, 'Stolpe 1')).make).toBeUndefined();
});
