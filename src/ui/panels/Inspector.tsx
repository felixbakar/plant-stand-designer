import type { JSX } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { add, type Vec3 } from '../../core/math';
import type { Component, MaterialId, ParamValue, PlatformParams } from '../../core/types';
import { definitionOf } from '../../library/definitions';
import type { Field } from '../../library/types';
import { lipWidth, plateArea } from '../../library/plateShape';
import { canBeWood, isWood, sheetFor, SHEETS, timberFor, TIMBER } from '../../library/stock';
import { printPart, sawPart } from '../../model/variants';
import { useDerived } from '../../state/derived';
import { selectedComponents, useProject } from '../../state/project';
import { MATERIALS } from '../../structure/materials';
import { duplicateSelection, fitSelection, removeSelection, toggleHidden } from '../actions';
import { ColorField, NumberField, Section, SelectField, TextField, ToggleField } from '../controls/fields';
import { Icon } from '../controls/Icon';
import { mm, kilos, num } from '../../export/format';
import { Joints } from './Joints';
import { ProjectDefaults } from './ProjectDefaults';

type Params = Record<string, ParamValue>;
const paramsOf = (c: Component): Params => c.params as unknown as Params;

/** Parameters that still mean something for a part cut from wood. */
const SAWN = new Set(['width', 'depth', 'length', 'load', 'shape', 'sideArm', 'backArm', 'notchCorner']);

/** Sizes that can be bought, instead of any number of millimetres. */
function Stock({ list }: { list: Component[] }): JSX.Element | null {
  const { setParam } = useProject.getState();
  const first = list[0];
  const ids = list.map((c) => c.id);
  if (list.some((c) => c.type !== first.type)) return null;
  if (first.type === 'platform') {
    const t = first.params.thickness;
    return (
      <Section title="Skiva">
        <SelectField label="Tjocklek" value={String(sheetFor(t)?.thickness ?? '')} mixed={!sheetFor(t)} options={SHEETS.map((s) => ({ value: String(s.thickness), label: `${s.thickness} mm` }))} onChange={(v) => setParam(ids, 'thickness', Number(v))} />
      </Section>
    );
  }
  if (first.type !== 'post' && first.type !== 'beam') return null;
  const [w, h] = first.type === 'post' ? [first.params.width, first.params.depth] : [first.params.width, first.params.height];
  const sizes = TIMBER.flatMap((x) => (x.a === x.b ? [[x.a, x.b]] : [[x.a, x.b], [x.b, x.a]]));
  return (
    <Section title="Virke">
      <SelectField
        label="Regel"
        value={`${w}x${h}`}
        mixed={!timberFor(w, h)}
        hint={first.type === 'beam' ? 'Bredd × höjd. En hög regel bär mer.' : 'Bredd × djup.'}
        options={sizes.map(([a, b]) => ({ value: `${a}x${b}`, label: `${a} × ${b} mm` }))}
        onChange={(v) => {
          const [a, b] = v.split('x').map(Number);
          setParam(ids, 'width', a);
          setParam(ids, first.type === 'post' ? 'depth' : 'height', b);
        }}
      />
    </Section>
  );
}

