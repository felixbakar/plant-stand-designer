import { useCallback, useEffect, useRef, useState, type JSX } from 'react';
import { useProject } from '../../state/project';
import { useUi } from '../../state/ui';
import { listProjects, listVersions, type ProjectSummary, type VersionRecord } from '../../storage/projects';
import { duplicateStored, exportProjectFile, flush, importProjectFile, openStored, removeStored, renameStored, restoreVersion } from '../actions';
import { Dialog } from '../controls/Dialog';
import { Section } from '../controls/fields';
import { Icon } from '../controls/Icon';

const when = (t: number): string => new Date(t).toLocaleString('sv-SE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function Entry({ p, current, reload }: { p: ProjectSummary; current: boolean; reload: () => Promise<void> }): JSX.Element {
  const [mode, setMode] = useState<'view' | 'rename' | 'delete'>('view');
  const [name, setName] = useState(p.name);
  const act = (f: () => Promise<void>) => () => void f().then(reload);
  return (
    <li className={current ? 'project on' : 'project'}>
      <button type="button" className="project-open" onClick={() => void openStored(p.id)}>
        <span className="thumb">{p.thumbnail ? <img src={p.thumbnail} alt="" /> : <Icon name="layers" size={28} />}</span>
        <span className="project-text">
          <strong>{p.name}</strong>
          <span>{current ? 'Öppet nu. ' : ''}Ändrat {when(p.updatedAt)}, {p.parts} delar</span>
        </span>
      </button>
      {mode === 'view' && (
        <div className="row">
          <button type="button" className="link" onClick={() => setMode('rename')}>Byt namn</button>
          <button type="button" className="link" onClick={act(() => duplicateStored(p.id))}>Duplicera</button>
          <button type="button" className="link danger" onClick={() => setMode('delete')}>Ta bort</button>
        </div>
      )}
      {mode === 'rename' && (
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            setMode('view');
            void renameStored(p.id, name).then(flush).then(reload);
          }}
        >
          <input type="text" value={name} maxLength={80} aria-label="Nytt namn" autoFocus onChange={(e) => setName(e.target.value)} />
          <button type="submit" className="button">Byt namn</button>
          <button type="button" className="button quiet" onClick={() => setMode('view')}>Avbryt</button>
        </form>
      )}
      {mode === 'delete' && (
        <div className="row confirm">
          <span>Ta bort {p.name} och alla dess versioner?</span>
          <button type="button" className="button danger" onClick={act(() => removeStored(p.id))}>Ta bort</button>
          <button type="button" className="button quiet" onClick={() => setMode('view')}>Avbryt</button>
        </div>
      )}
    </li>
  );
}

export function Projects(): JSX.Element {
  const currentId = useProject((s) => s.project.id);
  const [list, setList] = useState<ProjectSummary[] | null>(null);
  const [versions, setVersions] = useState<VersionRecord[]>([]);
  const [problem, setProblem] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const reload = useCallback(async () => {
    try {
      setList(await listProjects());
      setVersions(await listVersions(useProject.getState().project.id));
    } catch {
      setProblem(true);
    }
  }, []);
  useEffect(() => void flush().then(reload), [reload, currentId]);
  const { set } = useUi.getState();
  return (
    <Dialog title="Projekt">
      <div className="row stretch">
        <button type="button" className="button primary" onClick={() => set({ dialog: 'new' })}>Nytt projekt</button>
        <button type="button" className="button" onClick={() => set({ dialog: 'save-as' })}>Spara som</button>
        <button type="button" className="button" onClick={() => file.current?.click()}>Importera fil</button>
        <button type="button" className="button" onClick={exportProjectFile}>Exportera fil</button>
        <input
          ref={file}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void importProjectFile(f);
          }}
        />
      </div>
      {problem && <p className="empty">Webbläsaren släpper inte till någon lagring. Det händer i privat läge. Exportera filen i stället.</p>}
      <ul className="projects">{list?.map((p) => <Entry key={p.id} p={p} current={p.id === currentId} reload={reload} />)}</ul>
      {versions.length > 0 && (
        <Section title="Sparade versioner av det öppna projektet">
          <ul className="versions">
            {versions.map((v) => (
              <li key={v.key}>
                <span>{when(v.savedAt)}, {v.project.components.length} delar</span>
                <button type="button" className="link" onClick={() => restoreVersion(v.project)}>Återställ</button>
              </li>
            ))}
          </ul>
        </Section>
      )}
      <p className="hint">Projekten ligger bara i den här webbläsaren. Rensar du webbdata försvinner de, så exportera en fil av det du är rädd om.</p>
    </Dialog>
  );
}
