import { create } from 'zustand';
import type { Component, JointChoice, ParamValue, Project } from '../core/types';
import { setDimension } from '../model/operations';
import { projectFromTemplate } from '../model/templates';
import { dress } from '../model/variants';

const HISTORY = 200;

interface Snapshot {
  project: Project;
  selection: string[];
}

export interface ProjectState {
  project: Project;
  selection: string[];
  past: Snapshot[];
  future: Snapshot[];
  /** True between begin() and commit(), while something is being dragged. */
  live: boolean;
  /** Changed since the last explicit save. */
  dirty: boolean;

  /** Replaces the open project and clears the history. */
  open: (project: Project, dirty?: boolean) => void;
  /** Applies an undoable change. Changes with the same tag in quick succession merge. */
  change: (patch: Partial<Project> | ((p: Project) => Partial<Project>), options?: { select?: string[]; tag?: string }) => void;
  /** Starts a drag: following updates share one undo step. */
  begin: () => void;
  update: (components: Component[]) => void;
  commit: () => void;
  cancel: () => void;
  undo: () => void;
  redo: () => void;
  markSaved: () => void;

  select: (ids: string[], add?: boolean) => void;
  setParam: (ids: string[], key: string, value: ParamValue) => void;
  patchComponents: (ids: string[], patch: (c: Component) => Component, tag?: string) => void;
  remove: (ids: string[]) => void;
  setJoint: (keys: string[], joint: JointChoice | null) => void;
}

let lastTag = '';
let lastTime = 0;

export const useProject = create<ProjectState>()((set, get) => {
  const push = (state: ProjectState, project: Project, selection: string[], tag = ''): Partial<ProjectState> => {
    const now = Date.now();
    const merge = tag !== '' && tag === lastTag && now - lastTime < 900 && state.past.length > 0;
    lastTag = tag;
    lastTime = now;
    const past = merge ? state.past : [...state.past, { project: state.project, selection: state.selection }].slice(-HISTORY);
    return { project: { ...project, updatedAt: now }, selection, past, future: [], dirty: true };
  };
  const existing = (project: Project, ids: string[]): string[] => {
    const known = new Set(project.components.map((c) => c.id));
    return ids.filter((i) => known.has(i));
  };

  return {
    project: projectFromTemplate('three', 'Mitt växtställ'),
    selection: [],
    past: [],
    future: [],
    live: false,
    dirty: false,

    open: (project, dirty = false) => set({ project, selection: [], past: [], future: [], live: false, dirty }),

    change: (patch, options = {}) =>
      set((s) => {
        const p = typeof patch === 'function' ? patch(s.project) : patch;
        if (Object.keys(p).length === 0) return options.select ? { selection: existing(s.project, options.select) } : {};
        const project = dress(s.project, { ...s.project, ...p });
        return push(s, project, existing(project, options.select ?? s.selection), options.tag);
      }),

    begin: () =>
      set((s) => {
        lastTag = '';
        return { live: true, past: [...s.past, { project: s.project, selection: s.selection }].slice(-HISTORY) };
      }),
    update: (components) => set((s) => (s.live ? { project: { ...s.project, components } } : {})),
    commit: () =>
      set((s) => {
        if (!s.live) return {};
        const before = s.past[s.past.length - 1];
        // A click without movement leaves no undo step.
        if (before && before.project.components === s.project.components) return { live: false, past: s.past.slice(0, -1) };
        return { live: false, future: [], dirty: true, project: { ...s.project, updatedAt: Date.now() } };
      }),
    cancel: () =>
      set((s) => {
        const before = s.past[s.past.length - 1];
        return s.live && before ? { live: false, project: before.project, past: s.past.slice(0, -1) } : {};
      }),

    undo: () =>
      set((s) => {
        const prev = s.past[s.past.length - 1];
        if (!prev || s.live) return {};
        lastTag = '';
        return {
          project: { ...prev.project, updatedAt: Date.now() },
          selection: existing(prev.project, prev.selection),
          past: s.past.slice(0, -1),
          future: [{ project: s.project, selection: s.selection }, ...s.future],
          dirty: true,
        };
      }),
    redo: () =>
      set((s) => {
        const next = s.future[0];
        if (!next || s.live) return {};
        lastTag = '';
        return {
          project: { ...next.project, updatedAt: Date.now() },
          selection: existing(next.project, next.selection),
          past: [...s.past, { project: s.project, selection: s.selection }],
          future: s.future.slice(1),
          dirty: true,
        };
      }),
    markSaved: () => set({ dirty: false }),

    select: (ids, add = false) =>
      set((s) => {
        if (!add) return { selection: existing(s.project, ids) };
        const next = new Set(s.selection);
        for (const i of ids) {
          if (next.has(i)) next.delete(i);
          else next.add(i);
        }
        return { selection: [...next] };
      }),

    setParam: (ids, key, value) => get().change((p) => ({ components: setDimension(p.components, ids, key, value) }), { tag: `param:${key}:${ids.join()}` }),

    patchComponents: (ids, patch, tag) => {
      const chosen = new Set(ids);
      get().change((p) => ({ components: p.components.map((c) => (chosen.has(c.id) ? patch(c) : c)) }), { tag });
    },

    remove: (ids) => {
      const gone = new Set(ids);
      get().change((p) => ({ components: p.components.filter((c) => !gone.has(c.id)) }), { select: [] });
    },

    setJoint: (keys, joint) =>
      get().change((p) => {
        const joints = { ...p.joints };
        for (const k of keys) {
          if (joint) joints[k] = joint;
          else delete joints[k];
        }
        return { joints };
      }),
  };
});

export const selectedComponents = (s: ProjectState): Component[] => s.project.components.filter((c) => s.selection.includes(c.id));
