import type { Age } from './ages';
import { BOATS, type BoatKind, type Cost, MARKET, PARTNERS, type PartnerName, RESOURCE_NAMES, type Resource, VOYAGE } from './defs';
import { tileAt, VALLEY_SIZE, VALLEY_START } from './map';
import { findPath, type Point } from './pathfinding';
import { createRng } from './rng';
import { SEA_LIST } from './sea';
import { type Building, distanceTo, REACH, TICKS_PER_SECOND, type Walker, type World } from './world';

/** A fishing boat. It goes out whenever somebody works at its landing. */
export interface Boat extends Walker {
  id: number;
  /** The landing it belongs to. */
  home: number;
  phase: 'moored' | 'out' | 'fishing' | 'back';
  /** How far the catch is, from 0 to 1. */
  work: number;
  /** Trips made, so that the next one goes elsewhere. */
  trips: number;
}

/** A ship or an ox cart on its way to a partner and back. While it is `away` it is beyond the map. */
export interface Voyage extends Walker {
  id: number;
  partner: PartnerName;
  /** The landing or yard it left from. */
  home: number;
  phase: 'leaving' | 'away' | 'back';
  /** The tick when it comes back into sight. */
  until: number;
  exit: Point;
  /** The way on from there, into the wide country. Missing if there is none, and in older saves. */
  far?: Point[];
  give: Cost;
  get: Cost;
  tries: number;
  /** It took the short and dangerous way. `seen` once something has happened there. */
  bold?: 'yes' | 'seen';
}

/** What is stored with a village. */
export interface FleetState {
  boats: Boat[];
  voyages: Voyage[];
  /** Trips finished, for each partner. */
  trust: Partial<Record<PartnerName, number>>;
}

const walker = (at: Point): Walker => ({ x: at.x, z: at.z, prevX: at.x, prevZ: at.z, path: [], repaths: 0, nextRepathTick: 0, closest: Infinity, stalled: 0 });
const MAX_TRIES = 6;

/** Boats on the river, and the village's own trade with places far away. */
export class Fleet {
  state: FleetState = { boats: [], voyages: [], trust: {} };

  /** Moorings of each landing, as long as the river stays the same. */
  private known = new Map<number, { turn: number; tiles: number[] }>();

  constructor(private world: World) {}

  restore(state: FleetState): void {
    this.state = state;
    for (const w of [...state.boats, ...state.voyages]) w.closest ??= Infinity;
  }

  // ---- Boats ---------------------------------------------------------------

  /** Boats of a landing, with the one being built. */
  count(b: Building, kind: BoatKind): number {
    const there = kind === 'ship' ? b.ships ?? 0 : this.state.boats.filter((o) => o.home === b.id).length;
    return there + (b.hull?.kind === kind ? 1 : 0);
  }

  build(b: Building, kind: BoatKind): void {
    if (b.kind !== 'dock' || b.progress < 1 || b.hull || !BOATS[kind] || this.count(b, kind) >= BOATS[kind].most) return;
    if (this.world.pay(BOATS[kind].cost)) b.hull = { kind, progress: 0 };
  }

  /** Open water around a landing, the closest tiles first. */
  berths(b: Building): number[] {
    const { waterMap: map } = this.world;
    const tiles: number[] = [];
    for (let z = b.z - 5; z < b.z + b.d + 5; z++) {
      for (let x = b.x - 4; x < b.x + b.w + 4; x++) {
        const i = tileAt(map, x, z);
        if (i >= 0 && !map.blocked[i] && distanceTo(b, x + 0.5, z + 0.5) > 0) tiles.push(i);
      }
    }
    const away = (i: number) => {
      const p = this.world.center(i);
      return distanceTo(b, p.x, p.z);
    };
    return tiles.sort((p, q) => away(p) - away(q) || p - q);
  }

