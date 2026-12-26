import type { JSX } from 'react';
import { useProject } from '../state/project';
import { useUi } from '../state/ui';
import { save } from './actions';
import { Icon } from './controls/Icon';

export function Toolbar(): JSX.Element {
  const name = useProject((s) => s.project.name);
  const dirty = useProject((s) => s.dirty);
  const canUndo = useProject((s) => s.past.length > 0);
  const canRedo = useProject((s) => s.future.length > 0);
  const { set } = useUi.getState();
  const { undo, redo } = useProject.getState();
  return (
    <header className="toolbar">
      <button type="button" className="project-button" onClick={() => set({ dialog: 'projects' })}>
        <Icon name="folder" />
        <span>{name}</span>
        <Icon name="chevron" size={12} />
      </button>
      <button type="button" className="tool with-text desktop" onClick={() => set({ dialog: 'new' })}><Icon name="new" />Nytt projekt</button>
      <span className="spacer" />
      <button type="button" className="tool" aria-label="Ångra" title="Ångra" disabled={!canUndo} onClick={undo}><Icon name="undo" /></button>
      <button type="button" className="tool" aria-label="Gör om" title="Gör om" disabled={!canRedo} onClick={redo}><Icon name="redo" /></button>
      <span className="spacer desktop" />
      <button type="button" className="tool desktop" aria-label="Hjälp" title="Hjälp" onClick={() => set({ dialog: 'help' })}><Icon name="help" /></button>
      <button type="button" className="tool" aria-label="Inställningar" title="Inställningar" onClick={() => set({ dialog: 'settings' })}><Icon name="gear" /></button>
      <button type="button" className={dirty ? 'tool with-text save dirty' : 'tool with-text save'} aria-label="Spara" title="Spara en version med måttspecifikation" onClick={() => void save()}>
        <Icon name="save" /><span className="desktop">Spara</span>
      </button>
      <button type="button" className="button primary export-button" aria-label="Exportera" onClick={() => set({ dialog: 'export' })}>
        <Icon name="export" /><span className="desktop">Exportera</span>
      </button>
    </header>
  );
}
