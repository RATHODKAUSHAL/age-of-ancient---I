import { type Age, AGES, ageOf, HOUSE_AGE, LAST_AGE } from './ages';
import { growthAt } from './climate';
import {
  type BuildingKind, BUILDINGS, type Cost, CROPS, FIGHTERS, FLOOD, FOODS, type GuardKind, HOMES, type HouseLevel, HOUSES, isLow, isStreet, larder, MARKET, RECIPES, RESOURCE_NAMES,
  type Resource, RESOURCES, shortOf, START, type Stock, TOWERS, VOYAGE, YEAR, TICKS_PER_SECOND } from './defs';
import { FLOOD_REACH, Terrain } from './map';
import { type Lesson, type Mind, newMind, reflect } from './mind';
import { findPath, type Point } from './pathfinding';
import type { Life } from './people';
import { createRng } from './rng';
import { type Building, isField, type Rect, type World } from './world';

/** Another city. It is reckoned once a second as a whole; its buildings are real. */
export interface Rival {
  /** Its number on the map. The village of the player is 0. */
  id: number;
  name: string;
  /** From 0, peaceful, to 1, warlike. */
  temper: number;
  age: Age;
  people: number;
  /** How far the next newcomer is. */
  growth: number;
  soldiers: number;
  stock: Stock;
  buildings: Building[];
  mind: Mind;
  /** What it thinks of each city, from -100 to 100. */
  feel: number[];
  /** It attacks nobody until this second. */
  peace: number;
  /** The second when its next cart goes out. */
  nextCart: number;
  /** Trips made to faraway partners. */
  afar: number;
  /** Whether the player has heard of it. */
  met: boolean;
  /** Wars won and lost. */
  won: number;
  lost: number;
  doing: string;
}

/** A cart or an army between two cities. It keeps to the tracks, and is on nobody's way. */
export interface March {
  id: number;
  kind: 'cart' | 'army';
  from: number;
  to: number;
  phase: 'out' | 'there' | 'back';
  x: number;
  z: number;
  prevX: number;
  prevZ: number;
  path: Point[];
  /** The tick when it is done there. */
  until: number;
  goods: Cost;
  /** What a cart is to bring back. */
  get: Cost;
  men: number;
  /** Soldiers of the player. */
  troops?: { kind: GuardKind; hp: number; id?: number; life?: Life; drill?: number; station?: number }[];
  /** The trading yard of the player that the cart belongs to. */
  home?: number;
}

type Packed = [id: number, kind: BuildingKind, x: number, z: number, progress: number, hp: number, level: HouseLevel, water?: number];
export interface RivalState {
  cities: (Omit<Rival, 'buildings'> & { buildings: Packed[] })[];
  marches: March[];
  nextId: number;
  /** Raiders of a city who made it out, with their loot. They gather before they go home. */
  back: { city: number; men: number; goods: Cost; at: Point }[];
}

/** Real cities of the Indus civilisation that have no map of their own here. */
const NAMES = ['Rakhigarhi', 'Ganweriwala', 'Kalibangan', 'Chanhu-daro', 'Kot Diji', 'Surkotada', 'Amri', 'Nausharo', 'Rupar', 'Desalpur'];
/** Half the width of the ground inside a city wall. */
export const RING = 17;
/** Nobody else may build this close to the middle of a city. */
const LAND = 36;
/** Streets run along these lines, counted from the middle. */
const LANES = [-9, 0, 9];
const MOST_PEOPLE = 72;
const STEP = 2.6 / TICKS_PER_SECOND;
/** The youngest a city can be, in seconds, when it enters an age. */
const SEASONED: Record<Age, number> = { 1: 0, 2: 400, 3: 950, 4: 1800 };
/** Cities leave the player in peace for so many seconds. */
export const FIRST_WAR = 900;
/** How much more a city pays for what it lacks, and how much less for what it has. */
const PRICE = { most: 1.5, least: 0.7 };
/** Below this a city wants no trade, and may send an army. */
const ANGRY = -25;
export const moodOf = (feel: number) => (feel >= 35 ? 'friendly' : feel >= 0 ? 'calm' : feel > ANGRY ? 'wary' : 'hostile');

const valueOf = (goods: Cost) => Object.entries(goods).reduce((sum, [r, n]) => sum + MARKET.worth[r as Resource] * n, 0);
const list = (goods: Cost) => (Object.entries(goods) as [Resource, number][]).filter(([, n]) => n > 0).map(([r, n]) => `${n} ${RESOURCE_NAMES[r]}`).join(' and ');
/** What one healthy soldier is worth in a battle. */
const MIGHT: Record<GuardKind, number> = { swordsman: 1, spearman: 1.1, horseman: 1.7, archer: 1.1, slinger: 0.9 };
const mightOf = (t: { kind: GuardKind; hp: number }) => (MIGHT[t.kind] * t.hp) / FIGHTERS[t.kind].hp;

/** Other cities of the age. They grow, learn, trade and go to war by themselves. */
export class Rivals {
  cities: Rival[] = [];
  marches: March[] = [];
  /** Goes up whenever a building appears, changes or falls, for the renderer. */
  turnOf: number[] = [];
  private back: RivalState['back'] = [];
  private nextId = 1_000_000;

  constructor(private world: World) {}

  // ---- Beginning, saving and loading -----------------------------------------

  /** An older village meets cities that have had as much time as itself. */
  start(older = 0): void {
    const { world } = this;
    const rng = createRng(world.seed * 23 + 9);
    const names = [...NAMES];
    // Some are peaceful and some are not, on every map.
    const n = world.map.cities.length;
    const tempers = world.map.cities.map((_, i) => 0.12 + ((i + rng()) / n) * 0.82).sort((a, b) => ((a * 7919) % 1) - ((b * 7919) % 1));
    this.cities = world.map.cities.map((_, i) => ({
      id: i + 1, name: names.splice(Math.floor(rng() * names.length), 1)[0], temper: Math.round(tempers[i] * 100) / 100, age: 1, people: 8, growth: 0, soldiers: 0,
      stock: { ...START }, buildings: [], mind: newMind(), feel: [0, ...world.map.cities.map(() => 0)], peace: FIRST_WAR * (0.9 + rng() * 0.6), nextCart: 200 + rng() * 80, afar: 0, met: false, won: 0, lost: 0, doing: '',
    }));
    this.turnOf = this.cities.map(() => 0);
    for (const c of this.cities) {
      const at = this.middle(c);
      this.put(c, 'center', at.x - 6, at.z - 6, 1);
      for (const kind of ['house', 'house', 'farm'] as const) {
        const p = this.place(c, kind);
        if (p) this.put(c, kind, p.x, p.z, 1);
      }
    }
    // They only build while nobody is looking: no carts and no wars.
    const seconds = Math.min(1500, Math.floor(older));
    if (seconds) {
      world.allAtOnce(() => {
        for (let s = world.seconds - seconds; s < world.seconds; s++) for (const c of this.cities) this.live(c, s, s - world.seconds + seconds);
      });
    }
    for (const c of this.cities) {
      c.nextCart += older;
      c.peace += older;
    }
  }

