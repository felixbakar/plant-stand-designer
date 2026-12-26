import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import pkg from './package.json' with { type: 'json' };

/**
 * GitHub Pages serves the app from /<repository>/. The base path can be
 * overridden with BASE_PATH, for example when the site is hosted at a root.
 */
const base = process.env.BASE_PATH ?? '/plant-stand-designer/';

/** Identifies a build, so that open pages notice when a newer one is published. */
const build = `${pkg.version} (${(process.env.GITHUB_SHA ?? Date.now().toString(36)).slice(0, 7)})`;

export default defineConfig({
  base,
  plugins: [
    react(),
    { name: 'build-id', transformIndexHtml: (html) => html.replace('%BUILD_ID%', build) },
  ],
  worker: { format: 'es' },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 900,
  },
});