function Parameters({ list }: { list: Component[] }): JSX.Element {
  const { setParam } = useProject.getState();
  const first = list[0];
  const params = paramsOf(first);
  const ids = list.map((c) => c.id);
  const locked = list.some((c) => c.locked);
  const wood = list.every((c) => isWood(c));
  // Sawn parts have no ribs, slots or roundings.
  const fields = definitionOf(first.type).fields.filter((f) => (!f.when || f.when(params)) && (!wood || SAWN.has(f.key)));
  const groups = [...new Set(fields.map((f) => f.group))];
  const control = (f: Field): JSX.Element => {
    const value = params[f.key];
    const mixed = list.some((c) => paramsOf(c)[f.key] !== value);
    const change = (v: ParamValue): void => setParam(ids, f.key, v);
    if (f.kind === 'number') {
      return <NumberField key={f.key} label={f.label} value={value as number} mixed={mixed} unit={f.unit} min={f.min} max={f.max} step={f.step} hint={f.hint} disabled={locked} onChange={change} />;
    }
    if (f.kind === 'toggle') return <ToggleField key={f.key} label={f.label} value={value as boolean} disabled={locked} hint={f.hint} onChange={change} />;
    return <SelectField key={f.key} label={f.label} value={value as string} mixed={mixed} options={f.options ?? []} disabled={locked} hint={f.hint} onChange={change} />;
  };
  /** One field for both arms of an L-shaped tray, measured between the rims. */
  const clearWidth =
    first.type === 'platform' && first.params.shape === 'l' && first.params.lip > 0 && list.length === 1 ? (
        <NumberField
        key="clear"
          label="Innermått mellan kanterna"
          value={Math.min(first.params.sideArm, first.params.backArm) - 2 * lipWidth(first.params)}
          mixed={first.params.sideArm !== first.params.backArm}
          unit="mm" min={34} max={1000} step={1} disabled={locked}
          hint="Fritt mått inne i L:et, samma för båda armarna."
          onChange={(v) => {
            const arm = v + 2 * lipWidth(first.params as PlatformParams);
            setParam(ids, 'sideArm', arm);
            setParam(ids, 'backArm', arm);
          }}
        />
    ) : null;
  return (
    <>
      {wood && <Stock list={list} />}
      {groups.map((g) => (
        <Section key={g} title={g}>
          {fields.filter((f) => f.group === g).flatMap((f) => (f.key === 'depth' ? [control(f), clearWidth] : [control(f)]))}
          {g === 'Mått' && first.type === 'platform' && first.params.lip > 0 && list.length === 1 && !wood && (
            <NumberField label="Höjd med kant" value={first.params.thickness + first.params.lip} unit="mm" min={first.params.thickness + 1} max={first.params.thickness + 100} step={1} disabled={locked} hint="Ändrar kanten. Bottnens tjocklek är densamma." onChange={(v) => setParam(ids, 'lip', v - (first.params as { thickness: number }).thickness)} />
          )}
        </Section>
      ))}
    </>
  );
}

const AXES = ['X', 'Y', 'Z'] as const;

function Placement({ list }: { list: Component[] }): JSX.Element {
  const { patchComponents } = useProject.getState();
  const first = list[0];
  const ids = list.map((c) => c.id);
  const locked = list.some((c) => c.locked);
  const move = (i: number, v: number): void => {
    const d: Vec3 = [0, 0, 0];
    d[i] = v - first.position[i];
    // Several parts keep their relative positions.
    patchComponents(ids, (c) => ({ ...c, position: add(c.position, d) }), `pos:${i}:${ids.join()}`);
  };
  const turn = (i: number, v: number): void =>
    patchComponents(ids, (c) => {
      const rotation: Vec3 = [...c.rotation];
      rotation[i] = v;
      return { ...c, rotation };
    }, `rot:${i}:${ids.join()}`);
  return (
    <Section title="Placering">
      <div className="triple">
        {AXES.map((a, i) => <NumberField key={a} label={a} value={first.position[i]} unit="mm" step={1} disabled={locked} onChange={(v) => move(i, v)} />)}
      </div>
      <div className="triple">
        {AXES.map((a, i) => <NumberField key={a} label={`Vrid ${a}`} value={first.rotation[i]} unit="°" step={15} disabled={locked} onChange={(v) => turn(i, ((v % 360) + 360) % 360)} />)}
      </div>
    </Section>
  );
}

function LoadSummary({ c }: { c: Component }): JSX.Element | null {
  const analysis = useDerived((s) => s.analysis);
  if (c.type === 'platform') {
    const p = analysis.platforms.find((x) => x.id === c.id);
    if (!p) return null;
    const { width, depth, lip, drainage, ribWidth } = c.params;
    const rim = 2 * Math.max(2.4, ribWidth);
    const capacity = drainage === 'none' ? ((plateArea(c.params) - rim * (width + depth)) * Math.max(0, lip - 2)) / 1e6 : 0;
    return (
      <Section title="Bär">
        <dl className="facts">
          {capacity > 0.05 && <div><dt>Rymmer</dt><dd>{num(capacity)} liter</dd></div>}
          <div><dt>Stöd</dt><dd>{p.onGround ? 'står på golvet' : `${p.supports.length} st`}</dd></div>
          {!p.onGround && p.supports.length > 0 && (
            <>
              <div><dt>Mest på ett stöd</dt><dd>{kilos(Math.max(...p.supports.map((s) => s.force)) / 9.81)}</dd></div>
              <div><dt>Fritt spann</dt><dd>{mm(Math.max(p.spanX, p.spanY), 0)}</dd></div>
              <div><dt>Nedböjning, ny</dt><dd>{mm(p.deflection, 2)}</dd></div>
              <div><dt>Efter flera år</dt><dd>{mm(p.deflectionLater, 2)}</dd></div>
            </>
          )}
        </dl>
      </Section>
    );
  }
  const b = analysis.posts.find((x) => x.id === c.id) ?? analysis.beams.find((x) => x.id === c.id);
  if (!b) return null;
  return (
    <Section title="Bär">
      <dl className="facts">
        <div><dt>{c.type === 'post' ? 'Last uppifrån' : 'Last på regeln'}</dt><dd>{kilos(Math.max(0, b.force) / 9.81)}</dd></div>
        <div><dt>Utnyttjat</dt><dd>{Math.round(Math.max(0, b.utilisation) * 100)} %</dd></div>
      </dl>
    </Section>
  );
}