  save(): RivalState {
    return {
      cities: this.cities.map((c) => ({ ...c, buildings: c.buildings.map((b): Packed => (b.water === undefined ? [b.id, b.kind, b.x, b.z, b.progress, b.hp, b.level] : [b.id, b.kind, b.x, b.z, b.progress, b.hp, b.level, b.water])) })),
      marches: this.marches, nextId: this.nextId, back: this.back,
    };
  }

  /** Call before the map is labelled and the canals are filled. */
  restore(s: RivalState): void {
    this.nextId = s.nextId;
    this.marches = s.marches;
    this.back = s.back;
    this.turnOf = s.cities.map(() => 0);
    this.cities = s.cities.map((c) => ({
      ...c,
      stock: { ...START, ...c.stock },
      buildings: c.buildings.map(([id, kind, x, z, progress, hp, level, water]) => {
        const b = this.make(id, kind, x, z, progress);
        Object.assign(b, { hp, level });
        if (water !== undefined) b.water = water;
        this.world.settle(b, true, false);
        return b;
      }),
    }));
  }

  // ---- What others may ask ---------------------------------------------------

  middle(c: { id: number }): Point {
    return this.world.map.cities[c.id - 1];
  }

  nameOf(id: number): string {
    return id ? this.cities[id - 1].name : 'your city';
  }

  /** The city whose land this is. */
  owner(x: number, z: number): Rival | undefined {
    return this.cities.find((c) => Math.max(Math.abs(this.middle(c).x - x), Math.abs(this.middle(c).z - z)) < LAND);
  }

  *canals(): Generator<Building> {
    for (const c of this.cities) for (const b of c.buildings) if (b.kind === 'canal' && b.progress >= 1) yield b;
  }

  /** Everything a city owns, in gold. The village of the player is reckoned the same way. */
  wealth(id: number): number {
    const c = this.cities[id - 1];
    const { world } = this;
    const all: Iterable<Building> = c ? c.buildings : world.buildings.values();
    let sum = valueOf(c ? c.stock : world.stock) + (c ? c.people + c.soldiers : world.units.length) * 5 + (c ? c.age : world.progress.state.age) * 40;
    for (const b of all) if (b.progress >= 1) sum += valueOf(BUILDINGS[b.kind].cost) + (b.kind === 'house' ? (b.level - 1) * 10 : 0);
    return Math.round(sum);
  }

  /** How strong a city is behind its walls. */
  defence(id: number): number {
    const c = this.cities[id - 1];
    const all = c ? c.buildings : [...this.world.buildings.values()];
    let towers = 0;
    let walls = 0;
    for (const b of all) {
      if (b.progress < 1) continue;
      if (b.kind in TOWERS) towers++;
      else if (b.kind === 'wall' || b.kind === 'woodWall') walls++;
    }
    const men = c ? c.soldiers * (0.9 + c.age * 0.1) : this.world.units.reduce((sum, u) => sum + (u.kind === 'villager' ? 0 : mightOf(u as { kind: GuardKind; hp: number })), 0);
    return (men + (c ? c.people : this.world.units.length) * 0.08) * (1 + Math.min(0.5, walls / 220)) + towers * 0.7;
  }

  /** How strong some soldiers of the player are, in the same measure as `defence`. */
  strength(ids: Iterable<number>): number {
    let sum = 0;
    for (const id of ids) {
      const u = this.world.getUnit(id);
      if (u && u.kind !== 'villager') sum += mightOf(u as { kind: GuardKind; hp: number });
    }
    return sum;
  }

  /** The partners give a little less to the village when another city is a better customer. It is the share that is left. */
  get market(): number {
    const own = this.world.fleet.voyages;
    const lead = Math.max(0, ...this.cities.map((c) => c.afar)) - own;
    return 1 - Math.min(0.2, Math.max(0, lead) * 0.015);
  }

  /** Soldiers of the player who are on the march. They keep their homes. */
  get away(): number {
    return this.marches.reduce((sum, m) => sum + (m.troops?.length ?? 0), 0);
  }

  // ---- Time ------------------------------------------------------------------

  step(): void {
    const { world } = this;
    for (const m of [...this.marches]) this.walk(m);
    const beat = world.tick % TICKS_PER_SECOND;
    for (const c of this.cities) {
      if (beat !== c.id * 4) continue;
      const now = Math.floor(world.seconds);
      this.live(c, now, now);
      this.deal(c, now);
      if (now % 30 === c.id * 3) this.consider(c, now);
      if (!c.met && world.fog.knows(this.middle(c).x, this.middle(c).z)) this.meet(c, `Your people found the city of ${c.name}.`);
    }
    if (beat === 1) this.gather();
  }

  meet(c: Rival, text: string): void {
    c.met = true;
    this.world.notify(text, 'info', this.middle(c));
  }

  /** Luck that is the same whenever the same moment is played again. */
  private luck(c: Rival, now: number, n: number): number {
    return createRng(this.world.seed * 41 + c.id * 977 + Math.floor(now) * 13 + n * 101)();
  }

  /** One second in the life of a city. `old` is its age in seconds. */
  private live(c: Rival, now: number, old: number): void {
    this.work(c, now);
    this.build(c, now, old);
    this.till(c, now);
    if (now % YEAR === FLOOD.peak) this.flood(c);
    for (const lesson of reflect(c.mind)) if (c.met && lesson === 'walls') this.world.notify(`${c.name} has learned from an attack and builds a wall.`, 'info', this.middle(c));
  }

  private housing(c: Rival): number {
    return c.buildings.reduce((sum, b) => sum + (b.progress < 1 ? 0 : b.kind === 'house' ? HOUSES[b.level].homes : HOMES[b.kind] ?? 0), 0);
  }

  private count(c: Rival, kind: BuildingKind, ready = false): number {
    let n = 0;
    for (const b of c.buildings) if (b.kind === kind && (!ready || b.progress >= 1)) n++;
    return n;
  }

