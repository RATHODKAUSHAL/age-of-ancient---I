import {
  BONUS, BUILDINGS, FIGHTERS, type GuardKind, GUARDS, RAIDS, type RaiderKind, RESOURCES, type Resource, TOWERS,
  type Cost, isLow, isYard, RESOURCE_NAMES,
} from './defs';
import { isBarracks } from './army';
import type { KingState } from './king';
import { type GameMap, tileAt, VALLEY_SIZE, VALLEY_START } from './map';
import { findPath, type Point } from './pathfinding';
import type { Rival } from './rivals';
import { createRng } from './rng';
import { type Building, distanceTo, isField, REACH, type Rect, TICKS_PER_SECOND, type Unit, type Walker, type World } from './world';

export interface Raider extends Walker {
  id: number;
  kind: RaiderKind;
  foe: true;
  hp: number;
  cooldown: number;
  goal: 'raid' | 'flee';
  /** A building being broken down because it is in the way. */
  breach: number | null;
  /** Ticks spent stuffing the sack. */
  looting: number;
  carry: { resource: Resource; amount: number } | null;
  exit: Point;
  tries: number;
  spot: number;
  working: boolean;
  focus: Point | null;
  /** The city that sent them. Bandits belong to none. */
  city?: number;
}

export interface RaidState {
  on: boolean;
  /** Raids so far, and how many ended without anything stolen. */
  count: number;
  beaten: number;
  /** Tick of the next raid. */
  next: number | null;
  /** Where the announced raid will come from. */
  from: (Point & { side: string }) | null;
  endsAt: number;
  stolen: boolean;
  raiders: Raider[];
}

/** For the renderer only: an arrow or sling ball in the air. */
export interface Shot {
  from: Point;
  to: Point;
  high: boolean;
}

const isGuard = (u: Unit) => u.kind !== 'villager';
const gap = (a: Point, b: Point) => Math.sqrt((a.x - b.x) ** 2 + (a.z - b.z) ** 2);
/** How far from their post guards look for trouble, and how far they will chase it. */
const WATCH = 9;
const LEASH = 15;
const MAX_TRIES = 6;

/** Whoever holds a position strikes only at what comes within reach. */
const holdReach = (u: Unit) => Math.max(1.4, FIGHTERS[u.kind].range);

/** Raids on the village, and everyone who fights in them. */
export class Raids {
  state: RaidState = {
    on: true, count: 0, beaten: 0, next: RAIDS.first * TICKS_PER_SECOND, from: null, endsAt: 0, stolen: false, raiders: [],
  };
  readonly shots: Shot[] = [];

  constructor(private world: World) {}

  step(): void {
    if (this.shots.length > 200) this.shots.length = 0;
    this.schedule();
    if (this.world.tick % TICKS_PER_SECOND === 7) this.shelter();
    this.shootFromTowers();
    for (const r of [...this.state.raiders]) if (r.hp > 0) this.act(r);
  }

  /** Ticks from one raid to the next. */
  private get pause(): number {
    return Math.round(RAIDS.between * this.world.progress.rules.peace) * TICKS_PER_SECOND;
  }

  setOn(on: boolean): void {
    const { state, world } = this;
    if (state.on === on) return;
    state.on = on;
    state.from = null;
    state.next = on ? world.tick + this.pause : null;
    if (!on) state.endsAt = world.tick;
  }

  // ---- The raid as a whole ---------------------------------------------------

  private schedule(): void {
    const { state, world } = this;
    if (!state.on || state.next === null) return;
    if (!state.from && world.tick >= state.next - RAIDS.warning * (world.court.has('gudhapurusha') ? 2 : 1) * TICKS_PER_SECOND) {
      state.from = this.chooseEntry();
      if (!state.from) {
        state.next = world.tick + this.pause;
        return;
      }
      world.notify(`Raiders are gathering in the ${state.from.side}.`, 'bad', state.from);
    }
    if (state.from && world.tick >= state.next) this.arrive(state.from);
  }

