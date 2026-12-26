import type { PlatformParams } from '../core/types';

/** Material that always stays above a groove. */
const SKIN = 3;

const deckOf = (p: Pick<PlatformParams, 'ribbed' | 'deck'>): number => (p.ribbed ? Math.max(p.deck, 3) : 3);

/** Deepest groove that a plate can have in its underside. */
export const maxGroove = (p: Pick<PlatformParams, 'ribbed' | 'deck' | 'thickness'>): number => p.thickness - deckOf(p) - SKIN;

/** Usual depth: enough to hold a beam sideways, with thick material left for the screws. */
export const grooveDepth = (p: Pick<PlatformParams, 'ribbed' | 'deck' | 'thickness'>): number => Math.max(0, Math.min(10, Math.floor(maxGroove(p))));
