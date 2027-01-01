import type { Cost } from './defs';
import { ageOf, LIFE } from './people';
import type { Unit, World } from './world';

/** Names, numbers and words that fill in a story. They are saved with the matter, so it reads the same after loading. */
export type AskArgs = Record<string, string | number>;

export interface Choice {
  text: string;
  /** What the player can expect. */
  hint: string;
  cost?: Cost | ((world: World, a: AskArgs) => Cost);
  /** Why it cannot be chosen, if so. */
  blocked?: (world: World, a: AskArgs) => string | null;
  /** Does it, and says what came of it. */
  does: (world: World, a: AskArgs) => string;
}
export interface Story {
  title: string;
  text: (a: AskArgs) => string;
  when?: (world: World) => boolean;
  /** Compared to others. */
  often?: (world: World) => number;
  args?: (world: World, luck: () => number) => AskArgs;
  choices: Choice[];
  /** Never comes by chance: it follows from what the king decided before. */
  later?: true;
  /** What happens when nobody answers. It costs nothing. */
  mild: number;
}

export const pick = <T,>(list: readonly T[], luck: () => number) => list[Math.floor(luck() * list.length)];
export const grown = (w: World) => w.units.filter((u) => u.kind === 'villager' && u.life && !u.life.ill);
export const met = (w: World) => w.rivals.cities.filter((c) => c.met);
export const city = (w: World, a: AskArgs) => w.rivals.cities.find((c) => c.id === a.city);
export const like = (w: World, a: AskArgs, by: number) => {
  const c = city(w, a);
  if (c) c.feel[0] = Math.max(-100, Math.min(100, c.feel[0] + by));
};
export const soldiers = (w: World) => w.units.filter((u) => u.kind !== 'villager');
/** Somebody comes to live here, if there is a door to come from. */
export function join(w: World, change?: (u: Unit) => void): Unit | null {
  const seat = [...w.buildings.values()].find((b) => b.kind === 'center' && b.progress >= 1);
  const spot = seat ? w.pickSpot({ x: seat.x + seat.w / 2, z: seat.z + seat.d }, seat, false) : -1;
  if (spot < 0) return null;
  const { x, z } = w.center(spot);
  const u = w.addVillager(x, z);
  change?.(u);
  return u;
}
export const room = (n: number) => (w: World) => (w.units.length + n <= w.housing ? null : 'No free home');

export function single(w: World) {
  return w.court.state.royals.filter((r) => r.role === 'child' && r.mate === null && ageOf(r, w.tick) >= LIFE.marry - 1);
}