  /** Where the boats of a landing lie: first its ships, then its fishing boats. All lie along the stream, clear of each other. */
  private moorings(b: Building): number[] {
    const { waterMap: map } = this.world;
    const known = this.known.get(b.id);
    if (known?.turn === this.world.moored) return known.tiles;
    const all = this.berths(b);
    const tiles: number[] = [];
    for (let n = 0; n < BOATS.ship.most + BOATS.fishing.most; n++) {
      const ship = n < BOATS.ship.most;
      const free = (i: number) => {
        const p = this.world.center(i);
        const long = ship ? [i - map.size, i + map.size] : [];
        if (long.some((t) => map.blocked[t] !== 0) || (ship && distanceTo(b, p.x, p.z) < 1 && Math.abs(p.z - b.z - b.d / 2) > b.d / 2)) return false;
        return tiles.every((t, k) => {
          const q = this.world.center(t);
          return Math.abs(p.x - q.x) >= 1.5 || Math.abs(p.z - q.z) >= (ship ? 4 : k < BOATS.ship.most ? 3 : 2.5);
        });
      };
      tiles.push(all.find(free) ?? all[(n * 2) % Math.max(1, all.length)] ?? -1);
    }
    this.known.set(b.id, { turn: this.world.moored, tiles });
    return tiles;
  }

  /** The tile where the n-th fishing boat of a landing lies, or -1. */
  boatBerth(b: Building, n: number): number {
    return this.moorings(b)[BOATS.ship.most + (n % BOATS.fishing.most)];
  }

  private berth(b: Building, n: number): Point | null {
    const tile = this.boatBerth(b, n);
    return tile < 0 ? null : this.world.center(tile);
  }

  private launch(b: Building): void {
    const { kind } = b.hull!;
    b.hull = null;
    if (kind === 'ship') b.ships = (b.ships ?? 0) + 1;
    else {
      const at = this.berth(b, this.count(b, 'fishing'));
      if (at) this.state.boats.push({ ...walker(at), swims: true, pace: BOATS.fishing.pace, id: this.world.takeId(), home: b.id, phase: 'moored', work: 0, trips: 0 });
    }
    this.world.notify(`${BOATS[kind].name} finished.`, 'good');
  }

  step(): void {
    const { world, state } = this;
    for (const b of world.buildings.values()) {
      if (!b.hull) continue;
      b.hull.progress += 1 / (BOATS[b.hull.kind].time * TICKS_PER_SECOND);
      if (b.hull.progress >= 1) this.launch(b);
    }
    if (state.boats.some((o) => !world.buildings.has(o.home))) state.boats = state.boats.filter((o) => world.buildings.has(o.home));
    const seat = new Map<number, number>();
    for (const o of state.boats) {
      const n = seat.get(o.home) ?? 0;
      seat.set(o.home, n + 1);
      this.move(o);
      this.fish(o, n);
    }
    for (const v of [...state.voyages]) this.sail(v);
  }

  private move(w: Walker): void {
    w.prevX = w.x;
    w.prevZ = w.z;
    this.world.advance(w);
  }

  /** People at work at a landing right now. */
  crew(b: Building): number {
    return this.world.units.filter((u) => u.task.type === 'craft' && u.task.id === b.id && u.working).length;
  }

  private fish(o: Boat, n: number): void {
    if (o.path.length) return;
    const { world } = this;
    const home = world.buildings.get(o.home)!;
    if (o.phase === 'moored') {
      if ((world.tick + o.id * 7) % TICKS_PER_SECOND || this.crew(home) <= n) return;
      const to = this.ground(home, o);
      if (!to) return;
      o.trips++;
      o.phase = 'out';
      world.follow(o, to);
    } else if (o.phase === 'out') o.phase = 'fishing';
    else if (o.phase === 'fishing') {
      o.work += world.pace() / (VOYAGE.cast * TICKS_PER_SECOND);
      if (o.work < 1) return;
      o.work = 0;
      o.phase = 'back';
      const at = this.berth(home, n);
      world.follow(o, at && findPath(world.waterMap, o, at));
    } else {
      // Close enough to hand the baskets over, even if the way was barred.
      world.stock.fish += VOYAGE.fish;
      o.phase = 'moored';
    }
  }

