import type { JSX } from 'react';
import type { Component, ComponentType } from '../../core/types';
import { useProject } from '../../state/project';
import { useUi } from '../../state/ui';
import { toggleHidden } from '../actions';
import { Icon } from '../controls/Icon';

const GROUPS: { label: string; types: ComponentType[] }[] = [
  { label: 'Plattformar', types: ['platform'] },
  { label: 'Vertikala reglar', types: ['post', 'spacer', 'foot'] },
  { label: 'Horisontella reglar', types: ['beam'] },
  { label: 'Kopplingar och fästen', types: ['coupling', 'bracket', 'brace'] },
  { label: 'Växtkrokar', types: ['hook'] },
  { label: 'Belysning och kablar', types: ['ledMount', 'cableClip'] },
];

function Row({ c, selected }: { c: Component; selected: boolean }): JSX.Element {
  const { select, patchComponents } = useProject.getState();
  return (
    <li className={`part-row${selected ? ' on' : ''}${c.hidden ? ' off' : ''}`}>
      <button type="button" className="part-name" aria-pressed={selected} onClick={(e) => select([c.id], e.shiftKey || e.ctrlKey || e.metaKey || useUi.getState().multi)}>
        {c.name}
      </button>
      <button type="button" className="tool small" aria-label={c.locked ? `Lås upp ${c.name}` : `Lås ${c.name}`} aria-pressed={!!c.locked} onClick={() => patchComponents([c.id], (x) => ({ ...x, locked: !x.locked }))}>
        <Icon name={c.locked ? 'lock' : 'unlock'} size={16} />
      </button>
      <button type="button" className="tool small" aria-label={c.hidden ? `Visa ${c.name}` : `Dölj ${c.name}`} aria-pressed={!c.hidden} onClick={() => toggleHidden([c.id], !c.hidden)}>
        <Icon name={c.hidden ? 'eyeOff' : 'eye'} size={16} />
      </button>
    </li>
  );
}

/** All components with visibility and lock switches. */
export function PartList(): JSX.Element {
  const components = useProject((s) => s.project.components);
  const selection = useProject((s) => s.selection);
  if (components.length === 0) return <p className="empty">Projektet är tomt. Börja med en plattform.</p>;
  return (
    <div className="scroll">
      {GROUPS.map((g) => {
        const list = components.filter((c) => g.types.includes(c.type));
        if (list.length === 0) return null;
        const hidden = list.every((c) => c.hidden);
        return (
          <section key={g.label} className="part-group">
            <header>
              <h3>{g.label}</h3>
              <button type="button" className="link" onClick={() => useProject.getState().select(list.map((c) => c.id))}>Markera alla</button>
              <button type="button" className="tool small" aria-label={hidden ? `Visa ${g.label.toLowerCase()}` : `Dölj ${g.label.toLowerCase()}`} aria-pressed={!hidden} onClick={() => toggleHidden(list.map((c) => c.id), !hidden)}>
                <Icon name={hidden ? 'eyeOff' : 'eye'} size={16} />
              </button>
            </header>
            <ul>{list.map((c) => <Row key={c.id} c={c} selected={selection.includes(c.id)} />)}</ul>
          </section>
        );
      })}
    </div>
  );
}
