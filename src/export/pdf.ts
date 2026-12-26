import { degrees, PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage, type RGB } from 'pdf-lib';
import type { Component } from '../core/types';
import { drawView, type Drawing, type ViewName } from './drawing';
import type { GuideStep } from '../model/guide';
import { hardwareLabel, type Specification } from './specification';
import { specificationTables, type Table } from './tables';

const A4: [number, number] = [595.28, 841.89];
const MARGIN = 42;
const INK = rgb(0.07, 0.17, 0.15);
const SOFT = rgb(0.38, 0.46, 0.44);
const LINE = rgb(0.8, 0.85, 0.83);
const DIM = rgb(0.13, 0.27, 0.78);
const FILL: Partial<Record<Component['type'], RGB>> = {
  platform: rgb(0.9, 0.93, 0.92),
  post: rgb(0.8, 0.87, 0.85),
  beam: rgb(0.86, 0.9, 0.88),
};

/** Characters outside the standard PDF fonts are replaced, never dropped silently. */
const safe = (s: string): string =>
  s.replace(/−/g, '-').replace(/≈/g, 'ca ').replace(/→/g, 'till').replace(/[^\u0020-\u007e\u00a0-\u00ff\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u2026]/g, '?');

class Layout {
  page!: PDFPage;
  y = 0;
  private pages: PDFPage[] = [];

  constructor(readonly doc: PDFDocument, readonly font: PDFFont, readonly bold: PDFFont, private readonly footer: string) {
    this.newPage();
  }

  newPage(): void {
    this.page = this.doc.addPage(A4);
    this.pages.push(this.page);
    this.y = A4[1] - MARGIN;
  }

  need(height: number): void {
    if (this.y - height < MARGIN + 18) this.newPage();
  }

  text(s: string, x: number, size: number, options: { font?: PDFFont; color?: RGB; width?: number; right?: boolean } = {}): void {
    const font = options.font ?? this.font;
    const t = safe(s);
    const dx = options.right && options.width ? options.width - font.widthOfTextAtSize(t, size) : 0;
    this.page.drawText(t, { x: x + dx, y: this.y, size, font, color: options.color ?? INK });
  }

  wrap(s: string, width: number, size: number, font = this.font): string[] {
    const lines: string[] = [];
    let line = '';
    for (const raw of safe(s).split(' ')) {
      let word = raw;
      // Break words that are wider than the column, such as file names.
      while (font.widthOfTextAtSize(word, size) > width && word.length > 4) {
        let cut = word.length - 1;
        while (cut > 3 && font.widthOfTextAtSize(word.slice(0, cut), size) > width) cut--;
        if (line) lines.push(line);
        lines.push(word.slice(0, cut));
        line = '';
        word = word.slice(cut);
      }
      const next = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) > width && line) {
        lines.push(line);
        line = word;
      } else {
        line = next;
      }
    }
    lines.push(line);
    return lines;
  }

  paragraph(s: string, size = 9, color = INK): void {
    for (const line of this.wrap(s, A4[0] - 2 * MARGIN, size)) {
      this.need(size * 1.4);
      this.text(line, MARGIN, size, { color });
      this.y -= size * 1.4;
    }
  }

  finish(): void {
    this.pages.forEach((p, i) => {
      p.drawText(safe(this.footer), { x: MARGIN, y: 24, size: 7.5, font: this.font, color: SOFT });
      const n = `${i + 1} (${this.pages.length})`;
      p.drawText(n, { x: A4[0] - MARGIN - this.font.widthOfTextAtSize(n, 7.5), y: 24, size: 7.5, font: this.font, color: SOFT });
    });
  }
}

