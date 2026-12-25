import { ANIMALS, type AnimalKind, CARRY, COPPER_TOOLS, FIGHTERS, HUNT_RATE, NEW_ANIMAL_EVERY } from './defs';
import { isWalkable, tileAt } from './map';
import { findPath, hasClearLine, type Point } from './pathfinding';
import { createRng } from './rng';
import { type Rect, TICKS_PER_SECOND, type Unit, type Walker, type World } from './world';

export interface Animal extends Walker {
  id: number;
  kind: AnimalKind;
  hp: number;
  /** Once killed it lies still and is a store of food. */
  dead: boolean;
  amount: number;
  home: Point;
  /** Grazing until this tick. */
  restUntil: number;
  /** The hunter it is fighting. */
  angry: number | null;
  cooldown: number;
}

export interface WildlifeState {
  animals: Animal[];
  arrivals: number;
}

const gap = (a: Point, b: Point) => Math.sqrt((a.x - b.x) ** 2 + (a.z - b.z) ** 2);
const ROAM = 5;
/** Hunters throw spears from here. */
const THROW = 2.2;
/** Wounded hunters run home below this share of their health. */
const NERVE = 0.4;

export class Wildlife {
  readonly animals = new Map<number, Animal>();
  private arrivals = 0;

  constructor(private world: World) {}

  populate(): void {
    for (const h of this.world.map.herds) this.add(h.kind, { x: h.x + 0.5, z: h.z + 0.5 });
  }

  add(kind: AnimalKind, at: Point): Animal {
    const animal: Animal = {
      id: this.world.takeId(), kind, pace: ANIMALS[kind].pace,
      x: at.x, z: at.z, prevX: at.x, prevZ: at.z, path: [], repaths: 0, nextRepathTick: 0, closest: Infinity, stalled: 0,
      hp: ANIMALS[kind].hp, dead: false, amount: ANIMALS[kind].food, home: { ...at }, restUntil: 0, angry: null, cooldown: 0,
    };
    this.animals.set(animal.id, animal);
    return animal;
  }

  save(): WildlifeState {
    return { animals: [...this.animals.values()], arrivals: this.arrivals };
  }

  restore(state: WildlifeState): void {
    this.arrivals = state.arrivals;
    for (const a of state.animals) {
      a.closest ??= Infinity;
      this.animals.set(a.id, a);
    }
  }

  /** The ground a carcass covers, for villagers to stand around. */
  static footprint(a: Point): Rect {
    return { x: Math.floor(a.x), z: Math.floor(a.z), w: 1, d: 1 };
  }

  step(): void {
    const { world } = this;
    for (const a of this.animals.values()) {
      a.prevX = a.x;
      a.prevZ = a.z;
      if (a.dead) continue;
      if (a.cooldown > 0) a.cooldown--;
      world.advance(a);
      if (a.angry !== null) this.fightBack(a);
      else if (!a.path.length && world.tick >= a.restUntil) this.roam(a);
    }
    if (world.tick > 0 && world.tick % (NEW_ANIMAL_EVERY * TICKS_PER_SECOND) === 0) this.arrive();
  }

  private roam(a: Animal): void {
    const { world } = this;
    const rng = createRng(world.seed * 7 + a.id * 1013 + world.tick);
    a.restUntil = world.tick + Math.round((3 + rng() * 9) * TICKS_PER_SECOND);
    const to = { x: a.home.x + (rng() * 2 - 1) * ROAM, z: a.home.z + (rng() * 2 - 1) * ROAM };
    if (hasClearLine(world.map, a, to)) world.follow(a, [to]);
    else if (gap(a, a.home) > ROAM * 1.5) world.follow(a, findPath(world.map, a, a.home));
  }

  private fightBack(a: Animal): void {
    const { world } = this;
    const def = ANIMALS[a.kind];
    const u = world.getUnit(a.angry!);
    if (!u || gap(a, u) > 8 || u.task.type !== 'hunt') {
      a.angry = null;
      return;
    }
    if (gap(a, u) <= 1.4) {
      world.follow(a, null);
      if (a.cooldown > 0) return;
      a.cooldown = Math.round(def.every * TICKS_PER_SECOND);
      world.hurtUnit(u, def.damage);
    } else if (!a.path.length || (world.tick + a.id) % 10 === 0) {
      world.follow(a, findPath(world.map, a, u));
    }
  }

