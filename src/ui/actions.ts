import { createId } from '../core/ids';
import type { Build, Component, Project } from '../core/types';
import { assembledStl, partsZip, printStl } from '../export/bundle';
import { copyText, download } from '../export/download';
import { fileName, type PrintGroup } from '../export/inventory';
import { writeStl } from '../export/stl';
import { specificationCsv, specificationJson, specificationText } from '../export/tables';
import type { CatalogItem } from '../library/types';
import { ProjectFormatError, readProject } from '../model/migrate';
import { applyFix, duplicate, type Generated } from '../model/operations';
import { fitBetween, placeNew } from '../model/placement';
import { projectFromTemplate } from '../model/templates';
import { production, useDerived, whenReady, type Production } from '../state/derived';
import { switchBuild } from '../model/variants';
import { currentGuide, partNumbers } from '../state/guide';
import { useProject } from '../state/project';
import { useUi } from '../state/ui';
import * as store from '../storage/projects';
import type { Issue } from '../structure/types';
import type { Viewport } from '../viewer/viewport';

let viewport: Viewport | null = null;
export const setViewport = (v: Viewport | null): void => void (viewport = v);
export const getViewport = (): Viewport | null => viewport;

const ui = (): ReturnType<typeof useUi.getState> => useUi.getState();
const doc = (): ReturnType<typeof useProject.getState> => useProject.getState();

/* ------------------------------------------------------------------ */
/* Editing                                                             */
/* ------------------------------------------------------------------ */

/** Applies a generator's result, or explains why nothing happened. */
export function runGenerator(f: (components: Component[]) => Generated, done?: string): void {
  const g = f(doc().project.components);
  if (g.added.length === 0) {
    ui().toast(g.reason ?? 'Det fanns inget att lägga till.', 'info');
    return;
  }
  doc().change({ components: g.components }, { select: g.added });
  if (done) ui().toast(done);
  else if (g.note) ui().toast(g.note, 'ok', { label: 'Ångra', run: () => doc().undo() });
}

export function addFromLibrary(item: CatalogItem): void {
  const before = doc().project.components;
  runGenerator((list) => placeNew(item, list, doc().selection));
  const after = doc().project.components;
  // The drip tray takes the place of the plate on the floor.
  if (item.params && 'lip' in item.params && after !== before && after.length <= before.length) {
    ui().toast(before.length - after.length > 0 ? 'Bottenplattorna är utbytta mot en, stolparna sitter kvar' : 'Bottenplattan är utbytt, stolparna sitter kvar', 'ok', { label: 'Ångra', run: () => doc().undo() });
  }
}

/** Shows the stand in plastic or in wood. Each version is kept as it was left. */
export function chooseBuild(build: Build): void {
  const { project } = doc();
  if (project.build === build) return;
  const first = !project.other;
  doc().change(switchBuild(project), { select: [] });
  if (build === 'wood' && first) ui().toast('Så här blir den i trä. Plastversionen ligger kvar.', 'ok', { label: 'Ångra', run: () => doc().undo() });
}

/** Throws away the version that is not on screen; it is made again when it is needed. */
export function remakeOther(): void {
  doc().change({ other: undefined });
  ui().toast('Den andra versionen görs om från den här.', 'ok', { label: 'Ångra', run: () => doc().undo() });
}

export function duplicateSelection(): void {
  const { project, selection } = doc();
  if (selection.length === 0) return;
  const d = duplicate(project.components, selection, [40, -40, 0]);
  doc().change({ components: d.components }, { select: d.added });
}

export function removeSelection(): void {
  const { selection, remove } = doc();
  if (selection.length === 0) return;
  remove(selection);
  ui().toast(selection.length === 1 ? 'Delen togs bort' : `${selection.length} delar togs bort`, 'info', { label: 'Ångra', run: () => doc().undo() });
}

export function fitSelection(): void {
  const { project, selection } = doc();
  const fitted = new Map(selection.map((id) => [id, fitBetween(project.components, id)]));
  if (![...fitted.values()].some(Boolean)) {
    ui().toast('Det finns inget att passa in mot på båda sidor.', 'info');
    return;
  }
  doc().change({ components: project.components.map((c) => fitted.get(c.id) ?? c) });
}

export function fixIssue(issue: Issue): void {
  if (!issue.fix) return;
  const r = applyFix(doc().project, issue.fix.action);
  if (r.reason) ui().toast(r.reason, 'info');
  doc().change(r.project, { select: r.select });
  if (issue.fix.action.type === 'select') ui().goTo('fit');
}

