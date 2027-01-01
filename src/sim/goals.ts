import { type Cost, isStreet, TICKS_PER_SECOND } from './defs';
import type { Building, World } from './world';

/** Something to reach, and what it brings. The text is its name in the save. */
export interface GoalDef {
  text: string;
  have: (w: World) => number;
  need: number;
  reward: Cost;
}

/** Goals that never end: each one counts from where the last one stopped. */
type Kind = 'trade' | 'answer' | 'voyage' | 'matter' | 'duty' | 'feast' | 'people';
interface Task {
  kind: Kind;
  /** Which one of its kind, from 0. */
  step: number;
  from: number;
  need: number;
}

export interface GoalState {
  /** Only a game that is played has goals. Nothing is counted or given until then. */
  on: boolean;
  done: string[];
  tasks: Task[];
  finished: number;
  /** The goal reached last, for the page to celebrate. */
  last: { text: string; reward: Cost; tick: number } | null;
}

export const newGoals = (): GoalState => ({ on: false, done: [], tasks: [], finished: 0, last: null });

const ready = (w: World, test: (b: Building) => boolean) => {
  let n = 0;
  for (const b of w.buildings.values()) if (b.progress >= 1 && test(b)) n++;
  return n;
};
const soldiers = (w: World) => w.units.reduce((n, u) => n + Number(u.kind !== 'villager'), 0);

export const CHAIN: GoalDef[] = [
  { text: 'Plant a farm by the river', have: (w) => Number(w.has('farm')), need: 1, reward: { wood: 40 } },
  { text: 'Stack 30 bricks', have: (w) => w.stock.bricks, need: 30, reward: { food: 40 } },
  { text: 'Grow to 12 villagers', have: (w) => w.units.length, need: 12, reward: { food: 60, wood: 30 } },
  { text: 'Dig 10 tiles of canal', have: (w) => ready(w, (b) => b.kind === 'canal'), need: 10, reward: { clay: 40 } },
  { text: 'Raise 3 mud-brick houses', have: (w) => ready(w, (b) => b.kind === 'house' && b.level >= 2), need: 3, reward: { bricks: 40 } },
  { text: 'Fire 10 pots', have: (w) => w.stock.pottery, need: 10, reward: { clay: 30, wood: 30 } },
  { text: 'Make 3 trades', have: (w) => w.trades, need: 3, reward: { copper: 20 } },
  { text: 'Become a town', have: (w) => Number(w.age >= 2), need: 1, reward: { bricks: 40, gold: 5 } },
  { text: 'Send your first ship or cart to a trade partner', have: (w) => w.fleet.voyages, need: 1, reward: { pottery: 8 } },
  { text: 'Reach 75% happiness with 15 people', have: (w) => (w.units.length >= 15 ? w.city.state.happiness : 0), need: 75, reward: { food: 80, gold: 5 } },
  { text: 'Answer 3 requests from afar', have: (w) => w.city.state.answered, need: 3, reward: { gold: 10 } },
  { text: 'Learn 3 new things', have: (w) => w.progress.state.known.length, need: 3, reward: { copper: 20, wood: 60 } },
  { text: 'Lay 20 tiles of street', have: (w) => ready(w, (b) => isStreet(b.kind)), need: 20, reward: { bricks: 50 } },
  { text: 'Weave 10 cloth', have: (w) => w.stock.cloth, need: 10, reward: { cotton: 30, gold: 5 } },
  { text: 'Trade with 3 partners', have: (w) => Object.keys(w.fleet.state.trust).length, need: 3, reward: { gold: 15 } },
  { text: 'Raise a courtyard house', have: (w) => ready(w, (b) => b.kind === 'house' && b.level >= 3), need: 1, reward: { pottery: 12 } },
  { text: 'Become a city', have: (w) => Number(w.age >= 3), need: 1, reward: { gold: 15, cloth: 8 } },
  { text: 'Build a palace', have: (w) => Number(w.has('palace')), need: 1, reward: { gold: 15 } },
  { text: 'Hold a feast', have: (w) => w.court.state.feasts, need: 1, reward: { food: 100 } },
  { text: 'Give out 5 offices at the court', have: (w) => Object.keys(w.court.state.offices).length, need: 5, reward: { gold: 15 } },
  { text: 'Train 4 soldiers', have: soldiers, need: 4, reward: { copper: 20, food: 50 } },
  { text: 'Beat a raid without losing goods', have: (w) => w.raids.state.beaten, need: 1, reward: { gold: 15, meat: 30 } },
  { text: 'Win a contest at the festival games', have: (w) => w.games.state.wins, need: 1, reward: { gold: 15, cloth: 6 } },
  { text: 'Set up an army camp', have: (w) => Number(w.has('camp')), need: 1, reward: { copper: 30 } },
  { text: 'Finish one of the great works', have: (w) => w.great.finished, need: 1, reward: { gold: 30, cloth: 10 } },
  { text: 'Build the Great Bath', have: (w) => Number(w.has('greatBath')), need: 1, reward: { gold: 40, ghee: 20 } },
  { text: 'Win: a great, rich and happy city', have: (w) => Number(w.progress.state.won !== null), need: 1, reward: { gold: 60, seals: 6 } },
];