  /** Now and then an animal wanders into an empty grazing ground. */
  private arrive(): void {
    const { world } = this;
    const { herds } = world.map;
    for (let i = 0; i < herds.length; i++) {
      const h = herds[(this.arrivals + i) % herds.length];
      const at = { x: h.x + 0.5, z: h.z + 0.5 };
      if (!isWalkable(world.map, at.x, at.z)) continue;
      if ([...this.animals.values()].some((a) => a.home.x === at.x && a.home.z === at.z)) continue;
      if (world.units.some((u) => gap(u, at) < 4)) continue;
      this.arrivals += i + 1;
      this.add(h.kind, at);
      return;
    }
  }

  /** Animals step aside when something is built where they stand. */
  makeRoom(r: Rect): void {
    const { world } = this;
    for (const a of this.animals.values()) {
      if (a.x < r.x || a.x >= r.x + r.w || a.z < r.z || a.z >= r.z + r.d) continue;
      const spot = world.pickSpot(a, r, false);
      if (spot < 0) {
        this.animals.delete(a.id);
        continue;
      }
      Object.assign(a, world.center(spot));
      world.follow(a, null);
    }
  }

  private nearest(kind: AnimalKind, from: Point, reach: number): Animal | undefined {
    let best: Animal | undefined;
    let bestDist = reach;
    for (const a of this.animals.values()) {
      const d = gap(a, from);
      if (a.kind === kind && d < bestDist) {
        best = a;
        bestDist = d;
      }
    }
    return best;
  }

  /** Runs one hunter. True when it is busy hunting. */
  hunt(u: Unit): boolean {
    if (u.task.type !== 'hunt' || u.dropId !== null) return false;
    const { world } = this;
    const worker = u.kind === 'villager';
    u.working = false;
    if (worker && u.carry?.resource === 'food' && u.carry.amount >= CARRY) {
      world.goHome(u);
      return true;
    }
    const a = this.animals.get(u.task.id);
    if (!a) {
      // Carry on with the herd, but never pick a fight with something dangerous unasked.
      const { kind } = u.task;
      const next = ANIMALS[kind].damage ? undefined : this.nearest(kind, u, 16);
      if (next && worker) world.setTask(u, { type: 'hunt', id: next.id, kind });
      else world.setTask(u, { type: worker && u.carry ? 'deliver' : 'idle' });
      return true;
    }
    if (a.dead) {
      if (!worker) {
        world.rest(u);
        return true;
      }
      if (u.path.length || !world.atWork(u, Wildlife.footprint(a), false)) return true;
      u.focus = { x: a.x, z: a.z };
      u.work += (HUNT_RATE * world.pace()) / TICKS_PER_SECOND;
      if (u.work < 1) return true;
      u.work -= 1;
      world.load(u, 'food');
      if (--a.amount <= 0) this.animals.delete(a.id);
      return true;
    }
    const f = FIGHTERS[u.kind];
    if (a.angry === u.id && u.hp < f.hp * NERVE) {
      world.runHome(u);
      return true;
    }
    if (gap(u, a) <= Math.max(THROW, f.range)) {
      world.follow(u, null);
      u.working = true;
      u.focus = { x: a.x, z: a.z };
      if (u.cooldown > 0) return true;
      u.cooldown = Math.round(f.every * TICKS_PER_SECOND);
      a.hp -= f.damage * (worker && world.copperTools ? COPPER_TOOLS.bonus : 1);
      if (a.hp <= 0) {
        a.dead = true;
        world.follow(a, null);
      } else if (ANIMALS[a.kind].damage && a.angry === null) a.angry = u.id;
      return true;
    }
    if (u.path.length && (world.tick + u.id) % 10) return true;
    const path = findPath(world.map, u, a);
    if (path) {
      world.follow(u, path);
      u.spot = tileAt(world.map, a.x, a.z);
    } else world.rest(u);
    return true;
  }
}