  /** Whether a place is more than a small pocket between rocks. */
  private isOpen(tile: number): boolean {
    const { size, region } = this.world.foeMap;
    const seen = new Set([tile]);
    for (const i of seen) {
      if (seen.size > 400) return true;
      for (const n of [i % size ? i - 1 : -1, (i + 1) % size ? i + 1 : -1, i - size, i + size]) if (region[n] === region[tile]) seen.add(n);
    }
    return false;
  }

  /** A spot on the edge of the valley from which the open country can be reached. */
  private chooseEntry(): RaidState['from'] {
    const { world, state } = this;
    const { size, region } = world.foeMap;
    const rng = createRng(world.seed * 17 + state.count + 1);
    const sides = ['north', 'south', 'west'];
    const side = sides[Math.floor(rng() * sides.length)];
    const wanted = Math.floor((side === 'west' ? 0.2 + rng() * 0.6 : 0.1 + rng() * 0.3) * VALLEY_SIZE);
    let best: RaidState['from'] = null;
    let bestDist = Infinity;
    const last = VALLEY_SIZE - 1;
    for (let i = 0; i <= last; i++) {
      const [x, z] = (side === 'west' ? [0, i] : [i, side === 'north' ? 0 : last]).map((n) => n + VALLEY_START);
      if (!region[z * size + x] || Math.abs(i - wanted) >= bestDist || !this.isOpen(z * size + x)) continue;
      bestDist = Math.abs(i - wanted);
      best = { x: x + 0.5, z: z + 0.5, side };
    }
    return best;
  }

  private arrive(from: NonNullable<RaidState['from']>): void {
    const { state, world } = this;
    const n = state.count++;
    const limit = Math.max(2, Math.floor(world.units.length * 0.7));
    const party: RaiderKind[] = [];
    const add = (kind: RaiderKind, count: number) => {
      for (let i = 0; i < count && party.length < limit; i++) party.push(kind);
    };
    const { raiders } = world.progress.rules;
    const scaled = (count: number) => Math.round(count * raiders);
    add('bandit', Math.max(1, scaled(2 + Math.min(6, Math.floor(n / 2)))));
    add('bowman', scaled(Math.min(5, Math.floor((n + 1) / 2))));
    add('brute', scaled(Math.min(5, Math.floor(n / 2))));
    const spots = world.spotsAround(from, party.length, world.foeMap);
    party.slice(0, spots.length).forEach((kind, i) => this.addRaider(kind, spots[i], from));
    state.from = null;
    state.next = world.tick + this.pause;
    state.endsAt = world.tick + RAIDS.stay * TICKS_PER_SECOND;
    state.stolen = false;
    this.remember(from.side, party);
  }

  /** The people remember who came, and from where. */
  private remember(side: string, party: RaiderKind[]): void {
    const { mind } = this.world;
    mind.raids++;
    mind.sides[side] = (mind.sides[side] ?? 0) + 1;
    for (const kind of party) mind.foes[kind] = (mind.foes[kind] ?? 0) + 1;
  }

  /** Open ground near a place, from which the whole country can be reached. */
  openNear(p: Point): Point | null {
    const { foeMap } = this.world;
    for (let ring = 0; ring < 14; ring++) {
      for (let dz = -ring; dz <= ring; dz++) {
        for (let dx = -ring; dx <= ring; dx += Math.abs(dz) === ring || !ring ? 1 : ring * 2) {
          const tile = tileAt(foeMap, p.x + dx, p.z + dz);
          if (tile >= 0 && foeMap.region[tile] && this.isOpen(tile)) return this.world.center(tile);
        }
      }
    }
    return null;
  }

  /** Warriors of another city attack. */
  assault(c: Rival, men: number, from: Point): void {
    const { world, state } = this;
    const party = Array.from({ length: men }, (_, i): RaiderKind => (c.age > 2 && i % 4 === 3 ? 'brute' : i % 3 === 1 ? 'bowman' : 'bandit'));
    const spots = world.spotsAround(from, men, world.foeMap);
    if (!state.raiders.length) state.stolen = false;
    party.slice(0, spots.length).forEach((kind, i) => (this.addRaider(kind, spots[i], from).city = c.id));
    this.remember(c.name, party);
    world.notify(`Warriors from ${c.name} attack!`, 'bad', from);
  }