  /** What a city likes to have in store. */
  private aim(c: Rival): Stock {
    const n = c.people;
    const later = (age: Age, v: number) => (c.age >= age ? v : 0);
    return {
      food: 120 + n * (this.knows(c, 'stores') ? 9 : 5), fish: 0, meat: 0, milk: 20, dried: 0, ghee: 0, wood: 220, stone: 110, clay: 60, bricks: 120 + later(2, 60), pottery: 25, copper: later(2, 60), gold: later(2, 20) + later(3, 30),
      cotton: later(2, 20), cloth: later(2, 20), beads: later(3, 15), bangles: 0, vessels: later(3, 6), seals: later(3, 6),
    };
  }

  private knows(c: Rival, lesson: Lesson): boolean {
    return c.mind.lessons.includes(lesson);
  }

  private work(c: Rival, now: number): void {
    const { stock } = c;
    const aim = this.aim(c);
    const farms = this.count(c, 'farm', true) * 3 + this.count(c, 'garden', true);
    let hands = c.people;
    // Fields take who they need, as long as the stores are not full.
    const farmers = stock.food > aim.food * 2 ? 1 : Math.min(farms, Math.ceil(hands * 0.55));
    const tank = c.buildings.some((b) => b.kind === 'reservoir' && b.progress >= 1);
    stock.food += farmers * 0.17 * Math.max(growthAt(now, this.world.seed), tank ? 1 : 0) + (c.people - farmers) * 0.012;
    hands -= farmers;
    for (const b of c.buildings) {
      const recipe = b.progress >= 1 && RECIPES[b.kind];
      if (!recipe || hands < 2) continue;
      const [made] = Object.keys(recipe.makes) as Resource[];
      const batches = (2 / recipe.time) * 0.6;
      if (stock[made] > aim[made] * 1.8 + 8 || shortOf(stock, recipe.uses).length) continue;
      hands -= 2;
      for (const r of Object.keys(recipe.uses) as Resource[]) stock[r] = Math.max(0, stock[r] - recipe.uses[r]! * batches);
      stock[made] += recipe.makes[made]! * batches;
    }
    if (this.count(c, 'cottonField', true) && stock.cotton < 60) stock.cotton += 0.35;
    // The rest fetch what is missing most.
    const raw = (['wood', 'stone', 'clay', 'copper', 'gold'] as const).filter((r) => aim[r] && stock[r] < aim[r] * 1.6);
    const lack = raw.map((r) => Math.max(0.05, 1 - stock[r] / aim[r]));
    const all = lack.reduce((a, b) => a + b, 0);
    raw.forEach((r, i) => (stock[r] += ((hands * lack[i]) / all) * (r === 'gold' ? 0.05 : 0.13)));
    // Meals.
    const eaten = (c.people + c.soldiers) * 0.05 * (this.count(c, 'granary', true) ? 0.75 : 1);
    if (larder(stock) < eaten) {
      if (!c.mind.hunger || now % 60 === 0) c.mind.hunger++;
      if (now % 20 === 0 && c.people > 6) c.people--;
    } else {
      let left = eaten;
      for (const r of [...FOODS].reverse()) {
        const part = Math.min(left, stock[r]);
        stock[r] -= part;
        left -= part;
      }
      if (c.people + c.soldiers < Math.min(MOST_PEOPLE, this.housing(c)) && stock.food > 50) c.growth += (0.8 + ((c.id * 37 + this.world.seed) % 5) * 0.1) / 8;
    }
    if (c.growth >= 1) {
      c.growth = 0;
      stock.food -= 10;
      const army = Math.min(26, (this.knows(c, 'soldiers') ? 4 : 0) + Math.floor(c.people * (0.05 + c.temper * 0.33)));
      const wages = FIGHTERS.spearman.cost!;
      if (this.count(c, 'guardhouse', true) && c.soldiers < army && !shortOf(stock, wages).length) {
        this.pay(c, wages);
        c.soldiers++;
      } else c.people++;
    }
  }

  private pay(c: Rival, cost: Cost): void {
    let food = cost.food ?? 0;
    for (const r of FOODS) {
      const part = Math.min(food, c.stock[r]);
      c.stock[r] -= part;
      food -= part;
    }
    for (const r of Object.keys(cost) as Resource[]) if (r !== 'food') c.stock[r] -= cost[r]!;
  }

  /** Fields go through their year on their own, and tanks fill and empty. */
  private till(c: Rival, now: number): void {
    for (const b of c.buildings) {
      if (b.water !== undefined && b.progress >= 1) b.water = Math.max(0.12, Math.min(1, b.water + this.world.tankFlow(b, now) - 0.003));
      if (!b.crop) continue;
      const { sow, grow, food } = CROPS[b.kind]!;
      const long = sow + grow + 20;
      const t = (now + (b.id % 97) * 7) % long;
      b.crop = t < sow ? { stage: 'sow', progress: t / sow, food: 0 } : t < sow + grow ? { stage: 'grow', progress: (t - sow) / grow, food: 0 } : { stage: 'ripe', progress: 0, food: Math.ceil((food * (long - t)) / 20) };
    }
  }

  // ---- Building ----------------------------------------------------------------

  private make(id: number, kind: BuildingKind, x: number, z: number, progress: number): Building {
    const { w, d } = BUILDINGS[kind];
    return { id, kind, x, z, w, d, progress, solid: true, hp: 100, level: 1, upgrading: null, queue: 0, arriving: 0, fertile: false, drafts: [], cooldown: 0, crop: isField(kind) ? { stage: 'sow', progress: 0, food: 0 } : null };
  }

  private put(c: Rival, kind: BuildingKind, x: number, z: number, progress = 0): Building {
    const b = this.make(this.nextId++, kind, x, z, progress);
    if (kind === 'reservoir') b.water = 0.4;
    c.buildings.push(b);
    this.world.settle(b, true);
    this.changed(c);
    return b;
  }

  private changed(c: Rival): void {
    this.turnOf[c.id - 1]++;
  }

  private remove(c: Rival, b: Building): void {
    c.buildings.splice(c.buildings.indexOf(b), 1);
    this.world.settle(b, false);
    this.changed(c);
  }