  /** A way to a fishing ground, never the same twice in a row. */
  private ground(home: Building, o: Boat): Point[] | null {
    const { world } = this;
    const map = world.waterMap;
    const rng = createRng(world.seed * 11 + o.id * 131 + o.trips);
    const region = map.region[tileAt(map, o.x, o.z)];
    for (let i = 0; i < 24; i++) {
      const p = { x: Math.floor(home.x + home.w / 2 + (rng() * 2 - 1) * 14) + 0.5, z: Math.floor(home.z + home.d / 2 + (rng() * 2 - 1) * 17) + 0.5 };
      const t = tileAt(map, p.x, p.z);
      if (t < 0 || map.region[t] !== region || distanceTo(home, p.x, p.z) < 5) continue;
      const path = findPath(map, o, p);
      if (path) return path;
    }
    return null;
  }

  // ---- Trade ---------------------------------------------------------------

  /** Trips and answered requests both make friends. */
  trust(name: PartnerName): number {
    const { asks } = PARTNERS[name];
    return (this.state.trust[name] ?? 0) + (asks === undefined ? 0 : this.world.city.state.friends[asks]);
  }

  get voyages(): number {
    return Object.values(this.state.trust).reduce((sum, n) => sum + n, 0);
  }

  /** The most of a good that one trip can carry. */
  room(name: PartnerName, give: Resource): number {
    const { bySea } = PARTNERS[name];
    const hold = bySea ? VOYAGE.ship : VOYAGE.cart * (this.world.progress.knows('carts') ? 1.5 : 1);
    return Math.floor(hold / MARKET.worth[give] + 1e-9);
  }

  /** What a partner gives for some goods. Friends pay better. */
  quote(name: PartnerName, give: Resource, amount: number, get: Resource): number {
    const p = PARTNERS[name];
    if (!p.wants.includes(give) || !p.gives.includes(get) || !(amount > 0)) return 0;
    const pays = (p.pays + Math.min(VOYAGE.trustMost, this.trust(name) * VOYAGE.trust)) * (p.bySea && this.world.has('greatDock') ? 1.25 : 1);
    return Math.floor((amount * MARKET.worth[give] * pays * this.world.progress.rules.reward * this.world.rivals.market * this.world.glory.price(give)) / (MARKET.worth[get] * this.world.glory.price(get)) + 1e-9);
  }

  /** Seconds beyond the map, there and back. */
  time(name: PartnerName): number {
    return PARTNERS[name].time * (this.world.progress.knows(PARTNERS[name].bySea ? 'sails' : 'carts') ? 0.75 : 1) * (PARTNERS[name].bySea && this.world.has('greatDock') ? 0.75 : 1);
  }

  private span(v: Voyage): number {
    return this.time(v.partner) * (v.bold ? VOYAGE.hurry : 1);
  }

  /** The landing with a free ship, or the yard whose cart is at home. */
  base(bySea: boolean): Building | undefined {
    const out = (b: Building) => this.state.voyages.filter((v) => v.home === b.id).length + this.world.rivals.marches.filter((m) => m.home === b.id).length;
    for (const b of this.world.buildings.values()) {
      if (b.progress >= 1 && b.kind === (bySea ? 'dock' : 'tradingYard') && out(b) < (bySea ? b.ships ?? 0 : 1)) return b;
    }
    return undefined;
  }

  /** Why nothing can be sent there now, or null. */
  problem(name: PartnerName): 'age' | 'ship' | 'cart' | null {
    const p = PARTNERS[name];
    if (this.world.progress.state.age < (p.age as Age)) return 'age';
    return this.base(p.bySea) ? null : p.bySea ? 'ship' : 'cart';
  }