function drawTable(l: Layout, t: Table): void {
  const size = 8;
  const lead = 10.5;
  const full = A4[0] - 2 * MARGIN;
  const weights = t.widths ?? t.columns.map(() => 1);
  const sum = weights.reduce((a, b) => a + b, 0);
  const widths = weights.map((w) => (w / sum) * full);
  const xs = widths.map((_, i) => MARGIN + widths.slice(0, i).reduce((a, b) => a + b, 0));
  const right = (i: number): boolean => t.numeric?.includes(i) ?? false;

  const header = (): void => {
    const cells = t.columns.map((c, i) => l.wrap(c, widths[i] - 8, size, l.bold));
    const height = Math.max(...cells.map((c) => c.length)) * lead;
    const top = l.y;
    cells.forEach((lines, i) => {
      l.y = top;
      for (const line of lines) {
        l.text(line, xs[i], size, { font: l.bold, color: SOFT, width: widths[i] - 8, right: right(i) });
        l.y -= lead;
      }
    });
    l.y = top - height + 6;
    l.page.drawLine({ start: { x: MARGIN, y: l.y }, end: { x: A4[0] - MARGIN, y: l.y }, thickness: 0.8, color: INK });
    l.y -= lead;
  };

  l.need(70);
  l.text(t.title, MARGIN, 11.5, { font: l.bold });
  l.y -= 17;
  if (t.columns.length > 2 || t.numeric) header();
  for (const row of t.rows) {
    const cells = row.map((c, i) => l.wrap(c, widths[i] - 8, size));
    const height = Math.max(...cells.map((c) => c.length)) * lead + 3;
    if (l.y - height < MARGIN + 18) {
      l.newPage();
      header();
    }
    const top = l.y;
    cells.forEach((lines, i) => {
      l.y = top;
      for (const line of lines) {
        l.text(line, xs[i], size, { width: widths[i] - 8, right: right(i) });
        l.y -= lead;
      }
    });
    l.y = top - height + 7;
    l.page.drawLine({ start: { x: MARGIN, y: l.y }, end: { x: A4[0] - MARGIN, y: l.y }, thickness: 0.4, color: LINE });
    l.y -= lead - 0.5;
  }
  l.y -= 14;
}

/** Draws one orthographic view inside a rectangle. */
function drawDrawing(l: Layout, d: Drawing, x: number, y: number, w: number, h: number, scale: number): void {
  const pad = 26;
  const cx = x + pad + (w - 2 * pad - (d.max.x - d.min.x) * scale) / 2;
  const cy = y + pad;
  const px = (v: number): number => cx + (v - d.min.x) * scale;
  const py = (v: number): number => cy + (v - d.min.y) * scale;
  for (const s of d.shapes) {
    const path = s.outline.map((p, i) => `${i === 0 ? 'M' : 'L'} ${px(p.x).toFixed(2)} ${(-py(p.y)).toFixed(2)}`).join(' ');
    l.page.drawSvgPath(`${path} Z`, { x: 0, y: 0, color: FILL[s.type] ?? rgb(0.95, 0.9, 0.8), borderColor: INK, borderWidth: 0.5 });
  }
  const size = 7;
  for (const m of d.dimensions) {
    const vertical = Math.abs(m.from.x - m.to.x) < 1e-6;
    const off = 13 * Math.sign(m.offset);
    const a = { x: px(m.from.x) + (vertical ? off : 0), y: py(m.from.y) + (vertical ? 0 : off) };
    const b = { x: px(m.to.x) + (vertical ? off : 0), y: py(m.to.y) + (vertical ? 0 : off) };
    const thin = { thickness: 0.4, color: DIM };
    l.page.drawLine({ start: a, end: b, ...thin });
    for (const [p, q] of [[m.from, a], [m.to, b]] as const) {
      l.page.drawLine({ start: { x: px(p.x) + (vertical ? Math.sign(off) * 2 : 0), y: py(p.y) + (vertical ? 0 : Math.sign(off) * 2) }, end: { x: q.x + (vertical ? Math.sign(off) * 2 : 0), y: q.y + (vertical ? 0 : Math.sign(off) * 2) }, ...thin });
      l.page.drawLine({ start: { x: q.x - 1.8, y: q.y - 1.8 }, end: { x: q.x + 1.8, y: q.y + 1.8 }, thickness: 0.8, color: DIM });
    }
    const tw = l.font.widthOfTextAtSize(m.text, size);
    if (vertical) {
      l.page.drawText(m.text, { x: a.x + (off > 0 ? size + 1 : -2.5), y: (a.y + b.y) / 2 - tw / 2, size, font: l.font, color: DIM, rotate: degrees(90) });
    } else {
      l.page.drawText(m.text, { x: (a.x + b.x) / 2 - tw / 2, y: a.y - size - 1, size, font: l.font, color: DIM });
    }
  }
  l.page.drawText(safe(d.title), { x: x + 2, y: y + h - 9, size: 8, font: l.bold, color: SOFT });
}

export interface GuidePages {
  steps: { step: GuideStep; image?: Uint8Array }[];
  numbers: Map<string, (number | string)[]>;
}

