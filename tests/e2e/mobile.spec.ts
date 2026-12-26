import { expect, test } from 'playwright/test';
import { component, openApp, project, ready, screenOf, setNumber } from './helpers';

test('the phone layout works without sideways scrolling', async ({ page }) => {
  const errors = await openApp(page);
  for (const name of ['Lägg till', 'Projekt', 'Nivåer', 'Kontroll', 'Utseende']) {
    await page.locator('.dock').getByRole('button', { name }).click();
    await expect(page.locator('.sheet')).toBeVisible();
    const wide = await page.evaluate(() =>
      [...document.querySelectorAll('.sheet *')].filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1 && !e.closest('.table-scroll')).map((e) => e.className),
    );
    expect(wide, name).toEqual([]);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => window.innerWidth));
  await page.getByRole('button', { name: 'Stäng panelen' }).click();
  await expect(page.locator('.sheet')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('tap to select, edit a dimension and add a part', async ({ page }) => {
  const errors = await openApp(page);
  await page.touchscreen.tap(...(await screenOf(page, [101, -116, 90])));
  await expect(page.locator('.dock')).toContainText('Markerat');
  // The bin next to the cube removes the selected part, and can be undone.
  await page.getByRole('button', { name: 'Ta bort Stolpe 2' }).tap();
  expect((await project(page)).components.some((c) => c.name === 'Stolpe 2')).toBe(false);
  await expect(page.locator('.view-remove')).toHaveCount(0);
  await page.locator('.toast').getByRole('button', { name: 'Ångra' }).tap();
  expect((await project(page)).components.some((c) => c.name === 'Stolpe 2')).toBe(true);
  await page.locator('.dock').getByRole('button', { name: /Markerat/ }).click();
  await setNumber(page, 'Bredd', '34');
  expect((await component(page, 'Stolpe 2')).params).toMatchObject({ width: 34 });
  await page.locator('.dock').getByRole('button', { name: 'Lägg till' }).click();
  await page.getByRole('button', { name: 'Ny våning överst' }).click();
  expect((await project(page)).components.filter((c) => c.type === 'platform')).toHaveLength(4);
  await ready(page);
  expect(errors).toEqual([]);
});

test('dialogs fit the screen', async ({ page }) => {
  await openApp(page);
  const inside = async (): Promise<void> => {
    const wide = await page.evaluate(() =>
      [...document.querySelectorAll('dialog *')].filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1 && !e.closest('.table-scroll')).map((e) => `${e.tagName}.${e.className}`),
    );
    expect(wide).toEqual([]);
    await page.getByRole('button', { name: 'Stäng' }).click();
  };
  await page.getByRole('button', { name: 'Exportera' }).click();
  await expect(page.locator('.print-part').first()).toBeVisible();
  await inside();
  await page.getByRole('button', { name: 'Inställningar' }).click();
  await inside();
  await page.locator('.status-price').click();
  await expect(page.locator('.price-lines')).toBeVisible();
  await page.getByText('Ändra priserna').click();
  await inside();
  await page.locator('.project-button').click();
  await expect(page.locator('.project')).toHaveCount(1);
  await inside();
});

test('the building guide walks through every step', async ({ page }) => {
  const errors = await openApp(page);
  await page.locator('.dock').getByRole('button', { name: 'Projekt' }).click();
  await page.getByRole('button', { name: 'Monteringsguide' }).click();
  await expect(page.locator('.guide')).toContainText('Steg 1 av 5');
  await expect(page.locator('.dim-measure')).toHaveText(['nr 1']);
  for (let i = 2; i <= 5; i++) {
    await page.getByRole('button', { name: 'Nästa steg' }).click();
    await expect(page.locator('.guide')).toContainText(`Steg ${i} av 5`);
  }
  await expect(page.locator('.guide')).toContainText('översta plattan');
  await page.getByRole('button', { name: 'Klart' }).click();
  await expect(page.locator('.guide')).toHaveCount(0);
  await expect(page.locator('.view-tools')).toBeVisible();
  expect(errors).toEqual([]);
});

test('a crooked post is shown and straightened with one tap', async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    const s = window.__stand!.project.getState();
    const post = s.project.components.find((c) => c.name === 'Stolpe 2')!;
    s.patchComponents([post.id], (c) => ({ ...c, position: [c.position[0], c.position[1] + 7, c.position[2]] }));
    s.select([post.id]);
  });
  await ready(page);
  await page.getByRole('button', { name: 'Rikta in med Stolpe 1, 7 mm' }).tap();
  expect((await component(page, 'Stolpe 2')).position).toEqual([101, -101, 18]);
  await expect(page.locator('.dim-good').first()).toContainText('i linje');
});

