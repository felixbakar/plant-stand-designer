import { MATERIALS } from '../structure/materials';
import { duration, grams, kilos, kronor, metres, mm, num } from './format';
import { hardwareLabel, type SpecComponent, type Specification } from './specification';

/** Neutral table model shared by the text, CSV and PDF outputs. */
export interface Table {
  title: string;
  columns: string[];
  rows: string[][];
  /** Column indexes that hold numbers. */
  numeric?: number[];
  /** Relative column widths for the PDF. */
  widths?: number[];
}

const componentRows = (list: SpecComponent[], keys: string[]): string[][] =>
  list.map((c) => [
    c.name,
    ...keys.map((k) => {
      const d = c.dimensions.find((x) => x.label === k);
      return d ? num(d.value, 2) : '';
    }),
    num(c.position.x, 2), num(c.position.y, 2), num(c.position.z, 2),
    num(c.rotation.z, 2),
  ]);

export function specificationTables(s: Specification): Table[] {
  const place = ['X', 'Y', 'Z', 'Vridning °'];
  const tables: Table[] = [
    {
      title: 'Sammanfattning',
      columns: ['Uppgift', 'Värde'],
      widths: [2, 3],
      rows: [
        ['Total bredd', mm(s.overall.width)],
        ['Totalt djup', mm(s.overall.depth)],
        ['Total höjd', mm(s.overall.height)],
        ['Plattformar', `${s.counts.platforms} st`],
        ['Vertikala reglar', `${s.counts.posts} st`],
        ['Horisontella reglar', `${s.counts.beams} st`],
        ['Övriga komponenter', `${s.counts.other} st`],
        ['Tappar, kilar och sprintar', `${s.counts.connectors} st`],
        ['Byggs i', s.build === 'wood' ? (s.totals.grams > 0 ? 'Trä, med utskrivna fästen' : 'Trä') : s.material.label],
        ...(s.totals.grams > 0 ? [
          ['Plastvolym', `${num(s.totals.volume, 0)} cm³`],
          ['Filament', `${grams(s.totals.grams)}, ${metres(s.totals.metres)}`],
          ['Utskriftstid', duration(s.totals.minutes)],
        ] : []),
        ['Att köpa för', kronor(s.cost.buy)],
        ['Varav går åt', kronor(s.cost.used)],
        ['Växter, uppskattat', kilos(s.loads.plants)],
      ],
    },
    { title: 'Plattformar (mm)', columns: ['Namn', 'Bredd', 'Djup', 'Tjocklek', ...place], rows: componentRows(s.platforms, ['Bredd', 'Djup', 'Tjocklek']), numeric: [1, 2, 3, 4, 5, 6, 7], widths: [2.4, 1, 1, 1, 1, 1, 1, 1.2] },
    { title: 'Vertikala reglar (mm)', columns: ['Namn', 'Bredd', 'Djup', 'Höjd', ...place], rows: componentRows(s.posts, ['Bredd', 'Djup', 'Höjd']), numeric: [1, 2, 3, 4, 5, 6, 7], widths: [2.4, 1, 1, 1, 1, 1, 1, 1.2] },
    { title: 'Horisontella reglar (mm)', columns: ['Namn', 'Bredd', 'Höjd', 'Längd', ...place], rows: componentRows(s.beams, ['Bredd', 'Höjd', 'Längd']), numeric: [1, 2, 3, 4, 5, 6, 7], widths: [2.4, 1, 1, 1, 1, 1, 1, 1.2] },
    {
      title: 'Övriga komponenter (mm)',
      columns: ['Namn', 'Mått', 'X', 'Y', 'Z'],
      rows: s.other.map((c) => [c.name, c.dimensions.map((d) => `${d.label.toLowerCase()} ${num(d.value, 2)}`).join(', '), num(c.position.x, 2), num(c.position.y, 2), num(c.position.z, 2)]),
      numeric: [2, 3, 4],
      widths: [2, 5, 0.8, 0.8, 0.8],
    },
    {
      title: 'Anslutningar',
      columns: ['Antal', 'Plats', 'Typ', 'Mått'],
      rows: s.joints.map((j) => [String(j.count), j.kindLabel, j.label, j.dimensions.map((d) => `${d.label.toLowerCase()} ${d.value}`).join('; ')]),
      numeric: [0],
      widths: [0.6, 1.7, 1.9, 5],
    },
    {
      title: 'Kaplista',
      columns: ['Märk', 'Antal', 'Del', 'Virke', 'Längd', 'Bredd', 'Att tänka på'],
      rows: s.cuts.map((c) => [c.mark, String(c.count), c.name, c.stock, mm(c.length), c.width ? mm(c.width) : '', c.notes.join('. ')]),
      numeric: [1, 4, 5],
      widths: [0.7, 0.7, 2, 1.7, 1.1, 1.1, 3],
    },
    {
      title: 'Så kapas reglarna',
      columns: ['Virke', 'Längd', 'Bitar i mm'],
      rows: s.boards.map((b) => [b.stock, mm(b.length), b.pieces]),
      numeric: [1],
      widths: [1.6, 1, 6],
    },
    {
      title: 'Pris',
      columns: ['Vad', 'Mängd', 'Köp', 'Går åt'],
      rows: [...s.cost.lines.map((l) => [l.label, l.detail, kronor(l.buy), kronor(l.used)]), ['Summa', '', kronor(s.cost.buy), kronor(s.cost.used)]],
      numeric: [2, 3],
      widths: [2.4, 3.6, 1, 1],
    },
    {
      title: 'Skruv och beslag',
      columns: ['Antal', 'Artikel'],
      rows: s.hardware.map((h) => [String(h.count), hardwareLabel(h)]),
      numeric: [0],
      widths: [0.6, 5],
    },
    {
      title: 'Utskriftslista',
      columns: ['Nr', 'Antal', 'Del', 'Fil', 'Storlek på bädden', 'Vikt/st', 'Tid/st', 'Material'],
      rows: s.parts.map((p) => [String(p.number), String(p.count), p.name, p.file, `${num(p.size.x)} × ${num(p.size.y)} × ${num(p.size.z)}`, grams(p.each.grams), duration(p.each.minutes), MATERIALS[p.material].label]),
      numeric: [0, 1, 5, 6],
      widths: [0.5, 0.7, 2.2, 2.7, 1.9, 0.9, 1.3, 0.9],
    },
    {
      title: 'Belastning',
      columns: ['Platta', 'Växter', 'Mest på ett stöd', 'Fritt spann', 'Nedböjning ny', 'Efter flera år'],
      rows: s.loads.platforms.map((p) => [p.name, kilos(p.plants), p.perSupport ? kilos(p.perSupport, 1) : 'står på golvet', p.span ? mm(p.span, 0) : '–', mm(p.deflection, 2), mm(p.deflectionLater, 2)]),
      numeric: [1, 2, 3, 4, 5],
      widths: [2, 1, 1.4, 1, 1.2, 1.2],
    },
    {
      title: 'Belastning per stolpe',
      columns: ['Stolpe', 'Bär'],
      rows: s.loads.supports.map((p) => [p.name, kilos(p.load, 1)]),
      numeric: [1],
      widths: [3, 1],
    },
  ];
  return tables.filter((t) => t.rows.length > 0);
}

