import type { MaterialId, Project } from '../core/types';
import type { Hardware } from '../connections/types';
import { SHEETS, SHELF_BOARDS, TIMBER, timberLabel } from '../library/stock';
import { isWoodTray, linerSize } from '../library/tray';
import { MATERIALS } from '../structure/materials';
import type { CutPlan } from './cuts';
import { duration, grams, num } from './format';
import type { PrintGroup } from './inventory';
import { hardwareLabel } from './specification';

/** Prices in kronor that the user can change. Filament is set with the printer. */
export interface Prices {
  /** Per metre, by timber id. */
  timber: Record<string, number>;
  /** Per sheet or shelf board, by its id. */
  sheet: Record<string, number>;
  screwsSmall: number;
  screwsBig: number;
  dowels: number;
  machineScrew: number;
  glue: number;
  silicone: number;
  /** Pond liner per metre of a roll that is 2 m wide. */
  liner: number;
  /** Oil or varnish: bare wood goes grey and mouldy under wet pots. */
  finish: number;
  /** Electricity per kWh. */
  power: number;
  /** Printed by a service instead of on an own printer. */
  service: boolean;
  /** What a printing service charges. */
  serviceStart: number;
  serviceGram: number;
  serviceHour: number;
}

export const DEFAULT_PRICES: Prices = {
  timber: Object.fromEntries(TIMBER.map((t) => [t.id, t.price])),
  sheet: Object.fromEntries([...SHEETS, ...SHELF_BOARDS].map((s) => [s.id, s.price])),
  screwsSmall: 45,
  screwsBig: 160,
  dowels: 45,
  machineScrew: 2.5,
  glue: 60,
  silicone: 90,
  liner: 139,
  finish: 150,
  power: 1.5,
  service: false,
  serviceStart: 29,
  serviceGram: 0.44,
  serviceHour: 25,
};

/** Pond liner is sold by the metre from a roll this wide, mm. */
const LINER_WIDTH = 2000;
const SMALL_PACK = 20;
const BIG_PACK = 100;
/** Power that a printer with a heated bed draws on average, kW. */
const PRINTER_POWER = 0.12;
/** Purge lines, supports and the odd failed print. */
const WASTE = 1.08;

export interface CostLine {
  label: string;
  detail: string;
  /** What has to be paid in the shop, in whole packs, lengths and rolls. */
  buy: number;
  /** The share that ends up in the stand. */
  used: number;
  kind: 'print' | 'wood' | 'other';
}

export interface Cost {
  lines: CostLine[];
  buy: number;
  used: number;
  grams: number;
  minutes: number;
}

/** Cheapest mix of small and large packs. */
function packs(count: number, p: Prices): { cost: number; text: string } {
  const big = Math.floor(count / BIG_PACK);
  const rest = count - big * BIG_PACK;
  const small = Math.ceil(rest / SMALL_PACK);
  const asSmall = small * p.screwsSmall;
  const oneMore = rest > 0 && asSmall > p.screwsBig;
  const n = big + (oneMore ? 1 : 0);
  const parts = [n > 0 ? `${n} ask med ${BIG_PACK}` : '', !oneMore && small > 0 ? `${small} ${small === 1 ? 'ask' : 'askar'} med ${SMALL_PACK}` : ''].filter(Boolean);
  return { cost: n * p.screwsBig + (oneMore ? 0 : asSmall), text: parts.join(' och ') };
}

export function mergePrices(own: Partial<Prices> | undefined): Prices {
  return { ...DEFAULT_PRICES, ...own, timber: { ...DEFAULT_PRICES.timber, ...own?.timber }, sheet: { ...DEFAULT_PRICES.sheet, ...own?.sheet } };
}

