import { ANIMALS, type AnimalKind, COPPER_TOOLS, FIGHTERS, HUNT_RATE, NEW_ANIMAL_EVERY, NEW_FISH_EVERY, PREDATORS } from './defs';
import { KING_ID } from './king';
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
  /** Tigers and lions: the animal being chased or eaten, and until when they are not hungry. */
  prey?: number | null;
  fullUntil?: number;
}

export interface WildlifeState {
  animals: Animal[];
  arrivals: number;
  /** Missing in saves from before there was life in the river. */
  shoals?: number;
  /** Herds beyond the valley that somebody came near to. */
  woken?: number[];
}

const gap = (a: Point, b: Point) => Math.sqrt((a.x - b.x) ** 2 + (a.z - b.z) ** 2);
const ROAM = 5;
const WAKE = 48;
/** Hunters throw spears from here. */
const THROW = 2.2;
/** From the bank they reach further, with nets and long spears. */
const CAST = 5;
/** How close a crocodile must come to bite someone on the bank. */
const LUNGE = 1.9;
const isFish = (kind: AnimalKind) => kind === 'fish' || kind === 'bigFish';
export const catchOf = (kind: AnimalKind) => (isFish(kind) ? 'fish' : 'meat');
/** Wounded hunters run home below this share of their health. */
const NERVE = 0.4;

export class Wildlife {
  readonly animals = new Map<number, Animal>();
  private arrivals = 0;
  private shoals = 0;
  private woken = new Set<number>();

  constructor(private world: World) {}

  populate(): void {
    for (const h of this.valley) this.add(h.kind, { x: h.x + 0.5, z: h.z + 0.5 });
  }

  /** The grazing grounds around the village. Those further away stay empty until somebody comes near. */
  private get valley() {
    return this.world.map.herds.slice(0, this.world.map.valleyHerds);
  }

  /** Animals of the wide country begin to live once people come near enough to see them. */
  private wake(): void {
    const { map, king } = this.world;
    const units = king.stands ? [...this.world.units, king.state] : this.world.units;
    for (let i = map.valleyHerds; i < map.herds.length; i++) {
      const h = map.herds[i];
      if (this.woken.has(i) || !units.some((u) => Math.abs(u.x - h.x) < WAKE && Math.abs(u.z - h.z) < WAKE)) continue;
      this.woken.add(i);
      const at = { x: h.x + 0.5, z: h.z + 0.5 };
      if (isWalkable(ANIMALS[h.kind].swims ? this.world.waterMap : this.world.map, at.x, at.z)) this.add(h.kind, at);
    }
  }

  add(kind: AnimalKind, at: Point): Animal {
    const animal: Animal = {
      id: this.world.takeId(), kind, pace: ANIMALS[kind].pace,
      x: at.x, z: at.z, prevX: at.x, prevZ: at.z, path: [], repaths: 0, nextRepathTick: 0, closest: Infinity, stalled: 0,
      hp: ANIMALS[kind].hp, dead: false, amount: ANIMALS[kind].food, home: { ...at }, restUntil: 0, angry: null, cooldown: 0,
    };
    if (ANIMALS[kind].swims) animal.swims = true;
    if (ANIMALS[kind].hunts) Object.assign(animal, { prey: null, fullUntil: this.world.tick + (20 + (animal.id * 37) % 90) * TICKS_PER_SECOND });
    this.animals.set(animal.id, animal);
    return animal;
  }

  save(): WildlifeState {
    return { animals: [...this.animals.values()], arrivals: this.arrivals, shoals: this.shoals, woken: [...this.woken] };
  }

