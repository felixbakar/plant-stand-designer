import { useEffect, useState, type JSX } from 'react';
import { specificationTables, type Table } from '../../export/tables';
import { production, useDerived, whenReady } from '../../state/derived';
import { useProject } from '../../state/project';
import { runExport } from '../actions';
import { Dialog } from '../controls/Dialog';

/** The generated construction specification as readable tables. */
export function SpecificationDialog(): JSX.Element {
  const [tables, setTables] = useState<Table[] | null>(null);
  const parts = useDerived((s) => s.parts);
  const assumptions = useDerived((s) => s.analysis.assumptions);
  const name = useProject((s) => s.project.name);
  useEffect(() => {
    let live = true;
    void whenReady().then(() => live && setTables(specificationTables(production().specification)));
    return () => {
      live = false;
    };
  }, [parts]);
  return (
    <Dialog
      title={`Mått för ${name}`}
      wide
      footer={
        <>
          <button type="button" className="button primary" onClick={() => void runExport('copy')}>Kopiera alla mått</button>
          <button type="button" className="button" onClick={() => void runExport('pdf')}>PDF</button>
          <button type="button" className="button" onClick={() => void runExport('csv')}>CSV</button>
          <button type="button" className="button" onClick={() => void runExport('json')}>JSON</button>
        </>
      }
    >
      {!tables && <p className="hint">Räknar ut måtten…</p>}
      {tables?.map((t) => (
        <section key={t.title} className="spec">
          <h3>{t.title}</h3>
          <div className="table-scroll">
            <table>
              {t.columns.length > 2 && <thead><tr>{t.columns.map((c, i) => <th key={c} className={t.numeric?.includes(i) ? 'num' : ''}>{c}</th>)}</tr></thead>}
              <tbody>{t.rows.map((r, i) => <tr key={i}>{r.map((c, k) => <td key={k} className={t.numeric?.includes(k) ? 'num' : ''}>{c}</td>)}</tr>)}</tbody>
            </table>
          </div>
        </section>
      ))}
      <ul className="assumptions">{assumptions.map((a) => <li key={a}>{a}</li>)}</ul>
    </Dialog>
  );
}
