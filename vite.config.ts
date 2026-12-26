import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * GitHub Pages serves the app from /<repository>/. The base path can be
 * overridden with BASE_PATH, for example when the site is hosted at a root.
 */
const base = process.env.BASE_PATH ?? '/plant-stand-designer/';

export default defineConfig({
  base,
  plugins: [react()],
  worker: { format: 'es' },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 900,
  },
});
