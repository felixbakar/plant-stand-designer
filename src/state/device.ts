/**
 * Notices when the browser had to close the page, which phones do when it uses
 * too much memory. The next start then draws in a simpler way, so that a heavy
 * project can not lock the user out.
 */
const KEY = 'plant-stand-designer.session';
/** Crashes further apart than this are unrelated. */
const FORGET = 10 * 60_000;
/** After this many crashes in a row the project is no longer opened by itself. */
const GIVE_UP = 3;

interface Session {
  open: boolean;
  crashes: number;
  at: number;
}

function read(): Session {
  try {
    return { open: false, crashes: 0, at: 0, ...(JSON.parse(sessionStorage.getItem(KEY) ?? '{}') as Partial<Session>) };
  } catch {
    return { open: false, crashes: 0, at: 0 };
  }
}

function write(s: Session): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // Without storage the app starts normally every time.
  }
}

let crashes = 0;

/** Call once, before anything heavy is loaded. */
export function watchForCrash(): void {
  const before = read();
  const now = Date.now();
  const recent = now - before.at < FORGET ? before.crashes : 0;
  // A page that is closed properly is marked as such, see below.
  crashes = before.open ? recent + 1 : recent;
  const at = before.open ? now : before.at;
  const mark = (): void => write({ open: document.visibilityState === 'visible', crashes, at });
  mark();
  document.addEventListener('visibilitychange', mark);
  window.addEventListener('pagehide', () => write({ open: false, crashes, at }));
  window.addEventListener('pageshow', mark);
}

/** Draw without shadows and in lower resolution. */
export const simpleGraphics = (): boolean => crashes > 0;

/** The stored project itself seems to be too much for this device. */
export const skipLastProject = (): boolean => crashes >= GIVE_UP;

/** Back to full graphics at the next start. */
export function forgetCrashes(): void {
  crashes = 0;
  write({ open: false, crashes: 0, at: 0 });
}

export const isPhone = (): boolean => window.matchMedia('(pointer: coarse)').matches;

/** Every worker keeps its own memory, so phones get fewer. */
export function workerCount(): number {
  if (simpleGraphics()) return 1;
  return Math.max(1, Math.min(isPhone() ? 2 : 3, (navigator.hardwareConcurrency || 2) - 1));
}
