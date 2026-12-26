import { useEffect, useMemo, useState, type JSX } from 'react';
import { couponClearances, couponStl } from '../../export/coupon';
import { download } from '../../export/download';
import { duration, grams, num } from '../../export/format';
import { PRINT_NOTES, type PrintGroup } from '../../export/inventory';
import { hardwareLabel } from '../../export/specification';
import { production, useDerived, whenReady, type Production } from '../../state/derived';
import { useProject } from '../../state/project';
import { useUi } from '../../state/ui';
import { exportPart, openGuide, runExport, type ExportKind } from '../actions';
import { Dialog } from '../controls/Dialog';
import { Section, Segmented } from '../controls/fields';

function Big({ kind, title, note, primary }: { kind: ExportKind; title: string; note: string; primary?: boolean }): JSX.Element {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className={primary ? 'export primary' : 'export'}
      disabled={busy}
      onClick={() => {
        setBusy(true);
        void runExport(kind).finally(() => setBusy(false));
      }}
    >
      <strong>{busy ? 'Förbereder…' : title}</strong>
      <span>{note}</span>
    </button>
  );
}

function PartRow({ g, placed }: { g: PrintGroup; placed: boolean }): JSX.Element {
  const [x, y, z] = g.part.printSize;
  return (
    <li className="print-part">
      <span className="qty">{g.items.length}×</span>
      <div>
        <strong>Nr {g.number}: {g.items.length > 1 ? g.name.replace(/ \d+(?=,|$)/, '') : g.name}</strong>
        <span>{num(x)} × {num(y)} × {num(z)} mm, {grams(g.estimate.grams)}, {duration(g.estimate.minutes)} styck</span>
        {g.items.length > 1 && !g.connector && <span>För {g.items.map((i) => i.name).join(', ')}</span>}
        <span>{PRINT_NOTES[g.part.note]}</span>
        {!g.fitsBed && <span className="alert">Får inte plats på skrivbädden.</span>}
        {!g.part.report.closed && <span className="alert">Ytan är inte helt sluten. Ändra måtten lite och försök igen.</span>}
      </div>
      <button type="button" className="button" onClick={() => exportPart(g, placed)}>STL</button>
    </li>
  );
}

export function ExportDialog(): JSX.Element {
  const [data, setData] = useState<Production | null>(null);
  const [placed, setPlaced] = useState<'bed' | 'placed'>('bed');
  const pending = useDerived((s) => s.pending);
  const parts = useDerived((s) => s.parts);
  const printer = useProject((s) => s.project.printer);
  const wood = useProject((s) => s.project.build === 'wood');
  // Nothing to print: every part is sawn.
  const sawnOnly = wood && data !== null && data.groups.length === 0;
  useEffect(() => {
    let live = true;
    void whenReady().then(() => live && setData(production()));
    return () => {
      live = false;
    };
  }, [parts]);
  const errors = useDerived((s) => s.analysis.issues.filter((i) => i.severity === 'error').length);
  const clear = useMemo(() => couponClearances(printer), [printer]);
  return (
    <Dialog title="Exportera" wide>
      {errors > 0 && (
        <p className="verdict bad">
          <button type="button" className="link" onClick={() => useUi.getState().set({ dialog: null, tab: 'checks', sheet: 'checks' })}>
            {errors === 1 ? 'Kontrollen hittade ett fel.' : `Kontrollen hittade ${errors} fel.`} Titta på det innan du bygger.
          </button>
        </p>
      )}
      <div className="exports">
        {wood && <Big kind="cuts" primary title="Kaplista (PDF)" note="Vad du ska såga och köpa, med mått och ritning" />}
        {!sawnOnly && <Big kind="zip" primary={!wood} title={wood ? 'Delar att skriva ut (ZIP)' : 'Alla delar (ZIP)'} note="En STL per unik del, färdigt liggande på bädden, plus måttlistan" />}
        <Big kind="assembly" title="Hela stället (STL)" note="Allt på sin plats, för att visa upp eller kontrollera" />
        {!wood && <Big kind="pdf" title="Ritning (PDF)" note="Vyer med mått, listor och belastning" />}
        <Big kind="copy" title="Kopiera alla mått" note="Som text till urklipp" />
        <Big kind="csv" title="Mått till Excel (CSV)" note="Semikolon och decimalkomma" />
        <Big kind="json" title="Mått som JSON" note="För andra program" />
        <Big kind="project" title="Projektfil" note="Öppnas igen under Projekt" />
        <button type="button" className="export" onClick={() => void openGuide()}>
          <strong>Monteringsguide</strong>
          <span>Steg för steg i 3D. Följer även med i PDF:en</span>
        </button>
        <Big kind="png" title="Bild (PNG)" note="Stället på genomskinlig bakgrund" />
      </div>
      {!sawnOnly && <Section
        title={data ? `Delar att skriva ut (${data.specification.counts.printed} st)` : 'Delar att skriva ut'}
        aside={<Segmented label="Läge i filen" value={placed} onChange={setPlaced} options={[{ value: 'bed', label: 'På bädden' }, { value: 'placed', label: 'Monterade' }]} />}
      >
        {pending > 0 || !data ? <p className="hint">Räknar ut {pending} delar…</p> : <ul className="print-parts">{data.groups.map((g) => <PartRow key={g.id} g={g} placed={placed === 'placed'} />)}</ul>}
      </Section>}
      {data && data.plan.cuts.length > 0 && (
        <Section title={`Att såga (${data.specification.cuts.reduce((s, c) => s + c.count, 0)} bitar)`}>
          <ul className="print-parts">
            {data.specification.cuts.map((c) => (
              <li key={c.mark} className="print-part">
                <span className="qty">{c.count}×</span>
                <div>
                  <strong>{c.mark}: {c.name}</strong>
                  <span>{c.stock}, {c.width ? `${num(c.length)} × ${num(c.width)} mm` : `${num(c.length)} mm lång`}</span>
                  {c.notes.map((n) => <span key={n}>{n}</span>)}
                </div>
              </li>
            ))}
          </ul>
          {data.plan.tooLong.length > 0 && <p className="alert">{data.plan.tooLong.map((c) => c.name).join(', ')} är större än det som säljs. Gör delen mindre eller välj ett annat virke.</p>}
        </Section>
      )}
      {data && data.specification.hardware.length > 0 && (
        <Section title="Skruv och beslag">
          <ul className="shopping">{data.specification.hardware.map((h) => <li key={hardwareLabel(h)}><span>{hardwareLabel(h)}</span><span>{h.count} st</span></li>)}</ul>
        </Section>
      )}
      {!sawnOnly && <Section title="Provbit för passningen">
        <p className="hint">
          Skriv ut den först. En tapp och sex hål med {clear.map((c) => num(c, 2)).join(', ')} mm spel per sida. Antalet hack visar vilket hål det är. Välj det där tappen går i med ett lätt tryck och ställ in det som spel.
        </p>
        <button type="button" className="button" onClick={() => download('provbit-passning.stl', couponStl(printer), 'model/stl')}>Ladda ner provbiten</button>
      </Section>}
    </Dialog>
  );
}
