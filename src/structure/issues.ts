import { boxesOverlap, invertRigid, poseMatrix, transformBox, transformPoint, type Box3 } from '../core/math';
import type { Component, ComponentOf, Project } from '../core/types';
import type { Assembly } from '../connections/types';
import { definitionOf } from '../library/definitions';
import { plateRects } from '../library/plateShape';
import { seamLines } from '../geometry/split';
import { addBearer } from '../model/bearer';
import { addConsoles } from '../model/consoles';
import { bearersOf } from './bearers';
import { isWood } from '../library/stock';
import { isWoodTray } from '../library/tray';
import { isStanding, sticksOut } from '../model/insidePlate';
import { straightenPosts } from '../model/straighten';
import { engagement } from '../connections/builder';
import type { LoadPath } from './loadPath';
import { hookLimit } from './hook';
import { allowableStress, MATERIALS } from './materials';
import type { Analysis, Issue, Severity } from './types';

const mm = (v: number): string => `${Math.round(v)} mm`;
const kg = (n: number): string => `${(n / 9.81).toFixed(1).replace('.', ',')} kg`;

/** Turns the calculated figures into findings that a person can act on. */
export function findIssues(project: Project, assembly: Assembly, path: LoadPath, a: Analysis): Issue[] {
  const issues: Issue[] = [];
  const byId = new Map(project.components.map((c) => [c.id, c]));
  const push = (
    severity: Severity, kind: string, ids: string[], title: string, detail: string, fix?: Issue['fix'],
  ): void => void issues.push({ id: `${kind}:${ids.join(',')}`, severity, title, detail, components: ids, fix });

  supportIssues(project, path, a, byId, push);
  strengthIssues(a, byId, push);
  stabilityIssues(project, assembly, a, push);
  environmentIssues(project, push);
  jointIssues(assembly, byId, push);
  seamIssues(project, assembly, a, push);
  looseAccessories(project.components, assembly, push);
  trayIssues(project, push);
  hookIssues(project, push);
  halfHeldBeams(project.components, assembly, push);
  overlapIssues(project.components, assembly, push);
  crookedPosts(project.components, push);
  postsOutside(project.components, push);

  const rank: Record<Severity, number> = { error: 0, warning: 1, info: 2 };
  return issues.sort((x, y) => rank[x.severity] - rank[y.severity]);
}

type Push = (severity: Severity, kind: string, ids: string[], title: string, detail: string, fix?: Issue['fix']) => void;

function supportIssues(project: Project, path: LoadPath, a: Analysis, byId: Map<string, Component>, push: Push): void {
  const plateBelow = (p: ComponentOf<'platform'>): boolean =>
    project.components.some((c) => c.type === 'platform' && c.id !== p.id && c.position[2] + c.params.thickness < p.position[2] - 20);

  for (const check of a.platforms) {
    if (check.onGround) continue;
    const c = byId.get(check.id) as ComponentOf<'platform'>;
    const canPost = plateBelow(c);
    // A shelf that sticks out can be carried by the posts it already has.
    const consoles = check.supports.length > 0 && check.overhang > 60 && addConsoles(project.components, c.id).added.length > 0;
    const posts: Issue['fix'] = consoles ? { label: 'Bär upp utan nya stolpar', action: { type: 'consoles', platform: c.id } } : canPost ? { label: 'Lägg till hörnstolpar', action: { type: 'corner-posts', platform: c.id } } : undefined;
    if (check.supports.length === 0) {
      push('error', 'floating-plate', [c.id], `${c.name} svävar`, 'Inget håller upp plattan. Den behöver stolpar, reglar eller fästen.', posts);
      continue;
    }
    if (check.supports.length < 3) {
      push('error', 'few-supports', [c.id], `${c.name} har bara ${check.supports.length} stöd`, 'En platta behöver minst tre stöd som inte ligger på rad för att inte tippa.', posts);
      continue;
    }
    const lifting = check.supports.filter((s) => s.force < -0.5);
    if (lifting.length > 0) {
      push('error', 'uplift', [c.id], `${c.name} vill tippa`, `Tyngden ligger utanför stöden, så ${lifting.length === 1 ? 'ett stöd' : `${lifting.length} stöd`} måste hålla emot uppåt med ${kg(-Math.min(...lifting.map((s) => s.force)))}.`, posts);
    } else if (check.overhang > 0.3 * Math.min(c.params.width, c.params.depth)) {
      push('warning', 'overhang', [c.id], `${c.name} sticker ut ${mm(check.overhang)}`, 'Kanten utanför stolparna bär dåligt. Flytta ut stolparna eller lägg till stöd.', posts);
    }
  }
  for (const id of path.floating) {
    const c = byId.get(id)!;
    if (c.type === 'platform') continue;
    // Accessories are judged by their screws instead, see looseAccessories.
    if (ACCESSORIES.has(c.type)) continue;
    push('warning', 'floating', [id], `${c.name} hänger löst`, c.type === 'beam' ? 'Regelns ändar når inte fram till någon stolpe eller koppling.' : 'Delen står inte på golvet och vilar inte på någon annan del.', { label: 'Visa delen', action: { type: 'select', ids: [id] } });
  }
}