  private build(c: Rival, now: number, old: number): void {
    const { stock } = c;
    const site = c.buildings.find((b) => b.progress < 1 || b.hp < 100);
    if (site) {
      const effort = Math.min(5, Math.ceil(c.people / 5));
      if (site.progress < 1) site.progress = Math.min(1, site.progress + effort / BUILDINGS[site.kind].work);
      else site.hp = Math.min(100, site.hp + effort * 4);
      c.doing = `${site.progress < 1 ? 'Building' : 'Repairing'}: ${BUILDINGS[site.kind].name.toLowerCase()}`;
      if (site.progress >= 1) this.world.settle(site, true);
      this.changed(c);
      return;
    }
    this.advance(c, now, old);
    if (this.fortify(c)) return;
    const homes = c.buildings.filter((b) => b.kind === 'house');
    const crowded = c.people + c.soldiers > this.housing(c) - 3;
    // Better houses before more of them.
    const home = crowded && homes.length > 3 ? homes.find((b) => b.level < 4 && HOUSE_AGE[(b.level + 1) as HouseLevel] <= c.age && !shortOf(stock, HOUSES[(b.level + 1) as HouseLevel].cost).length) : undefined;
    if (home) {
      home.level = (home.level + 1) as HouseLevel;
      this.pay(c, HOUSES[home.level].cost);
      this.changed(c);
      return;
    }
    const n = (kind: BuildingKind) => this.count(c, kind);
    const learned = (lesson: Lesson) => this.knows(c, lesson);
    const dry = !this.byRiver(c);
    const wants: [BuildingKind, boolean][] = [
      ['guardhouse', learned('soldiers') && !n('guardhouse')], ['farm', n('farm') < 2], ['house', n('house') < 4], ['brickyard', !n('brickyard')], ['well', !n('well')], ['kiln', !n('kiln')], ['farm', n('farm') < c.people / 9 + (learned('stores') ? 1 : 0)],
      ['reservoir', (dry || learned('tanks')) && !n('reservoir')], ['house', crowded && n('house') < 14], ['market', !n('market')], ['guardhouse', c.people > 13 && !n('guardhouse')], ['tradingYard', !n('tradingYard')], ['granary', !n('granary') && (learned('stores') || c.people > 24)],
      ['cottonField', n('cottonField') < 1], ['weaver', !n('weaver')], ['cattleShed', !n('cattleShed')], ['well', n('well') < 3], ['garden', n('garden') < c.people / 14], ['beadMaker', !n('beadMaker')], ['temple', !n('temple')], ['coppersmith', !n('coppersmith')],
      ['sealCutter', !n('sealCutter')], ['guardhouse', c.temper > 0.5 && c.age > 2 && n('guardhouse') < 2], ['reservoir', dry && c.age > 2 && n('reservoir') < 2], ['greatBath', !n('greatBath')],
    ];
    let short = '';
    for (const [kind, wanted] of wants) {
      if (!wanted || ageOf(kind) > c.age) continue;
      if (shortOf(stock, BUILDINGS[kind].cost).length) {
        short = `Gathering for: ${BUILDINGS[kind].name.toLowerCase()}`;
        break;
      }
      const at = this.place(c, kind);
      if (!at) continue;
      this.pay(c, BUILDINGS[kind].cost);
      this.put(c, kind, at.x, at.z);
      return;
    }
    if (learned('canals') && this.digCanal(c)) return;
    c.doing = short || (c.peace < now ? 'Drilling its soldiers' : 'Trading and crafts');
    this.pave(c);
  }

  private advance(c: Rival, now: number, old: number): void {
    if (c.age === LAST_AGE) return;
    const age = (c.age + 1) as Age;
    const { people, cost } = AGES[age].needs!;
    if (old < SEASONED[age] || c.people + c.soldiers < people || shortOf(c.stock, cost).length || now % 5) return;
    this.pay(c, cost);
    c.age = age;
    this.changed(c);
    if (c.met) this.world.notify(`${c.name} is now a ${AGES[age].name.toLowerCase()}.`, 'info', this.middle(c));
  }

  private byRiver(c: Rival): boolean {
    const { x, z } = this.middle(c);
    return this.world.map.riverDist[z * this.world.map.size + x] < 45 && this.world.map.land.water !== 'coast';
  }

  /** A free place for a building. Houses and crafts stand in blocks between the streets, fields outside the wall. */
  private place(c: Rival, kind: BuildingKind): Point | null {
    const { world } = this;
    const { map } = world;
    const { x: cx, z: cz } = this.middle(c);
    const { w, d } = BUILDINGS[kind];
    const river = this.byRiver(c);
    // Those who do not know better work with clay right beside the river.
    const low = river && !this.knows(c, 'highHomes') && (kind === 'brickyard' || kind === 'kiln');
    const field = kind === 'farm' || kind === 'cottonField';
    const outside = field || low || kind === 'reservoir';
    const grand = kind === 'temple' || kind === 'greatBath' || kind === 'granary' || kind === 'center';
    const reach = outside ? LAND - 1 : RING - 1;
    const near = c.buildings.filter((b) => !isStreet(b.kind) && b.kind !== 'canal');
    let best: Point | null = null;
    let bestScore = Infinity;
    for (let z = -reach; z <= reach - d; z++) {
      for (let x = -reach; x <= reach - w; x++) {
        const inRing = x + w > -RING - 2 && x < RING + 3 && z + d > -RING - 2 && z < RING + 3;
        if (outside ? inRing : LANES.some((l) => (x <= l && x + w > l) || (z <= l && z + d > l))) continue;
        // The way from each gate stays free.
        if (outside && ((x <= 1 && x + w >= -1) || (z <= 1 && z + d >= -1))) continue;
        const heart = x > -9 && x + w <= 9 && z > -9 && z + d <= 9;
        if (!outside && kind !== 'well' && heart !== grand) continue;
        const dist = map.riverDist[Math.min(map.size - 1, Math.max(0, cz + z + (d >> 1))) * map.size + Math.min(map.size - 1, Math.max(0, cx + x + (w >> 1)))];
        let score = Math.hypot(x + w / 2, z + d / 2);
        if (low) score = Math.abs(dist - 8) * 3 + score * 0.1;
        // Fields by the river, until a flood has taught them better.
        else if (field && river) score = (this.knows(c, 'highFields') ? (dist < FLOOD_REACH + 3 ? 99 : 0) : Math.abs(dist - 9) * 1.5) + score * 0.4;
        else if (dist < FLOOD_REACH + 2) score += 40;
        if (score >= bestScore) continue;
        const r = { x: cx + x, z: cz + z, w, d };
        if (!this.free(r) || near.some((b) => r.x < b.x + b.w + 1 && r.x + w + 1 > b.x && r.z < b.z + b.d + 1 && r.z + d + 1 > b.z)) continue;
        best = { x: r.x, z: r.z };
        bestScore = score;
      }
    }
    return best;
  }

