import { useEffect, useState, type JSX } from 'react';
import type { Build } from '../../core/types';
import { mergePrices, type Cost, type Prices } from '../../export/cost';
import { duration, grams, kronor } from '../../export/format';
import { SHEETS, SHELF_BOARDS, TIMBER, timberLabel } from '../../library/stock';
import { countBoth } from '../../state/compare';
import { useDerived } from '../../state/derived';
import { useProject } from '../../state/project';
import { useUi } from '../../state/ui';
import { chooseBuild, remakeOther } from '../actions';
import { Dialog } from '../controls/Dialog';
import { NumberField, Section, Segmented } from '../controls/fields';

export const BUILD_LABELS: Record<Build, string> = { plastic: 'Plast', wood: 'Trä' };

/** Switch between the printed and the wooden version of the stand. */
export function BuildSwitch(): JSX.Element {
  const build = useProject((s) => s.project.build);
  return <Segmented label="Bygg i" value={build} onChange={chooseBuild} options={(['plastic', 'wood'] as Build[]).map((b) => ({ value: b, label: BUILD_LABELS[b] }))} />;
}

function Card({ build, cost, on, cheapest }: { build: Build; cost: Cost | null; on: boolean; cheapest: boolean }): JSX.Element {
  return (
    <button type="button" className={on ? 'price-card on' : 'price-card'} aria-pressed={on} onClick={() => chooseBuild(build)}>
      <span>{BUILD_LABELS[build]}{cheapest && <em>billigast</em>}</span>
      <strong>{cost ? kronor(cost.buy) : 'Räknar…'}</strong>
      <span>{cost ? (cost.grams > 0 ? `${grams(cost.grams)} plast, ${duration(cost.minutes)}` : 'Inget att skriva ut') : ' '}</span>
    </button>
  );
}

function Editor({ prices }: { prices: Prices }): JSX.Element {
  const filament = useProject((s) => s.project.printer.filamentPrice);
  const set = (patch: Partial<Prices>): void => useUi.getState().set({ prices: { ...useUi.getState().prices, ...patch } });
  const field = (key: Exclude<keyof Prices, 'timber' | 'sheet' | 'service'>, label: string, unit: string, step = 1): JSX.Element => (
    <NumberField label={label} value={prices[key]} unit={unit} min={0} max={5000} step={step} onChange={(v) => set({ [key]: v })} />
  );
  return (
    <details className="group">
      <summary>Ändra priserna</summary>
      <p className="hint">Förvalen är vanliga butikspriser från december 2026, avrundade. Priser ändras, så kolla i din butik.</p>
      <Section title="Virke">
        {TIMBER.map((t) => <NumberField key={t.id} label={`Regel ${timberLabel(t)}`} value={prices.timber[t.id]} unit="kr/m" min={0} max={1000} step={0.5} onChange={(v) => set({ timber: { ...prices.timber, [t.id]: v } })} />)}
      </Section>
      <Section title="Skivor">
        {[...SHEETS, ...SHELF_BOARDS].map((s) => (
          <NumberField
            key={s.id}
            label={s.label === 'Plywood' ? `Plywood ${s.thickness} mm` : `Furu ${s.width} × ${s.length}`}
            value={prices.sheet[s.id]}
            unit="kr/st"
            min={0}
            max={5000}
            step={10}
            onChange={(v) => set({ sheet: { ...prices.sheet, [s.id]: v } })}
          />
        ))}
      </Section>
      <Section title="Plast och ström">
        <NumberField label="Filament" value={filament} unit="kr/kg" min={0} max={2000} step={10} onChange={(filamentPrice) => useProject.getState().change((p) => ({ printer: { ...p.printer, filamentPrice } }), { tag: 'filament' })} />
        {field('power', 'El', 'kr/kWh', 0.05)}
      </Section>
      <Section title="Skruv, lim och olja">
        {field('screwsSmall', 'Träskruv, ask med 20', 'kr')}
        {field('screwsBig', 'Träskruv, ask med 100', 'kr')}
        {field('machineScrew', 'Maskinskruv M4', 'kr/st', 0.5)}
        {field('dowels', 'Trädymlingar', 'kr')}
        {field('glue', 'Lim', 'kr')}
        {field('silicone', 'Våtrumssilikon', 'kr')}
        {field('liner', 'Dammduk, 2 m bred', 'kr/m')}
        {field('finish', 'Olja eller lack', 'kr')}
      </Section>
      <Section title="Beställa utskrift">
        {field('serviceStart', 'Startavgift', 'kr')}
        {field('serviceGram', 'Per gram', 'kr/g', 0.01)}
        {field('serviceHour', 'Per timme', 'kr/h')}
      </Section>
      <button type="button" className="button quiet" onClick={() => useUi.getState().set({ prices: {} })}>Återställ priserna</button>
    </details>
  );
}

export function PricesDialog(): JSX.Element {
  const [both, setBoth] = useState<Awaited<ReturnType<typeof countBoth>> | null>(null);
  const project = useProject((s) => s.project);
  const parts = useDerived((s) => s.parts);
  const own = useUi((s) => s.prices);
  const prices = mergePrices(own);
  useEffect(() => {
    let live = true;
    setBoth(null);
    void countBoth().then((b) => live && setBoth(b));
    return () => {
      live = false;
    };
  }, [parts, project.components, project.printer, project.material]);
  const costs = both && { plastic: both.plastic.cost(prices), wood: both.wood.cost(prices) };
  const cost = costs?.[project.build] ?? null;
  const less = costs ? costs.plastic.buy - costs.wood.buy : 0;
  return (
    <Dialog title="Pris och material">
      <div className="price-cards">
        {(['plastic', 'wood'] as Build[]).map((b) => <Card key={b} build={b} cost={costs?.[b] ?? null} on={project.build === b} cheapest={b === 'wood' ? less > 1 : less < -1} />)}
      </div>
      <p className="hint">
        {project.build === 'wood'
          ? 'Stolpar och reglar i vanligt byggvirke, hyllplan i furu eller plywood. Botten får kantlist och dammduk. Bara krokar och fästen skrivs ut.'
          : 'Allt skrivs ut. Tryck på Trä för att se samma hylla byggd av virke från bygghandeln.'}
        {' '}Varje läge har sin egen version. Det du ändrar i det ena påverkar inte det andra.
      </p>
      <Segmented
        label="Vem skriver ut?"
        value={prices.service ? 'service' : 'home'}
        onChange={(v) => useUi.getState().set({ prices: { ...own, service: v === 'service' } })}
        options={[{ value: 'home', label: 'Jag skriver ut själv' }, { value: 'service', label: 'Någon annan skriver ut' }]}
      />
      {cost && (
        <Section title={`Att köpa för ${BUILD_LABELS[project.build].toLowerCase()}`}>
          <ul className="price-lines">
            {cost.lines.map((l) => (
              <li key={l.label}>
                <span><b>{l.label}</b><small>{l.detail}</small></span>
                <span>{kronor(l.buy)}</span>
              </li>
            ))}
            <li className="sum"><span><b>Summa</b><small>Hela rullar, reglar, skivor och askar. {kronor(cost.used)} går åt, resten blir över.</small></span><span>{kronor(cost.buy)}</span></li>
          </ul>
        </Section>
      )}
      {project.other && (
        <button type="button" className="button quiet" onClick={remakeOther}>
          Gör om {project.build === 'wood' ? 'plastversionen' : 'träversionen'} från den här
        </button>
      )}
      <Editor prices={prices} />
    </Dialog>
  );
}

