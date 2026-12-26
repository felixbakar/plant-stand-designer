import { useEffect, type JSX } from 'react';
import { hardwareLabel } from '../export/specification';
import { useDerived } from '../state/derived';
import { currentGuide, partNumbers, printGroups, woodCuts } from '../state/guide';
import { useUi } from '../state/ui';
import { Icon } from './controls/Icon';

/** Step-by-step building instructions on top of the 3D view. */
export function GuidePanel(): JSX.Element {
  const index = useUi((s) => s.guide ?? 0);
  useDerived((s) => s.parts);
  const { set } = useUi.getState();
  const steps = currentGuide();
  const i = Math.min(index, steps.length - 1);
  const step = steps[i];
  const go = (n: number): void => set({ guide: Math.max(0, Math.min(steps.length - 1, n)) });
  useEffect(() => {
    // Frame the stand once the panel has taken its share of the view, and
    // again when it gives the space back.
    const frame = (): void => void requestAnimationFrame(() => requestAnimationFrame(() => useUi.getState().goTo('iso')));
    frame();
    return frame;
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent): void => {
      if (e.key === 'ArrowRight') go(i + 1);
      else if (e.key === 'ArrowLeft') go(i - 1);
      else if (e.key === 'Escape') set({ guide: null });
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  const numbers = partNumbers();
  const used = new Map<number | string, number>();
  for (const id of [...(step?.components ?? []), ...(step?.connectors ?? [])]) {
    for (const n of numbers.get(id) ?? []) used.set(n, (used.get(n) ?? 0) + 1);
  }
  const groups = printGroups();
  const cuts = woodCuts();
  return (
    <section className="guide" aria-label="Monteringsguide">
      <header>
        <span>Steg {i + 1} av {steps.length}</span>
        <button type="button" className="tool" aria-label="Stäng guiden" onClick={() => set({ guide: null })}><Icon name="close" /></button>
      </header>
      <div className="guide-body" aria-live="polite">
        <h2>{step?.title}</h2>
        {step?.text.map((t) => <p key={t}>{t}</p>)}
        <ul className="guide-parts">
          {[...used].sort((a, b) => String(a[0]).localeCompare(String(b[0]), 'sv', { numeric: true })).map(([n, count]) => {
            const name = groups.find((x) => x.number === n)?.name ?? cuts.find((x) => x.mark === n)?.name;
            return <li key={n}><b>{typeof n === 'number' ? `nr ${n}` : n}</b> {name?.replace(/ \d+(?=,|$)/, '')}{count > 1 ? `, ${count} st` : ''}</li>;
          })}
          {step?.hardware.map((h) => <li key={hardwareLabel(h)}>{hardwareLabel(h)}, {h.count} st</li>)}
        </ul>
      </div>
      <footer>
        <button type="button" className="button" disabled={i === 0} onClick={() => go(i - 1)}>Tillbaka</button>
        {i === steps.length - 1 ? (
          <button type="button" className="button primary" onClick={() => set({ guide: null })}>Klart</button>
        ) : (
          <button type="button" className="button primary" onClick={() => go(i + 1)}>Nästa steg</button>
        )}
      </footer>
    </section>
  );
}