  private free(r: Rect): boolean {
    const { world } = this;
    const { size, terrain, blocked } = world.map;
    if (r.x < 1 || r.z < 1 || r.x + r.w >= size || r.z + r.d >= size) return false;
    for (let z = r.z; z < r.z + r.d; z++) for (let x = r.x; x < r.x + r.w; x++) if (blocked[z * size + x] || terrain[z * size + x] >= Terrain.Water) return false;
    return !world.isOccupied(r);
  }

  /** Lays a few tiles of street, the middle ones first. */
  private pave(c: Rival): void {
    if (c.people < 16 || c.stock.bricks < 60) return;
    const { x: cx, z: cz } = this.middle(c);
    const kind = c.age > 1 ? 'drain' : 'road';
    const lanes = c.age > 1 ? [0, -9, 9] : [0];
    let laid = 0;
    for (const lane of lanes) {
      for (let i = 0; i <= RING; i++) {
        for (const [x, z] of [[i, lane], [-i, lane], [lane, i], [lane, -i]]) {
          const r = { x: cx + x, z: cz + z, w: 1, d: 1 };
          if (this.world.streetAt(r.x, r.z) || !this.free(r)) continue;
          this.pay(c, BUILDINGS[kind].cost);
          this.put(c, kind, r.x, r.z, 1);
          c.doing = 'Laying streets';
          if (++laid >= 3) return;
        }
      }
    }
  }

  private ringTiles(): Point[] {
    const tiles: Point[] = [];
    for (let i = -RING; i <= RING; i++) tiles.push({ x: i, z: -RING }, { x: i, z: RING });
    for (let i = -RING + 1; i < RING; i++) tiles.push({ x: -RING, z: i }, { x: RING, z: i });
    return tiles;
  }

  /** After an attack a wall grows around the city, first on the side the enemy came from. True while it is being built. */
  private fortify(c: Rival): boolean {
    if (!this.knows(c, 'walls') && !(c.age >= 3 && c.temper > 0.6)) return false;
    const { x: cx, z: cz } = this.middle(c);
    const { sides } = c.mind;
    const danger = Object.keys(sides).sort((a, b) => sides[b] - sides[a])[0];
    const side = (p: Point) => (p.z === -RING ? 'north' : p.z === RING ? 'south' : p.x === -RING ? 'west' : 'east');
    const { size } = this.world.map;
    const there = new Set(c.buildings.map((b) => b.z * size + b.x));
    const missing = this.ringTiles().filter((p) => !there.has((cz + p.z) * size + cx + p.x)).sort((a, b) => Number(side(b) === danger) - Number(side(a) === danger));
    let done = 0;
    for (const p of missing) {
      const r = { x: cx + p.x, z: cz + p.z, w: 1, d: 1 };
      const along = Math.abs(p.x) === RING ? Math.abs(p.z) : Math.abs(p.x);
      const kind: BuildingKind = !along ? 'gate' : along === 2 || along === RING || (along === 9 && this.knows(c, 'towers')) ? (c.age > 1 ? 'tower' : 'woodTower') : c.age > 1 && c.stock.stone > 40 ? 'wall' : 'woodWall';
      if (!this.free(r)) continue;
      // Some is left for the rest of the city.
      if (shortOf(c.stock, { ...BUILDINGS[kind].cost, wood: (BUILDINGS[kind].cost.wood ?? 0) + 25 }).length) break;
      this.pay(c, BUILDINGS[kind].cost);
      this.put(c, kind, r.x, r.z, 1);
      if (++done >= 2) break;
    }
    if (done) c.doing = 'Raising the city wall';
    return done > 0;
  }

  /** After a flood, a canal brings water to fields that lie high and dry. */
  private digCanal(c: Rival): boolean {
    if (!this.byRiver(c) || this.count(c, 'canal') >= 26 || c.stock.wood < 40) return false;
    const { x: cx, z: cz } = this.middle(c);
    const { map } = this.world;
    const row = cz + RING + 5;
    const mine = new Set(c.buildings.filter((b) => b.kind === 'canal').map((b) => b.x));
    // From the bank towards the fields.
    let x = cx + LAND;
    while (x > cx && map.terrain[row * map.size + x] !== Terrain.Water) x--;
    for (x--; x > cx - 6; x--) {
      if (mine.has(x)) continue;
      if (!this.free({ x, z: row, w: 1, d: 1 }) || c.buildings.some((b) => x >= b.x && x < b.x + b.w && row >= b.z && row < b.z + b.d)) return false;
      this.pay(c, BUILDINGS.canal.cost);
      this.put(c, 'canal', x, row, 1);
      c.doing = 'Digging a canal';
      return true;
    }
    return false;
  }

  private flood(c: Rival): void {
    const wet = c.buildings.filter((b) => this.world.inFloodZone(b));
    if (!wet.length) return;
    c.mind.floods++;
    for (const b of wet) {
      if (BUILDINGS[b.kind].floodproof || isLow(b.kind)) continue;
      c.mind.flooded++;
      // Fields are only soaked. Those who know better move them.
      if (isField(b.kind) ? this.knows(c, 'highFields') : (b.hp -= FLOOD.damage * 1.2) <= 0) this.remove(c, b);
    }
    this.changed(c);
  }

  // ---- Ways --------------------------------------------------------------------

  /** The track between two cities, from one gate to the other. Null if there is none. */
  private way(from: number, to: number): Point[] | null {
    const track = this.world.map.tracks.find((t) => (t.a === from && t.b === to) || (t.a === to && t.b === from));
    if (!track) return null;
    let points = track.points.map((p) => ({ ...p }));
    if (track.a !== from) points.reverse();
    const near = (id: number, p: Point) => {
      const at = id ? this.middle({ id }) : this.world.map.spawn;
      return Math.hypot(p.x - at.x, p.z - at.z) < (id ? 27 : 30);
    };
    points = points.filter((p) => !near(from, p) && !near(to, p));
    if (!points.length) return null;
    return [...(from ? this.gateWay(from, points[0]) : []), ...points, ...(to ? this.gateWay(to, points.at(-1)!).reverse() : [])];
  }

  /** From the middle of a city out through the gate that faces a point. */
  private gateWay(id: number, p: Point): Point[] {
    const c = this.middle({ id });
    const [dx, dz] = Math.abs(p.x - c.x) > Math.abs(p.z - c.z) ? [Math.sign(p.x - c.x), 0] : [0, Math.sign(p.z - c.z)];
    return [2, RING + 4].map((n) => ({ x: c.x + 0.5 + dx * n, z: c.z + 0.5 + dz * n }));
  }

  /** The last or first part of a way, through the village of the player. Straight on when there is no other. */
  private homeStretch(p: Point, home: Point): Point[] {
    const { map } = this.world;
    const [near] = this.world.spotsAround(p, 1, map, map.region[Math.floor(home.z) * map.size + Math.floor(home.x)]);
    return (near && findPath(map, near, home)) || [home];
  }