export function toggleHidden(ids: string[], hidden: boolean): void {
  doc().patchComponents(ids, (c) => ({ ...c, hidden }));
}

/** Opens the building guide once all parts are ready. */
export async function openGuide(): Promise<void> {
  if (doc().project.components.length === 0) return;
  ui().set({ dialog: null, sheet: null });
  await whenReady();
  ui().set({ guide: 0, explode: 0, measuring: false });
}

/* ------------------------------------------------------------------ */
/* Projects                                                            */
/* ------------------------------------------------------------------ */

const storageProblem = (e: unknown): void => {
  console.error('Storage failed:', e);
  ui().toast('Webbläsaren släpper inte till någon lagring. Exportera projektfilen så att inget försvinner.', 'error');
};

let timer = 0;

/** Stores the working copy now. Used by the timer and when the page is hidden. */
export async function flush(): Promise<void> {
  clearTimeout(timer);
  timer = 0;
  try {
    await store.storeWorkingCopy(doc().project);
  } catch (e) {
    storageProblem(e);
  }
}

/** Keeps the open project stored while the user works. */
export function startAutosave(): () => void {
  let last = doc().project;
  const stop = useProject.subscribe((s) => {
    if (s.project === last || s.live) return;
    last = s.project;
    clearTimeout(timer);
    timer = window.setTimeout(() => void flush(), 500);
  });
  const hide = (): void => {
    if (timer !== 0) void flush();
  };
  document.addEventListener('visibilitychange', hide);
  window.addEventListener('pagehide', hide);
  return () => {
    stop();
    document.removeEventListener('visibilitychange', hide);
    window.removeEventListener('pagehide', hide);
  };
}

/** Stores the work and loads the newest version of the app. */
export async function updateNow(): Promise<void> {
  if (doc().live) doc().commit();
  await flush();
  window.location.reload();
}

/** Explicit save: stores a version together with a fresh specification. */
export async function save(): Promise<void> {
  await whenReady();
  const { project, markSaved } = doc();
  const { specification } = production();
  try {
    await store.saveProject(project, specification, viewport?.picture(320, 240));
    markSaved();
    ui().toast('Sparat med ny måttspecifikation', 'ok', { label: 'Visa måtten', run: () => ui().set({ dialog: 'specification' }) });
  } catch (e) {
    storageProblem(e);
  }
}

function open(project: Project, dirty = false): void {
  doc().open(project, dirty);
  ui().set({ dialog: null, explode: 0, measuring: false, guide: null });
}

export async function openStored(id: string): Promise<void> {
  if (id === doc().project.id) {
    ui().set({ dialog: null });
    return;
  }
  await flush();
  try {
    const p = await store.loadProject(id);
    if (p) open(p);
    else ui().toast('Projektet finns inte kvar.', 'error');
    await flush();
  } catch (e) {
    ui().toast(e instanceof ProjectFormatError ? e.message : 'Projektet gick inte att öppna.', 'error');
  }
}

export async function newProject(template: string, name: string): Promise<void> {
  await flush();
  open(projectFromTemplate(template, name.trim() || 'Mitt växtställ'));
  await flush();
}

const copyOf = (p: Project, name: string): Project => {
  const now = Date.now();
  return { ...p, id: createId('p-'), name, createdAt: now, updatedAt: now };
};

/** Save as: continues in a copy and leaves the original as it was. */
export async function saveAs(name: string): Promise<void> {
  await flush();
  const { past, future, selection } = doc();
  doc().open(copyOf(doc().project, name.trim() || `${doc().project.name} kopia`));
  useProject.setState({ past, future, selection });
  ui().set({ dialog: null });
  await save();
}

export async function duplicateStored(id: string): Promise<void> {
  await flush();
  const p = await store.loadProject(id);
  if (p) await store.storeWorkingCopy(copyOf(p, `${p.name} kopia`));
  // Creating a copy must not change which project opens next time.
  await flush();
}

export async function renameStored(id: string, name: string): Promise<void> {
  const clean = name.trim();
  if (!clean) return;
  if (id === doc().project.id) doc().change({ name: clean });
  else await store.renameStored(id, clean);
}