  /** People without weapons who have seen a raid run from the next one, and go back to work when it is over. */
  private shelter(): void {
    const { world } = this;
    if (!world.mind.lessons.includes('shelter')) return;
    const { raiders } = this.state;
    for (const u of world.units) {
      if (isGuard(u) || u.task.type === 'attack') continue;
      const near = raiders.length ? this.nearestRaider(u, u.after ? 13 : 7) : null;
      if (near && !u.after && u.task.type !== 'move' && u.task.type !== 'idle') {
        const { task } = u;
        world.runHome(u);
        u.after = task;
      } else if (!near && u.after && u.task.type === 'idle') {
        world.setTask(u, u.after);
        delete u.after;
      }
    }
  }

  addRaider(kind: RaiderKind, at: Point, exit: Point = at): Raider {
    const raider: Raider = {
      id: this.world.takeId(), kind, foe: true, pace: FIGHTERS[kind].pace,
      x: at.x, z: at.z, prevX: at.x, prevZ: at.z, path: [], repaths: 0, nextRepathTick: 0, closest: Infinity, stalled: 0,
      hp: FIGHTERS[kind].hp, cooldown: 0, goal: 'raid', breach: null, looting: 0, carry: null,
      exit: { x: exit.x, z: exit.z }, tries: 0, spot: tileAt(this.world.map, at.x, at.z), working: false, focus: null,
    };
    this.state.raiders.push(raider);
    this.state.endsAt = Math.max(this.state.endsAt, this.world.tick + RAIDS.stay * TICKS_PER_SECOND);
    return raider;
  }

  private remove(r: Raider, away = false): void {
    const { state, world } = this;
    if (away && r.city) world.rivals.escaped(r.city, r.carry ? ({ [r.carry.resource]: r.carry.amount } as Cost) : {}, r.exit);
    state.raiders.splice(state.raiders.indexOf(r), 1);
    if (state.raiders.length) return;
    if (state.stolen) world.notify('The raiders got away with some of your goods.', 'bad');
    else {
      state.beaten++;
      world.notify('The raiders are gone, and nothing was lost.', 'good');
    }
  }

  // ---- One raider --------------------------------------------------------------

  private act(r: Raider): void {
    const { state, world } = this;
    r.working = false;
    if (r.cooldown > 0) r.cooldown--;
    if (world.tick >= state.endsAt && r.goal === 'raid') {
      r.goal = 'flee';
      r.breach = null;
      r.tries = 0;
      world.follow(r, null);
    }
    if (r.goal === 'raid') {
      const enemy = this.nearestDefender(r, FIGHTERS[r.kind].sight);
      if (enemy) {
        this.fight(r, enemy);
        return;
      }
    }
    if (r.breach !== null) {
      const b = world.buildings.get(r.breach);
      if (!b) r.breach = null;
      else {
        if (this.approach(r, b, true)) this.smash(r, b);
        return;
      }
    }
    if (r.goal === 'flee') this.flee(r);
    else if (r.kind === 'bandit') this.loot(r);
    else if (r.kind === 'brute') this.wreck(r);
    else this.escort(r);
  }

  private nearestDefender(r: Raider, sight: number): Unit | KingState | null {
    let best: Unit | KingState | null = null;
    let bestDist = sight;
    for (const u of this.world.units) {
      if (!isGuard(u) && u.task.type !== 'attack') continue;
      const d = gap(r, u);
      if (d < bestDist) {
        best = u;
        bestDist = d;
      }
    }
    const { king } = this.world;
    if (king.stands && gap(r, king.state) < bestDist) best = king.state;
    return best;
  }

