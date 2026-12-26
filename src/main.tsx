import { createRoot } from 'react-dom/client';
import { startDerived } from './state/derived';
import { skipLastProject, watchForCrash } from './state/device';
import { checkForUpdate, watchForUpdates } from './state/update';
import { useProject } from './state/project';
import { lastProject } from './storage/projects';
import { App } from './ui/App';
import { getViewport, startAutosave } from './ui/actions';
import './ui/styles/index.css';

/** Read by the end-to-end tests only. */
declare global {
  interface Window {
    __stand?: { project: typeof useProject; viewport: typeof getViewport; checkForUpdate: typeof checkForUpdate };
  }
}

/** Caches the app so that it opens without a connection. */
async function enableOffline(): Promise<void> {
  try {
    await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL });
    const { active } = await navigator.serviceWorker.ready;
    // Fetch the PDF code in advance; it is otherwise loaded on first use.
    await import('./export/pdf');
    const cache = performance.getEntriesByType('resource').map((r) => r.name.split('?')[0]);
    active?.postMessage({ cache });
  } catch (e) {
    console.warn('Offline support is not available:', e);
  }
}

async function start(): Promise<void> {
  watchForCrash();
  try {
    const stored = skipLastProject() ? null : await lastProject();
    if (stored) useProject.getState().open(stored);
  } catch (e) {
    // Without storage the app still works; saving reports the problem.
    console.warn('Could not read stored projects:', e);
  }
  startDerived();
  startAutosave();
  window.__stand = { project: useProject, viewport: getViewport, checkForUpdate };
  createRoot(document.getElementById('root')!).render(<App />);
  watchForUpdates();
  if (import.meta.env.PROD && 'serviceWorker' in navigator) void enableOffline();
}

void start();
