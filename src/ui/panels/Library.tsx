import { useMemo, useState, type JSX } from 'react';
import { CATALOG, CATEGORIES } from '../../library/catalog';
import type { CatalogItem } from '../../library/types';
import { addBearer } from '../../model/bearer';
import { addConsoles } from '../../model/consoles';
import { addBrackets, addCentrePost, addCornerPosts, addLevel, addSideBeams } from '../../model/operations';
import { useDerived } from '../../state/derived';
import { useProject } from '../../state/project';
import { useUi } from '../../state/ui';
import { addFromLibrary, runGenerator } from '../actions';
import { Icon } from '../controls/Icon';
import { Segmented } from '../controls/fields';
import { PartIcon } from '../PartIcon';
import { PartList } from './PartList';

/** Commands that place several parts at once. */
function QuickBuild(): JSX.Element {
  const selection = useProject((s) => s.selection);
  const components = useProject((s) => s.project.components);
  const plates = components.filter((c) => c.type === 'platform').sort((a, b) => b.position[2] - a.position[2]);
  const target = (plates.find((p) => selection.includes(p.id)) ?? plates[0])?.id ?? '';
  const name = plates.find((p) => p.id === target)?.name;
  const run = (f: Parameters<typeof runGenerator>[0]) => () => {
    runGenerator(f);
    useUi.getState().set({ sheet: null });
  };
  return (
    <div className="quick">
      <button type="button" onClick={run((c) => addLevel(c))}>Ny våning överst</button>
      <button type="button" onClick={run((c) => addSideBeams(c, 'both'))}>Reglar mellan alla stolpar</button>
      <button type="button" disabled={!target} onClick={run((c) => addCornerPosts(c, target))}>Hörnstolpar{name ? ` under ${name}` : ''}</button>
      <button type="button" disabled={!target} onClick={run((c) => addCentrePost(c, target))}>Mittstolpe{name ? ` under ${name}` : ''}</button>
      <button type="button" disabled={!target} onClick={run((c) => addBearer(c, target))}>Bärregel i spår{name ? ` under ${name}` : ''}</button>
      <button type="button" disabled={!target} onClick={run((c) => addConsoles(c, target))}>Bär upp utan nya stolpar{name ? `: ${name}` : ''}</button>
      <button type="button" disabled={!target} onClick={run((c) => addBrackets(c, useDerived.getState().assembly, target))}>Vinkelfästen{name ? ` under ${name}` : ''}</button>
    </div>
  );
}

function Tile({ item }: { item: CatalogItem }): JSX.Element {
  return (
    <button
      type="button"
      className="tile"
      onClick={() => {
        addFromLibrary(item);
        useUi.getState().set({ sheet: null });
      }}
    >
      <PartIcon id={item.id} />
      <span className="tile-label">{item.label}</span>
      <span className="tile-note">{item.description}</span>
    </button>
  );
}

export function Library(): JSX.Element {
  const [tab, setTab] = useState<'add' | 'parts'>('add');
  const [query, setQuery] = useState('');
  const count = useProject((s) => s.project.components.length);
  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    return CATEGORIES.map((c) => ({
      ...c,
      items: CATALOG.filter((i) => i.category === c.id && (!q || `${i.label} ${i.description} ${c.label}`.toLowerCase().includes(q))),
    })).filter((g) => g.items.length > 0);
  }, [query]);
  return (
    <div className="panel-inner library">
      <div className="panel-tabs">
        <Segmented label="Visa" value={tab} onChange={setTab} options={[{ value: 'add', label: 'Lägg till' }, { value: 'parts', label: `Delar (${count})` }]} />
      </div>
      {tab === 'parts' ? (
        <PartList />
      ) : (
        <div className="scroll">
          <div className="search">
            <input type="search" placeholder="Sök del" aria-label="Sök i biblioteket" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          {!query && (
            <details className="group" open>
              <summary>Bygg snabbt<Icon name="chevron" size={12} /></summary>
              <QuickBuild />
            </details>
          )}
          {groups.map((g) => (
            <details key={g.id} className="group" open>
              <summary>{g.label}<Icon name="chevron" size={12} /></summary>
              <div className="tiles">{g.items.map((i) => <Tile key={i.id} item={i} />)}</div>
            </details>
          ))}
          {groups.length === 0 && <p className="empty">Ingen del matchar ”{query}”.</p>}
        </div>
      )}
    </div>
  );
}