  private fight(r: Raider, enemy: Unit | KingState): void {
    const { world } = this;
    const f = FIGHTERS[r.kind];
    if (gap(r, enemy) <= f.range) {
      world.follow(r, null);
      r.working = true;
      r.focus = { x: enemy.x, z: enemy.z };
      if (r.cooldown > 0) return;
      r.cooldown = Math.round(f.every * TICKS_PER_SECOND);
      if (f.range > 2) this.shots.push({ from: { x: r.x, z: r.z }, to: { x: enemy.x, z: enemy.z }, high: false });
      if (enemy.kind === 'king') world.king.hurt(f.damage, r);
      else world.hurtUnit(enemy, f.damage * (f.strong === enemy.kind ? BONUS : 1));
      return;
    }
    if (r.path.length && (world.tick + r.id) % 10) return;
    const path = findPath(world.foeMap, r, enemy);
    if (path) world.follow(r, path);
    else if (r.breach === null) this.breakIn(r);
    else {
      const b = world.buildings.get(r.breach);
      if (!b) r.breach = null;
      else if (this.approach(r, b, true)) this.smash(r, b);
    }
  }

  private loot(r: Raider): void {
    const { world, state } = this;
    const caravan = world.caravan?.phase === 'leaving' ? null : world.caravan;
    const store = this.nearestBuilding(r, (b) => b.kind === 'center' || b.kind === 'storehouse' || b.kind === 'granary');
    if (caravan && (!store || gap(r, caravan) < distanceTo(store, r.x, r.z))) {
      if ((world.tick + r.id) % 10 === 0) world.follow(r, null);
      if (!this.approach(r, { x: caravan.x, z: caravan.z, w: 0, d: 0 })) return;
      world.scareCaravan();
      state.stolen = true;
      r.goal = 'flee';
      return;
    }
    if (!store) {
      r.goal = 'flee';
      return;
    }
    if (!this.approach(r, store)) return;
    r.working = true;
    r.focus = { x: store.x + store.w / 2, z: store.z + store.d / 2 };
    if (++r.looting < RAIDS.lootTime * TICKS_PER_SECOND) return;
    const resource = RESOURCES.reduce((a, b) => (world.stock[b] > world.stock[a] ? b : a));
    // They never take more than a fifth of a pile, so one raid cannot ruin a village.
    const amount = Math.ceil(Math.min(RAIDS.loot, Math.ceil(world.stock[resource] / 5)) * world.court.storage);
    if (amount > 0) {
      world.stock[resource] -= amount;
      world.mind.losses++;
      r.carry = { resource, amount };
      world.notify(`A bandit is running off with ${amount} ${RESOURCE_NAMES[resource]}!`, 'bad', r);
    }
    r.goal = 'flee';
  }

  private wreck(r: Raider): void {
    const b = this.nearestBuilding(r, (o) => !isField(o.kind) && !isLow(o.kind) && !isYard(o.kind) && o.kind !== 'bridge' && !this.world.isLastCenter(o));
    if (!b) r.goal = 'flee';
    else if (this.approach(r, b)) this.smash(r, b);
  }

  /** Bowmen hang around whoever is doing the stealing. */
  private escort(r: Raider): void {
    const others = this.state.raiders.filter((o) => o.kind !== 'bowman' && o.goal === 'raid');
    if (!others.length) {
      r.goal = 'flee';
      return;
    }
    if ((this.world.tick + r.id) % 20 === 0) this.world.follow(r, null);
    const lead = others.reduce((a, b) => (gap(b, r) < gap(a, r) ? b : a));
    if (gap(lead, r) > 2.5) this.approach(r, { x: lead.x, z: lead.z, w: 0, d: 0 });
  }

  private flee(r: Raider): void {
    const { world } = this;
    if (gap(r, r.exit) < 1) {
      if (r.carry) this.state.stolen = true;
      this.remove(r, true);
      return;
    }
    if (r.path.length) return;
    const path = findPath(world.foeMap, r, r.exit);
    if (path && ++r.tries <= MAX_TRIES) world.follow(r, path);
    else if (path) this.remove(r, true); // Hopelessly jammed: let them slip away.
    else this.breakIn(r);
  }