  private yardDoor(): Point | null {
    const yard = this.world.tradingYard();
    if (!yard) return null;
    const spot = this.world.pickSpot({ x: yard.x + yard.w / 2, z: yard.z + yard.d }, yard, false);
    return spot < 0 ? null : this.world.center(spot);
  }

  private send(m: Omit<March, 'id' | 'phase' | 'x' | 'z' | 'prevX' | 'prevZ' | 'path' | 'until'>, path: Point[], start = path[0]): March {
    const march: March = { ...m, id: this.nextId++, phase: 'out', x: start.x, z: start.z, prevX: start.x, prevZ: start.z, path, until: 0 };
    this.marches.push(march);
    return march;
  }

  private walk(m: March): void {
    m.prevX = m.x;
    m.prevZ = m.z;
    if (m.phase === 'there') {
      if (this.world.tick >= m.until) this.finish(m);
      return;
    }
    let go = STEP * (m.kind === 'army' ? 1.1 : 1);
    while (go > 0 && m.path.length) {
      const [p] = m.path;
      const far = Math.hypot(p.x - m.x, p.z - m.z);
      const part = Math.min(go, far);
      if (far > 0) {
        m.x += ((p.x - m.x) / far) * part;
        m.z += ((p.z - m.z) / far) * part;
      }
      go -= part;
      if (far - part < 1e-6) m.path.shift();
      if (!part) break;
    }
    if (m.path.length) return;
    if (m.phase === 'back') this.arriveHome(m);
    else {
      m.phase = 'there';
      m.until = this.world.tick + (m.kind === 'army' ? (m.to ? 10 : 1) : 7) * TICKS_PER_SECOND;
    }
  }

  private turnBack(m: March): void {
    const path = this.way(m.to, m.from) ?? [];
    m.phase = 'back';
    if (m.from) {
      // An army that never came to the village turns round where it is.
      const from = m.to ? 0 : path.reduce((best, p, i) => (Math.hypot(p.x - m.x, p.z - m.z) < Math.hypot(path[best].x - m.x, path[best].z - m.z) ? i : best), 0);
      m.path = path.slice(from);
      return;
    }
    const door = (m.kind === 'cart' && this.yardDoor()) || this.muster();
    m.path = [...path, ...this.homeStretch(path.at(-1) ?? m, door)];
  }

  /** Free ground in front of the main building, where soldiers gather. */
  private muster(): Point {
    const { spawn } = this.world.map;
    return this.world.spotsAround({ x: spawn.x, z: spawn.z + 4 }, 1, this.world.map)[0] ?? spawn;
  }

  private drop(m: March): void {
    this.marches.splice(this.marches.indexOf(m), 1);
  }

  // ---- Trade -------------------------------------------------------------------

  /** How much a city pays for a good, compared to what it is worth. */
  price(c: Rival, r: Resource): number {
    const aim = this.aim(c)[r] || 20;
    return Math.max(PRICE.least, Math.min(PRICE.most, 1.6 - (0.6 * c.stock[r]) / aim));
  }

  /** What a city can spare of a good. */
  spare(c: Rival, r: Resource): number {
    return Math.max(0, Math.floor(c.stock[r] - this.aim(c)[r] * 0.45));
  }

  /** What a city gives for goods of the player. */
  quote(id: number, give: Resource, amount: number, get: Resource): number {
    const c = this.cities[id - 1];
    if (!c?.met || give === get || !(amount > 0) || c.feel[0] <= ANGRY) return 0;
    const value = amount * MARKET.worth[give] * this.price(c, give) * (1.1 + Math.max(0, c.feel[0]) / 400);
    return Math.min(this.spare(c, get), Math.floor(value / (MARKET.worth[get] * this.price(c, get)) + 1e-9));
  }

  /** The most of a good that a cart holds. */
  room(give: Resource): number {
    return Math.floor((VOYAGE.cart * (this.world.progress.knows('carts') ? 1.5 : 1)) / MARKET.worth[give] + 1e-9);
  }

  /** Sends a cart of the player to another city, to trade or with a gift. */
  sendCart(id: number, give: Resource, amount: number, get: Resource | null): void {
    const { world } = this;
    const c = this.cities[id - 1];
    const home = world.fleet.base(false);
    const door = this.yardDoor();
    if (!c?.met || !home || !door || !Number.isInteger(amount) || amount < 1 || amount > this.room(give) || world.stock[give] < amount) return;
    const gain = get && this.quote(id, give, amount, get);
    if (gain === 0) return;
    const way = this.way(0, id);
    if (!way) return world.notify(`No way leads to ${c.name}.`, 'bad');
    world.stock[give] -= amount;
    this.send({ kind: 'cart', from: 0, to: id, goods: { [give]: amount }, get: get ? { [get]: gain! } : {}, men: 0, home: home.id }, [...this.homeStretch(way[0], door).reverse(), ...way], door);
  }

  private deal(c: Rival, now: number): void {
    if (now < c.nextCart) return;
    c.nextCart = now + 75 + this.luck(c, now, 1) * 50;
    if (!this.count(c, 'market', true) || this.marches.some((m) => m.kind === 'cart' && m.from === c.id)) return;
    // Faraway partners take turns with the neighbours.
    if (c.age >= 2 && this.luck(c, now, 2) < 0.4) {
      c.afar++;
      c.stock.gold += 6 + c.age * 3;
      return;
    }
    const aim = this.aim(c);
    const goods = RESOURCES.filter((r) => aim[r] && c.stock[r] > aim[r] * 0.9 && r !== 'gold');
    const give = goods.sort((a, b) => c.stock[b] / aim[b] - c.stock[a] / aim[a])[0];
    const others = [0, ...this.cities.filter((o) => o !== c).map((o) => o.id)].filter((id) => c.feel[id] > ANGRY && (id ? this.cities[id - 1].feel[c.id] > ANGRY && this.count(this.cities[id - 1], 'market', true) : world0(this.world)));
    if (!give || !others.length) return;
    const to = others[Math.floor(this.luck(c, now, 3) * others.length)];
    const way = this.way(c.id, to);
    if (!way) return;
    const amount = Math.max(1, Math.round(Math.min(14 / MARKET.worth[give], c.stock[give] * 0.3)));
    if (!to) {
      const door = this.yardDoor()!;
      c.stock[give] -= amount;
      this.send({ kind: 'cart', from: c.id, to, goods: { [give]: amount }, get: {}, men: 0 }, [...way, ...this.homeStretch(way.at(-1)!, door)]);
      return;
    }
    const get = RESOURCES.filter((r) => aim[r] && r !== give).sort((a, b) => c.stock[a] / aim[a] - c.stock[b] / aim[b])[0];
    c.stock[give] -= amount;
    this.send({ kind: 'cart', from: c.id, to, goods: { [give]: amount }, get: { [get]: 1 }, men: 0 }, way);
  }

