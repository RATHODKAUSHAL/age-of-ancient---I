import type { FighterKind, Resource } from '../sim/defs';

/** Small pictures made by scripts/bake.mjs from the surfaces and the people of the game. */
const picture = (folder: 'goods' | 'symbols', name: string) => `${import.meta.env.BASE_URL}${folder}/${name}.webp`;
export const iconUrl = (resource: Resource) => picture('goods', resource);
export const peopleIconUrl = (kind: FighterKind) => picture('symbols', kind);
export const skyIconUrl = (name: 'sun' | 'moon' | 'rain' | 'winter' | 'summer' | 'autumn') => picture('symbols', name);
export const moodIconUrl = (face: 'happy' | 'calm' | 'worried') => picture('symbols', face);
/** Ages (`age1`), things to learn, and `locked`. */
export const learnIconUrl = (name: string) => picture('symbols', name);