function strengthIssues(a: Analysis, byId: Map<string, Component>, push: Push): void {
  for (const check of a.platforms) {
    if (check.onGround || check.supports.length < 3) continue;
    const c = byId.get(check.id) as ComponentOf<'platform'>;
    const span = Math.max(check.spanX, check.spanY);
    const limit = Math.max(span, 1) / 200;
    const factor = Math.max(check.utilisation, Math.sqrt(check.deflectionLater / limit));
    const thicker = Math.min(60, Math.ceil(c.params.thickness * Math.min(2.2, Math.max(1.15, Math.cbrt(Math.max(check.utilisation, check.deflectionLater / limit)) * 1.08))));
    const fix: Issue['fix'] =
      thicker > c.params.thickness
        ? { label: `Gör plattan ${thicker} mm tjock`, action: { type: 'thicken', platform: c.id, thickness: thicker } }
        : { label: 'Lägg till mittstolpe', action: { type: 'centre-post', platform: c.id } };
    if (check.utilisation > 1) {
      push('error', 'plate-stress', [c.id], `${c.name} är överbelastad`, `Spänningen är ${(check.utilisation * 100).toFixed(0)} % av vad materialet klarar i längden.`, fix);
    } else if (factor > 1) {
      push('warning', 'plate-sag', [c.id], `${c.name} kommer att svikta`, `Beräknad nedböjning ${check.deflection.toFixed(1).replace('.', ',')} mm från början och ${check.deflectionLater.toFixed(1).replace('.', ',')} mm efter några år.`, fix);
    }
    // A long span that hardly bends is no reason to add more posts.
    if (span > 330 && check.deflectionLater > span / 400) {
      push('warning', 'long-span', [c.id], `Långt fritt spann på ${c.name}`, `${mm(span)} mellan stöden. En mittstolpe halverar spannet.`, { label: 'Lägg till mittstolpe', action: { type: 'centre-post', platform: c.id } });
    }
  }
  for (const check of a.posts) {
    const c = byId.get(check.id) as ComponentOf<'post'>;
    if (check.utilisation > 0.8) {
      const need = Math.ceil(Math.min(c.params.width, c.params.depth) * Math.max(1.12, check.utilisation ** 0.25 * 1.08));
      push(check.utilisation > 1 ? 'error' : 'warning', 'post', [c.id], `${c.name} är för klen`, `Bär ${kg(check.force)} men klarar ungefär ${kg(check.force / check.utilisation)} i längden.`, { label: `Gör stolpen ${need} mm`, action: { type: 'resize-post', post: c.id, width: need } });
    }
    const slender = c.params.length / Math.min(c.params.width, c.params.depth);
    if (slender > 16) push('warning', 'slender', [c.id], `${c.name} är lång och smal`, `Den är ${slender.toFixed(0)} gånger längre än den är bred och kan bukta ut. Håll dig under 16.`, { label: `Gör stolpen ${Math.ceil(c.params.length / 15)} mm`, action: { type: 'resize-post', post: c.id, width: Math.ceil(c.params.length / 15) } });
  }
  for (const check of a.beams) {
    if (check.utilisation <= 0.9) continue;
    const c = byId.get(check.id)!;
    push(check.utilisation > 1.1 ? 'error' : 'warning', 'beam', [c.id], `${c.name} böjs för mycket`, `Belastad till ${(check.utilisation * 100).toFixed(0)} % av vad materialet klarar. En högre regel hjälper mest.`);
  }
}

