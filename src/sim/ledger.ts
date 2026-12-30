import { type BuildingKind, BUILDINGS, CROPS, RECIPES, RESOURCES, type Resource, shortOf, type Stock, TICKS_PER_SECOND } from './defs';
import { isField, isWorkshop, slotsOf, type World } from './world';

/** Seconds in one entry of the book, and how many of them make a minute. */
const PAGE = 5;
const PAGES = 12;

export interface Rate {
  in: number;
  out: number;
}
/** One kind of workplace: who works there, who could, and what holds it up. */
export interface Workplace {
  kind: BuildingKind;
  count: number;
  workers: number;
  slots: number;
  /** Goods that are missing for the work. */
  short: Resource[];
  /** One of them that needs people, to look at. */
  id: number;
}

/** Watches the stores and writes down what comes in and what goes out. Only for the player's eyes, so it is not saved. */
export class Ledger {
  private last: Stock;
  private pages: { in: number[]; out: number[] }[] = [];
  private ticks = 0;

  constructor(private world: World) {
    this.last = { ...world.stock };
    this.turnPage();
  }

  private turnPage(): void {
    this.pages.push({ in: RESOURCES.map(() => 0), out: RESOURCES.map(() => 0) });
    if (this.pages.length > PAGES) this.pages.shift();
  }

  /** Call after every tick. */
  tick(): void {
    const { stock } = this.world;
    const page = this.pages[this.pages.length - 1];
    RESOURCES.forEach((r, i) => {
      const change = stock[r] - this.last[r];
      if (change > 0) page.in[i] += change;
      else if (change < 0) page.out[i] -= change;
      this.last[r] = stock[r];
    });
    if (++this.ticks % (PAGE * TICKS_PER_SECOND) === 0) this.turnPage();
  }

  /** What each good earned and used in the last minute. A shorter time is reckoned up to a minute. */
  rates(): Record<Resource, Rate> {
    const seconds = Math.max(PAGE, (this.pages.length - 1) * PAGE + (this.ticks % (PAGE * TICKS_PER_SECOND)) / TICKS_PER_SECOND);
    const sum = (way: 'in' | 'out', i: number) => Math.round((this.pages.reduce((n, p) => n + p[way][i], 0) * 60) / seconds);
    return Object.fromEntries(RESOURCES.map((r, i) => [r, { in: sum('in', i), out: sum('out', i) }])) as Record<Resource, Rate>;
  }
}

/** All places where people can work, the emptiest first. */
export function workplaces(world: World): Workplace[] {
  const kinds = new Map<BuildingKind, Workplace>();
  for (const b of world.buildings.values()) {
    if (b.progress < 1 || !(isField(b.kind) || isWorkshop(b.kind))) continue;
    const workers = world.workersAt(b.id);
    const slots = CROPS[b.kind]?.slots ?? slotsOf(b.kind);
    let w = kinds.get(b.kind);
    if (!w) kinds.set(b.kind, (w = { kind: b.kind, count: 0, workers: 0, slots: 0, short: RECIPES[b.kind] ? shortOf(world.stock, RECIPES[b.kind]!.uses) : [], id: b.id }));
    w.count++;
    w.workers += Math.min(workers, slots);
    w.slots += slots;
    if (workers < slots) w.id = b.id;
  }
  return [...kinds.values()].sort((a, b) => a.workers / a.slots - b.workers / b.slots || BUILDINGS[a.kind].name.localeCompare(BUILDINGS[b.kind].name));
}