export async function removeStored(id: string): Promise<void> {
  await store.deleteProject(id);
  if (id === doc().project.id) {
    const next = await store.lastProject();
    open(next ?? projectFromTemplate('three', 'Mitt växtställ'));
    ui().set({ dialog: 'projects' });
    await flush();
  }
}

export function restoreVersion(project: Project): void {
  doc().change({ ...project, id: doc().project.id, name: doc().project.name }, { select: [] });
  ui().set({ dialog: null });
  ui().toast('Versionen är återställd', 'ok', { label: 'Ångra', run: () => doc().undo() });
}

export function exportProjectFile(): void {
  const { project } = doc();
  download(`${fileName(project.name)}.plantstand.json`, JSON.stringify(project, null, 2), 'application/json');
}

export async function importProjectFile(file: File): Promise<void> {
  try {
    if (file.size > 20_000_000) throw new ProjectFormatError('Filen är för stor för att vara ett projekt.');
    const project = readProject(JSON.parse(await file.text()) as unknown);
    await flush();
    // Always a new entry, so that an import can not overwrite existing work.
    open({ ...project, id: createId('p-'), updatedAt: Date.now() });
    await flush();
    ui().toast(`${project.name} är importerat`);
  } catch (e) {
    ui().toast(e instanceof ProjectFormatError ? e.message : 'Filen gick inte att läsa som ett projekt.', 'error');
  }
}

/* ------------------------------------------------------------------ */
/* Exports                                                             */
/* ------------------------------------------------------------------ */

export type ExportKind = 'cuts' | 'zip' | 'assembly' | 'json' | 'csv' | 'pdf' | 'project' | 'copy' | 'png';

async function ready(): Promise<Production | null> {
  await whenReady();
  const { failed } = useDerived.getState();
  if (failed.length > 0) {
    const names = doc().project.components.filter((c) => failed.includes(c.id)).map((c) => c.name);
    ui().toast(`${names.join(', ') || 'En del'} gick inte att räkna ut. Ändra måtten lite och försök igen.`, 'error');
    return null;
  }
  const p = production();
  if (p.items.length === 0) {
    ui().toast('Det finns inga delar att exportera.', 'info');
    return null;
  }
  return p;
}

const dataUrlBytes = (url: string): Uint8Array => Uint8Array.from(atob(url.split(',')[1]), (c) => c.charCodeAt(0));

export async function runExport(kind: ExportKind): Promise<void> {
  if (kind === 'project') return exportProjectFile();
  const p = await ready();
  if (!p) return;
  const { project } = doc();
  const base = fileName(project.name);
  switch (kind) {
    case 'zip':
      download(`${base}-stl.zip`, partsZip(p.groups, p.items, p.specification, project), 'application/zip');
      break;
    case 'assembly':
      download(`${base}.stl`, assembledStl(p.items, project.name), 'model/stl');
      break;
    case 'json':
      download(`${base}-matt.json`, specificationJson(p.specification), 'application/json');
      break;
    case 'csv':
      download(`${base}-matt.csv`, specificationCsv(p.specification), 'text/csv');
      break;
    case 'cuts':
    case 'pdf': {
      const { specificationPdf } = await import('../export/pdf');
      const image = viewport ? dataUrlBytes(viewport.picture(900, 900)) : undefined;
      const steps = currentGuide().map((s, i) => ({ step: s, image: viewport ? dataUrlBytes(viewport.picture(720, 720, i)) : undefined }));
      download(`${base}-matt.pdf`, await specificationPdf(p.specification, project.components, image, { steps, numbers: partNumbers() }), 'application/pdf');
      break;
    }
    case 'copy': {
      const ok = await copyText(specificationText(p.specification));
      ui().toast(ok ? 'Alla mått är kopierade' : 'Webbläsaren tillät inte kopiering.', ok ? 'ok' : 'error');
      return;
    }
    case 'png':
      if (viewport) download(`${base}.png`, dataUrlBytes(viewport.picture(1600, 1200)), 'image/png');
      break;
  }
}

/** One part, flat on the bed or where it sits in the stand. */
export function exportPart(g: PrintGroup, placed: boolean): void {
  const bytes = placed ? writeStl(g.items.map((i) => ({ mesh: i.part.mesh, matrix: i.pose })), g.file) : printStl(g, doc().project);
  download(`nr${String(g.number).padStart(2, '0')}-${g.file}${placed ? '-monterad' : ''}.stl`, bytes, 'model/stl');
}