const TASKS: Record<Kind, { text: (need: number) => string; now: (w: World) => number; steps: number[]; gold: number }> = {
  trade: { text: (n) => `Trade goods worth ${n} gold`, now: (w) => w.progress.traded, steps: [120, 200, 300, 450], gold: 15 },
  answer: { text: (n) => `Answer ${n} more requests from afar`, now: (w) => w.city.state.answered, steps: [3, 4, 5, 6], gold: 14 },
  voyage: { text: (n) => `Send ${n} more ships or carts`, now: (w) => w.fleet.voyages, steps: [3, 4, 6, 8], gold: 12 },
  matter: { text: (n) => `Hear ${n} matters at court`, now: (w) => w.court.state.matters, steps: [4, 6, 8, 10], gold: 10 },
  duty: { text: (n) => `Do ${n} duties as king`, now: (w) => w.court.state.duties, steps: [2, 3, 4, 5], gold: 14 },
  feast: { text: (n) => (n > 1 ? `Hold ${n} more feasts` : 'Hold another feast'), now: (w) => w.court.state.feasts, steps: [1, 2, 2, 3], gold: 16 },
  people: { text: (n) => `Let the city grow by ${n} people`, now: (w) => Math.max(w.progress.state.most, w.units.length), steps: [8, 10, 12, 15], gold: 18 },
};
const KINDS = Object.keys(TASKS) as Kind[];
/** So many goals are open at a time. */
export const OPEN = 3;
/** Seconds between two rewards, so that each is seen. */
const GAP = 4;

/** The goals of the village: a chain to grow along, and after it new ones without end. */
export class Goals {
  state = newGoals();
  /** What is asked for. A historic place puts its own goals first. They are functions, so they are not part of the save. */
  private list = CHAIN;

  constructor(private world: World) {}

  /** Called by the game. `reached` are the goals from an older save. What is true already when goals come to an old village is done, and brings nothing. */
  start(own: GoalDef[] = [], reached: readonly string[] = []): void {
    const { state, world } = this;
    this.list = [...own, ...CHAIN];
    if (state.on) return;
    state.on = true;
    const old = world.seconds > 5;
    state.done = this.list.filter((g) => reached.includes(g.text) || (old && g.have(world) >= g.need)).map((g) => g.text);
  }

  step(): void {
    const { state, world } = this;
    if (!state.on || world.tick % TICKS_PER_SECOND !== 7 || world.progress.state.lost) return;
    if (state.last && world.tick - state.last.tick < GAP * TICKS_PER_SECOND) return;
    const met = this.list.find((g) => !state.done.includes(g.text) && g.have(world) >= g.need);
    if (met) {
      state.done.push(met.text);
      this.give(met.text, met.reward);
      return;
    }
    this.fill();
    const i = state.tasks.findIndex((t) => TASKS[t.kind].now(world) - t.from >= t.need);
    if (i < 0) return;
    const [t] = state.tasks.splice(i, 1);
    state.finished++;
    this.give(TASKS[t.kind].text(t.need), this.prize(t));
    this.fill();
  }

  /** As soon as the chain no longer fills the page, goals without end take the free places. */
  private fill(): void {
    const { state } = this;
    const left = this.list.filter((g) => !state.done.includes(g.text)).length;
    while (state.tasks.length < OPEN - left) state.tasks.push(this.next());
  }

  /** The open goals with how far they have come, and how many there are in all. */
  get open(): { text: string; have: number; need: number; reward: Cost }[] {
    const { state, world } = this;
    const list = this.list.filter((g) => !state.done.includes(g.text)).slice(0, OPEN).map((g) => ({ text: g.text, have: Math.min(g.need, Math.floor(g.have(world))), need: g.need, reward: g.reward }));
    return [...list, ...state.tasks.map((t) => ({ text: TASKS[t.kind].text(t.need), have: Math.max(0, Math.min(t.need, Math.floor(TASKS[t.kind].now(world) - t.from))), need: t.need, reward: this.prize(t) }))].slice(0, OPEN);
  }

  get total(): number {
    return this.list.length;
  }

  private next(): Task {
    const { state, world } = this;
    const n = state.finished + state.tasks.length;
    const free = KINDS.filter((k) => !state.tasks.some((t) => t.kind === k));
    const kind = free[(n * 3 + world.seed) % free.length];
    const step = Math.floor(n / KINDS.length);
    const { steps, now } = TASKS[kind];
    return { kind, step, from: Math.floor(now(world)), need: steps[Math.min(step, steps.length - 1)] };
  }

  private prize(t: Task): Cost {
    return { gold: TASKS[t.kind].gold + 5 * Math.min(8, t.step) };
  }

  private give(text: string, reward: Cost): void {
    this.world.receive(reward);
    this.state.last = { text, reward, tick: this.world.tick };
    this.world.notify(`Goal reached: ${text}.`, 'good');
  }
}