  /** The dangerous way is shorter, and whoever takes it is paid better. */
  send(name: PartnerName, give: Resource, amount: number, get: Resource, bold = false): void {
    const { world } = this;
    if (!Object.hasOwn(PARTNERS, name) || this.problem(name) || !Number.isInteger(amount) || amount > this.room(name, give)) return;
    const gain = Math.floor(this.quote(name, give, amount, get) * (bold ? VOYAGE.bold : 1));
    const { bySea } = PARTNERS[name];
    const home = this.base(bySea)!;
    if (gain <= 0 || world.stock[give] < amount) return;
    const way = this.wayOut(home, bySea);
    if (!way) {
      world.notify(bySea ? 'The ship finds no way out to the open water.' : 'The cart finds no way out of the valley.', 'bad');
      return;
    }
    world.stock[give] -= amount;
    const v: Voyage = {
      ...walker(way.from), id: world.takeId(), partner: name, home: home.id, phase: 'leaving', until: 0, exit: way.path.at(-1)!, give: { [give]: amount }, get: { [get]: gain }, tries: 0,
      pace: bySea ? BOATS.ship.pace : 1,
    };
    if (bySea) v.swims = true;
    if (bold) v.bold = 'yes';
    world.follow(v, way.path);
    this.state.voyages.push(v);
  }

  /** From the landing or yard to the nearest edge of the valley it can reach. */
  private wayOut(home: Building, bySea: boolean): { from: Point; path: Point[] } | null {
    const { world } = this;
    const map = bySea ? world.waterMap : world.map;
    const { size, region } = map;
    const start = bySea ? this.shipBerth(home) : world.pickSpot({ x: home.x, z: home.z + home.d }, home, false);
    if (start < 0) return null;
    const from = world.center(start);
    let best = -1;
    let bestDist = Infinity;
    const last = VALLEY_SIZE - 1;
    const tile = (x: number, z: number) => (z + VALLEY_START) * size + x + VALLEY_START;
    for (let i = 0; i <= last; i++) {
      // Ships go downstream to the sea in the south, or north if that way is closed. Carts take any side but the far bank.
      for (const t of bySea ? [tile(i, 0), tile(i, last)] : [tile(0, i), tile(last, i), tile(i, 0), tile(i, last)]) {
        if (region[t] !== region[start]) continue;
        const p = world.center(t);
        const d = Math.hypot(p.x - from.x, p.z - from.z) + (bySea && t < tile(0, 1) ? 60 : 0);
        if (d < bestDist) [best, bestDist] = [t, d];
      }
    }
    const path = best >= 0 && findPath(map, from, world.center(best));
    return path ? { from, path } : null;
  }

  /** Further out from the edge of the valley, as far as it gets in the time. */
  private wayOn(v: Voyage, seconds: number): Point[] | undefined {
    const { exit } = v;
    const map = this.mapOf(v);
    const mid = VALLEY_START + VALLEY_SIZE / 2;
    const go = Math.min(120, (seconds / 2) * 2.6 * (v.pace ?? 1));
    const side = Math.abs(exit.x - mid) > Math.abs(exit.z - mid);
    const to = side ? { x: exit.x + Math.sign(exit.x - mid) * go, z: exit.z } : { x: exit.x, z: exit.z + Math.sign(exit.z - mid) * go };
    const label = map.region[tileAt(map, exit.x, exit.z)];
    const [spot] = this.world.spotsAround(to, 1, map, label);
    return (spot && findPath(map, exit, spot)) || undefined;
  }

