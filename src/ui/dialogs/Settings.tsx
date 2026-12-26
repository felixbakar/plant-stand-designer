import type { JSX } from 'react';
import type { PrinterSettings, ScrewSize } from '../../core/types';
import { DEFAULT_PRINTER, PRINTER_PRESETS } from '../../settings/defaults';
import { useProject } from '../../state/project';
import { useUi } from '../../state/ui';
import { Dialog } from '../controls/Dialog';
import { NumberField, Section, SelectField, ToggleField } from '../controls/fields';

export function SettingsDialog(): JSX.Element {
  const p = useProject((s) => s.project.printer);
  const theme = useUi((s) => s.theme);
  const grid = useUi((s) => s.grid);
  const { set } = useUi.getState();
  const patch = (v: Partial<PrinterSettings>): void => useProject.getState().change((x) => ({ printer: { ...x.printer, ...v } }), { tag: `printer:${Object.keys(v).join()}` });
  const bed = (i: number, v: number): void => patch({ bed: p.bed.map((x, k) => (k === i ? v : x)) as PrinterSettings['bed'] });
  const preset = PRINTER_PRESETS.find((x) => x.bed.every((v, i) => v === p.bed[i]))?.id ?? '';
  const num = (key: 'tolerance' | 'pressFactor' | 'looseFactor' | 'holeCompensation' | 'nozzle' | 'layerHeight' | 'walls' | 'infill' | 'flow' | 'filamentPrice', label: string, unit: string | undefined, min: number, max: number, step: number, hint?: string): JSX.Element => (
    <NumberField label={label} value={p[key]} unit={unit} min={min} max={max} step={step} hint={hint} onChange={(v) => patch({ [key]: v })} />
  );
  return (
    <Dialog title="Inställningar" footer={<button type="button" className="button quiet" onClick={() => patch(DEFAULT_PRINTER)}>Återställ skrivaren till standard</button>}>
      <Section title="Skrivare">
        <SelectField
          label="Modell"
          value={preset}
          mixed={preset === ''}
          options={PRINTER_PRESETS.map((x) => ({ value: x.id, label: x.label }))}
          onChange={(id) => patch({ bed: PRINTER_PRESETS.find((x) => x.id === id)!.bed })}
        />
        <div className="triple">
          <NumberField label="Bädd X" value={p.bed[0]} unit="mm" min={80} max={1000} step={1} onChange={(v) => bed(0, v)} />
          <NumberField label="Bädd Y" value={p.bed[1]} unit="mm" min={80} max={1000} step={1} onChange={(v) => bed(1, v)} />
          <NumberField label="Höjd Z" value={p.bed[2]} unit="mm" min={80} max={1000} step={1} onChange={(v) => bed(2, v)} />
        </div>
        <ToggleField label="Dela stora delar" value={p.autoSplit} hint="Plattor delas med laxstjärtar och långa reglar skarvas med tapp, så att allt ryms på bädden." onChange={(autoSplit) => patch({ autoSplit })} />
        <ToggleField label="Gravera delnummer" value={p.engrave} hint="Ett halv millimeter djupt nummer på en yta som inte syns när stället är monterat. Finns i STL-filerna men visas inte i 3D-vyn." onChange={(engrave) => patch({ engrave })} />
      </Section>
      <Section title="Toleranser">
        {num('tolerance', 'Spel per sida', 'mm', 0, 0.8, 0.05, 'Grundvärdet för delar som ska skjutas ihop.')}
        {num('pressFactor', 'Presspassning', '× spelet', 0, 1, 0.05)}
        {num('looseFactor', 'Lös passning', '× spelet', 1, 4, 0.05)}
        {num('holeCompensation', 'Extra på runda hål', 'mm', 0, 0.8, 0.05, 'Runda hål blir nästan alltid lite för små i FDM.')}
        <SelectField label="Skruv" value={p.screw} options={['M3', 'M4', 'M5'].map((s) => ({ value: s, label: s }))} onChange={(v) => patch({ screw: v as ScrewSize })} />
      </Section>
      <Section title="Utskrift">
        {num('nozzle', 'Munstycke', 'mm', 0.2, 1.2, 0.1)}
        {num('layerHeight', 'Lagerhöjd', 'mm', 0.08, 0.8, 0.04)}
        {num('walls', 'Väggar', 'st', 1, 12, 1)}
        {num('infill', 'Fyllning', '%', 5, 100, 5)}
        {num('flow', 'Snittflöde', 'mm³/s', 1, 40, 1, 'Styr uppskattad tid. En vanlig skrivare ligger på 4–6, en snabb på 9–15.')}
        {num('filamentPrice', 'Filament', 'kr/kg', 0, 2000, 10)}
      </Section>
      <Section title="Appen">
        <SelectField label="Utseende" value={theme} options={[{ value: 'auto', label: 'Som enheten' }, { value: 'light', label: 'Ljust' }, { value: 'dark', label: 'Mörkt' }]} onChange={(v) => set({ theme: v as 'auto' })} />
        <SelectField label="Rutnätets steg" value={String(grid)} options={[1, 2, 5, 10, 20].map((g) => ({ value: String(g), label: `${g} mm` }))} onChange={(v) => set({ grid: Number(v) })} />
        <p className="hint">Version {document.querySelector<HTMLMetaElement>('meta[name="build"]')?.content ?? 'under utveckling'}</p>
      </Section>
    </Dialog>
  );
}
