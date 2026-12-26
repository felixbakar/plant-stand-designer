import type { JSX } from 'react';
import { grams, kilos, num } from '../export/format';
import { overallSize } from '../export/specification';
import { useDerived } from '../state/derived';
import { useProject } from '../state/project';
import { useUi } from '../state/ui';
import { Icon } from './controls/Icon';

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
      <span className="wide-only">{components.length} delar</span>
      <span className="wide-only">Stället väger {grams(weight * 1000)}</span>
      <span className="wide-only">Växter {kilos(load)}</span>
    </footer>
  );
}
