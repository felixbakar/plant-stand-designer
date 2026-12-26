import type { JSX } from 'react';
import { kilos } from '../../export/format';
import { useDerived } from '../../state/derived';
import { useProject } from '../../state/project';
import { useUi } from '../../state/ui';
import { fixIssue } from '../actions';
import { NumberField, Section, ToggleField } from '../controls/fields';
import { Icon } from '../controls/Icon';

const ICON = { error: 'warning', warning: 'warning', info: 'info' } as const;

function verdict(errors: number, warnings: number): string {
  if (errors > 0) return errors === 1 ? 'Ett fel att rätta innan du skriver ut' : `${errors} fel att rätta innan du skriver ut`;
  if (warnings > 0) return warnings === 1 ? 'En sak att se över' : `${warnings} saker att se över`;
  return 'Inga problem hittade';
}

/** Structural findings with one-tap fixes, loads and assumptions. */
export function Checks(): JSX.Element {
  const a = useDerived((s) => s.analysis);
  const components = useProject((s) => s.project.components);
  const env = useProject((s) => s.project.environment);
  const { change, select } = useProject.getState();
  const errors = a.issues.filter((i) => i.severity === 'error').length;
  const warnings = a.issues.filter((i) => i.severity === 'warning').length;
  const name = (id: string): string => components.find((c) => c.id === id)?.name ?? '';
  const s = a.stability;
  const worst = Math.max(0.01, ...a.posts.map((p) => p.force));
  return (
    <div className="panel-inner">
      <div className="scroll">
        <p className={`verdict ${errors > 0 ? 'bad' : warnings > 0 ? 'warn' : 'good'}`}>
          <Icon name={errors + warnings > 0 ? 'warning' : 'check'} />
          {verdict(errors, warnings)}
        </p>
        <ul className="issues">
          {a.issues.map((i) => (
            <li key={i.id} className={i.severity}>
              <Icon name={ICON[i.severity]} />
              <div>
                <button type="button" className="issue-title" disabled={i.components.length === 0} onClick={() => select(i.components)}>{i.title}</button>
                <p>{i.detail}</p>
                {i.fix && <button type="button" className="button" onClick={() => fixIssue(i)}>{i.fix.label}</button>}
              </div>
            </li>
          ))}
        </ul>
        <Section title="Belastning">
          <dl className="facts">
            <div><dt>Växter totalt</dt><dd>{kilos(a.plantLoad)}</dd></div>
            <div><dt>Ställets egenvikt</dt><dd>{kilos(a.selfWeight)}</dd></div>
            {s && <div><dt>Välter vid lutning</dt><dd>{Math.max(0, Math.round(s.tipAngle))}°</dd></div>}
            {s && <div><dt>Eller vid drag högst upp</dt><dd>{kilos(s.tipForce / 9.81)}</dd></div>}
          </dl>
        </Section>
        {a.posts.length > 0 && (
          <Section title="Last per stolpe">
            <ul className="bars">
              {a.posts.map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => { select([p.id]); useUi.getState().set({ tab: 'checks' }); }}>
                    <span>{name(p.id)}</span>
                    <span className="bar"><i style={{ width: `${Math.max(1, (Math.max(0, p.force) / worst) * 100)}%` }} className={p.utilisation > 0.8 ? 'high' : ''} /></span>
                    <span>{kilos(Math.max(0, p.force) / 9.81)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </Section>
        )}
        <Section title="Miljö">
          <NumberField label="Högsta temperatur" value={env.temperature} unit="°C" min={5} max={80} step={1} hint="Räkna med värme från växtbelysning och sol i fönstret." onChange={(temperature) => change((p) => ({ environment: { ...p.environment, temperature } }), { tag: 'temp' })} />
          <NumberField label="Ska hålla i" value={env.years} unit="år" min={1} max={20} step={1} onChange={(years) => change((p) => ({ environment: { ...p.environment, years } }), { tag: 'years' })} />
          <ToggleField label="Fukt och vattenspill" value={env.humid} onChange={(humid) => change((p) => ({ environment: { ...p.environment, humid } }))} />
        </Section>
        <Section title="Så räknar appen">
          <ul className="assumptions">{a.assumptions.map((t) => <li key={t}>{t}</li>)}</ul>
        </Section>
      </div>
    </div>
  );
}
