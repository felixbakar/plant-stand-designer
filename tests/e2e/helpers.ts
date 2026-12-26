import { expect, type Page } from 'playwright/test';
import type { Component, Project } from '../../src/core/types';

/** Opens the app and fails the test on any uncaught error. */
export async function openApp(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto('./');
  await ready(page);
  return errors;
}

/** Waits until all part geometry has been generated. */
export async function ready(page: Page): Promise<void> {
  await expect(page.locator('.canvas canvas')).toBeVisible();
  await page.waitForTimeout(120);
  await expect(page.locator('.busy')).toHaveCount(0, { timeout: 60_000 });
}

export const project = (page: Page): Promise<Project> => page.evaluate(() => window.__stand!.project.getState().project);

export async function component(page: Page, name: string): Promise<Component> {
  const c = (await project(page)).components.find((x) => x.name === name);
  if (!c) throw new Error(`No component named ${name}`);
  return c;
}

export const select = (page: Page, name: string): Promise<void> =>
  page.evaluate((n) => {
    const s = window.__stand!.project.getState();
    s.select(s.project.components.filter((c) => c.name === n).map((c) => c.id));
  }, name);

export const screenOf = (page: Page, p: [number, number, number]): Promise<[number, number]> =>
  page.evaluate((q) => window.__stand!.viewport()!.toScreen(q), p);

/** Number field in the visible inspector. */
export async function setNumber(page: Page, label: string, value: string): Promise<void> {
  const input = page.getByRole('textbox', { name: label, exact: true }).first();
  await input.fill(value);
  await input.press('Enter');
}
