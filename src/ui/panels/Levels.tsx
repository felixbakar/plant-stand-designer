import type { JSX } from 'react';
import { mm } from '../../export/format';
import { addCornerPosts, addLevel, levelsOf, setLevelGap } from '../../model/operations';
import { useProject } from '../../state/project';
import { runGenerator } from '../actions';
import { NumberField } from '../controls/fields';

/** The stand as a stack of levels. Changing a height moves everything above. */
export function Levels(): JSX.Element {
  const components = useProject((s) => s.project.components);
  const selection = useProject((s) => s.selection);
  const { change, select, setParam } = useProject.getState();
  const levels = levelsOf(components);
  return (
    <div className="panel-inner">
      <div className="scroll">
        <p className="lead">Ändra höjden mellan två plan så följer stolparna och allt ovanför med.</p>
        <button type="button" className="button wide" onClick={() => runGenerator((c) => addLevel(c))}>Ny våning överst</button>
        <ol className="levels">
          {levels.map((l, i) => ({ l, i })).reverse().map(({ l, i }) => (
            <li key={i}>
              {l.gap !== null && (
                <div className="gap">
                  <NumberField label="Fri höjd" value={l.gap} unit="mm" min={20} max={1500} step={5} onChange={(v) => change((p) => ({ components: setLevelGap(p.components, i, v) }), { tag: `gap:${i}` })} />
                </div>
              )}
              {l.plates.map((p) => (
                <div key={p.id} className={selection.includes(p.id) ? 'level on' : 'level'}>
                  <button type="button" className="level-name" aria-pressed={selection.includes(p.id)} onClick={() => select([p.id])}>
                    <strong>{p.name}</strong>
                    <span>{p.params.width} × {p.params.depth} mm, {mm(l.z)} över golvet</span>
                  </button>
                  <NumberField label="Växter" value={p.params.load} unit="kg" min={0} max={60} step={0.5} onChange={(v) => setParam([p.id], 'load', v)} />
                  {i > 0 && <button type="button" className="link" onClick={() => runGenerator((c) => addCornerPosts(c, p.id))}>Lägg till hörnstolpar</button>}
                </div>
              ))}
            </li>
          ))}
        </ol>
        {levels.length === 0 && <p className="empty">Det finns inga plattformar än.</p>}
      </div>
    </div>
  );
}
