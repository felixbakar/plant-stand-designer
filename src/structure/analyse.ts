import { invertRigid, poseMatrix, round, transformBox, transformPoint } from '../core/math';
import type { Component, ComponentOf, Project } from '../core/types';
import type { Assembly } from '../connections/types';
import { definitionOf } from '../library/definitions';
import { plateCentre, plateOutline } from '../library/plateShape';
import { bearersOf, type Bearer } from './bearers';
import { findIssues } from './issues';
import { traceLoads, type LoadPath } from './loadPath';
import { isWood } from '../library/stock';
import { allowableStress, creepFactor, MATERIALS } from './materials';
import { solidFor, stuffOf, type Stuff } from './stuff';
import { convexHull, insideDistance, type Point } from './reactions';
import { barSection, plateSection } from './section';
import { plateSpans } from './spans';
import type { Analysis, BarCheck, PlatformCheck, Stability } from './types';

const ASSUMPTIONS = [
  'Överslag för jämförelse, inte ett hållfasthetsintyg. Provbelasta alltid med sandsäckar innan du ställer dit växter.',
  'Plattorna räknas som stela och jämnt belastade, stolparna som raka pelare med fri topp.',
  'Materialvärdena är typiska för välskrivna delar i torrt filament. Dålig lagervidhäftning kan halvera dem.',
  'Limmade skarvar räknas som hela. De är svagare än så, därför ska en skarv mitt i ett spann ha en bärregel eller stolpe under sig.',
  'Kvarstående last i flera år räknas in med krypning. Säkerhetsfaktor 2 ingår.',
  'Skruvars grepp i plast, stötar, barn och husdjur räknas inte med.',
];

const WOOD_ASSUMPTIONS = [
  ...ASSUMPTIONS.slice(0, 2),
  'Trä räknas som vanligt byggvirke utan stora kvistar, torrt och inomhus. Trä som står blött blir svagare och kan mögla.',
  ASSUMPTIONS[4],
  'Skruvarnas grepp, stötar, barn och husdjur räknas inte med. Förborra i ändträ.',
];

/** What the figures rest on. A stand may mix sawn and printed parts. */
const assumptionsFor = (components: Component[]): string[] => (components.length > 0 && components.every(isWood) ? WOOD_ASSUMPTIONS : components.some(isWood) ? [...WOOD_ASSUMPTIONS, ...ASSUMPTIONS.slice(2, 4)] : ASSUMPTIONS);

/** Rough weight for parts whose geometry has not been generated yet, kg. */
function roughWeight(c: Component, project: Project): number {
  const b = definitionOf(c.type).bounds(c.params as never);
  const v = (b.max[0] - b.min[0]) * (b.max[1] - b.min[1]) * (b.max[2] - b.min[2]);
  const fill = isWood(c) ? 1 : c.type === 'platform' ? 0.33 : 0.5;
  return (v / 1000) * fill * (stuffOf(c, project).density / 1000);
}

