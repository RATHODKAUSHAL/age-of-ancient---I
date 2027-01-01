import { type Cost, TICKS_PER_SECOND } from './defs';
import type { World } from './world';

export type Contest = 'race' | 'archery' | 'wrestling';
export const CONTESTS: Record<Contest, { name: string; about: string; how: string; virtue: 'valour' | 'justice' }> = {
  race: { name: 'Horse race', about: 'Two laps around the village against three riders.', how: 'Gallop through every gate in turn.', virtue: 'valour' },
  archery: { name: 'Archery', about: 'Six arrows at a target that will not stand still.', how: 'Aim, mind the wind, and let go.', virtue: 'valour' },
  wrestling: { name: 'Wrestling', about: 'Three strong men, one after the other.', how: 'Press at the moment the mark is in the bright field.', virtue: 'valour' },
};
export const CONTEST_LIST = Object.keys(CONTESTS) as Contest[];

/** In seconds. `from` is the number of people who make a crowd. */
const GAMES = { first: 330, between: 420, open: 220, grace: 150, from: 10 };

export interface GamesState {
  /** Tick of the next games. Null until the village is large enough. */
  next: number | null;
  /** While they are held: until when, and which contests the king has taken part in. */
  open: { until: number; played: Contest[] } | null;
  held: number;
  wins: number;
  /** The best result of each contest: the lowest time of the race, or else the most points. */
  best: Partial<Record<Contest, number>>;
}
export const newGames = (): GamesState => ({ next: null, open: null, held: 0, wins: 0, best: {} });

/** What a place brings. Fourth and last there is only bread. */
export function prizeOf(world: World, place: number): Cost {
  const rich = world.age - 1;
  return place === 1 ? { gold: 12 + rich * 6, cloth: 2 + rich * 2 } : place === 2 ? { gold: 6 + rich * 2 } : place === 3 ? { food: 25 + rich * 10 } : { food: 5 };
}

export type GamesOrder = { act: 'start'; contest: Contest } | { act: 'result'; contest: Contest; place: number; score: number };

/** Games are held every few minutes. The king may take part in each contest once. */
export class Games {
  state = newGames();

  constructor(private world: World) {}

  step(): void {
    const { state, world } = this;
    if (!world.goals.state.on || world.tick % TICKS_PER_SECOND !== 13) return;
    if (state.open) {
      if (world.tick < state.open.until && !world.raids.state.raiders.length) return;
      if (!state.open.played.length) world.notify('The festival games are over. The people missed their king.', 'info');
      state.open = null;
      state.next = world.tick + GAMES.between * TICKS_PER_SECOND;
      return;
    }
    if (world.units.length < GAMES.from || world.progress.state.lost) return;
    state.next ??= world.tick + Math.max(30, GAMES.first - world.seconds) * TICKS_PER_SECOND;
    if (world.tick < state.next || world.raids.state.raiders.length || world.raids.state.from) return;
    state.open = { until: world.tick + GAMES.open * TICKS_PER_SECOND, played: [] };
    state.held++;
    world.notify('Festival games! Riders, archers and wrestlers wait for the king.', 'good', world.map.spawn);
    world.court.cheer('Festival games', 4, GAMES.open);
  }

  order(o: GamesOrder): void {
    const { state, world } = this;
    if (!Object.hasOwn(CONTESTS, o.contest) || !state.open || state.open.played.includes(o.contest)) return;
    if (o.act === 'start') {
      // They wait until a contest that has begun is over.
      state.open.until = Math.max(state.open.until, world.tick + GAMES.grace * TICKS_PER_SECOND);
      return;
    }
    if (!Number.isInteger(o.place) || o.place < 1 || !Number.isFinite(o.score)) return;
    state.open.played.push(o.contest);
    world.receive(prizeOf(world, o.place));
    const before = state.best[o.contest];
    if (before === undefined || (o.contest === 'race' ? o.score < before : o.score > before)) state.best[o.contest] = o.score;
    const { name, virtue } = CONTESTS[o.contest];
    if (o.place === 1) {
      state.wins++;
      world.court.grow(virtue);
      world.glory.find('The king won it at the games.');
      world.court.cheer('The king won at the games', 8, 220);
      world.notify(`${name}: the king has won! The people carry him through the streets.`, 'good');
    } else world.notify(`${name}: the king came ${['second', 'third'][o.place - 2] ?? 'last'}. The people cheered all the same.`, 'info');
  }
}
