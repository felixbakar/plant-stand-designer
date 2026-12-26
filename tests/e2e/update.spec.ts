import { expect, test } from 'playwright/test';
import { component, openApp, ready, select, setNumber } from './helpers';

// The page is answered by the test instead of the service worker.
test.use({ serviceWorkers: 'block' });

test('a published update is offered, and work is kept when updating', async ({ page }) => {
  await openApp(page);
  await expect(page.locator('.update')).toHaveCount(0);
  await select(page, 'Plattform 3');
  await setNumber(page, 'Bredd', '222');
  await page.route('**/plant-stand-designer/', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()).replace(/(<meta name="build" content=")[^"]+/, '$1newer') });
  });
  await page.evaluate(() => window.__stand!.checkForUpdate());
  await expect(page.locator('.update')).toContainText('ny version');
  await page.getByRole('button', { name: 'Uppdatera', exact: true }).click();
  await page.waitForFunction(() => document.querySelector<HTMLMetaElement>('meta[name="build"]')?.content === 'newer');
  await ready(page);
  await expect(page.locator('.update')).toHaveCount(0);
  expect((await component(page, 'Plattform 3')).params).toMatchObject({ width: 222 });
});

test('the drip tray replaces the bottom plate', async ({ page }) => {
  await openApp(page);
  await page.locator('.tile', { hasText: 'Bottenplatta med droppkant' }).click();
  await expect(page.locator('.toast')).toContainText('utbytt');
  await ready(page);
  expect((await component(page, 'Bottenplatta med droppkant 1')).params).toMatchObject({ width: 240, lip: 16, drainage: 'none' });
  await expect(page.locator('.status')).toContainText('Inga problem');
  await expect(page.locator('.status')).toContainText('448');
});

test('the L-shaped tray replaces three bottom plates', async ({ page }) => {
  const errors = await openApp(page);
  await page.getByRole('button', { name: 'Nytt projekt' }).click();
  await page.getByRole('radio', { name: /Två armar/ }).click();
  await page.getByRole('button', { name: 'Skapa projekt' }).click();
  await ready(page);
  await page.locator('.tile', { hasText: 'L-botten' }).click();
  await ready(page);
  await expect(page.locator('.toast')).toContainText('utbytta mot en');
  expect((await component(page, 'L-botten med droppkant 1')).params).toMatchObject({ shape: 'l', width: 480, sideArm: 240 });
  await expect(page.locator('.status')).toContainText('Inga problem');
  // Longer arms keep their width; the clear width has its own field and label.
  await setNumber(page, 'Bredd', '700');
  await setNumber(page, 'Djup', '800');
  await setNumber(page, 'Innermått mellan kanterna', '400');
  await ready(page);
  expect((await component(page, 'L-botten med droppkant 1')).params).toMatchObject({ width: 700, depth: 800, sideArm: 406.4, backArm: 406.4 });
  await expect(page.getByRole('button', { name: /^Innermått mellan kanterna, 400/ })).toHaveCount(2);
  expect(errors).toEqual([]);
});