  restore(state: WildlifeState): void {
    this.arrivals = state.arrivals;
    this.woken = new Set(state.woken);
    for (const a of state.animals) {
      a.closest ??= Infinity;
      this.animals.set(a.id, a);
      // Mountains may have risen where it stood.
      if (!a.swims && !a.dead && !isWalkable(this.world.map, a.x, a.z)) {
        const [spot] = this.world.spotsAround(a, 1, this.world.map);
        if (spot) Object.assign(a, spot, { home: { ...spot }, path: [] });
      }
    }
    this.shoals = state.shoals ?? 0;
    if (state.shoals === undefined) for (const h of this.valley) if (ANIMALS[h.kind].swims) this.add(h.kind, { x: h.x + 0.5, z: h.z + 0.5 });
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
      else if (ANIMALS[a.kind].hunts && this.stalk(a)) continue;
      else if (!a.path.length && world.tick >= a.restUntil) this.roam(a);
    }
    if (world.tick % TICKS_PER_SECOND === 0) this.wake();
    if (world.tick > 0 && world.tick % (NEW_ANIMAL_EVERY * TICKS_PER_SECOND) === 0) this.arrive(false);
    if (world.tick > 0 && world.tick % (NEW_FISH_EVERY * TICKS_PER_SECOND) === 0) this.arrive(true);
  }

  private roam(a: Animal): void {
    const { world } = this;
    const rng = createRng(world.seed * 7 + a.id * 1013 + world.tick);
    a.restUntil = world.tick + Math.round((3 + rng() * 9) * TICKS_PER_SECOND);
    // Fish keep to the middle of the stream, and swim up and down it.
    const to = { x: a.home.x + (rng() * 2 - 1) * (a.swims ? 1.2 : ROAM), z: a.home.z + (rng() * 2 - 1) * ROAM };
    if (hasClearLine(a.swims ? world.waterMap : world.map, a, to)) world.follow(a, [to]);
    else if (!a.swims && gap(a, a.home) > ROAM * 1.5) world.follow(a, findPath(world.map, a, a.home));
  }

  /** A hungry tiger or lion creeps up on a goat or pig, runs it down and eats it. True while it is busy. */
  private stalk(a: Animal): boolean {
    const { world } = this;
    const def = ANIMALS[a.kind];
    const stop = () => {
      a.prey = null;
      a.pace = def.pace;
      world.follow(a, null);
    };
    if (a.prey == null) {
      a.fullUntil ??= world.tick;
      if (world.tick < a.fullUntil || (world.tick + a.id) % TICKS_PER_SECOND) return false;
      let bestDist = PREDATORS.sight;
      for (const p of this.animals.values()) {
        if (p.dead || (p.kind !== 'goat' && p.kind !== 'pig')) continue;
        const d = gap(a, p);
        if (d < bestDist) {
          a.prey = p.id;
          bestDist = d;
        }
      }
      if (a.prey == null) return false;
    }
    const p = this.animals.get(a.prey);
    if (!p || gap(a, p) > PREDATORS.sight * 1.6) {
      if (!p) a.fullUntil = world.tick + PREDATORS.rest * TICKS_PER_SECOND;
      else a.fullUntil = world.tick + 15 * TICKS_PER_SECOND;
      stop();
      return false;
    }
    const d = gap(a, p);
    if (p.dead) {
      // Someone else may have killed it; a free meal is a meal all the same.
      if (d > 1.2) {
        if (!a.path.length) this.runTo(a, p);
        if (!a.path.length) stop();
        return true;
      }
      world.follow(a, null);
      if (world.tick % Math.round(TICKS_PER_SECOND / PREDATORS.eats) === 0 && --p.amount <= 0) this.animals.delete(p.id);
      return true;
    }
    if (d < 0.9) {
      p.dead = true;
      p.angry = null;
      world.follow(p, null);
      world.follow(a, null);
      return true;
    }
    const near = d < PREDATORS.startle;
    a.pace = near ? PREDATORS.chase : def.pace;
    if ((world.tick + a.id) % 8 === 0 || !a.path.length) {
      this.runTo(a, p);
      if (!a.path.length) {
        a.fullUntil = world.tick + 15 * TICKS_PER_SECOND;
        stop();
        return false;
      }
    }
    if (near && (world.tick + p.id) % 6 === 0) {
      p.pace = PREDATORS.flee;
      for (const turn of [0, 0.7, -0.7, 1.4, -1.4]) {
        const angle = Math.atan2(p.z - a.z, p.x - a.x) + turn;
        const to = { x: p.x + Math.cos(angle) * 4, z: p.z + Math.sin(angle) * 4 };
        if (!hasClearLine(world.map, p, to)) continue;
        world.follow(p, [to]);
        break;
      }
    }
    return true;
  }

  private runTo(a: Animal, to: Point): void {
    const { world } = this;
    const goal = { x: to.x, z: to.z };
    world.follow(a, hasClearLine(world.map, a, goal) ? [goal] : findPath(world.map, a, goal));
  }

  /** The tile closest to a point in the river, on the same side as the hunter. With `water`, the other way round. */
  private shore(from: Point, to: Point, reach: number, water: boolean): Point | null {
    const { world } = this;
    const map = water ? world.waterMap : world.map;
    const region = map.region[tileAt(map, from.x, from.z)];
    let best: Point | null = null;
    let bestScore = Infinity;
    for (let z = Math.floor(to.z - reach); z <= to.z + reach; z++) {
      for (let x = Math.floor(to.x - reach); x <= to.x + reach; x++) {
        const p = { x: x + 0.5, z: z + 0.5 };
        const i = tileAt(map, p.x, p.z);
        const d = gap(p, to);
        if (i < 0 || !region || map.region[i] !== region || d > reach) continue;
        const score = d + gap(p, from) * 0.1;
        if (score < bestScore) {
          best = p;
          bestScore = score;
        }
      }
    }
    return best;
  }

  private fightBack(a: Animal): void {
    const { world } = this;
    const def = ANIMALS[a.kind];
    const { king } = world;
    const u = a.angry === KING_ID ? (king.stands ? king.state : undefined) : world.getUnit(a.angry!);
    if (!u || gap(a, u) > (u.kind === 'king' ? 14 : 9) || (u.kind !== 'king' && u.task.type !== 'hunt')) {
      a.angry = null;
      return;
    }
    if (gap(a, u) <= (a.swims ? LUNGE : 1.4)) {
      world.follow(a, null);
      if (a.cooldown > 0) return;
      a.cooldown = Math.round(def.every * TICKS_PER_SECOND);
      if (u.kind === 'king') king.hurt(def.damage, a);
      else world.hurtUnit(u, def.damage);
    } else if (a.swims) {
      if (a.path.length && (world.tick + a.id) % 10) return;
      a.pace = 1.1;
      const to = this.shore(a, u, 7, true);
      world.follow(a, to && hasClearLine(world.waterMap, a, to) ? [to] : null);
    } else if (!a.path.length || (world.tick + a.id) % 10 === 0) {
      world.follow(a, findPath(world.map, a, u));
    }
  }

  /** Now and then an animal wanders into an empty grazing ground. */
  private arrive(swims: boolean): void {
    const { world } = this;
    const herds = this.valley.filter((h) => !!ANIMALS[h.kind].swims === swims);
    const count = swims ? this.shoals : this.arrivals;
    for (let i = 0; i < herds.length; i++) {
      const h = herds[(count + i) % herds.length];
      const at = { x: h.x + 0.5, z: h.z + 0.5 };
      if (!isWalkable(swims ? world.waterMap : world.map, at.x, at.z)) continue;
      if ([...this.animals.values()].some((a) => a.home.x === at.x && a.home.z === at.z)) continue;
      if (world.units.some((u) => gap(u, at) < 4)) continue;
      if (swims) this.shoals += i + 1;
      else this.arrivals += i + 1;
      this.add(h.kind, at);
      return;
    }
  }

  /** Animals step aside when something is built where they stand. */
  makeRoom(r: Rect): void {
    const { world } = this;
    for (const a of this.animals.values()) {
      if (a.swims || a.x < r.x || a.x >= r.x + r.w || a.z < r.z || a.z >= r.z + r.d) continue;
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
      if ((a.kind === kind || (isFish(kind) && isFish(a.kind))) && d < bestDist) {
        best = a;
        bestDist = d;
      }
    }
    return best;
  }

  /** A blow from the king. Dangerous animals turn on him. */
  wound(a: Animal, damage: number, by: number): void {
    a.hp -= damage;
    if (a.hp <= 0) {
      a.dead = true;
      a.angry = null;
      this.world.follow(a, null);
    } else if (ANIMALS[a.kind].damage) a.angry = by;
  }

  /** Runs one hunter. True when it is busy hunting. */
  hunt(u: Unit): boolean {
    if (u.task.type !== 'hunt' || u.dropId !== null) return false;
    const { world } = this;
    const worker = u.kind === 'villager';
    u.working = false;
    if (worker && u.carry?.resource === catchOf(u.task.kind) && u.carry.amount >= this.world.armful) {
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
      u.work += (HUNT_RATE * world.pace(u)) / TICKS_PER_SECOND;
      if (u.work < 1) return true;
      u.work -= 1;
      world.load(u, catchOf(a.kind));
      if (--a.amount <= 0) this.animals.delete(a.id);
      return true;
    }
    const f = FIGHTERS[u.kind];
    if (a.angry === u.id && u.hp < f.hp * NERVE) {
      world.runHome(u);
      return true;
    }
    if (gap(u, a) <= (a.swims ? CAST : Math.max(THROW, f.range))) {
      world.follow(u, null);
      u.working = true;
      u.focus = { x: a.x, z: a.z };
      if (u.cooldown > 0) return true;
      u.cooldown = Math.round(f.every * TICKS_PER_SECOND);
      a.hp -= f.damage * (worker && world.copperTools ? COPPER_TOOLS.bonus : 1);
      if (a.hp <= 0) {
        a.dead = true;
        world.follow(a, null);
        // Pulled ashore, where it can be carried off.
        const bank = a.swims && this.shore(u, a, CAST + 1, false);
        if (bank) Object.assign(a, { x: bank.x, z: bank.z, prevX: bank.x, prevZ: bank.z });
      } else if (ANIMALS[a.kind].damage && a.angry === null) a.angry = u.id;
      return true;
    }
    if (u.path.length && (world.tick + u.id) % 10) return true;
    const goal = a.swims ? this.shore(u, a, CAST - 0.2, false) : a;
    const path = goal && findPath(world.map, u, goal);
    if (path) {
      world.follow(u, path);
      u.spot = tileAt(world.map, a.x, a.z);
    } else world.rest(u);
    return true;
  }
}
