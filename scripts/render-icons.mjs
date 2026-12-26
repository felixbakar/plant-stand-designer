/**
 * Renders the library pictures from the real part geometry.
 * Run after adding or changing catalogue items: node scripts/render-icons.mjs
 */
import { writeFileSync } from 'node:fs';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const bundle = await build({ entryPoints: ['scripts/icon-sheet.ts'], bundle: true, write: false, format: 'iife', target: 'es2022' });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage();
page.on('pageerror', (e) => console.error(e));
await page.setContent('<!doctype html><title>icons</title>');
await page.addScriptTag({ content: bundle.outputFiles[0].text });
const url = await page.evaluate(() => window.draw());
await browser.close();
const data = Buffer.from(url.split(',')[1], 'base64');
writeFileSync('src/assets/parts.webp', data);
console.log(`src/assets/parts.webp, ${Math.round(data.length / 1024)} kB`);
