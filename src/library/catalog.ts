import type { CatalogItem, Category } from './types';

export const CATEGORIES: { id: Category; label: string }[] = [
  { id: 'platforms', label: 'Plattformar' },
  { id: 'posts', label: 'Vertikala reglar' },
  { id: 'beams', label: 'Horisontella reglar' },
  { id: 'corners', label: 'Hörnfästen' },
  { id: 'couplings', label: 'Kopplingar' },
  { id: 'braces', label: 'Förstärkningar' },
  { id: 'hanging', label: 'Hänga växter' },
  { id: 'lighting', label: 'Belysning' },
  { id: 'cables', label: 'Kablar' },
];

export const CATALOG: CatalogItem[] = [
  { id: 'platform', type: 'platform', category: 'platforms', label: 'Plattform', description: '240 × 240 mm, ribbad' },
  { id: 'platform-small', type: 'platform', category: 'platforms', label: 'Liten plattform', description: '160 × 160 mm', params: { width: 160, depth: 160, ribSpacing: 40, load: 2 } },
  { id: 'platform-wide', type: 'platform', category: 'platforms', label: 'Avlång plattform', description: '360 × 200 mm, delas för utskrift', params: { width: 360, depth: 200, load: 7 } },
  { id: 'platform-l', type: 'platform', category: 'platforms', label: 'L-formad plattform', description: 'Samma form som bottnen, med stolpar', params: { shape: 'l', width: 480, depth: 480, sideArm: 240, backArm: 240, load: 10 } },
  { id: 'platform-base', type: 'platform', category: 'platforms', label: 'Bottenplatta med droppkant', description: 'Samlar upp vatten, plats för stolpar', params: { drainage: 'none', ribbed: false, thickness: 12, lip: 16, rails: 4 } },
  { id: 'platform-base-l', type: 'platform', category: 'platforms', label: 'L-botten med droppkant', description: '480 × 480 mm, delas för utskrift', params: { shape: 'l', width: 480, depth: 480, sideArm: 240, backArm: 240, drainage: 'none', ribbed: false, thickness: 12, lip: 16, rails: 4, load: 15 } },

  { id: 'post', type: 'post', category: 'posts', label: 'Stolpe', description: '30 × 30 mm' },
  { id: 'post-slim', type: 'post', category: 'posts', label: 'Smal stolpe', description: '22 × 22 mm, lätta växter', params: { width: 22, depth: 22 } },
  { id: 'post-heavy', type: 'post', category: 'posts', label: 'Kraftig stolpe', description: '40 × 40 mm, tunga krukor', params: { width: 40, depth: 40 } },
  { id: 'post-cable', type: 'post', category: 'posts', label: 'Stolpe med kabelspår', description: 'Gömmer sladden till belysningen', params: { cableGroove: 'y+' } },
  { id: 'spacer', type: 'spacer', category: 'posts', label: 'Justerbar distans', description: 'Teleskop med låssprint' },
  { id: 'foot', type: 'foot', category: 'posts', label: 'Fot', description: 'Skruvas under plattan' },

  { id: 'beam', type: 'beam', category: 'beams', label: 'Regel', description: '24 × 30 mm' },
  { id: 'beam-low', type: 'beam', category: 'beams', label: 'Låg regel', description: '24 × 20 mm', params: { height: 20 } },
  { id: 'beam-high', type: 'beam', category: 'beams', label: 'Hög regel', description: '24 × 45 mm, långa spann', params: { height: 45 } },

  { id: 'bracket', type: 'bracket', category: 'corners', label: 'Vinkelfäste', description: 'Skruvas i två ytor' },
  { id: 'bracket-large', type: 'bracket', category: 'corners', label: 'Stort vinkelfäste', description: '70 mm ben', params: { legA: 70, legB: 70, thickness: 6 } },

  { id: 'wall-bracket', type: 'bracket', category: 'corners', label: 'Väggfäste', description: 'Hindrar stället från att välta', params: { legA: 45, legB: 40, width: 30, wall: true } },

  { id: 'coupling-straight', type: 'coupling', category: 'couplings', label: 'Rak skarv', description: 'Förlänger en stolpe', params: { variant: 'straight' } },
  { id: 'coupling-elbow', type: 'coupling', category: 'couplings', label: 'Vinkel', description: 'Stolpe och regel', params: { variant: 'elbow' } },
  { id: 'coupling-tee', type: 'coupling', category: 'couplings', label: 'T-koppling', description: 'Regel från genomgående stolpe', params: { variant: 'tee' } },
  { id: 'coupling-cross', type: 'coupling', category: 'couplings', label: 'Krysskoppling', description: 'Reglar åt båda håll', params: { variant: 'cross' } },
  { id: 'coupling-corner', type: 'coupling', category: 'couplings', label: 'Trevägshörn', description: 'Stolpe och två reglar', params: { variant: 'corner' } },

  { id: 'gusset', type: 'bracket', category: 'braces', label: 'Kilförstärkning', description: 'Vinkel med bärande kil', params: { legA: 55, legB: 55, web: 'center', width: 30 } },
  { id: 'brace', type: 'brace', category: 'braces', label: 'Snedstötta', description: 'Stagar mellan stolpe och platta' },

  { id: 'hook', type: 'hook', category: 'hanging', label: 'Växtkrok', description: '140 mm ut från stolpen' },
  { id: 'hook-short', type: 'hook', category: 'hanging', label: 'Kort växtkrok', description: '90 mm ut, små krukor', params: { reach: 90, height: 65, thickness: 12, load: 1 } },
  { id: 'hook-long', type: 'hook', category: 'hanging', label: 'Lång växtkrok', description: '200 mm ut, stora krukor', params: { reach: 200, height: 140, width: 26, thickness: 18, load: 3 } },

  { id: 'led-channel', type: 'ledMount', category: 'lighting', label: 'Fäste för LED-profil', description: 'Snäpper fast runt profilen' },
  { id: 'led-t5', type: 'ledMount', category: 'lighting', label: 'Fäste för T5-rör', description: '16 mm', params: { variant: 'tube', size: 16 } },
  { id: 'led-t8', type: 'ledMount', category: 'lighting', label: 'Fäste för T8-rör', description: '26 mm', params: { variant: 'tube', size: 26 } },

  { id: 'cable-1', type: 'cableClip', category: 'cables', label: 'Kabelhållare', description: 'En kabel, 6 mm', rotation: [0, 0, 0] },
  { id: 'cable-3', type: 'cableClip', category: 'cables', label: 'Kabelhållare för tre', description: 'Tre kablar, 6 mm', params: { count: 3 } },
];

export const catalogItem = (id: string): CatalogItem | undefined => CATALOG.find((c) => c.id === id);
