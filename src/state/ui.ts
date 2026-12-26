import { create } from 'zustand';
import { readPreferences, writePreferences, type Preferences } from '../storage/preferences';

export type Gizmo = 'move' | 'rotate' | 'size';
export type Dialog = 'projects' | 'new' | 'export' | 'specification' | 'settings' | 'help' | 'save-as' | 'prices' | null;
/** Bottom sheet on small screens. */
export type Sheet = 'library' | 'inspector' | 'levels' | 'checks' | 'design' | null;
export type RightTab = 'inspector' | 'levels' | 'checks' | 'design';
export type ViewPreset = 'iso' | 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom' | 'fit';

export interface Toast {
  id: number;
  text: string;
  tone: 'ok' | 'info' | 'error';
  action?: { label: string; run: () => void };
}

export interface UiState extends Preferences {
  gizmo: Gizmo;
  /** Select several parts by tapping. */
  multi: boolean;
  measuring: boolean;
  /** 0 = assembled, 1 = fully pulled apart. */
  explode: number;
  /** Current step of the building guide, or null when it is closed. */
  guide: number | null;
  /** Show inner tenons and pins through the parts. */
  xray: boolean;
  /** A newer version is published. */
  updateReady: boolean;
  dialog: Dialog;
  sheet: Sheet;
  tab: RightTab;
  toasts: Toast[];
  /** Bumped to ask the viewport for a camera move. */
  view: { preset: ViewPreset; n: number };
  set: (patch: Partial<UiState>) => void;
  toast: (text: string, tone?: Toast['tone'], action?: Toast['action']) => void;
  dismiss: (id: number) => void;
  goTo: (preset: ViewPreset) => void;
}

const PREFERENCE_KEYS: (keyof Preferences)[] = ['theme', 'grid', 'snap', 'showGrid', 'linked', 'introSeen', 'prices'];

let toastId = 0;

export const useUi = create<UiState>()((set, get) => ({
  ...readPreferences(),
  gizmo: 'move',
  multi: false,
  measuring: false,
  explode: 0,
  guide: null,
  xray: false,
  updateReady: false,
  dialog: null,
  sheet: null,
  tab: 'inspector',
  toasts: [],
  view: { preset: 'iso', n: 0 },
  set: (patch) => {
    set(patch);
    if (PREFERENCE_KEYS.some((k) => k in patch)) {
      const s = get();
      writePreferences(Object.fromEntries(PREFERENCE_KEYS.map((k) => [k, s[k]])) as unknown as Preferences);
    }
  },
  toast: (text, tone = 'ok', action) => {
    const id = ++toastId;
    set((s) => ({ toasts: [...s.toasts.filter((t) => t.text !== text), { id, text, tone, action }].slice(-3) }));
    setTimeout(() => get().dismiss(id), action ? 7000 : 3500);
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  goTo: (preset) => set((s) => ({ view: { preset, n: s.view.n + 1 } })),
}));
