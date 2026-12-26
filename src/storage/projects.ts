import type { Project } from '../core/types';
import type { Specification } from '../export/specification';
import { readProject } from '../model/migrate';
import { transact } from './db';

export interface ProjectRecord {
  id: string;
  name: string;
  updatedAt: number;
  project: Project;
  /** Small PNG data URL for the project list. */
  thumbnail?: string;
  /** Written every time the user saves. */
  specification?: Specification;
  savedAt?: number;
}

export interface VersionRecord {
  key?: number;
  projectId: string;
  savedAt: number;
  project: Project;
}

export type ProjectSummary = Pick<ProjectRecord, 'id' | 'name' | 'updatedAt' | 'thumbnail'> & { parts: number };

const MAX_VERSIONS = 20;

/** Continuous background save of the working copy. Keeps thumbnail and specification. */
export async function storeWorkingCopy(project: Project, extra: Partial<ProjectRecord> = {}): Promise<void> {
  await transact(['projects', 'meta'], 'readwrite', (tx) => {
    const store = tx.objectStore('projects');
    const get = store.get(project.id) as IDBRequest<ProjectRecord | undefined>;
    get.onsuccess = () => {
      store.put({ ...get.result, ...extra, id: project.id, name: project.name, updatedAt: project.updatedAt, project } satisfies ProjectRecord);
    };
    tx.objectStore('meta').put(project.id, 'last');
  });
}

/** Explicit save: also keeps a restorable version. */
export async function saveProject(project: Project, specification: Specification, thumbnail?: string): Promise<void> {
  const savedAt = Date.now();
  await storeWorkingCopy(project, { specification, savedAt, ...(thumbnail ? { thumbnail } : {}) });
  await transact(['versions'], 'readwrite', (tx) => {
    const store = tx.objectStore('versions');
    store.add({ projectId: project.id, savedAt, project } satisfies VersionRecord);
    const keys = store.index('project').getAllKeys(project.id);
    keys.onsuccess = () => {
      for (const k of keys.result.slice(0, Math.max(0, keys.result.length - MAX_VERSIONS))) store.delete(k);
    };
  });
}

export async function loadProject(id: string): Promise<Project | null> {
  const record = await transact(['projects'], 'readonly', (tx) => tx.objectStore('projects').get(id) as IDBRequest<ProjectRecord | undefined>);
  return record ? readProject(record.project) : null;
}

export async function lastProject(): Promise<Project | null> {
  const id = await transact(['meta'], 'readonly', (tx) => tx.objectStore('meta').get('last') as IDBRequest<string | undefined>);
  if (id) {
    const p = await loadProject(id);
    if (p) return p;
  }
  const [newest] = await listProjects();
  return newest ? loadProject(newest.id) : null;
}

export async function listProjects(): Promise<ProjectSummary[]> {
  const all = await transact(['projects'], 'readonly', (tx) => tx.objectStore('projects').getAll() as IDBRequest<ProjectRecord[]>);
  return (all ?? [])
    .map((r) => ({ id: r.id, name: r.name, updatedAt: r.updatedAt, thumbnail: r.thumbnail, parts: r.project.components?.length ?? 0 }))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function renameStored(id: string, name: string): Promise<void> {
  await transact(['projects'], 'readwrite', (tx) => {
    const store = tx.objectStore('projects');
    const get = store.get(id) as IDBRequest<ProjectRecord | undefined>;
    get.onsuccess = () => {
      if (get.result) store.put({ ...get.result, name, project: { ...get.result.project, name } });
    };
  });
}

export async function deleteProject(id: string): Promise<void> {
  await transact(['projects', 'versions'], 'readwrite', (tx) => {
    tx.objectStore('projects').delete(id);
    const versions = tx.objectStore('versions');
    const keys = versions.index('project').getAllKeys(id);
    keys.onsuccess = () => keys.result.forEach((k) => versions.delete(k));
  });
}

export async function listVersions(projectId: string): Promise<VersionRecord[]> {
  const all = await transact(['versions'], 'readonly', (tx) => tx.objectStore('versions').index('project').getAll(projectId) as IDBRequest<VersionRecord[]>);
  return (all ?? []).sort((a, b) => b.savedAt - a.savedAt);
}
