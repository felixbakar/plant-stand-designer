import { useUi } from './ui';

const INTERVAL = 5 * 60_000;

/** Build id that Vite writes into the page, see vite.config.ts. */
const idIn = (html: string): string | undefined => /<meta name="build" content="([^"]+)"/.exec(html)?.[1];
const running = (): string | undefined => document.querySelector<HTMLMetaElement>('meta[name="build"]')?.content;

let last = 0;

/** Compares the open page with the one on the server. */
export async function checkForUpdate(): Promise<void> {
  const current = running();
  if (!current || useUi.getState().updateReady || !navigator.onLine) return;
  last = Date.now();
  try {
    const response = await fetch(import.meta.env.BASE_URL, { cache: 'no-cache', headers: { accept: 'text/html' } });
    if (!response.ok) return;
    const latest = idIn(await response.text());
    if (latest && latest !== current) useUi.getState().set({ updateReady: true });
  } catch {
    // Offline or a brief network problem; the next check will do.
  }
}

/** Looks for a new version now, regularly, and when the user returns to the page. */
export function watchForUpdates(): void {
  void checkForUpdate();
  setInterval(() => {
    if (document.visibilityState === 'visible') void checkForUpdate();
  }, INTERVAL);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Date.now() - last > 20_000) void checkForUpdate();
  });
}