export function analyse(project: Project, assembly: Assembly, weights?: Map<string, number>): Analysis {
  const { components, printer, environment } = project;
  const weight = (id: string): number => {
    const known = weights?.get(id);
    if (known !== undefined) return known;
    const c = components.find((x) => x.id === id);
    return c ? roughWeight(c, project) : 0;
  };
  const path = traceLoads(components, assembly, weight);
  const t = environment.temperature;
  const materialOf = (c: Component): Stuff => stuffOf(c, project);

  /** Bending moment that beams take over from the plates they run along. */
  const shared = new Map<string, number>();
  const platforms = components
    .filter((c): c is ComponentOf<'platform'> => c.type === 'platform')
    .map((c) => checkPlatform(c, path, materialOf(c), t, environment.years, bearersOf(c, project, assembly), shared));

  const bending = hookMoments(components, assembly);
  const posts: BarCheck[] = [];
  const beams: BarCheck[] = [];
  for (const c of components) {
    const m = materialOf(c);
    const allow = allowableStress(m, t);
    const force = path.bars.get(c.id) ?? 0;
    if (c.type === 'post') {
      const s = barSection(Math.max(c.params.width, c.params.depth), Math.min(c.params.width, c.params.depth), solidFor(c, printer));
      const stress = Math.max(0, force) / s.area + ((bending.get(c.id) ?? 0) * s.edge) / s.inertia;
      const e = m.modulus / creepFactor(m, t, environment.years);
      // Free at the top (K = 2), safety factor 3 against buckling.
      const buckling = (Math.PI ** 2 * e * s.inertia) / (2 * c.params.length) ** 2 / 3;
      const own = weight(c.id) * 9.81;
      posts.push({ id: c.id, force, stress, buckling, utilisation: Math.max(stress / allow, force / buckling), carries: force > own * 1.05 + 0.05 });
    } else if (c.type === 'beam') {
      const s = barSection(c.params.width, c.params.height, solidFor(c, printer));
      const loads = path.beamLoads.get(c.id) ?? [];
      const half = c.params.length / 2;
      // Largest moment of point loads on a simply supported beam.
      let moment = 0;
      for (const at of loads) {
        let sum = 0;
        for (const l of loads) {
          const a = Math.min(l.t, at.t) + half;
          const b = half - Math.max(l.t, at.t);
          sum += (Math.max(0, l.force) * Math.max(0, a) * Math.max(0, b)) / (2 * half);
        }
        moment = Math.max(moment, sum);
      }
      moment += shared.get(c.id) ?? 0;
      const stress = (moment * s.edge) / s.inertia;
      beams.push({ id: c.id, force, stress, utilisation: stress / allow, carries: shared.has(c.id) || loads.length > 1 && loads.slice(1).some((l) => l.force > 0.05) });
    }
  }

  const analysis: Analysis = {
    plantLoad: components.reduce((s, c) => s + (c.type === 'platform' || c.type === 'hook' ? c.params.load : 0), 0),
    selfWeight: components.reduce((s, c) => s + weight(c.id), 0),
    allowable: allowableStress(MATERIALS[project.material], t),
    platforms,
    posts,
    beams,
    stability: components.length > 0 ? checkStability(components, path, weight) : null,
    issues: [],
    assumptions: assumptionsFor(components),
  };
  analysis.issues = findIssues(project, assembly, path, analysis);
  return analysis;
}

/** Bending moment in each post from the plants that hang on it, N mm. */
function hookMoments(components: Component[], assembly: Assembly): Map<string, number> {
  const sums = new Map<string, [number, number]>();
  for (const { connection: x } of assembly.connections) {
    if (x.kind !== 'flange') continue;
    const h = components.find((c) => c.id === x.owner);
    if (h?.type !== 'hook') continue;
    // The flange looks into the post, the arm points the other way.
    const m = h.params.load * 9.81 * (h.params.reach + 15);
    const [a, b] = sums.get(x.mate) ?? [0, 0];
    sums.set(x.mate, [a - x.frame[2] * m, b - x.frame[6] * m]);
  }
  return new Map([...sums].map(([id, [a, b]]) => [id, Math.hypot(a, b)]));
}