function stabilityIssues(project: Project, assembly: Assembly, a: Analysis, push: Push): void {
  const s = a.stability;
  if (!s || a.plantLoad + a.selfWeight === 0) return;
  // A stand that is screwed to the wall can not tip over.
  const anchored = assembly.connections.some((r) => {
    if (r.connection.kind !== 'flange') return false;
    const { owner } = r.connection;
    const b = project.components.find((c) => c.id === owner);
    return b?.type === 'bracket' && b.params.wall;
  });
  const wall: Issue['fix'] = { label: 'Lägg till väggfästen', action: { type: 'wall-brackets' } };
  if (anchored) {
    // Nothing to report.
  } else if (s.tipAngle < 5) {
    push('error', 'tipping', [], 'Stället välter lätt', `Det räcker med ${Math.max(0, s.tipAngle).toFixed(0)}° lutning. Bredda foten, flytta de tunga växterna längst ner eller fäst stället i väggen.`, wall);
  } else if (s.tipAngle < 12) {
    push('warning', 'tipping', [], 'Fäst stället i väggen', `Det välter vid ${s.tipAngle.toFixed(0)}° lutning eller när någon drar med ${kg(s.tipForce)} högst upp.`, wall);
  } else if (s.height > 4 * s.baseWidth) {
    push('warning', 'tall', [], 'Högt och smalt', `Höjden är ${(s.height / s.baseWidth).toFixed(1).replace('.', ',')} gånger basens bredd. Fäst stället i väggen.`, wall);
  }

  // Racking: every storey with posts needs something stiff in both directions.
  const storeys = assembly.connections.filter((r) => r.connection.kind === 'stack' || r.connection.kind === 'post-platform').length;
  if (storeys < 4) return;
  const braces = { x: false, y: false };
  for (const c of project.components) {
    if (c.type !== 'beam' && c.type !== 'bracket' && c.type !== 'brace') continue;
    const quarter = Math.abs(Math.round(c.rotation[2] / 90)) % 2 === 1;
    braces[quarter ? 'y' : 'x'] = true;
  }
  const missing = (['x', 'y'] as const).filter((k) => !braces[k]);
  if (missing.length > 0) {
    const axis = missing[0];
    push('info', 'racking', [], 'Kan gunga i sidled', `${missing.length === 2 ? 'Inget stagar stolparna' : axis === 'x' ? 'Inget stagar åt höger och vänster' : 'Inget stagar framåt och bakåt'}. Reglar mellan stolparna gör stället stadigare.`, { label: 'Lägg till reglar', action: { type: 'side-beams', axis } });
  }
}

function environmentIssues(project: Project, push: Push): void {
  const m = MATERIALS[project.material];
  const { temperature, humid } = project.environment;
  const lamps = project.components.filter((c) => c.type === 'ledMount');
  const near = lamps.length > 0 ? Math.max(temperature, 45) : temperature;
  if (near > m.softens - 12) {
    push('error', 'heat', lamps.map((l) => l.id), `${m.label} blir för mjukt`, `Vid ${near} °C är det nära mjukningspunkten på ${m.softens} °C. ${lamps.length > 0 ? 'LED-profiler blir ofta 40–50 °C varma.' : ''}`.trim(), { label: 'Byt till PETG', action: { type: 'material', material: near > 60 ? 'asa' : 'petg' } });
  } else if (project.material === 'pla') {
    push('warning', 'pla-creep', [], 'PLA kryper under ständig last', 'Delarna böjer sig sakta i månader. PETG eller ASA håller formen bättre.', { label: 'Byt till PETG', action: { type: 'material', material: 'petg' } });
  }
  if (humid && m.water === 'poor') {
    push('warning', 'moisture', [], `${m.label} suger åt sig fukt`, 'Materialet blir mjukare och ändrar mått intill blöt jord.', { label: 'Byt till PETG', action: { type: 'material', material: 'petg' } });
  }
}