  /** Beyond the valley it keeps moving out, and turns back in time. It is on nobody's way there, so it just follows its line. */
  private roam(v: Voyage): void {
    v.prevX = v.x;
    v.prevZ = v.z;
    if (!v.far) return;
    const { tick } = this.world;
    const total = this.span(v) * TICKS_PER_SECOND;
    const left = v.until - tick;
    let go = (Math.min(left, Math.max(0, total - left)) / TICKS_PER_SECOND) * 2.6 * (v.pace ?? 1);
    let from = v.exit;
    for (const p of v.far) {
      const long = Math.hypot(p.x - from.x, p.z - from.z);
      if (go <= long) {
        v.x = from.x + ((p.x - from.x) * go) / long;
        v.z = from.z + ((p.z - from.z) * go) / long;
        return;
      }
      go -= long;
      from = p;
    }
    v.x = from.x;
    v.z = from.z;
  }

  /** The tile where the n-th ship of a landing lies, or -1. */
  shipBerth(b: Building, n = 0): number {
    return this.moorings(b)[n % BOATS.ship.most];
  }

  private sail(v: Voyage): void {
    const { world } = this;
    if (v.phase === 'away') {
      if (v.bold === 'yes' && world.tick >= v.until - 0.5 * this.span(v) * TICKS_PER_SECOND && !world.court.state.matter) {
        v.bold = 'seen';
        world.court.ask(SEA_LIST[Math.floor(createRng(world.seed * 41 + v.id)() * SEA_LIST.length)], undefined, { voyage: v.id, to: PARTNERS[v.partner].name });
      }
      // They wait for the word of the king.
      if (world.court.state.matter?.args.voyage === v.id) v.until = Math.max(v.until, world.tick + TICKS_PER_SECOND);
      if (world.tick < v.until) {
        this.roam(v);
        return;
      }
      v.phase = 'back';
      v.tries = 0;
      Object.assign(v, { x: v.exit.x, z: v.exit.z, prevX: v.exit.x, prevZ: v.exit.z });
      this.headHome(v);
      return;
    }
    this.move(v);
    if (v.path.length) return;
    if (v.phase === 'leaving') {
      if (Math.hypot(v.x - v.exit.x, v.z - v.exit.z) < 1.5 || ++v.tries > MAX_TRIES) {
        v.phase = 'away';
        v.until = world.tick + Math.round(this.span(v) * TICKS_PER_SECOND);
        const far = this.wayOn(v, this.span(v));
        if (far) v.far = far;
      } else world.follow(v, findPath(this.mapOf(v), v, v.exit));
      return;
    }
    const home = world.buildings.get(v.home);
    // Without a landing, or with no way through, the goods are carried the last part.
    if (!home || distanceTo(home, v.x, v.z) <= REACH + (v.swims ? 4 : 0) || ++v.tries > MAX_TRIES) this.unload(v);
    else this.headHome(v);
  }

  /** It never comes home. A new ship must be built. */
  lose(v: Voyage): void {
    const { world, state } = this;
    state.voyages = state.voyages.filter((o) => o !== v);
    const home = world.buildings.get(v.home);
    if (v.swims && home?.ships) home.ships--;
  }

  private mapOf(v: Voyage) {
    return v.swims ? this.world.waterMap : this.world.map;
  }

  private headHome(v: Voyage): void {
    const { world } = this;
    const home = world.buildings.get(v.home);
    if (!home) return;
    const spot = v.swims ? this.shipBerth(home) : world.pickSpot(v, home, false, v);
    world.follow(v, spot < 0 ? null : findPath(this.mapOf(v), v, world.center(spot)));
  }

  private unload(v: Voyage): void {
    const { world, state } = this;
    state.voyages = state.voyages.filter((o) => o !== v);
    state.trust[v.partner] = (state.trust[v.partner] ?? 0) + 1;
    world.progress.barter(v.give);
    const goods = world.city.sealed(v.get);
    world.receive(goods);
    world.trades++;
    const [[r, n]] = Object.entries(goods) as [Resource, number][];
    world.notify(`Back from ${PARTNERS[v.partner].name} with ${n} ${RESOURCE_NAMES[r]}.`, 'good');
  }
}