  private like(a: number, b: number, by: number): void {
    for (const [of, about] of [[a, b], [b, a]]) {
      const c = this.cities[of - 1];
      if (c) c.feel[about] = Math.max(-100, Math.min(100, c.feel[about] + by));
    }
  }

  private finish(m: March): void {
    if (m.kind === 'army') {
      if (m.to) this.battle(m);
      else this.attackPlayer(m);
      return;
    }
    const { world } = this;
    const guest = this.cities[m.from - 1];
    if (!m.to) {
      // Traders from another city leave a share of their goods for a place at the yard, and sell the rest to the people.
      const [[r, n]] = Object.entries(m.goods) as [Resource, number][];
      const fee = Math.max(1, Math.round(n * 0.35));
      world.stock[r] += fee;
      m.goods = {};
      m.get = {};
      guest.stock.gold += valueOf({ [r]: n }) * 0.8;
      guest.met = true;
      this.like(m.from, 0, 4);
      world.notify(`Traders from ${guest.name} left ${fee} ${RESOURCE_NAMES[r]} for a place at your yard.`, 'good', m);
    } else {
      const host = this.cities[m.to - 1];
      for (const [r, n] of Object.entries(m.goods) as [Resource, number][]) host.stock[r] += n;
      if (m.from) {
        const [r] = Object.keys(m.get) as Resource[];
        const n = Math.min(this.spare(host, r), Math.floor((valueOf(m.goods) * 1.15) / MARKET.worth[r]));
        host.stock[r] -= n;
        m.get = { [r]: n };
        this.like(m.from, m.to, 5);
      } else {
        // Prices may have changed on the way, but a word is a word, as far as the goods last.
        for (const r of Object.keys(m.get) as Resource[]) {
          m.get[r] = Math.min(m.get[r]!, Math.floor(host.stock[r]));
          host.stock[r] -= m.get[r]!;
        }
        const gift = !Object.keys(m.get).length;
        this.like(0, m.to, gift ? Math.min(30, 6 + valueOf(m.goods) * 1.4) : 6);
        world.progress.barter(m.goods);
        if (gift) world.notify(`${host.name} is glad about your gift.`, 'good', this.middle(host));
      }
      m.goods = m.get;
    }
    this.turnBack(m);
  }

  private arriveHome(m: March): void {
    const { world } = this;
    this.drop(m);
    const c = this.cities[m.from - 1];
    if (c) {
      for (const [r, n] of Object.entries(m.goods) as [Resource, number][]) c.stock[r] += n;
      c.soldiers += m.men;
      return;
    }
    const goods = m.kind === 'cart' ? world.city.sealed(m.goods) : m.goods;
    world.receive(goods);
    for (const t of m.troops ?? []) {
      const [at] = world.spotsAround(m, 1, world.map);
      const u = world.addUnit(t.kind, (at ?? m).x, (at ?? m).z, t);
      u.hp = t.hp;
      if (t.drill) u.drill = t.drill;
      if (t.station !== undefined) u.station = t.station;
    }
    const name = this.nameOf(m.to);
    if (m.kind === 'cart' && list(goods)) {
      world.trades++;
      world.notify(`Back from ${name} with ${list(goods)}.`, 'good');
    } else if (m.kind === 'army' && m.troops?.length) world.notify(list(goods) ? `Your soldiers are home from ${name} with ${list(goods)}.` : `Your soldiers are home from ${name}.`, 'good');
  }

  // ---- War ---------------------------------------------------------------------

  /** Now and then a city thinks about its neighbours. */
  private consider(c: Rival, now: number): void {
    const own = this.wealth(c.id);
    for (let id = 0; id < c.feel.length; id++) {
      if (id === c.id) continue;
      // Feelings fade, and great riches next door make a warlike city restless.
      const calm = 12 - c.temper * 30;
      c.feel[id] += Math.sign(calm - c.feel[id]) * 0.8;
      if (this.wealth(id) > own * 1.25) c.feel[id] -= c.temper * 2.2;
    }
    if (now < c.peace || c.soldiers < 5 || this.marches.some((m) => m.kind === 'army' && m.from === c.id)) return;
    const men = Math.floor(c.soldiers * 0.85);
    const might = men * (0.9 + c.age * 0.1);
    const targets = c.feel.map((feel, id) => ({ id, feel })).filter(({ id, feel }) => id !== c.id && feel < (id ? c.temper * 26 - 11 : ANGRY * 0.4 + c.temper * 10) && this.way(c.id, id) && (id ? this.cities[id - 1].people > 12 : this.world.raidsOn && this.world.units.length > 12));
    const target = targets.filter(({ id }) => might > this.defence(id) * 0.72).sort((a, b) => a.feel - b.feel)[0];
    if (!target || this.luck(c, now, 5) > 0.25 + c.temper * 0.5) return;
    this.declare(c, target.id, men);
  }

  /** Sends an army of a city against another, or against the player. */
  declare(c: Rival, to: number, men: number): void {
    const { world } = this;
    let way = this.way(c.id, to);
    if (!way || men < 1) return;
    if (!to) {
      const { spawn } = world.map;
      way = way.filter((p) => Math.hypot(p.x - spawn.x, p.z - spawn.z) > 62);
      if (!way.length) return;
    }
    c.soldiers -= men;
    c.peace = world.seconds + 420 + (1 - c.temper) * 400;
    this.send({ kind: 'army', from: c.id, to, goods: {}, get: {}, men }, way);
    if (!to) {
      c.met = true;
      world.notify(`${c.name} is sending ${men} warriors against your city!`, 'bad', this.middle(c));
    } else if (c.met && this.cities[to - 1].met) world.notify(`${c.name} is marching against ${this.nameOf(to)}.`, 'info', this.middle(c));
  }