const ACCESSORIES = new Set<Component['type']>(['cableClip', 'ledMount', 'bracket', 'brace', 'foot', 'hook']);

/** Brackets, clips and feet that do not touch anything they can be screwed to. */
function looseAccessories(components: Component[], assembly: Assembly, push: Push): void {
  const wanted = (c: Component): number => ((c.type === 'bracket' && !c.params.wall) || c.type === 'brace' ? 2 : 1);
  for (const c of components) {
    if (!ACCESSORIES.has(c.type)) continue;
    const held = assembly.connections.filter((r) => r.connection.kind === 'flange' && r.connection.owner === c.id).length;
    if (held >= wanted(c)) continue;
    push('warning', 'unattached', [c.id], held === 0 ? `${c.name} sitter inte fast` : `${c.name} sitter bara fast på ena sidan`, 'Dra den så att skruvytan ligger an mot en stolpe, regel eller platta.', { label: 'Visa delen', action: { type: 'select', ids: [c.id] } });
  }
}

/** Joint features that eat into each other. */
function jointIssues(assembly: Assembly, byId: Map<string, Component>, push: Push): void {
  /** Heights that keep a beam clear of the tenons in all its posts. */
  const crowded = new Map<string, { posts: string[]; min: number; max: number; clear: number }>();
  for (const r of assembly.connections) {
    const c = r.connection;
    if (c.kind !== 'tee') continue;
    const host = byId.get(c.host);
    const beam = byId.get(c.bar.id);
    if (host?.type !== 'post' || beam?.type !== 'beam') continue;
    const z = c.frame[11] - host.position[2];
    const half = beam.params.height / 2;
    const { length } = host.params;
    const eng = isWood(host) || isWood(beam) ? 8 : engagement(Math.min(host.params.width, host.params.depth), length) + 1;
    const joined = (end: string): boolean =>
      assembly.connections.some((o) => (o.connection.kind === 'stack' && [o.connection.lower, o.connection.upper].some((e) => e.id === host.id && e.end.id === end)) || (o.connection.kind === 'post-platform' && o.connection.bar.id === host.id && o.connection.bar.end.id === end));
    const top = joined('top');
    const bottom = joined('bottom');
    const x = crowded.get(beam.id) ?? { posts: [], min: -Infinity, max: Infinity, clear: 0 };
    const clear = Math.ceil(eng + 2);
    x.min = Math.max(x.min, host.position[2] + (bottom ? clear : 0));
    x.max = Math.min(x.max, host.position[2] + length - (top ? clear : 0) - beam.params.height);
    if ((top && z + half > length - eng) || (bottom && z - half < eng)) {
      x.posts.push(host.id);
      x.clear = Math.max(x.clear, clear);
    }
    crowded.set(beam.id, x);
  }
  for (const [id, x] of crowded) {
    if (x.posts.length === 0) continue;
    const beam = byId.get(id)!;
    const z = Math.min(x.max, Math.max(x.min, beam.position[2]));
    const fix: Issue['fix'] = x.min <= x.max
      ? { label: `Flytta regeln ${mm(Math.abs(z - beam.position[2]))} ${z < beam.position[2] ? 'ner' : 'upp'}`, action: { type: 'move-beam', beam: id, z } }
      : { label: 'Visa delarna', action: { type: 'select', ids: [id] } };
    push('warning', 'crowded', [id, ...x.posts], `${beam.name} sitter för nära stolpens ände`, `${isWood(beam) ? 'Skruvarna i stolpens ände och i regeln kan mötas.' : 'Tappen i stolpen och regelns tapp krockar.'} Regeln behöver sitta minst ${mm(x.clear)} från plattan.`, fix);
  }
}

