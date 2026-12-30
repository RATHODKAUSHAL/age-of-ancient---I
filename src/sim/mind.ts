import type { BuildingKind, RaiderKind } from './defs';
import type { Rect } from './world';

/** Things people understand once they have lived through something. */
export type Lesson = 'shelter' | 'soldiers' | 'walls' | 'towers' | 'highFields' | 'canals' | 'highHomes' | 'stores' | 'tanks' | 'neighbours';
export const LESSONS: Record<Lesson, { name: string; why: string; change: string }> = {
  shelter: { name: 'Run from raiders', why: 'Raiders came to the village.', change: 'People without weapons run to the main building when raiders come close, and go back to work afterwards.' },
  soldiers: { name: 'Keep soldiers ready', why: 'The village was attacked.', change: 'In auto mode an army house is built early, and soldiers are trained against the kind of raiders that came.' },
  walls: { name: 'Build a wall', why: 'Raiders walked right in.', change: 'In auto mode a wall with gates goes up around the city, first on the side the attack came from.' },
  towers: { name: 'Build towers', why: 'Goods were stolen or buildings destroyed.', change: 'In auto mode towers guard the stores and the wall.' },
  highFields: { name: 'Fields away from the river', why: 'The river flooded.', change: 'In auto mode new fields lie above the flood, and old ones move there.' },
  canals: { name: 'Dig canals', why: 'The river flooded, and the high ground is dry.', change: 'In auto mode canals bring water to fields far from the river.' },
  highHomes: { name: 'Build above the flood', why: 'The flood damaged buildings.', change: 'In auto mode nothing but baked brick is built on low ground.' },
  stores: { name: 'Fill the stores', why: 'People went hungry.', change: 'In auto mode there are more fields, and a granary.' },
  tanks: { name: 'Store water', why: 'A hot summer dried out the fields.', change: 'In auto mode reservoirs keep rain for the dry months.' },
  neighbours: { name: 'Mind the neighbours', why: 'Another city sent warriors.', change: 'In auto mode gifts and carts go to cities that are angry, and the army grows.' },
};

/** What a city remembers. It is saved with the city. */
export interface Mind {
  raids: number;
  /** Raids from each side, or by each city. */
  sides: Record<string, number>;
  foes: Partial<Record<RaiderKind, number>>;
  /** Goods or buildings lost, and people killed. */
  losses: number;
  floods: number;
  flooded: number;
  hunger: number;
  summers: number;
  lessons: Lesson[];
  /** Work done in each kind of workshop. Practice makes people quicker. */
  practice: Partial<Record<BuildingKind, number>>;
  /** The ground the city wall goes around. */
  ring?: Rect;
}

export const newMind = (): Mind => ({ raids: 0, sides: {}, foes: {}, losses: 0, floods: 0, flooded: 0, hunger: 0, summers: 0, lessons: [], practice: {} });

/** What follows from what happened. Returns only what is new. */
export function reflect(m: Mind): Lesson[] {
  const know: [Lesson, boolean][] = [
    ['shelter', m.raids > 0], ['soldiers', m.raids > 0], ['walls', m.raids > 0], ['towers', m.losses > 0 || m.raids > 2],
    ['highFields', m.floods > 0], ['canals', m.floods > 0], ['highHomes', m.flooded > 0], ['stores', m.hunger > 0], ['tanks', m.summers > 0],
    ['neighbours', Object.keys(m.sides).some((s) => !['north', 'south', 'west', 'east'].includes(s))],
  ];
  const fresh = know.filter(([l, yes]) => yes && !m.lessons.includes(l)).map(([l]) => l);
  m.lessons.push(...fresh);
  return fresh;
}

/** From so many batches on, each time a twentieth quicker. */
const PRACTICE = [120, 350, 800];
export const practised = (m: Mind, kind: BuildingKind) => 1 + 0.05 * PRACTICE.filter((n) => (m.practice[kind] ?? 0) >= n).length;