function checkPlatform(
  c: ComponentOf<'platform'>, path: LoadPath, m: Stuff, temp: number, years: number,
  bearers: Bearer[], shared: Map<string, number>,
): PlatformCheck {
  const entry = path.plates.get(c.id) ?? { supports: [], forces: [], total: 0 };
  const onGround = path.onGround.has(c.id);
  const inv = invertRigid(poseMatrix(c.position, c.rotation));
  const local = entry.supports.map((s): Point => {
    const p = transformPoint(inv, [s.x, s.y, c.position[2]]);
    return { x: p[0], y: p[1] };
  });
  const p = c.params;
  const spans = plateSpans(p, local);
  const load = p.load * 9.81;
  let stress = 0;
  let deflection = 0;
  if (!onGround && entry.supports.length > 0) {
    for (const [along, size, span, over] of [['x', p.width, spans.x, spans.overX], ['y', p.depth, spans.y, spans.overY]] as const) {
      const s = plateSection(isWood(c) ? { ...p, ribbed: false } : p, along);
      const w = load / size;
      const moment = Math.max((w * span * span) / 8, (w * over * over) / 2);
      // Plate and bearers bend together and share the load by their stiffness.
      const helping = bearers.filter((b) => b.along === along && b.length > span * 0.7);
      const inertia = s.inertia + helping.reduce((sum, b) => sum + b.inertia, 0);
      for (const b of helping) shared.set(b.id, (shared.get(b.id) ?? 0) + (moment * b.inertia) / inertia);
      stress = Math.max(stress, (moment * s.edge) / inertia);
      deflection += Math.max((5 * w * span ** 4) / (384 * m.modulus * inertia), (w * over ** 4) / (8 * m.modulus * inertia));
    }
  }
  return {
    id: c.id,
    load: p.load,
    total: entry.total,
    supports: entry.supports.map((s, i) => ({ ...s, force: entry.forces[i] ?? 0 })),
    onGround,
    spanX: onGround ? 0 : spans.x,
    spanY: onGround ? 0 : spans.y,
    overhang: onGround ? 0 : spans.overhang,
    stress,
    utilisation: stress / allowableStress(m, temp),
    deflection,
    deflectionLater: deflection * creepFactor(m, temp, years),
  };
}

/** Height above a plate at which a potted plant has its centre of gravity. */
const PLANT_CENTRE = 110;

function checkStability(components: Component[], path: LoadPath, weight: (id: string) => number): Stability {
  let sum = 0;
  const c = [0, 0, 0];
  const base: Point[] = [];
  let top = -Infinity;
  for (const comp of components) {
    const m = poseMatrix(comp.position, comp.rotation);
    const b = transformBox(m, definitionOf(comp.type).bounds(comp.params as never));
    top = Math.max(top, b.max[2]);
    const mid = [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];
    if (comp.type === 'platform') {
      const [cx, cy] = plateCentre(comp.params);
      [mid[0], mid[1]] = transformPoint(m, [cx, cy, 0]);
    }
    const add = (kg: number, at: number[]): void => {
      sum += kg;
      for (let i = 0; i < 3; i++) c[i] += kg * at[i];
    };
    add(weight(comp.id), mid);
    if (comp.type === 'platform') add(comp.params.load, [mid[0], mid[1], b.max[2] + PLANT_CENTRE]);
    // A hanging plant pulls where it hangs, its weight a little below the hook.
    if (comp.type === 'hook') add(comp.params.load, transformPoint(m, [comp.params.reach, 0, -PLANT_CENTRE]));
    if (path.onGround.has(comp.id)) {
      const p = definitionOf(comp.type).bounds(comp.params as never);
      const feet = comp.type === 'platform' ? plateOutline(comp.params) : [p.min[0], p.max[0]].flatMap((x) => [p.min[1], p.max[1]].map((y): [number, number] => [x, y]));
      for (const [x, y] of feet) {
        const w = transformPoint(m, [x, y, p.min[2]]);
        base.push({ x: w[0], y: w[1] });
      }
    }
  }
  const centre: [number, number, number] = [c[0] / sum, c[1] / sum, c[2] / sum - path.floor];
  const hull = convexHull(base);
  const inside = insideDistance({ x: centre[0], y: centre[1] }, hull);
  const height = top - path.floor;
  const xs = hull.map((p) => p.x);
  const ys = hull.map((p) => p.y);
  return {
    centre,
    tipAngle: round((Math.atan2(inside, centre[2]) * 180) / Math.PI, 1),
    tipForce: Math.max(0, (sum * 9.81 * inside) / height),
    height,
    baseWidth: Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)),
  };
}