/** Hooks with a heavier plant than the arm or its upper screw should hold for years. */
function hookIssues(project: Project, push: Push): void {
  for (const c of project.components) {
    if (c.type !== 'hook' || c.params.load <= 0) continue;
    const allow = allowableStress(MATERIALS[c.material ?? project.material], project.environment.temperature);
    const safe = hookLimit(c.params, allow);
    if (c.params.load <= safe) continue;
    push(c.params.load > safe * 1.5 ? 'error' : 'warning', 'hook', [c.id], `${c.name} har för tung växt`, `Den här kroken bör inte bära mer än ungefär ${safe.toFixed(1).replace('.', ',')} kg i längden. Gör armen tjockare eller högre, eller häng växten närmare stolpen.`, { label: 'Visa delen', action: { type: 'select', ids: [c.id] } });
  }
}

/** Glued seams that hang free between the supports. */
function seamIssues(project: Project, assembly: Assembly, a: Analysis, push: Push): void {
  if (!project.printer.autoSplit) return;
  for (const check of a.platforms) {
    const c = project.components.find((x) => x.id === check.id);
    if (c?.type !== 'platform' || isWood(c) || check.onGround || check.supports.length < 3) continue;
    const inv = invertRigid(poseMatrix(c.position, c.rotation));
    const supports = check.supports.map((s) => transformPoint(inv, [s.x, s.y, c.position[2]]));
    const bearers = bearersOf(c, project, assembly);
    const seams = seamLines(c.params, assembly.features.get(c.id)?.seats ?? [], project.printer.bed);
    const free = seams.filter((s) => {
      // A bearer across the seam, or a post close to it, carries both sides.
      if (bearers.some((b) => (b.along === 'x') === (s.axis === 0))) return false;
      return !supports.some((p) => Math.abs(p[s.axis] - s.at) < 45 && p[1 - s.axis] > s.along[0] && p[1 - s.axis] < s.along[1]);
    });
    if (free.length === 0) continue;
    const possible = addBearer(project.components, c.id).added.length > 0;
    push('warning', 'seams', [c.id], `${free.length === 1 ? 'En skarv' : `${free.length} skarvar`} i ${c.name} saknar stöd`, `Plattan skrivs ut i flera delar, och limfogarna mitt i spannet är svagast. ${possible ? 'En bärregel i ett spår under plattan bär över dem.' : 'Ställ en stolpe under skarven.'}`, possible ? { label: 'Lägg till bärregel', action: { type: 'bearer', platform: c.id } } : { label: 'Lägg till mittstolpe', action: { type: 'centre-post', platform: c.id } });
  }
}

/** Trays that are printed in pieces do not hold water by themselves. */
function trayIssues(project: Project, push: Push): void {
  const [bx, by] = project.printer.bed;
  for (const c of project.components) {
    if (c.type !== 'platform' || isWood(c) || c.params.lip <= 0 || c.params.drainage !== 'none' || !project.printer.autoSplit) continue;
    const { width: w, depth: d } = c.params;
    const fits = (w <= bx - 8 && d <= by - 8) || (w <= by - 8 && d <= bx - 8);
    if (!fits) push('info', 'tray-seams', [c.id], `Täta skarvarna i ${c.name}`, 'Den är större än skrivbädden och skrivs ut i delar. Limma ihop dem, stryk våtrumssilikon i skarvarna och provfyll med vatten innan den används.');
  }
}

