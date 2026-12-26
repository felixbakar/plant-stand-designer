import { boxCenter, poseMatrix, transformBox, type Vec3 } from '../core/math';
import type { Component } from '../core/types';
import type { Assembly, Hardware, ResolvedConnection } from '../connections/types';
import { definitionOf } from '../library/definitions';
import { isWood } from '../library/stock';
import { isWoodTray, trayHardware } from '../library/tray';
import { isPlatform, levelsOf } from './operations';

export interface GuideStep {
  title: string;
  /** What to do, one sentence per entry. */
  text: string[];
  components: string[];
  connectors: string[];
  hardware: Hardware[];
}

const ACCESSORY = new Set<Component['type']>(['bracket', 'brace', 'foot', 'ledMount', 'cableClip', 'hook']);

const centreOf = (c: Component): Vec3 =>
  boxCenter(transformBox(poseMatrix(c.position, c.rotation), definitionOf(c.type).bounds(c.params as never)));

const count = (n: number, one: string, many: string): string => (n === 1 ? `en ${one}` : `${n} ${many}`);

function mergeHardware(list: ResolvedConnection[]): Hardware[] {
  const out: Hardware[] = [];
  for (const h of list.flatMap((r) => r.hardware)) {
    const same = out.find((x) => x.kind === h.kind && x.size === h.size && x.length === h.length);
    if (same) same.count += h.count;
    else out.push({ ...h });
  }
  return out;
}

/**
 * Orders the stand into building steps from the floor up: plates, then the
 * posts and beams that stand on them, and accessories last. `divided` holds the
 * components that are printed in several pieces.
 */
export function buildGuide(components: Component[], assembly: Assembly, divided: Set<string> = new Set()): GuideStep[] {
  const byId = new Map(components.map((c) => [c.id, c]));
  const levels = levelsOf(components);
  const stage = new Map<string, number>();
  // Even stages are plates, odd stages the structure between two plates.
  levels.forEach((l, i) => l.plates.forEach((p) => stage.set(p.id, i * 2)));
  const last = Math.max(0, levels.length * 2 - 1);
  for (const c of components) {
    if (isPlatform(c)) continue;
    if (ACCESSORY.has(c.type)) {
      stage.set(c.id, c.type === 'foot' ? last + 2 : last + 1);
      continue;
    }
    const z = centreOf(c)[2];
    let i = -1;
    while (i + 1 < levels.length && levels[i + 1].z < z) i++;
    stage.set(c.id, i * 2 + 1);
  }

  // A joint is made when the last of its parts arrives.
  const stageOf = (r: ResolvedConnection): number => {
    const c = r.connection;
    if (c.kind === 'stack') return stage.get(c.platform)!;
    // Tenons in the plate that a post stands on are fastened from below first.
    if (c.kind === 'post-platform' && c.side === 'top') return stage.get(c.platform)!;
    return Math.max(...c.members.map((m) => stage.get(m) ?? 0));
  };
  const steps: GuideStep[] = [];
  const order = [...new Set([...stage.values()])].sort((a, b) => a - b);
  for (const s of order) {
    const own = components.filter((c) => stage.get(c.id) === s);
    const joints = assembly.connections.filter((r) => stageOf(r) === s);
    const keys = new Set(joints.map((r) => r.connection.key));
    const connectors = assembly.connectors.filter((k) => keys.has(k.id.split('#')[0]));
    steps.push({
      title: titleOf(s, own, last, levels.length),
      text: textOf(own, joints, connectors.filter((k) => k.role === 'tenon').length, connectors.filter((k) => k.role === 'key').length, connectors.filter((k) => k.role === 'pin').length, crossed(own, assembly), divided, byId),
      components: own.map((c) => c.id),
      connectors: connectors.map((k) => k.id),
      hardware: [...trayHardware(own), ...mergeHardware(joints)],
    });
  }
  return steps;
}

