import type { JSX } from 'react';
import { STYLES_BY_MOUNT } from '../../connections/fits';
import { MOUNT_LABELS, STYLE_LABELS } from '../../connections/types';
import type { JointStyle, MaterialId, Mount } from '../../core/types';
import { duration, grams, kronor, metres, mm } from '../../export/format';
import { overallSize } from '../../export/specification';
import { useDerived } from '../../state/derived';
import { useProject } from '../../state/project';
import { useUi } from '../../state/ui';
import { mergePrices } from '../../export/cost';
import { isWood } from '../../library/stock';
import { countCurrent } from '../../state/compare';
import { BuildSwitch } from '../dialogs/Prices';
import { estimatePart, sumEstimates } from '../../structure/estimate';
import { MATERIALS } from '../../structure/materials';
import { openGuide } from '../actions';
import { NumberField, Section, SelectField, TextField, ToggleField } from '../controls/fields';

/** Shown when nothing is selected: figures and defaults for the whole stand. */
export function ProjectDefaults(): JSX.Element {
  const project = useProject((s) => s.project);
  const parts = useDerived((s) => s.parts);
  const { change } = useProject.getState();
  const [w, d, h] = overallSize(project.components);
  const byId = new Map(project.components.map((c) => [c.id, c]));
  const total = sumEstimates(
    [...parts].filter(([id]) => !isWood(byId.get(id))).flatMap(([id, list]) => list.map((p) => estimatePart(p, project.printer, MATERIALS[byId.get(id)?.material ?? project.material]))),
  );
  const prices = useUi((s) => s.prices);
  const price = countCurrent().cost(mergePrices(prices)).buy;
  const joint = project.defaultJoint;
  return (
    <div className="panel-inner inspector">
      <div className="scroll">
        <div className="inspector-head">
          <TextField label="Projektnamn" value={project.name} onCommit={(name) => change({ name })} />
        </div>
        <Section title="Bygg i"><BuildSwitch /></Section>
        <Section title="Hela stället">
          <dl className="facts">
            <div><dt>Bredd × djup × höjd</dt><dd>{[w, d, h].map((v) => mm(v).replace(' mm', '')).join(' × ')} mm</dd></div>
            {total.grams > 0 && <div><dt>Filament</dt><dd>{grams(total.grams)}, {metres(total.metres)}</dd></div>}
            {total.grams > 0 && <div><dt>Utskriftstid</dt><dd>{duration(total.minutes)}</dd></div>}
            <div><dt>Att köpa för</dt><dd>{kronor(price)}</dd></div>
          </dl>
          <button type="button" className="button" onClick={() => useUi.getState().set({ dialog: 'prices' })}>Pris och material</button>
          <button type="button" className="button" onClick={() => useUi.getState().set({ dialog: 'specification' })}>Visa alla mått</button>
          <button type="button" className="button" onClick={openGuide}>Monteringsguide</button>
        </Section>
        <Section title="Material">
          <SelectField
            label="Filament"
            value={project.material}
            options={Object.values(MATERIALS).map((m) => ({ value: m.id, label: m.label }))}
            hint={MATERIALS[project.material].summary}
            onChange={(v) => change({ material: v as MaterialId })}
          />
        </Section>
        <Section title="Fogar">
          <SelectField
            label="Passning"
            value={joint.mount}
            options={(Object.keys(MOUNT_LABELS) as Mount[]).map((m) => ({ value: m, label: MOUNT_LABELS[m] }))}
            onChange={(v) => change({ defaultJoint: { mount: v as Mount, style: STYLES_BY_MOUNT[v as Mount][0] } })}
          />
          <SelectField
            label="Fogtyp"
            value={joint.style}
            options={STYLES_BY_MOUNT[joint.mount].map((s) => ({ value: s, label: STYLE_LABELS[s] }))}
            onChange={(v) => change({ defaultJoint: { ...joint, style: v as JointStyle } })}
          />
          <NumberField label="Spel per sida" value={project.printer.tolerance} unit="mm" min={0} max={0.8} step={0.05} hint="Ökar du spelet går delarna lättare ihop. Skriv ut provbiten under Exportera för att hitta rätt värde." onChange={(tolerance) => change((p) => ({ printer: { ...p.printer, tolerance } }))} />
          <ToggleField label="Lösa tappar" value={project.printer.looseTenons} hint="Tapparna skrivs ut för sig och liggande. Det ger starkare fogar, och stolparna klarar sig utan stödmaterial." onChange={(looseTenons) => change((p) => ({ printer: { ...p.printer, looseTenons } }))} />
          <p className="hint">Gäller alla fogar som du inte har ändrat var för sig.</p>
        </Section>
      </div>
    </div>
  );
}
