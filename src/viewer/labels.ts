import { Vector3, type Camera } from 'three';
import type { Vec3 } from '../core/math';

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LabelSpec {
  id: string;
  at: Vec3;
  text: string;
  /** Present when the value can be typed. */
  edit?: { value: number; label: string; commit: (value: number) => void };
  /** Present when tapping does something else. */
  action?: { label: string; run: () => void };
  tone?: 'dimension' | 'measure' | 'muted' | 'good' | 'off';
}

interface Live {
  spec: LabelSpec;
  el: HTMLElement;
  /** Measured once per text, reading it every frame would force a layout. */
  size?: { w: number; h: number };
  /** Steps up or down to stay clear of other labels. */
  slot: number;
}

/** Where a covered label tries to go, nearest first. */
const SLOTS = [0, 1, -1, 1.5, -1.5, 2, -2, 2.5, -2.5, 3, -3, 4, -4];

/** HTML labels that follow points in the scene. Dimensions can be edited in place. */
export class Labels {
  private readonly live = new Map<string, Live>();
  private readonly v = new Vector3();
  private editing: string | null = null;
  /** The floating toolbars, which guide texts stay clear of. */
  private toolbars: Rect[] = [];

  constructor(private readonly root: HTMLElement, private readonly onEditEnd: () => void) {}

  get isEditing(): boolean {
    return this.editing !== null;
  }

  set(specs: LabelSpec[]): void {
    const origin = this.root.getBoundingClientRect();
    this.toolbars = [...(this.root.parentElement?.querySelectorAll('[role=toolbar]') ?? [])].map((el) => {
      const b = el.getBoundingClientRect();
      return { x: b.left - origin.left + b.width / 2, y: b.top - origin.top + b.height / 2, w: b.width, h: b.height };
    });
    const keep = new Set(specs.map((s) => s.id));
    for (const [id, l] of this.live) {
      if (keep.has(id) || id === this.editing) continue;
      l.el.remove();
      this.live.delete(id);
    }
    for (const spec of specs) {
      let l = this.live.get(spec.id);
      if (!l) {
        l = { spec, el: this.create(spec), slot: 0 };
        this.live.set(spec.id, l);
        this.root.append(l.el);
      }
      l.spec = spec;
      if (this.editing !== spec.id && l.el.textContent !== spec.text) {
        l.el.textContent = spec.text;
        l.size = undefined;
        this.describe(l.el, spec);
      }
    }
  }

  private create(spec: LabelSpec): HTMLElement {
    const el = document.createElement(spec.edit || spec.action ? 'button' : 'div');
    el.className = `dim-label dim-${spec.tone ?? 'dimension'}`;
    el.textContent = spec.text;
    if (spec.edit) {
      (el as HTMLButtonElement).type = 'button';
      this.describe(el, spec);
      el.addEventListener('click', () => this.startEdit(spec.id));
    }
    if (spec.action) {
      (el as HTMLButtonElement).type = 'button';
      this.describe(el, spec);
      // Read the current spec: the offset changes while the part moves.
      el.addEventListener('click', () => this.live.get(spec.id)?.spec.action?.run());
    }
    return el;
  }

  private describe(el: HTMLElement, spec: LabelSpec): void {
    if (spec.edit) el.setAttribute('aria-label', `${spec.edit.label}, ${spec.text}. Tryck för att ändra.`);
    if (spec.action) el.setAttribute('aria-label', spec.action.label);
  }

  private startEdit(id: string): void {
    const l = this.live.get(id);
    const edit = l?.spec.edit;
    if (!l || !edit || this.editing) return;
    this.editing = id;
    const input = document.createElement('input');
    input.type = 'text';
    input.inputMode = 'decimal';
    input.enterKeyHint = 'done';
    input.value = String(edit.value).replace('.', ',');
    input.setAttribute('aria-label', edit.label);
    input.className = 'dim-input';
    l.el.replaceChildren(input);
    let finished = false;
    const finish = (save: boolean): void => {
      if (finished) return;
      finished = true;
      const v = Number.parseFloat(input.value.replace(',', '.'));
      this.editing = null;
      l.el.remove();
      this.live.delete(id);
      if (save && Number.isFinite(v) && v !== edit.value) edit.commit(v);
      this.onEditEnd();
    };
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') finish(true);
      if (e.key === 'Escape') finish(false);
    });
    input.addEventListener('blur', () => finish(true));
    input.focus();
    input.select();
  }

  /** Moves the labels to their projected positions, without covering each other. */
  position(camera: Camera, width: number, height: number): void {
    const taken: Rect[] = [];
    // Dimensions keep their place next to the edge, the guide texts give way.
    const guide = (l: Live): number => (l.spec.tone === 'good' || l.spec.tone === 'off' ? 1 : 0);
    for (const l of [...this.live.values()].sort((a, b) => guide(a) - guide(b))) {
      const { spec, el } = l;
      this.v.set(...spec.at).project(camera);
      const visible = this.v.z < 1 && Math.abs(this.v.x) < 1.05 && Math.abs(this.v.y) < 1.05;
      el.style.display = visible ? '' : 'none';
      if (!visible) continue;
      if (!l.size && this.editing !== spec.id) l.size = { w: el.offsetWidth, h: el.offsetHeight };
      const { w, h } = l.size ?? { w: 60, h: 24 };
      let x = Math.round(((this.v.x + 1) / 2) * width);
      const y = Math.round(((1 - this.v.y) / 2) * height);
      if (guide(l) === 1) x = Math.max(w / 2 + 4, Math.min(width - w / 2 - 4, x));
      const step = h + 3;
      const free = (slot: number): boolean => (guide(l) === 1 ? [...taken, ...this.toolbars] : taken).every((t) => Math.abs(t.x - x) >= (t.w + w) / 2 + 2 || Math.abs(t.y - y - slot * step) >= (t.h + h) / 2 + 2);
      const nearest = SLOTS.find(free) ?? 0;
      // Keep to the same side, so that labels do not jump while the view turns.
      const slot = nearest !== 0 && l.slot === -nearest && free(l.slot) ? l.slot : nearest;
      l.slot = slot;
      taken.push({ x, y: y + slot * step, w, h });
      el.style.transform = `translate(${x}px, ${y + slot * step}px) translate(-50%, -50%)`;
    }
  }

  dispose(): void {
    this.root.replaceChildren();
    this.live.clear();
  }
}