/** Building guide with one picture per step. */
async function drawGuide(l: Layout, guide: GuidePages): Promise<void> {
  const size = 190;
  l.newPage();
  l.text('Montering', MARGIN, 15, { font: l.bold });
  l.y -= 26;
  for (const [i, { step, image }] of guide.steps.entries()) {
    l.need(size + 16);
    const top = l.y;
    if (image) {
      const png = await l.doc.embedPng(image);
      l.page.drawImage(png, { x: MARGIN, y: top - size + 10, width: size, height: size });
    }
    const x = MARGIN + size + 22;
    const width = A4[0] - MARGIN - x;
    l.text(`${i + 1}. ${step.title}`, x, 11.5, { font: l.bold });
    l.y -= 17;
    const used = new Map<number | string, number>();
    for (const id of [...step.components, ...step.connectors]) {
      for (const n of guide.numbers.get(id) ?? []) used.set(n, (used.get(n) ?? 0) + 1);
    }
    const parts = [...used].sort((a, b) => String(a[0]).localeCompare(String(b[0]), 'sv', { numeric: true })).map(([n, count]) => (typeof n === 'number' ? `${count} st nr ${n}` : `${count} st ${n}`));
    const line = (t: string, color = INK): void => {
      for (const row of l.wrap(t, width, 9)) {
        l.text(row, x, 9, { color });
        l.y -= 12.5;
      }
    };
    line(`Delar: ${parts.join(', ')}`, SOFT);
    if (step.hardware.length > 0) line(`Beslag: ${step.hardware.map((h) => `${h.count} st ${hardwareLabel(h).toLowerCase().replace(/ m(\d)/, ' M$1')}`).join(', ')}`, SOFT);
    l.y -= 4;
    for (const t of step.text) {
      line(t);
      l.y -= 2;
    }
    l.y = Math.min(l.y, top - size) - 10;
  }
}

/** Complete construction sheet: drawings, tables, loads and assumptions. */
export async function specificationPdf(s: Specification, components: Component[], image?: Uint8Array, guide?: GuidePages): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(s.project);
  doc.setCreator('Plant Stand Designer');
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const date = new Date(s.generatedAt).toLocaleDateString('sv-SE');
  const l = new Layout(doc, font, bold, `${s.project}, ${date}. Mått i millimeter.`);

  l.y -= 12;
  l.text(s.project, MARGIN, 20, { font: bold });
  l.y -= 16;
  l.text(`Konstruktionsspecifikation ${date}`, MARGIN, 9.5, { color: SOFT });
  l.y -= 14;

  if (components.length > 0) {
    const views = (['front', 'side', 'top'] as ViewName[]).map((v) => drawView(components, v));
    const full = A4[0] - 2 * MARGIN;
    const cell = { w: full / 2, h: 270 };
    const pad = 52;
    const scale = Math.min(...views.map((v) => Math.min((cell.w - pad) / (v.max.x - v.min.x || 1), (cell.h - pad) / (v.max.y - v.min.y || 1))));
    const top = l.y;
    drawDrawing(l, views[0], MARGIN, top - cell.h, cell.w, cell.h, scale);
    drawDrawing(l, views[1], MARGIN + cell.w, top - cell.h, cell.w, cell.h, scale);
    drawDrawing(l, views[2], MARGIN, top - 2 * cell.h, cell.w, cell.h, scale);
    if (image) {
      const png = await doc.embedPng(image);
      const fit = Math.min((cell.w - 10) / png.width, (cell.h - 20) / png.height);
      l.page.drawImage(png, { x: MARGIN + cell.w + (cell.w - png.width * fit) / 2, y: top - 2 * cell.h + (cell.h - png.height * fit) / 2, width: png.width * fit, height: png.height * fit });
    }
    l.newPage();
  }

  for (const t of specificationTables(s)) drawTable(l, t);

  if (guide && guide.steps.length > 0) {
    await drawGuide(l, guide);
    l.newPage();
  }
  if (s.loads.findings.length > 0) {
    l.need(50);
    l.text('Att kontrollera', MARGIN, 11.5, { font: bold });
    l.y -= 16;
    for (const f of s.loads.findings) l.paragraph(`${f.title}. ${f.detail}`);
    l.y -= 12;
  }
  l.need(60);
  l.text('Antaganden och begränsningar', MARGIN, 11.5, { font: bold });
  l.y -= 16;
  for (const a of s.loads.assumptions) l.paragraph(a);
  if (s.parts.length === 0) {
    l.finish();
    return doc.save();
  }
  l.y -= 12;
  l.need(60);
  l.text('Skrivarinställningar', MARGIN, 11.5, { font: bold });
  l.y -= 16;
  const p = s.printer;
  l.paragraph(`Lager ${p.layerHeight} mm, munstycke ${p.nozzle} mm, ${p.walls} väggar, ${p.infill} % fyllning. Spel ${p.tolerance} mm per sida för skjutpassning.`.replace(/(\d)\.(\d)/g, '$1,$2'));
  for (const note of [...new Set(s.parts.map((x) => `${x.name}: ${x.orientation}`))]) l.paragraph(note, 8.5, SOFT);
  l.finish();
  return doc.save();
}