test('the check straightens all crooked posts and labels stay apart', async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    const s = window.__stand!.project.getState();
    const post = s.project.components.find((c) => c.name === 'Stolpe 2')!;
    s.patchComponents([post.id], (c) => ({ ...c, position: [c.position[0] + 4, c.position[1] + 7, c.position[2]] }));
    s.select([post.id]);
  });
  await ready(page);
  await page.waitForTimeout(300);
  const boxes = await page.locator('.dim-label:visible').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON() as DOMRect));
  expect(boxes.length).toBeGreaterThan(3);
  for (const [i, a] of boxes.entries()) {
    for (const b of boxes.slice(i + 1)) expect(a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom).toBe(false);
  }
  await page.getByRole('button', { name: 'Kontroll' }).tap();
  await page.getByRole('button', { name: /^Räta upp stolp/ }).tap();
  await ready(page);
  expect((await component(page, 'Stolpe 2')).position).toEqual([101, -101, 18]);
  await expect(page.getByRole('button', { name: /^Räta upp stolp/ })).toHaveCount(0);
});

test('an L-shaped shelf is added on top of the L-shaped base', async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    const s = window.__stand!.project.getState();
    s.remove(s.project.components.map((c) => c.id));
  });
  for (const name of ['L-botten med droppkant', 'L-formad plattform']) {
    await page.locator('.dock button').first().tap();
    await page.locator('.tile', { hasText: name }).tap();
  }
  await expect(page.locator('.toast').last()).toContainText('6 nya stolpar');
  await ready(page);
  expect((await component(page, 'L-formad plattform 1')).params).toMatchObject({ shape: 'l', width: 480, sideArm: 240, lip: 0 });
});

test('a shelf in pieces gets a bearer in a groove from the check', async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    const s = window.__stand!.project.getState();
    const parts = s.project.components;
    const plates = parts.filter((c) => c.type === 'platform').slice(0, 2);
    const posts = parts.filter((c) => c.type === 'post').slice(0, 4);
    s.change({
      components: [
        ...plates.map((c) => ({ ...c, params: { ...c.params, depth: 600 } }) as typeof c),
        ...posts.map((c) => ({ ...c, position: [c.position[0], Math.sign(c.position[1]) * 281, c.position[2]] }) as typeof c),
      ],
    });
  });
  await ready(page);
  await page.getByRole('button', { name: 'Kontroll' }).tap();
  await page.getByRole('button', { name: 'Lägg till bärregel' }).tap();
  await ready(page);
  expect((await component(page, 'Bärregel 1')).params).toMatchObject({ width: 24 });
  await expect(page.getByRole('button', { name: 'Lägg till bärregel' })).toHaveCount(0);
});

test('a shelf that sticks out is carried without new posts', async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    const s = window.__stand!.project.getState();
    const shelf = s.project.components.find((c) => c.name === 'Plattform 2')!;
    s.patchComponents([shelf.id], (c) => ({ ...c, position: [c.position[0] + 70, c.position[1], c.position[2]], params: { ...c.params, width: 380 } }) as typeof c);
    s.select([shelf.id]);
  });
  await ready(page);
  const posts = (await project(page)).components.filter((c) => c.type === 'post').length;
  await page.locator('.dock button').first().tap();
  await page.getByRole('button', { name: /Bär upp utan nya stolpar/ }).tap();
  await expect(page.locator('.toast').last()).toContainText('utan nya stolpar');
  await ready(page);
  const after = (await project(page)).components;
  expect(after.filter((c) => c.type === 'post').length).toBe(posts);
  expect(after.filter((c) => c.type === 'brace').length).toBe(2);
});

test('a plant is hung on the selected post', async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    const s = window.__stand!.project.getState();
    s.select(s.project.components.filter((c) => c.name === 'Stolpe 6').map((c) => c.id));
  });
  await page.locator('.dock button').first().tap();
  await page.locator('.tile').filter({ has: page.getByText('Växtkrok', { exact: true }) }).tap();
  await ready(page);
  const hook = await component(page, 'Växtkrok 1');
  const post = await component(page, 'Stolpe 6');
  expect(Math.hypot(hook.position[0] - post.position[0], hook.position[1] - post.position[1])).toBeCloseTo(15, 1);
  await expect(page.locator('.status')).toContainText('Inga problem');
});
