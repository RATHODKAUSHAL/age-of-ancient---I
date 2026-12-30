import { FLOOD, YEAR } from './defs';
import { noise } from './rng';

/** One day and night, in seconds. */
export const DAY = 120;
/** The first villagers wake up a little after sunrise. */
const MORNING = 0.3;

export type Season = 'winter' | 'summer' | 'rains' | 'autumn';
export const SEASON_NAMES: Record<Season, string> = { winter: 'Winter', summer: 'Hot summer', rains: 'The rains', autumn: 'Autumn' };

/** The year begins after the flood has gone. The rains end with the next one. */
export function seasonAt(seconds: number): Season {
  const t = seconds % YEAR;
  return t < 25 ? 'autumn' : t < 85 ? 'winter' : t < 150 ? 'summer' : t < FLOOD.end ? 'rains' : 'autumn';
}

/** 0 is midnight, 0.25 sunrise, 0.5 noon and 0.75 sunset. */
export const hourOf = (seconds: number) => (seconds / DAY + MORNING) % 1;

/** In some years the rains fail. Never in the first two, and never twice in a row. */
export function droughtAt(seconds: number, seed: number): boolean {
  const year = Math.floor(seconds / YEAR);
  let dry = false;
  for (let y = 2; y <= year; y++) dry = !dry && noise(y, 8, seed * 5 + 23) < 0.3;
  return dry;
}

/** How hard it rains, from 0 to 1. */
export function rainAt(seconds: number, seed: number): number {
  const season = seasonAt(seconds);
  const t = seconds % YEAR;
  // Before and during the flood it pours. Winter brings a short shower or two.
  const wet = season === 'rains' ? (t > FLOOD.warning && t < FLOOD.fall ? 0.75 : 0.5) : season === 'winter' ? 0.22 : 0;
  const fails = droughtAt(seconds, seed) ? 0.45 : 1;
  const cloud = noise(seconds / 11, 3.5, seed * 3 + 11);
  return Math.min(1, Math.max(0, (cloud - (1 - wet * fails)) / 0.3));
}

/** Rain helps the crops along, and the hottest weeks slow them down. */
export function growthAt(seconds: number, seed: number): number {
  if (rainAt(seconds, seed) > 0.2) return 1.3;
  return (seasonAt(seconds) === 'summer' ? 0.85 : 1) * (droughtAt(seconds, seed) ? 0.65 : 1);
}
