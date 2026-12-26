import { Vector3, type Camera } from 'three';
import type { Vec3 } from '../core/math';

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
}

/** HTML labels that follow points in the scene. Dimensions can be edited in place. */
export class Labels {
  private readonly live = new Map<string, Live>();
  private readonly v = new Vector3();
  private editing: string | null = null;

  constructor(private readonly root: HTMLElement, private readonly onEditEnd: () => void) {}

  get isEditing(): boolean {
    return this.editing !== null;
  }

  set(specs: LabelSpec[]): void {
    const keep = new Set(specs.map((s) => s.id));
    for (const [id, l] of this.live) {
      if (keep.has(id) || id === this.editing) continue;
      l.el.remove();
      this.live.delete(id);
    }
    for (const spec of specs) {
      let l = this.live.get(spec.id);
      if (!l) {
        l = { spec, el: this.create(spec) };
        this.live.set(spec.id, l);
        this.root.append(l.el);
      }
      l.spec = spec;
      if (this.editing !== spec.id && l.el.textContent !== spec.text) {
        l.el.textContent = spec.text;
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

  /** Moves the labels to their projected positions. */
  position(camera: Camera, width: number, height: number): void {
    for (const { spec, el } of this.live.values()) {
      this.v.set(...spec.at).project(camera);
      const visible = this.v.z < 1 && Math.abs(this.v.x) < 1.05 && Math.abs(this.v.y) < 1.05;
      el.style.display = visible ? '' : 'none';
      if (!visible) continue;
      let x = Math.round(((this.v.x + 1) / 2) * width);
      if (spec.tone === 'good' || spec.tone === 'off') {
        // Long texts stay inside the view.
        const half = el.offsetWidth / 2 + 4;
        x = Math.max(half, Math.min(width - half, x));
      }
      const y = Math.round(((1 - this.v.y) / 2) * height);
      el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
    }
  }

  dispose(): void {
    this.root.replaceChildren();
    this.live.clear();
  }
}
