import type { Component, Project } from '../core/types';
import type { Assembly } from '../connections/types';
import { plateRects } from '../library/plateShape';
import { isWoodTray, rimPieces, TRAY } from '../library/tray';
import { isWood, SHEETS, sheetFor, SHELF_BOARDS, timberFor, timberLabel, TIMBER, type Sheet, type Timber } from '../library/stock';

/** Width of a saw cut, mm. */
const KERF = 3;
/** Sawn off the ends of a new length, which are seldom clean or square, mm. */
const TRIM = 10;

/** Equal pieces to be sawn. */
export interface Cut {
  /** Letter written on the piece and used in the building guide. */
  mark: string;
  kind: 'bar' | 'sheet';
  name: string;
  /** Component id for each piece. The strips around a tray all belong to it. */
  owners: string[];
  /** What it is cut from, such as "Regel 45 × 45". */
  stock: string;
  timber?: Timber;
  sheet?: Sheet;
  /** Sizes in millimetres: length, or length and width. */
  length: number;
  width?: number;
  notes: string[];
}

export interface BoardPlan {
  timber: Timber;
  /** Pieces on each length, longest first. */
  boards: { mark: string; length: number }[][];
}

export interface SheetPlan {
  sheet: Sheet;
  count: number;
  /** Kronor for one. */
  price: number;
  /** Area of the pieces, m². */
  used: number;
}

export interface CutPlan {
  cuts: Cut[];
  boards: BoardPlan[];
  sheets: SheetPlan[];
  /** Pieces longer or wider than what can be bought. */
  tooLong: Cut[];
}

const letters = (i: number): string => (i < 26 ? String.fromCharCode(65 + i) : letters(Math.floor(i / 26) - 1) + letters(i % 26));

/** Timber closest to an odd size, so that the list never leaves a part out. */
const nearestTimber = (w: number, h: number): Timber => {
  const [a, b] = [Math.min(w, h), Math.max(w, h)];
  return timberFor(w, h) ?? TIMBER.reduce((x, t) => (Math.abs(t.a - a) + Math.abs(t.b - b) < Math.abs(x.a - a) + Math.abs(x.b - b) ? t : x));
};
const nearestSheet = (t: number): Sheet => sheetFor(t) ?? SHEETS.reduce((x, s) => (Math.abs(s.thickness - t) < Math.abs(x.thickness - t) ? s : x));

function cutOf(c: Component, assembly: Assembly): Omit<Cut, 'mark' | 'owners' | 'name'> | null {
  if (c.type === 'platform') {
    const sheet = nearestSheet(c.params.thickness);
    const { width: w, depth: d } = c.params;
    const notes: string[] = [];
    if (plateRects(c.params).length > 1) {
      const nw = w - c.params.sideArm;
      const nd = d - c.params.backArm;
      notes.push(`Såga bort ett hörn på ${Math.round(nw)} × ${Math.round(nd)} mm`);
    }
    const through = assembly.connections.filter((r) => r.connection.kind === 'through' && r.connection.platform === c.id).length;
    if (through > 0) notes.push(`${through === 1 ? 'Ett urtag' : `${through} urtag`} för stolpar, rita av efter stolparna`);
    return { kind: 'sheet', stock: `Skiva ${sheet.thickness} mm`, sheet, length: Math.max(w, d), width: Math.min(w, d), notes };
  }
  if (c.type !== 'post' && c.type !== 'beam') return null;
  const [w, h] = c.type === 'post' ? [c.params.width, c.params.depth] : [c.params.width, c.params.height];
  const timber = nearestTimber(w, h);
  return { kind: 'bar', stock: `Regel ${timberLabel(timber)}`, timber, length: Math.round(c.params.length * 10) / 10, notes: [] };
}

/** First fit, longest first: close to the best packing for the few pieces of a stand. */
function packBoards(timber: Timber, pieces: { mark: string; length: number }[]): BoardPlan {
  const boards: { left: number; list: { mark: string; length: number }[] }[] = [];
  for (const p of pieces.slice().sort((a, b) => b.length - a.length)) {
    let board = boards.find((b) => b.left >= p.length);
    if (!board) {
      board = { left: timber.length - TRIM, list: [] };
      boards.push(board);
    }
    board.list.push(p);
    board.left -= p.length + KERF;
  }
  return { timber, boards: boards.map((b) => b.list) };
}

interface Piece {
  length: number;
  width: number;
}

const holds = (s: Sheet, p: Piece): boolean => p.length <= s.length && p.width <= s.width;

