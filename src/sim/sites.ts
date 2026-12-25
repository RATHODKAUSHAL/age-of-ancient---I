import type { Stock } from './defs';

/** Places where people of the Indus civilisation, or their ancestors, lived. Their history is in story/sites.ts. */
export const SITE_IDS = ['mehrgarh', 'harappa', 'mohenjodaro', 'dholavira', 'lothal', 'goladhoro', 'balakot', 'banawali'] as const;
export type SiteId = (typeof SITE_IDS)[number];

/** What the land of a map is like. */
export interface Land {
  /** One river, two seasonal streams with the village between them, or a sea along the eastern side. */
  water: 'river' | 'streams' | 'coast';
  /** Half the width of the river, in tiles. */
  half: number;
  /** How far the river swings from side to side. */
  wave: number;
  /** Above 0 the land is drier than usual, below 0 greener. */
  dry: number;
  /** Trees grow where a random pattern is above this. Lower means more forest. */
  woods: number;
  /** Rows of hills in the open country. */
  hills: number;
  /** Groups of gold rocks far from the village. */
  gold: number;
  seed: number;
  /** Goods to begin with, on top of the usual. */
  extra: Partial<Stock>;
}

/** The open valley of the first maps. Its numbers must not change, or older villages lose their land. */
export const VALLEY: Land = { water: 'river', half: 3.6, wave: 22, dry: 0, woods: 0.62, hills: 7, gold: 7, seed: 2600, extra: {} };

export const LANDS: Record<SiteId, Land> = {
  mehrgarh: { water: 'river', half: 2.6, wave: 30, dry: 0.14, woods: 0.66, hills: 16, gold: 5, seed: 7001, extra: { food: 40 } },
  harappa: { water: 'river', half: 4, wave: 26, dry: -0.08, woods: 0.58, hills: 4, gold: 6, seed: 1921, extra: { wood: 40 } },
  mohenjodaro: { water: 'river', half: 5.4, wave: 16, dry: -0.1, woods: 0.64, hills: 3, gold: 6, seed: 1922, extra: { clay: 40 } },
  dholavira: { water: 'streams', half: 2.4, wave: 14, dry: 0.2, woods: 0.68, hills: 6, gold: 5, seed: 1967, extra: { stone: 60 } },
  lothal: { water: 'coast', half: 3.6, wave: 20, dry: -0.06, woods: 0.62, hills: 2, gold: 5, seed: 1954, extra: { pottery: 6 } },
  goladhoro: { water: 'coast', half: 3.6, wave: 34, dry: 0.08, woods: 0.66, hills: 5, gold: 5, seed: 1996, extra: { stone: 40 } },
  balakot: { water: 'coast', half: 3.6, wave: 26, dry: 0.16, woods: 0.67, hills: 13, gold: 5, seed: 1973, extra: { food: 30 } },
  banawali: { water: 'river', half: 2.8, wave: 34, dry: -0.02, woods: 0.6, hills: 3, gold: 9, seed: 1974, extra: { food: 40 } },
};
