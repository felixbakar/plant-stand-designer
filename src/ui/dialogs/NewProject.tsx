import { useState, type JSX } from 'react';
import { TEMPLATES } from '../../model/templates';
import { useProject } from '../../state/project';
import { newProject, saveAs } from '../actions';
import { Dialog } from '../controls/Dialog';
import { TemplatePreview } from '../TemplatePreview';

export function NewProject(): JSX.Element {
  const [name, setName] = useState('Mitt växtställ');
  const [template, setTemplate] = useState('three');
  const create = (): void => void newProject(template, name);
  return (
    <Dialog title="Nytt projekt" footer={<button type="button" className="button primary" onClick={create}>Skapa projekt</button>}>
      <form onSubmit={(e) => { e.preventDefault(); create(); }}>
        <div className="field text-field">
          <label htmlFor="new-name">Namn</label>
          <input id="new-name" type="text" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
        </div>
      </form>
      <div className="templates" role="radiogroup" aria-label="Utgångspunkt">
        {TEMPLATES.map((t) => (
          <button key={t.id} type="button" role="radio" aria-checked={template === t.id} className="template" onClick={() => setTemplate(t.id)}>
            <TemplatePreview template={t} />
            <strong>{t.label}</strong>
            <span>{t.description}</span>
          </button>
        ))}
      </div>
    </Dialog>
  );
}

export function SaveAs(): JSX.Element {
  const [name, setName] = useState(`${useProject.getState().project.name} kopia`);
  const go = (): void => void saveAs(name);
  return (
    <Dialog title="Spara som" footer={<button type="button" className="button primary" onClick={go}>Spara kopian</button>}>
      <form onSubmit={(e) => { e.preventDefault(); go(); }}>
        <div className="field text-field">
          <label htmlFor="save-as">Namn på kopian</label>
          <input id="save-as" type="text" value={name} maxLength={80} autoFocus onChange={(e) => setName(e.target.value)} />
        </div>
      </form>
      <p className="hint">Du fortsätter i kopian. Originalet ligger kvar som det var senast.</p>
    </Dialog>
  );
}