/** The cheapest way to buy the pieces of one thickness: one kind of board for all, or the best board for each. */
function buySheets(thickness: number, pieces: Piece[], priceOf: (s: Sheet) => number): SheetPlan[] {
  const stock = [...SHEETS, ...SHELF_BOARDS].filter((s) => s.thickness === thickness);
  const total = (plans: SheetPlan[]): number => plans.reduce((s, p) => s + p.count * p.price, 0);
  const choices = stock.filter((s) => pieces.every((p) => holds(s, p))).map((s) => [packSheets(s, priceOf(s), pieces)]);
  const each = new Map<Sheet, Piece[]>();
  for (const p of pieces) {
    const best = stock.filter((s) => holds(s, p)).reduce((a, b) => (priceOf(b) < priceOf(a) ? b : a));
    each.set(best, [...(each.get(best) ?? []), p]);
  }
  choices.push([...each].map(([s, list]) => packSheets(s, priceOf(s), list)));
  return choices.reduce((a, b) => (total(b) < total(a) ? b : a));
}

/** Rows of pieces across the sheet, widest first. Easy to saw, though not always the very best use. */
function packSheets(sheet: Sheet, price: number, pieces: Piece[]): SheetPlan {
  const rows: { sheet: number; height: number; left: number }[] = [];
  const free: number[] = [];
  const sorted = pieces.map((p) => (p.length <= sheet.width ? p : { length: p.width, width: p.length })).sort((a, b) => b.width - a.width);
  for (const p of sorted) {
    let row = rows.find((r) => r.height >= p.width && r.left >= p.length);
    if (!row) {
      let s = free.findIndex((f) => f >= p.width);
      if (s < 0) {
        free.push(sheet.length);
        s = free.length - 1;
      }
      free[s] -= p.width + KERF;
      row = { sheet: s, height: p.width, left: sheet.width };
      rows.push(row);
    }
    row.left -= p.length + KERF;
  }
  return { sheet, price, count: free.length, used: pieces.reduce((s, p) => s + (p.length * p.width) / 1e6, 0) };
}

/** The wooden parts as a list for the saw, and what has to be bought for it. */
export function planCuts(project: Pick<Project, 'components'>, assembly: Assembly, sheetPrices: Record<string, number> = {}): CutPlan {
  const cuts: Cut[] = [];
  const add = (cut: Omit<Cut, 'mark' | 'owners'>, owner: string): void => {
    const same = cuts.find((x) => x.stock === cut.stock && Math.abs(x.length - cut.length) < 0.6 && Math.abs((x.width ?? 0) - (cut.width ?? 0)) < 0.6 && x.notes.join() === cut.notes.join() && (x.name === 'Kantlist') === (cut.name === 'Kantlist'));
    if (same) same.owners.push(owner);
    else cuts.push({ ...cut, mark: '', owners: [owner] });
  };
  for (const c of project.components) {
    if (!isWood(c)) continue;
    const own = cutOf(c, assembly);
    if (own) add({ ...own, name: c.name }, c.id);
    if (!isWoodTray(c)) continue;
    const rim = nearestTimber(TRAY.rimWidth, TRAY.rimHeight);
    for (const l of rimPieces(c.params)) add({ kind: 'bar', name: 'Kantlist', stock: `Regel ${timberLabel(rim)}`, timber: rim, length: Math.round(l * 10) / 10, notes: [] }, c.id);
  }
  cuts.sort((a, b) => a.kind.localeCompare(b.kind) || a.stock.localeCompare(b.stock) || b.length - a.length);
  cuts.forEach((c, i) => {
    c.mark = letters(i);
    if (c.owners.length > 1) c.name = c.name.replace(/ \d+$/, '');
  });
  const fits = (c: Cut): boolean => (c.timber ? c.length <= c.timber.length - TRIM : c.sheet ? c.length <= c.sheet.length && (c.width ?? 0) <= c.sheet.width : true);
  const good = cuts.filter(fits);
  const boards = TIMBER.flatMap((t) => {
    const own = good.filter((c) => c.timber === t).flatMap((c) => c.owners.map(() => ({ mark: c.mark, length: c.length })));
    return own.length > 0 ? [packBoards(t, own)] : [];
  });
  const sheets = SHEETS.flatMap((s) => {
    const own = good.filter((c) => c.sheet === s).flatMap((c) => c.owners.map(() => ({ length: c.length, width: c.width ?? 0 })));
    return own.length > 0 ? buySheets(s.thickness, own, (x) => sheetPrices[x.id] ?? x.price) : [];
  });
  return { cuts, boards, sheets, tooLong: cuts.filter((c) => !fits(c)) };
}