export function costOf(project: Project, groups: PrintGroup[], plan: CutPlan, hardware: Hardware[], prices: Prices): Cost {
  const lines: CostLine[] = [];
  let gramsTotal = 0;
  let minutes = 0;
  const byMaterial = new Map<MaterialId, number>();
  for (const g of groups) {
    const n = g.items.length;
    byMaterial.set(g.material, (byMaterial.get(g.material) ?? 0) + g.estimate.grams * n);
    gramsTotal += g.estimate.grams * n;
    minutes += g.estimate.minutes * n;
  }
  if (prices.service && gramsTotal > 0) {
    const fee = prices.serviceStart + gramsTotal * prices.serviceGram + (minutes / 60) * prices.serviceHour;
    lines.push({ kind: 'print', label: 'Utskrift hos en tjänst', detail: `${grams(gramsTotal)}, ${duration(minutes)}. Frakt tillkommer.`, buy: fee, used: fee });
  }
  for (const [id, weight] of prices.service ? [] : byMaterial) {
    const rolls = Math.ceil((weight * WASTE) / 1000);
    lines.push({ kind: 'print', label: `Filament ${MATERIALS[id].label}`, detail: `${grams(weight)}, köp ${rolls} ${rolls === 1 ? 'rulle' : 'rullar'} på 1 kg`, buy: rolls * project.printer.filamentPrice, used: (weight / 1000) * project.printer.filamentPrice });
  }
  if (minutes > 0 && !prices.service) {
    const kwh = (minutes / 60) * PRINTER_POWER;
    lines.push({ kind: 'print', label: 'El till skrivaren', detail: `${num(kwh, 0)} kWh`, buy: kwh * prices.power, used: kwh * prices.power });
  }
  for (const b of plan.boards) {
    const metres = (b.boards.length * b.timber.length) / 1000;
    const used = b.boards.flat().reduce((s, p) => s + p.length, 0) / 1000;
    const price = prices.timber[b.timber.id];
    lines.push({ kind: 'wood', label: `Regel ${timberLabel(b.timber)} mm`, detail: `${b.boards.length} st à ${num(b.timber.length / 1000)} m, använder ${num(used)} m`, buy: metres * price, used: used * price });
  }
  for (const s of plan.sheets) {
    const area = (s.sheet.width * s.sheet.length) / 1e6;
    lines.push({ kind: 'wood', label: `${s.sheet.label} ${s.sheet.thickness} mm`, detail: `${s.count} ${s.count === 1 ? 'skiva' : 'skivor'} ${s.sheet.width} × ${s.sheet.length} mm, använder ${num((s.used / (area * s.count)) * 100, 0)} %`, buy: s.count * s.price, used: (s.used / area) * s.price });
  }
  for (const h of hardware) {
    if (h.kind === 'woodscrew') {
      const p = packs(h.count, prices);
      lines.push({ kind: 'other', label: hardwareLabel(h), detail: `${h.count} st, ${p.text}`, buy: p.cost, used: (h.count / BIG_PACK) * prices.screwsBig });
    } else if (h.kind !== 'dowel') {
      const cost = h.count * prices.machineScrew * (h.kind === 'nut' ? 0.4 : 1);
      lines.push({ kind: 'other', label: hardwareLabel(h), detail: `${h.count} st`, buy: cost, used: cost });
    }
  }
  if (plan.cuts.length > 0 && prices.finish > 0) lines.push({ kind: 'other', label: 'Olja eller lack', detail: 'en liten burk, trä tål inte att stå blött', buy: prices.finish, used: prices.finish / 2 });
  const trays = project.components.filter(isWoodTray);
  const dowels = hardware.filter((h) => h.kind === 'dowel').reduce((s, h) => s + h.count, 0);
  if (dowels > 0) lines.push({ kind: 'other', label: 'Trädymling', detail: `${dowels} st`, buy: prices.dowels, used: prices.dowels / 2 });
  const glued = groups.some((g) => g.items.some((i) => /del \d/.test(i.part.label)));
  if (dowels > 0 || glued || trays.length > 0) lines.push({ kind: 'other', label: glued && dowels === 0 && trays.length === 0 ? 'Plastlim' : 'Lim', detail: 'en flaska', buy: prices.glue, used: prices.glue / 2 });
  if (trays.length > 0) {
    // Laid side by side along the roll, turned the way that needs least.
    const need = trays.reduce((s, c) => s + Math.min(...linerSize(c.params).filter((_, i, a) => a[1 - i] <= LINER_WIDTH)), 0) / 1000;
    const metres = Math.ceil(need - 0.02);
    lines.push({ kind: 'wood', label: 'Dammduk 0,5 mm', detail: `${metres} m från rulle, 2 m bred`, buy: metres * prices.liner, used: trays.reduce((s, c) => s + (linerSize(c.params)[0] * linerSize(c.params)[1]) / 1e6, 0) * (prices.liner / 2) });
    lines.push({ kind: 'other', label: 'Våtrumssilikon', detail: 'runt stolpar och hörn i botten', buy: prices.silicone, used: prices.silicone / 2 });
  }
  const tray = project.components.find((c) => c.type === 'platform' && c.make !== 'wood' && c.params.lip > 0 && c.params.drainage === 'none');
  if (tray && groups.some((g) => g.items.some((i) => i.owner === tray.id && i.part.label))) lines.push({ kind: 'other', label: 'Våtrumssilikon', detail: 'till skarvarna i botten', buy: prices.silicone, used: prices.silicone / 2 });
  const sum = (key: 'buy' | 'used'): number => lines.reduce((s, l) => s + l[key], 0);
  return {
    lines,
    buy: sum('buy'),
    used: sum('used'),
    grams: gramsTotal,
    minutes,
  };
}