export function Inspector(): JSX.Element {
  const list = useProject(useShallow(selectedComponents));
  if (list.length === 0) return <ProjectDefaults />;
  const { patchComponents, select, project } = useProject.getState();
  const ids = list.map((c) => c.id);
  const first = list[0];
  const sameType = list.every((c) => c.type === first.type);
  const bars = list.every((c) => c.type === 'post' || c.type === 'beam');
  const hidden = list.every((c) => c.hidden);
  const locked = list.every((c) => c.locked);
  const material = first.material ?? '';
  return (
    <div className="panel-inner inspector">
      <div className="scroll">
        <div className="inspector-head">
          {list.length === 1 ? (
            <TextField label="Namn" value={first.name} onCommit={(name) => patchComponents(ids, (c) => ({ ...c, name }))} />
          ) : (
            <p className="many">{list.length} delar markerade</p>
          )}
          <div className="actions" role="toolbar" aria-label="Kommandon för markeringen">
            <button type="button" className="tool" title="Duplicera" aria-label="Duplicera" onClick={duplicateSelection}><Icon name="copy" /></button>
            {bars && <button type="button" className="tool" title="Passa in mellan grannarna" aria-label="Passa in mellan grannarna" onClick={fitSelection}><Icon name="stretch" /></button>}
            <button type="button" className="tool" title={hidden ? 'Visa' : 'Dölj'} aria-label={hidden ? 'Visa' : 'Dölj'} aria-pressed={hidden} onClick={() => toggleHidden(ids, !hidden)}><Icon name={hidden ? 'eyeOff' : 'eye'} /></button>
            <button type="button" className="tool" title={locked ? 'Lås upp' : 'Lås'} aria-label={locked ? 'Lås upp' : 'Lås'} aria-pressed={locked} onClick={() => patchComponents(ids, (c) => ({ ...c, locked: !locked }))}><Icon name={locked ? 'lock' : 'unlock'} /></button>
            <button type="button" className="tool danger" title="Ta bort" aria-label="Ta bort" onClick={removeSelection}><Icon name="trash" /></button>
            <button type="button" className="tool" title="Avmarkera" aria-label="Avmarkera" onClick={() => select([])}><Icon name="close" /></button>
          </div>
        </div>
        {sameType ? <Parameters list={list} /> : <p className="empty">Markera delar av samma slag för att ändra måtten samtidigt.</p>}
        <Placement list={list} />
        {list.length === 1 && <Joints id={first.id} />}
        {list.length === 1 && <LoadSummary c={first} />}
        <Section title="Material och färg">
          {list.every(canBeWood) && (project.build === 'wood' || list.some(isWood)) && (
            <SelectField
              label="Tillverkas av"
              value={list.every(isWood) ? 'wood' : 'print'}
              mixed={list.some(isWood) && !list.every(isWood)}
              options={[{ value: 'wood', label: 'Trä' }, { value: 'print', label: 'Skrivs ut' }]}
              onChange={(v) => useProject.getState().change((p) => ({ components: ids.reduce(v === 'wood' ? sawPart : printPart, p.components) }))}
            />
          )}
          <SelectField
            label="Material"
            value={material}
            mixed={list.some((c) => (c.material ?? '') !== material)}
            options={[{ value: '', label: `Samma som projektet` }, ...Object.values(MATERIALS).map((m) => ({ value: m.id, label: m.label }))]}
            onChange={(v) => patchComponents(ids, (c) => {
              const { material: _old, ...rest } = c;
              return (v ? { ...rest, material: v as MaterialId } : rest) as Component;
            })}
          />
          <ToggleField
            label="Egen färg"
            value={!!first.color}
            onChange={(on) => patchComponents(ids, (c) => {
              const { color: _old, ...rest } = c;
              const { platformColor, postColor } = useProject.getState().project.appearance;
              return (on ? { ...rest, color: c.type === 'platform' ? platformColor : postColor } : rest) as Component;
            })}
          />
          {first.color && <ColorField label="Färg" value={first.color} onChange={(color) => patchComponents(ids, (c) => ({ ...c, color }), `color:${ids.join()}`)} />}
        </Section>
      </div>
    </div>
  );
}
