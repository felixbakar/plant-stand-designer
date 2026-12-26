import type { JSX } from 'react';
import { mountsFor, stylesFor } from '../../connections/fits';
import { KIND_LABELS, MOUNT_LABELS, STYLE_LABELS, type ResolvedConnection } from '../../connections/types';
import type { JointStyle, Mount } from '../../core/types';
import { hardwareLabel } from '../../export/specification';
import { useDerived } from '../../state/derived';
import { useProject } from '../../state/project';
import { useUi } from '../../state/ui';
import { Section, SelectField } from '../controls/fields';

/** Joint type, dimensions and fasteners of one connection. */
function Joint({ r, self }: { r: ResolvedConnection; self: string }): JSX.Element {
  const { setJoint, select, project } = useProject.getState();
  const c = r.connection;
  const name = (id: string): string => project.components.find((x) => x.id === id)?.name ?? '';
  const others = c.members.filter((m) => m !== self);
  const pick = (mount: Mount, style?: JointStyle): void => setJoint([c.key], { mount, style: style ?? stylesFor(c.kind, mount)[0] });
  const applyAll = (): void => {
    const keys = useDerived.getState().assembly.connections.filter((x) => x.connection.kind === c.kind).map((x) => x.connection.key);
    setJoint(keys, r.joint);
    useUi.getState().toast(`${keys.length} anslutningar ändrade`);
  };
  return (
    <details className="joint">
      <summary>
        <span className="joint-name">{KIND_LABELS[c.kind]}</span>
        <span className="joint-type">{r.wood ? 'Träskruv' : STYLE_LABELS[r.joint.style]}</span>
      </summary>
      <p className="joint-with">
        Mot {others.map((o, i) => (
          <span key={o}>
            {i > 0 && ' och '}
            <button type="button" className="link" onClick={() => select([o])}>{name(o)}</button>
          </span>
        ))}
      </p>
      {!r.wood && <SelectField label="Passning" value={r.joint.mount} options={mountsFor(c.kind).map((m) => ({ value: m, label: MOUNT_LABELS[m] }))} onChange={(v) => pick(v as Mount)} />}
      {!r.wood && <SelectField label="Fogtyp" value={r.joint.style} options={stylesFor(c.kind, r.joint.mount).map((s) => ({ value: s, label: STYLE_LABELS[s] }))} onChange={(v) => pick(r.joint.mount, v as JointStyle)} />}
      <dl className="facts">
        {r.dimensions.map((d, i) => <div key={i}><dt>{d.label}</dt><dd>{d.value}</dd></div>)}
        {r.hardware.map((h, i) => <div key={`h${i}`}><dt>{hardwareLabel(h)}</dt><dd>{h.count} st</dd></div>)}
      </dl>
      {r.notes.map((n) => <p key={n} className="hint">{n}</p>)}
      {!r.wood && <div className="row">
        <button type="button" className="button quiet" onClick={applyAll}>Använd på alla av samma slag</button>
        {r.overridden && <button type="button" className="button quiet" onClick={() => setJoint([c.key], null)}>Följ projektet</button>}
      </div>}
    </details>
  );
}

export function Joints({ id }: { id: string }): JSX.Element {
  const all = useDerived((s) => s.assembly.connections);
  const list = all.filter((r) => r.connection.members.includes(id));
  return (
    <Section title="Anslutningar" aside={<span className="count">{list.length}</span>}>
      {list.length === 0 ? (
        <p className="hint">Delen sitter inte ihop med något. Dra den tills ytorna möts, så skapas fogen av sig själv.</p>
      ) : (
        list.map((r) => <Joint key={r.connection.key} r={r} self={id} />)
      )}
    </Section>
  );
}