  /** Walk up to something. True once within arm's reach. */
  private approach(r: Raider, target: Rect, breaking = false): boolean {
    const { world } = this;
    if (distanceTo(target, r.x, r.z) <= REACH) {
      world.follow(r, null);
      r.tries = 0;
      return true;
    }
    if (r.path.length) return false;
    const spot = world.pickSpot(r, target, false, r, world.foeMap);
    const path = spot < 0 ? null : findPath(world.foeMap, r, world.center(spot));
    if (path && ++r.tries <= MAX_TRIES) {
      r.spot = spot;
      world.follow(r, path);
    } else if (breaking || path) {
      r.breach = null;
      r.tries = 0;
      r.goal = 'flee';
    } else {
      this.breakIn(r);
    }
    return false;
  }

  /** No way through: attack the nearest wall, gate or building that can be reached. */
  private breakIn(r: Raider): void {
    const { world } = this;
    const barriers = [...world.buildings.values()]
      .filter((b) => b.solid && !isField(b.kind) && !isLow(b.kind) && !isYard(b.kind) && b.kind !== 'bridge' && !world.isLastCenter(b))
      .sort((a, b) => distanceTo(a, r.x, r.z) - distanceTo(b, r.x, r.z) || a.id - b.id);
    for (const b of barriers) {
      if (world.pickSpot(r, b, false, r, world.foeMap) < 0) continue;
      r.breach = b.id;
      r.tries = 0;
      return;
    }
    this.remove(r);
  }

  private smash(r: Raider, b: Building): void {
    const f = FIGHTERS[r.kind];
    r.working = true;
    r.focus = { x: b.x + b.w / 2, z: b.z + b.d / 2 };
    if (r.cooldown > 0) return;
    r.cooldown = Math.round(f.every * TICKS_PER_SECOND);
    this.world.damageBuilding(b, f.damage * f.siege);
  }

  private nearestBuilding(p: Point, wanted: (b: Building) => boolean): Building | null {
    let best: Building | null = null;
    let bestDist = Infinity;
    for (const b of this.world.buildings.values()) {
      const d = distanceTo(b, p.x, p.z);
      if (d < bestDist && b.progress >= 1 && wanted(b)) {
        best = b;
        bestDist = d;
      }
    }
    return best;
  }

  // ---- Defence -------------------------------------------------------------------

  nearestRaider(p: Point, reach: number): Raider | null {
    let best: Raider | null = null;
    let bestDist = reach;
    for (const r of this.state.raiders) {
      const d = gap(p, r);
      if (r.hp > 0 && d < bestDist) {
        best = r;
        bestDist = d;
      }
    }
    return best;
  }

  hurt(r: Raider, damage: number): void {
    r.hp -= damage;
    if (r.hp > 0) return;
    const { world } = this;
    if (r.carry) {
      world.stock[r.carry.resource] += r.carry.amount;
      world.notify(`Recovered ${r.carry.amount} ${r.carry.resource} from a bandit.`, 'good', r);
    }
    this.remove(r);
  }

  private shootFromTowers(): void {
    if (!this.state.raiders.length) return;
    for (const b of this.world.buildings.values()) {
      const tower = TOWERS[b.kind];
      if (!tower || b.progress < 1) continue;
      if (b.cooldown > 0) {
        b.cooldown--;
        continue;
      }
      const at = { x: b.x + b.w / 2, z: b.z + b.d / 2 };
      const r = this.nearestRaider(at, tower.range);
      if (!r) continue;
      b.cooldown = Math.round(tower.every * TICKS_PER_SECOND);
      this.shots.push({ from: at, to: { x: r.x, z: r.z }, high: true });
      this.hurt(r, tower.damage);
    }
  }