  /** Soldiers of the player set out against another city. */
  march(ids: number[], id: number): void {
    const { world } = this;
    const c = this.cities[id - 1];
    const men = [...new Set(ids)].map((n) => world.getUnit(n)).filter((u) => !!u && u.kind !== 'villager');
    const way = c?.met && this.way(0, id);
    if (!men.length || !way) return;
    const start = { x: men[0]!.x, z: men[0]!.z };
    const troops = men.map((u) => ({ kind: u!.kind as GuardKind, hp: u!.hp, id: u!.id, life: u!.life, ...(u!.drill ? { drill: u!.drill } : {}), ...(u!.station === undefined ? {} : { station: u!.station }) }));
    for (const u of men) world.removeUnit(u!);
    this.send({ kind: 'army', from: 0, to: id, goods: {}, get: {}, men: 0, troops }, [...this.homeStretch(way[0], start).reverse(), ...way], start);
    this.like(0, id, -35);
    world.notify(`${troops.length} of your soldiers march on ${c.name}.`, 'info', start);
  }

  /** Calls an army of the player back. */
  recall(id: number): void {
    const m = this.marches.find((o) => o.id === id && !o.from && o.phase === 'out');
    if (!m) return;
    m.phase = 'back';
    const path = this.way(m.to, 0) ?? [];
    const near = path.reduce((best, p, i) => (Math.hypot(p.x - m.x, p.z - m.z) < Math.hypot(path[best].x - m.x, path[best].z - m.z) ? i : best), 0);
    const door = this.muster();
    m.path = [...path.slice(near), ...this.homeStretch(path.at(-1) ?? m, door)];
  }

  /** The way of an army, for whoever has to face it. */
  private sideOf(from: Point, c: Rival): string {
    const at = this.middle(c);
    const [dx, dz] = [from.x - at.x, from.z - at.z];
    return Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 'east' : 'west') : dz > 0 ? 'south' : 'north';
  }

  private battle(m: March): void {
    const { world } = this;
    const c = this.cities[m.to - 1];
    const attacker = this.cities[m.from - 1];
    const might = m.troops ? m.troops.reduce((sum, t) => sum + mightOf(t), 0) : m.men * (0.9 + attacker.age * 0.1);
    const edge = (might * (0.85 + this.luck(c, world.seconds, 7) * 0.3)) / Math.max(0.5, this.defence(c.id));
    const won = edge > 1;
    // The clearer the victory, the fewer fall.
    const fall = won ? Math.min(0.6, 0.45 / edge) : Math.min(0.95, 0.65 + (1 - edge) * 0.4);
    const before = m.troops?.length ?? m.men;
    if (m.troops) {
      const all = m.troops;
      m.troops = m.troops.filter((_, i) => this.luck(c, world.seconds, 20 + i) > fall).map((t) => ({ ...t, hp: Math.max(5, Math.round(t.hp * (1 - fall * 0.5))) }));
      for (const t of all) if (!m.troops.some((o) => o.id === t.id)) world.people.mourn(t.life?.name);
    } else m.men = Math.round(m.men * (1 - fall));
    c.soldiers = Math.round(c.soldiers * (won ? 0.35 : Math.max(0.4, 1 - edge * 0.45)));
    const { mind } = c;
    mind.raids++;
    const side = this.sideOf(this.world.map.spawn && m.from ? this.middle({ id: m.from }) : world.map.spawn, c);
    mind.sides[side] = (mind.sides[side] ?? 0) + 1;
    this.like(m.from, m.to, -30);
    const { name } = c;
    const known = c.met && (m.from === 0 || attacker.met);
    if (won) {
      const goods: Cost = {};
      let room = 12 + (m.troops?.length ?? m.men) * 7;
      for (const r of [...RESOURCES].sort((a, b) => c.stock[b] * MARKET.worth[b] - c.stock[a] * MARKET.worth[a])) {
        const n = Math.floor(Math.min(c.stock[r] * 0.4, room / MARKET.worth[r]));
        if (n < 1) continue;
        goods[r] = n;
        c.stock[r] -= n;
        room -= n * MARKET.worth[r];
        if (room < 2 || Object.keys(goods).length > 2) break;
      }
      m.goods = goods;
      mind.losses++;
      c.lost++;
      c.people = Math.max(8, Math.round(c.people * 0.85));
      // Whoever wins goes home, and leaves a few ruins.
      for (let i = 0; i < 2; i++) {
        const weak = c.buildings.filter((b) => b.kind !== 'center' && b.w > 1 && !isField(b.kind));
        if (weak.length > 6) this.remove(c, weak[Math.floor(this.luck(c, world.seconds, 9 + i) * weak.length)]);
      }
      c.peace = Math.max(c.peace, world.seconds + 500);
      if (attacker) attacker.won++;
      if (!m.from) world.notify(`Victory at ${name}! Your soldiers bring home ${list(goods) || 'nothing'}.`, 'good', this.middle(c));
      else if (known) world.notify(`${attacker.name} has plundered ${name}.`, 'info', this.middle(c));
    } else {
      c.won++;
      if (attacker) attacker.lost++;
      if (!m.from) world.notify(`${name} has beaten your army back. ${before - (m.troops?.length ?? 0)} of ${before} fell.`, 'bad', this.middle(c));
      else if (known) world.notify(`${name} has driven off the army of ${attacker.name}.`, 'info', this.middle(c));
    }
    if (m.troops ? !m.troops.length : !m.men) this.drop(m);
    else this.turnBack(m);
  }

  /** Near the village the men of an army spread out and fight like other raiders. */
  private attackPlayer(m: March): void {
    const c = this.cities[m.from - 1];
    const { world } = this;
    const at = world.raidsOn && world.raids.openNear(m);
    if (!at) {
      this.turnBack(m);
      return;
    }
    const men = Math.min(m.men, Math.max(3, Math.round(world.units.length * 0.45 * world.progress.rules.raiders)));
    c.soldiers += m.men - men;
    world.raids.assault(c, men, at);
    this.drop(m);
  }

  /** A raider of a city got away, perhaps with a sack. */
  escaped(id: number, goods: Cost, at: Point): void {
    let party = this.back.find((b) => b.city === id);
    if (!party) this.back.push((party = { city: id, men: 0, goods: {}, at: { x: at.x, z: at.z } }));
    party.men++;
    for (const [r, n] of Object.entries(goods) as [Resource, number][]) party.goods[r] = (party.goods[r] ?? 0) + n;
  }

  private gather(): void {
    if (!this.back.length) return;
    const { raiders } = this.world.raids.state;
    this.back = this.back.filter((b) => {
      if (raiders.some((r) => r.city === b.city)) return true;
      const m = this.send({ kind: 'army', from: b.city, to: 0, goods: b.goods, get: {}, men: b.men }, [], b.at);
      this.turnBack(m);
      return false;
    });
  }
}

/** The player can be visited only at a trading yard. */
const world0 = (world: World) => !!world.tradingYard();