/** Are the tenons in these posts held by cross screws? */
const crossed = (own: Component[], assembly: Assembly): boolean => {
  const ids = new Set(own.filter((c) => c.type === 'post').map((c) => c.id));
  return assembly.connections.some(
    (r) => (r.connection.kind === 'stack' || r.connection.kind === 'post-platform') && (r.joint.style === 'screw' || r.joint.style === 'insert') && r.connection.members.some((m) => ids.has(m)),
  );
};

function titleOf(s: number, own: Component[], last: number, levels: number): string {
  if (s === last + 2) return 'Skruva fast fötterna';
  if (s === last + 1) return 'Montera fästen och tillbehör';
  if (s < 0) return 'Bygg underredet';
  if (s % 2 === 1) return own.some((c) => c.type === 'beam') ? 'Res stolpar och reglar' : 'Res stolparna';
  const i = s / 2;
  if (i === 0) return own.length > 1 ? 'Börja med bottenplattorna' : 'Börja med bottenplattan';
  return i === levels - 1 && levels > 1 ? (own.length > 1 ? 'Lägg på de översta plattorna' : 'Lägg på den översta plattan') : own.length > 1 ? 'Lägg på nästa plattor' : 'Lägg på nästa platta';
}

function textOf(own: Component[], joints: ResolvedConnection[], tenons: number, keys: number, pins: number, screwedPosts: boolean, divided: Set<string>, byId: Map<string, Component>): string[] {
  const out: string[] = [];
  const has = (kind: string, side?: string): ResolvedConnection[] =>
    joints.filter((r) => r.connection.kind === kind && (!side || (r.connection.kind === 'post-platform' && r.connection.side === side)));
  const screwed = (list: ResolvedConnection[]): boolean => list.some((r) => r.joint.style === 'screw' || r.joint.style === 'insert');
  const inserts = joints.some((r) => r.joint.style === 'insert');
  const plates = own.filter(isPlatform);
  const beams = own.filter((c) => c.type === 'beam');
  const posts = own.filter((c) => c.type === 'post' || c.type === 'spacer');

  const wood = own.filter(isWood);
  if (wood.length > 0) {
    out.push(wood.length === 1 && !own.some(isWoodTray) ? 'Såga till biten enligt kaplistan och slipa kanterna.' : `Såga till bitarna enligt kaplistan. Skriv bokstaven på varje bit och slipa kanterna.`);
    if (posts.length + beams.length > 0) out.push('Förborra 3 mm för alla skruvar i ändträ, annars spricker det.');
  }
  if (own.some(isWoodTray)) {
    out.push('Ställ kantlisterna på högkant runt skivan, limma och skruva underifrån.');
    if (has('post-platform', 'top').length > 0) out.push('Skruva fast stolparna underifrån innan duken läggs i, och skär ur duken runt dem.');
    out.push('Lägg dammduk i botten, vik upp den över kanten och häfta fast. Täta runt stolpar och hörn med våtrumssilikon och provfyll med vatten.');
  }
  const glued = own.filter((c) => divided.has(c.id));
  if (glued.length > 0) {
    out.push(`Haka ihop och limma delarna till ${glued.map((c) => c.name).join(', ')}. Låt limmet torka plant.`);
    if (glued.some((c) => c.type === 'platform' && c.params.lip > 0 && c.params.drainage === 'none')) out.push('Stryk våtrumssilikon i skarvarna och provfyll med vatten när det har härdat.');
  }
  if (inserts) out.push('Smält först i de gängade insatserna med en lödkolv på ungefär 220–250 °C.');
  if (plates.length > 0) {
    if (wood.some(isPlatform) && plates.length === wood.length) {
      if (has('through').length > 0) out.push('Rita av stolparna på skivan och såga ur för dem.');
      if (has('stack').length > 0) out.push('Skruva fast plattan i stolparna under. Limma sedan i en trädymling för varje stolpe som ska stå ovanpå.');
      if (has('post-platform', 'bottom').length > 0) out.push('Lägg på plattan och skruva ner i stolparna.');
      if (has('beam-platform').length > 0) out.push('Skruva också ner i reglarna som ligger mot plattan.');
      return out;
    }
    if (keys > 0) out.push(`Lägg plattorna kant i kant, upp och ner, och tryck i ${count(keys, 'laxkil', 'laxkilar')}.`);
    else if (has('edge').length > 0) out.push('Skruva ihop plattorna genom kanterna.');
    const under = has('post-platform', 'top');
    if (under.length > 0) {
      if (tenons > 0) out.push(`Tryck ner ${count(under.length, 'lös tapp', 'lösa tappar')} i plattans hål.`);
      if (screwed(under)) out.push('Dra fast dem med skruv underifrån.');
    }
    if (has('beam-platform').some((r) => r.connection.kind === 'beam-platform' && r.connection.sunk > 0)) out.push('Passa in spåret i plattan över bärregeln och skruva uppifrån.');
    const stacked = has('stack');
    if (stacked.length > 0) {
      out.push('Lägg plattan på stolparna så att hålen möter varandra.');
      if (tenons > 0) out.push(`Skjut ner ${count(stacked.length, 'lång tapp', 'långa tappar')} genom plattan till stolparna under.`);
    }
    const top = has('post-platform', 'bottom');
    if (top.length > 0) {
      if (tenons > 0) out.push(`Sätt ${count(top.length, 'tapp', 'tappar')} i stolparnas toppar och tryck på plattan.`);
      else out.push('Tryck ner plattan på stolparnas tappar.');
      if (screwed(top)) out.push('Skruva uppifrån genom plattan.');
    }
  }
  if (wood.length > 0 && (posts.length > 0 || beams.length > 0)) {
    if (beams.length > 0 && posts.length > 0) out.push('Skruva ihop stolpar och reglar liggande på golvet, två långsidor i taget, och res dem sedan.');
    else out.push(posts.length > 0 ? 'Ställ stolparna på plats och skruva fast dem.' : 'Skruva fast reglarna.');
    if (has('through').length > 0) out.push('Sätt skruven som bär plattan genom stolpen, precis under den.');
  } else if (posts.length > 0 || beams.length > 0) {
    if (beams.length > 0 && posts.length > 0) {
      const dovetail = has('tee').some((r) => r.joint.style === 'dovetail');
      out.push(
        dovetail
          ? 'Res stolparna och haka i reglarna uppifrån, tills laxstjärtarna bottnar.'
          : 'Sätt ihop stolpar och reglar innan du trycker ner stolparna, annars går reglarnas tappar inte in.',
      );
    } else if (posts.length > 0) {
      out.push('Tryck ner stolparna på tapparna.');
    } else {
      out.push('Sätt reglarna på plats.');
    }
    if (posts.length > 0 && screwedPosts) out.push('Skruva i tvärskruvarna genom stolparna, så att tapparna sitter fast.');
    if (screwed(has('tee'))) out.push('Skruva reglarna genom stolparna.');
    if (has('cross').length > 0) out.push(screwed(has('cross')) ? 'Lägg bärregeln på de korta reglarna och skruva underifrån.' : 'Lägg bärregeln på de korta reglarnas tappar.');
    if (screwed(has('socket'))) out.push('Skruva fast delarna i kopplingarna.');
    if (has('through').length > 0) out.push('Sätt i den bärande sprinten under plattan innan du belastar den.');
  }
  if (own.some((c) => ACCESSORY.has(c.type))) {
    const on = [...new Set(has('flange').flatMap((r) => (r.connection.kind === 'flange' ? [byId.get(r.connection.mate)?.name ?? ''] : [])))].filter(Boolean);
    out.push(`Skruva fast ${own.length === 1 ? own[0].name : `${own.length} delar`}${on.length > 0 && on.length <= 4 ? ` på ${on.join(', ')}` : ''}.`);
  }
  if (own.some((c) => c.type === 'bracket' && c.params.wall)) out.push('Ställ stället på sin plats och skruva väggfästena i väggen.');
  if (pins > 0) out.push(`Slå i ${count(pins, 'låssprint', 'låssprintar')} från utsidan när delarna på båda sidor står på plats.`);
  if (joints.some((r) => r.joint.style === 'snap')) out.push('Tryck tills det klickar. Klickfästena är svåra att öppna igen.');
  if (out.length === 0) out.push('Ställ delarna på plats.');
  return out;
}