  /** Runs a villager or guard that is fighting or looking for a fight. True when it is busy with that. */
  command(u: Unit): boolean {
    const { world } = this;
    const full = FIGHTERS[u.kind].hp;
    if (u.cooldown > 0) u.cooldown--;
    if (u.hp < full && world.tick % (2 * TICKS_PER_SECOND) === 0) u.hp = Math.min(full, u.hp + 1);

    if (u.task.type !== 'attack') {
      const walks = !!u.patrol && u.task.type === 'move';
      if (!isGuard(u) || (u.task.type !== 'idle' && !walks) || u.cooldown > 0) return false;
      if (u.patrol) u.post = { x: u.x, z: u.z };
      const near = u.hold ? this.nearestRaider(u, holdReach(u)) : this.nearestRaider(u.post, WATCH);
      if (!near) return false;
      world.setTask(u, { type: 'attack', id: near.id, auto: true });
    }
    const task = u.task as Extract<Unit['task'], { type: 'attack' }>;
    let target = this.state.raiders.find((r) => r.id === task.id);
    if (u.hold && target && gap(u, target) > holdReach(u)) target = undefined;
    const tooFar = task.auto && gap(u, u.post) > LEASH;
    if (!target && isGuard(u) && !tooFar) {
      target = this.nearestRaider(u, u.hold ? holdReach(u) : WATCH) ?? undefined;
      if (target) world.setTask(u, { type: 'attack', id: target.id, auto: true });
    }
    if (!target || tooFar) {
      this.standDown(u);
      return true;
    }
    const f = FIGHTERS[u.kind];
    if (gap(u, target) <= f.range) {
      world.follow(u, null);
      u.working = true;
      u.focus = { x: target.x, z: target.z };
      if (u.cooldown > 0) return true;
      u.cooldown = Math.round(f.every * TICKS_PER_SECOND);
      if (f.range > 2) this.shots.push({ from: { x: u.x, z: u.z }, to: { x: target.x, z: target.z }, high: false });
      this.hurt(target, f.damage * (f.strong === target.kind ? BONUS : 1) * world.army.might(u));
      world.army.fought(u);
      return true;
    }
    if (u.path.length && (world.tick + u.id) % 10) return true;
    const path = findPath(world.map, u, target);
    if (path) world.follow(u, path);
    else {
      world.rest(u);
      u.cooldown = TICKS_PER_SECOND; // Out of reach for now; look again in a second.
    }
    return true;
  }

  /** Guards walk back to their post; villagers just stop. */
  private standDown(u: Unit): void {
    const { world } = this;
    if (!isGuard(u) || gap(u, u.post) < 1.5) {
      world.rest(u);
      return;
    }
    world.setTask(u, { type: 'move' });
    u.spot = tileAt(world.map, u.post.x, u.post.z);
    world.follow(u, findPath(world.map, u, u.post));
  }

  /** What a new soldier costs. */
  wages(kind: GuardKind): Cost {
    const { cost } = FIGHTERS[kind];
    return this.world.court.law('levy') ? Object.fromEntries(Object.entries(cost!).map(([r, n]) => [r, Math.ceil(n / 2)])) : cost!;
  }

  draft(b: Building, kind: GuardKind): void {
    if (!isBarracks(b.kind) || b.progress < 1 || b.queue >= GUARDS.queue || !FIGHTERS[kind]?.cost) return;
    if (!this.world.pay(this.wages(kind))) return;
    b.drafts.push(kind);
    b.queue++;
  }
}

/** Points of damage a building takes before it falls. */
export const strengthOf = (b: Pick<Building, 'kind'>) => BUILDINGS[b.kind].strength ?? 130;

/** Gates and farms never stop your own people. */
export const isOpen = (b: Pick<Building, 'kind'>) => isField(b.kind) || isLow(b.kind) || isYard(b.kind) || b.kind === 'gate' || b.kind === 'bridge';

/** The map as raiders see it: the same, except that gates are shut. */
export const closedCopy = (map: GameMap): GameMap => ({ ...map, blocked: map.blocked.slice(), region: map.region.slice() });
