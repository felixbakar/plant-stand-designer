import type { JSX } from 'react';
import { FINISHES, THEMES } from '../../appearance/themes';
import type { Appearance, Finish } from '../../core/types';
import { useProject } from '../../state/project';
import { ColorField, RangeField, Section, SelectField, ToggleField } from '../controls/fields';

/** Visual mode: colours and finishes. Never touches the dimensions. */
export function Design(): JSX.Element {
  const a = useProject((s) => s.project.appearance);
  const own = useProject((s) => s.project.components.some((c) => c.color));
  const { change, patchComponents } = useProject.getState();
  const set = (patch: Partial<Appearance>, tag?: string): void =>
    change((p) => ({ appearance: { ...p.appearance, ...patch } }), { tag });
  const custom = (patch: Partial<Appearance>, tag: string): void => set({ ...patch, theme: 'custom' }, tag);
  return (
    <div className="panel-inner">
      <div className="scroll">
        <p className="lead">Ändrar bara hur stället ser ut. Mått och utskriftsfiler påverkas inte.</p>
        <Section title="Tema">
          <div className="themes" role="radiogroup" aria-label="Tema">
            {THEMES.map((t) => (
              <button key={t.id} type="button" role="radio" aria-checked={a.theme === t.id} className="theme" onClick={() => set({ ...t.values, theme: t.id })}>
                <span className="swatch">
                  <i style={{ background: t.values.platformColor }} />
                  <i style={{ background: t.values.postColor }} />
                  <i style={{ background: t.values.accentColor }} />
                </span>
                {t.label}
              </button>
            ))}
          </div>
        </Section>
        <Section title="Färger">
          <ColorField label="Plattformar" value={a.platformColor} onChange={(v) => custom({ platformColor: v }, 'c1')} />
          <ColorField label="Reglar" value={a.postColor} onChange={(v) => custom({ postColor: v }, 'c2')} />
          <ColorField label="Fästen och tappar" value={a.accentColor} onChange={(v) => custom({ accentColor: v }, 'c3')} />
          {own && <button type="button" className="button quiet" onClick={() => patchComponents(useProject.getState().project.components.map((c) => c.id), ({ color: _c, ...c }) => c as never)}>Ta bort delarnas egna färger</button>}
        </Section>
        <Section title="Yta">
          <SelectField label="Ytfinish" value={a.finish} options={FINISHES.map((f) => ({ value: f.id, label: f.label }))} onChange={(v) => custom({ finish: v as Finish }, 'finish')} />
          <RangeField label="Genomskinlighet" value={Math.round((1 - a.opacity) * 100)} min={0} max={85} step={5} format={(v) => `${v} %`} onChange={(v) => set({ opacity: 1 - v / 100 }, 'opacity')} />
          <ToggleField label="Visa utskriftslager" value={a.showLayers} onChange={(showLayers) => set({ showLayers })} />
          <ToggleField label="Visa växter" value={a.showPlants} hint="Krukor i rimlig storlek, för att se proportionerna. De följer inte med i exporten." onChange={(showPlants) => set({ showPlants })} />
        </Section>
      </div>
    </div>
  );
}
