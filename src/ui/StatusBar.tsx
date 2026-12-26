import { useMemo, type JSX } from 'react';
import { mergePrices } from '../export/cost';
import { grams, kilos, kronor, num } from '../export/format';
import { overallSize } from '../export/specification';
import { countCurrent } from '../state/compare';
import { useDerived } from '../state/derived';
import { useProject } from '../state/project';
import { useUi } from '../state/ui';
import { Icon } from './controls/Icon';

/** What the stand costs, and the way to the choice between plastic and wood. */
function Price(): JSX.Element | null {
  const parts = useDerived((s) => s.parts);
  const own = useUi((s) => s.prices);
  const project = useProject((s) => s.project);
  const price = useMemo(() => (project.components.length > 0 ? countCurrent().cost(mergePrices(own)).buy : 0), [parts, own, project.printer, project.material]);
  if (project.components.length === 0) return null;
  return (
    <button type="button" className="status-price" onClick={() => useUi.getState().set({ dialog: 'prices' })}>
      {project.build === 'wood' ? 'Trä' : 'Plast'} <b>{kronor(price)}</b>
    </button>
  );
}

/** Always visible key figures. Also the shortcut to the structural check. */
export function StatusBar(): JSX.Element {
  const components = useProject((s) => s.project.components);
  const issues = useDerived((s) => s.analysis.issues);
  const weight = useDerived((s) => s.analysis.selfWeight);
  const load = useDerived((s) => s.analysis.plantLoad);
  const [w, d, h] = overallSize(components);
  const errors = issues.filter((i) => i.severity === 'error').length;
  const warnings = issues.filter((i) => i.severity === 'warning').length;
  const tone = errors > 0 ? 'bad' : warnings > 0 ? 'warn' : 'good';
  const text = errors > 0 ? `${errors} fel` : warnings > 0 ? `${warnings} att se över` : 'Inga problem';
  return (
    <footer className="status">
      <button type="button" className={`status-check ${tone}`} onClick={() => useUi.getState().set({ tab: 'checks', sheet: 'checks' })}>
        <Icon name={tone === 'good' ? 'check' : 'warning'} size={16} />{text}
      </button>
      <span><b>{num(w)} × {num(d)} × {num(h)}</b> mm</span>
      <Price />
      <span className="wide-only">{components.length} delar</span>
      <span className="wide-only">Stället väger {grams(weight * 1000)}</span>
      <span className="wide-only">Växter {kilos(load)}</span>
    </footer>
  );
}
