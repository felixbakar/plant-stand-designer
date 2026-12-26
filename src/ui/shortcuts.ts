import { add, type Vec3 } from '../core/math';
import { useProject } from '../state/project';
import { useUi, type ViewPreset } from '../state/ui';
import { duplicateSelection, removeSelection, save } from './actions';

const VIEWS: Record<string, ViewPreset> = { '1': 'front', '3': 'right', '7': 'top', '0': 'iso', f: 'fit' };
const NUDGE: Record<string, Vec3> = {
  ArrowLeft: [-1, 0, 0],
  ArrowRight: [1, 0, 0],
  ArrowUp: [0, 1, 0],
  ArrowDown: [0, -1, 0],
  PageUp: [0, 0, 1],
  PageDown: [0, 0, -1],
};

const typing = (e: KeyboardEvent): boolean => {
  const t = e.target as HTMLElement | null;
  return !!t && (t.isContentEditable || /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName));
};

/** Keyboard control for desktop use. */
export function onKeyDown(e: KeyboardEvent): void {
  const ui = useUi.getState();
  const doc = useProject.getState();
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (e.ctrlKey || e.metaKey) {
    if (key === 's') {
      e.preventDefault();
      void save();
      return;
    }
    if (typing(e) || ui.dialog) return;
    if (key === 'z') {
      e.preventDefault();
      if (e.shiftKey) doc.redo();
      else doc.undo();
    } else if (key === 'y') {
      e.preventDefault();
      doc.redo();
    } else if (key === 'd') {
      e.preventDefault();
      duplicateSelection();
    } else if (key === 'a') {
      e.preventDefault();
      doc.select(doc.project.components.filter((c) => !c.hidden).map((c) => c.id));
    }
    return;
  }
  if (typing(e) || ui.dialog || e.altKey) return;
  if (key === 'Delete' || key === 'Backspace') removeSelection();
  else if (key === 'Escape') {
    if (ui.measuring) ui.set({ measuring: false });
    else if (doc.live) doc.cancel();
    else doc.select([]);
  } else if (key === 'g') ui.set({ gizmo: 'move', measuring: false });
  else if (key === 'r') ui.set({ gizmo: 'rotate', measuring: false });
  else if (key === 's') ui.set({ gizmo: 'size', measuring: false });
  else if (key === 'm') ui.set({ measuring: !ui.measuring });
  else if (key in VIEWS) ui.goTo(VIEWS[key]);
  else if (key in NUDGE && doc.selection.length > 0) {
    e.preventDefault();
    const step = ui.grid * (e.shiftKey ? 10 : 1);
    const d = NUDGE[key].map((v) => v * step) as Vec3;
    doc.patchComponents(doc.selection, (c) => (c.locked ? c : { ...c, position: add(c.position, d) }), `nudge:${key}`);
  }
}
