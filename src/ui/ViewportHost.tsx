import { useEffect, useRef, useState, type JSX } from 'react';
import { useDerived } from '../state/derived';
import { useProject } from '../state/project';
import { useUi } from '../state/ui';
import { Viewport } from '../viewer/viewport';
import { removeSelection, setViewport } from './actions';
import { Icon, type IconName } from './controls/Icon';
import { GuidePanel } from './GuidePanel';
import { useDark } from './hooks';

function ToolButton({ icon, label, on, onClick }: { icon: IconName; label: string; on?: boolean; onClick: () => void }): JSX.Element {
  return (
    <button type="button" className="tool" aria-label={label} title={label} aria-pressed={on} onClick={onClick}>
      <Icon name={icon} />
    </button>
  );
}

/** Shortcut next to the view cube, shown only while something is selected. */
function RemoveButton(): JSX.Element | null {
  const count = useProject((s) => s.selection.length);
  const name = useProject((s) => (s.selection.length === 1 ? s.project.components.find((c) => c.id === s.selection[0])?.name : undefined));
  if (count === 0) return null;
  const label = name ? `Ta bort ${name}` : `Ta bort ${count} delar`;
  return (
    <button type="button" className="tool danger view-remove" aria-label={label} title={label} onClick={removeSelection}>
      <Icon name="trash" />
    </button>
  );
}

/** Floating tools on top of the 3D view. */
function ViewTools(): JSX.Element {
  const ui = useUi();
  const { set } = ui;
  return (
    <>
      <div className="view-tools" role="toolbar" aria-label="Verktyg">
        <ToolButton icon="move" label="Flytta" on={ui.gizmo === 'move' && !ui.measuring} onClick={() => set({ gizmo: 'move', measuring: false })} />
        <ToolButton icon="rotate" label="Vrid" on={ui.gizmo === 'rotate' && !ui.measuring} onClick={() => set({ gizmo: 'rotate', measuring: false })} />
        <ToolButton icon="size" label="Ändra storlek" on={ui.gizmo === 'size' && !ui.measuring} onClick={() => set({ gizmo: 'size', measuring: false })} />
        <ToolButton icon="measure" label="Måttläge" on={ui.measuring} onClick={() => set({ measuring: !ui.measuring })} />
        <span className="gap-line" />
        <ToolButton icon="magnet" label="Snappa mot delar och rutnät" on={ui.snap} onClick={() => set({ snap: !ui.snap })} />
        <ToolButton icon="link" label="Stolparna följer med när en platta höjs" on={ui.linked} onClick={() => set({ linked: !ui.linked })} />
        <ToolButton icon="multi" label="Markera flera" on={ui.multi} onClick={() => set({ multi: !ui.multi })} />
      </div>
      <div className="view-options" role="toolbar" aria-label="Vy">
        <ToolButton icon="fit" label="Visa allt eller det markerade" onClick={() => ui.goTo('fit')} />
        <ToolButton icon="grid" label="Rutnät" on={ui.showGrid} onClick={() => set({ showGrid: !ui.showGrid })} />
        <ToolButton icon="xray" label="Genomlys" on={ui.xray} onClick={() => set({ xray: !ui.xray })} />
        <ToolButton icon="explode" label="Sprängskiss" on={ui.explode > 0} onClick={() => set({ explode: ui.explode > 0 ? 0 : 0.6 })} />
      </div>
      {ui.explode > 0 && (
        <label className="explode">
          <span>Sprängskiss</span>
          <input type="range" min={0} max={1.5} step={0.05} value={ui.explode} onChange={(e) => set({ explode: Number(e.target.value) })} />
        </label>
      )}
      {ui.measuring && <p className="view-hint">Tryck på två punkter för att mäta mellan dem. Blå mått går att ändra.</p>}
    </>
  );
}

export function ViewportHost(): JSX.Element {
  const canvas = useRef<HTMLDivElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const cube = useRef<HTMLDivElement>(null);
  const readout = useRef<HTMLDivElement>(null);
  const instance = useRef<Viewport | null>(null);
  const [problem, setProblem] = useState(false);
  const pending = useDerived((s) => s.pending);
  const empty = useProject((s) => s.project.components.length === 0);
  const guide = useUi((s) => s.guide !== null);
  const dark = useDark();

  useEffect(() => {
    try {
      const v = new Viewport({ canvas: canvas.current!, labels: labels.current!, cube: cube.current!, readout: readout.current! });
      instance.current = v;
      setViewport(v);
      return () => {
        setViewport(null);
        instance.current = null;
        v.dispose();
      };
    } catch (e) {
      console.error('WebGL failed:', e);
      setProblem(true);
      return undefined;
    }
  }, []);
  useEffect(() => instance.current?.setDark(dark), [dark]);

  return (
    <div className={guide ? 'viewport guided' : 'viewport'}>
      <div className="canvas" ref={canvas} />
      <div className="labels" ref={labels} />
      <div className="readout" ref={readout} hidden />
      <div className="cube" ref={cube} role="group" aria-label="Välj vy" />
      {guide ? <GuidePanel /> : <><RemoveButton /><ViewTools /></>}
      {pending > 0 && !guide && <p className="busy" role="status">Räknar ut {pending} {pending === 1 ? 'del' : 'delar'}</p>}
      {empty && !problem && (
        <div className="empty-view">
          <p>Projektet är tomt.</p>
          <button type="button" className="button primary" onClick={() => useUi.getState().set({ sheet: 'library' })}>Lägg till en plattform</button>
        </div>
      )}
      {problem && <div className="empty-view"><p>3D-vyn kräver WebGL, som är avstängt i den här webbläsaren. Slå på maskinvaruacceleration eller prova en annan webbläsare.</p></div>}
    </div>
  );
}