/** Posts that stick out over the edge of the plate they stand on. */
function postsOutside(components: Component[], push: Push): void {
  const out = components.filter(isStanding).map((p) => ({ p, by: sticksOut(p, components) })).filter((x) => x.by > 0.5);
  if (out.length === 0) return;
  const one = out.length === 1;
  const inRim = components.some(isWoodTray);
  push('warning', 'outside', out.map((x) => x.p.id), one ? `${out[0].p.name} står ${mm(Math.max(1, out[0].by))} för långt ut` : `${out.length} stolpar står för långt ut`, inRim ? 'Stolpen går ut över kanten eller in i kantlisten. Flytta in den så att hela stolpen står på plattan, innanför listen.' : 'Stolpen går utanför kanten på plattan, så fogen och kanten blir svagare där. Flytta in den så att hela stolpen står på plattan.', { label: one ? 'Flytta in stolpen' : 'Flytta in stolparna', action: { type: 'bring-in', posts: out.map((x) => x.p.id) } });
}

/** Posts a few millimetres out of line, which is hard to see in the 3D view. */
function crookedPosts(components: Component[], push: Push): void {
  const { moved } = straightenPosts(components);
  if (moved.length === 0) return;
  const names = moved.map((id) => components.find((c) => c.id === id)!.name);
  const one = moved.length === 1;
  push('warning', 'crooked', moved, one ? `${names[0]} står lite snett` : `${moved.length} stolpar står lite snett`, `${one ? 'Den är' : 'De är'} några millimeter ur linje med de andra, så reglar och hyllplan passar sämre. ${one ? '' : `Det gäller ${names.join(', ')}. `}Reglar och tillbehör följer med när du rätar upp.`, { label: one ? 'Räta upp stolpen' : 'Räta upp stolparna', action: { type: 'straighten' } });
}

/** Beams that reach a post at one end only. */
function halfHeldBeams(components: Component[], assembly: Assembly, push: Push): void {
  for (const c of components) {
    if (c.type !== 'beam') continue;
    const mine = assembly.connections.filter((r) => r.connection.members.includes(c.id)).map((r) => r.connection);
    if (mine.some((x) => x.kind === 'beam-platform')) continue;
    const ends = mine.filter((x) => (x.kind === 'tee' && x.bar.id === c.id) || x.kind === 'socket' || x.kind === 'splice').length;
    if (ends !== 1) continue;
    push('warning', 'half-held', [c.id], `${c.name} sitter bara i ena änden`, 'Fogen i andra änden saknas, så regeln stagar inget. Passa in den mellan två stolpar.', { label: 'Visa delen', action: { type: 'select', ids: [c.id] } });
  }
}

/** Components that occupy the same space without a joint between them. */
function overlapIssues(components: Component[], assembly: Assembly, push: Push): void {
  const joined = new Set<string>();
  for (const r of assembly.connections) {
    const m = r.connection.members;
    for (const a of m) for (const b of m) if (a !== b) joined.add(`${a}|${b}`);
  }
  // An L-shaped plate is two boxes; its cut-out is free space.
  const boxes = components.map((c): Box3[] => {
    const b = definitionOf(c.type).bounds(c.params as never);
    const own = c.type === 'platform' ? plateRects(c.params).map((r): Box3 => ({ min: [r[0], r[2], 0], max: [r[1], r[3], c.params.thickness] })) : [b];
    return own.map((x) => transformBox(poseMatrix(c.position, c.rotation), x));
  });
  // Brackets and clips are mostly empty space; their bounds say little.
  const solid = (c: Component): boolean => c.type === 'platform' || c.type === 'post' || c.type === 'beam' || c.type === 'spacer' || c.type === 'coupling';
  const square = (c: Component): boolean => c.rotation.every((r) => Math.abs(r % 90) < 0.01);
  for (let i = 0; i < components.length; i++) {
    for (let j = i + 1; j < components.length; j++) {
      const a = components[i];
      const b = components[j];
      if (!solid(a) || !solid(b) || !square(a) || !square(b)) continue;
      if (joined.has(`${a.id}|${b.id}`) || !boxes[i].some((x) => boxes[j].some((y) => boxesOverlap(x, y, 1)))) continue;
      push('warning', 'overlap', [a.id, b.id], `${a.name} och ${b.name} krockar`, 'Delarna tar upp samma plats utan att sitta ihop. Flytta den ena.', { label: 'Visa delarna', action: { type: 'select', ids: [a.id, b.id] } });
    }
  }
}