/** Plain text for the clipboard. */
export function specificationText(s: Specification): string {
  const out: string[] = [s.project, '='.repeat(s.project.length), ''];
  for (const t of specificationTables(s)) {
    out.push(t.title);
    if (t.columns.length === 2) {
      for (const r of t.rows) out.push(t.title === 'Skruv och beslag' ? `  ${r[0]} st ${r[1]}` : `  ${r[0]}: ${r[1]}`);
    } else {
      for (const r of t.rows) out.push(`  ${r[0]}: ${r.slice(1).map((v, i) => (v ? `${t.columns[i + 1]} ${v}` : '')).filter(Boolean).join(', ')}`);
    }
    out.push('');
  }
  out.push('Antaganden', ...s.loads.assumptions.map((a) => `  ${a}`));
  return out.join('\n');
}

/** Semicolon separated with decimal commas, which Swedish spreadsheets expect. */
export function specificationCsv(s: Specification): string {
  const cell = (v: string): string => (/[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const lines: string[] = [`Projekt;${cell(s.project)}`, `Skapad;${s.generatedAt}`, ''];
  for (const t of specificationTables(s)) {
    lines.push(cell(t.title), t.columns.map(cell).join(';'), ...t.rows.map((r) => r.map(cell).join(';')), '');
  }
  return `\ufeff${lines.join('\r\n')}`;
}

export const specificationJson = (s: Specification): string => JSON.stringify(s, null, 2);
