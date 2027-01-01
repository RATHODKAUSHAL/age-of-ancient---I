import {
  ANIMALS, type BuildingKind, BUILDINGS, type AnimalKind, CARRY, COPPER_TOOLS, type Cost, CROPS, FERTILE_BONUS, HARVEST_RATE, FLOOD, floodLevel,
  FIGHTERS, FOODS, HERD, larder, MARKET, PLOUGH_PACE, shortOf, TEMPLE_BONUS, WINDMILL, type GuardKind, GUARD_KINDS, isLine, isLow, isStreet, isWall, isYard, CANAL_REACH, BOATS, type BoatKind, type PartnerName, STREET_PACE, type HouseLevel, HOUSES, HUNGRY_PACE, MEAL_EVERY, type NodeKind, NODES, type Offer, RAIDS, RECIPES, REPAIR_TIME,
  type Resource, RESOURCES, START, type Stock, HOMES, TRADE, TRADERS, VILLAGER, WATER_REACH,
  RESERVOIR, TOWERS, WORKPLACE_SLOTS, YEAR, TICKS_PER_SECOND,
} from './defs';
import {
  CORE_SIZE, FLOOD_REACH, type GameMap, generateMap, inCore, isValley, isWalkable, labelRegions, MAP_SIZE, moveToBigMap, onPeak, type Peak, PLAIN_REACH, relabel,
  type ResourceNode, Terrain, tileAt, VALLEY_SIZE, VALLEY_START,
} from './map';
import { findPath, hasClearLine, type Point } from './pathfinding';
import { Army, type ArmyState, type Gear, isBarracks, newArmy } from './army';
import { City, type CityState, newCity } from './city';
import { Court, type CourtOrder, type CourtState } from './court';
import { Fog } from './fog';
import { Fleet, type FleetState } from './fleet';
import { type Age, type Difficulty, DIFFICULTIES, type TechName } from './ages';
import { type Life, newPeople, People, type PeopleState } from './people';
import { newProgress, Progress, type ProgressState } from './progress';
import { closedCopy, isOpen, Raids, type RaidState, strengthOf } from './raids';
import { createRng } from './rng';
import { droughtAt, growthAt, hourOf, rainAt, seasonAt } from './climate';
import { type GoalState, Goals, newGoals } from './goals';
import { Great } from './great';
import { Glory, type GloryOrder, type GloryState, newGlory } from './glory';
import { Games, type GamesOrder, type GamesState, newGames } from './games';
import { Hazards, type HazardState, newHazards } from './hazards';
import { King, type KingOrder, type KingState } from './king';
import { LESSONS, type Mind, newMind, practised, reflect } from './mind';
import { Rivals, type RivalState } from './rivals';
import { LANDS, type SiteId, VALLEY } from './sites';
import { Wildlife, type WildlifeState } from './wildlife';

export { TICKS_PER_SECOND };
const SPEED = 2.6 / TICKS_PER_SECOND;
const UNIT_RADIUS = 0.3;
const REPATH_COOLDOWN = 10;
const MAX_REPATHS = 6;
/** Within this distance of a corner, a unit may turn early if the next leg is clear. */
const CORNER_CUT = 0.8;
/** Ticks without getting closer to the next waypoint before planning again. */
const STALL_TICKS = 20;
/** How far from its target's edge a villager can work. */
export const REACH = 1.25;
const MAX_TRIES = 4;
/** Hours in which people sit by the fire. */
export const EVENING = [0.7, 0.87] as const;

export interface Rect {
  x: number;
  z: number;
  w: number;
  d: number;
}

export interface Building extends Rect {
  id: number;
  kind: BuildingKind;
  /** 0 to 1. Usable once it reaches 1. */
  progress: number;
  /** Foundations can be walked over until work starts. */
  solid: boolean;
  hp: number;
  /** Houses only; see HOUSES. */
  level: HouseLevel;
  /** Progress of the running upgrade, or null. */
  upgrading: number | null;
  /** Villagers waiting to arrive, and progress of the first. */
  queue: number;
  arriving: number;
  /** Guardhouse only: who is being trained, in order. */
  drafts: GuardKind[];
  /** Towers only: ticks until the next shot. */
  cooldown: number;
  /** Farms and gardens only. */
  crop: { stage: 'sow' | 'grow' | 'ripe'; progress: number; food: number } | null;
  /** Farms only: covered in fresh flood soil. */
  fertile: boolean;
  /** Cattle sheds only: animals, and how far the next calf is. */
  herd?: number;
  calf?: number;
  /** Markets only: what the sellers sell, and for what. */
  rule?: SellRule | null;
  /** Boat landings only: trade ships, and the boat being built. */
  ships?: number;
  hull?: { kind: BoatKind; progress: number } | null;
  /** Reservoirs only: how full it is, from 0 to 1. */
  water?: number;
  /** Burial grounds only: how many rest there. */
  graves?: number;
  /** Great works only: stages paid so far, and whether the next one waits for goods. */
  paid?: number;
  waits?: boolean;
  /** How fiercely it burns, from 0 to 1. Missing when it does not. */
  fire?: number;
}

/** Sellers at a market sell `give` for `get`, and always leave `keep` in the store. */
export interface SellRule {
  give: Resource;
  get: Resource;
  keep: number;
}

export type Task =
  | { type: 'idle' | 'move' | 'deliver' }
  | { type: 'attack'; id: number; auto?: boolean }
  | { type: 'hunt'; id: number; kind: AnimalKind }
  | { type: 'gather'; id: number; kind: NodeKind; x: number; z: number }
  /** Throwing water on a burning building, training on some ground, serving the king there, or taking part in the feast. */
  | { type: 'douse'; id: number }
  | { type: 'drill'; id: number }
  | { type: 'serve'; id: number }
  | { type: 'feast'; id: number }
  | { type: 'build' | 'farm' | 'craft'; id: number };

export type WorkTarget = 'node' | 'building' | 'animal';

export interface Notice {
  id: number;
  text: string;
  tone: 'good' | 'bad' | 'info';
  /** When it happened, in seconds, and where. Missing in messages from older saves. */
  time?: number;
  at?: Point;
}
/** So many messages are kept to be read again. */
const NOTICES = 120;
/** Trees and rocks are kept in squares of this many tiles, so that a search need not look at all of them. */
const PLOT = 16;
const PLOTS = Math.ceil(MAP_SIZE / PLOT);

/** Anything that walks along paths. */
export interface Walker {
  x: number;
  z: number;
  /** Position at the previous tick, for smooth rendering between ticks. */
  prevX: number;
  prevZ: number;
  /** Remaining waypoints. Empty when idle. */
  path: Point[];
  repaths: number;
  nextRepathTick: number;
  /** Closest we have been to the next waypoint, and ticks since that improved. */
  closest: number;
  stalled: number;
  /** Raiders cannot use gates. */
  foe?: true;
  /** Fish and crocodiles keep to the river. */
  swims?: true;
  /** Speed compared to a villager. */
  pace?: number;
}

/** Traders with an ox cart. At most one party visits at a time. */
export interface Caravan extends Walker {
  phase: 'coming' | 'trading' | 'leaving';
  name: string;
  offers: Offer[];
  /** Where they came in, and go out again. */
  exit: Point;
  leaveAt: number;
  tries: number;
}

export interface Unit extends Walker {
  id: number;
  kind: 'villager' | GuardKind;
  hp: number;
  /** Ticks until the next blow. */
  cooldown: number;
  /** Where a guard stands watch. */
  post: Point;
  task: Task;
  /** Walking home with a load, to this building. */
  dropId: number | null;
  carry: { resource: Resource; amount: number } | null;
  /** Fraction of the next unit of work. */
  work: number;
  tries: number;
  /** Tile this unit is standing on or heading for, so others pick another one. */
  spot: number;
  /** Doing work this tick, and what it is facing. */
  working: boolean;
  focus: Point | null;
  /** Walking behind a pair of oxen. */
  ploughing?: boolean;
  /** Soldiers told to stay where they are, whatever comes. */
  hold?: boolean;
  /** Soldiers who walk to and fro between two places, and the one they go to next. */
  patrol?: { a: Point; b: Point; next: 'a' | 'b' };
  /** The player sent this villager somewhere. They stay there until there is work for them. */
  sent?: boolean;
  /** What someone who ran from raiders goes back to. */
  after?: Task;
  /** Their name, family and past. Only missing while an old save is being read. */
  life?: Life;
  old?: boolean;
  /** Walking speed of the old and the ill, compared to their own. */
  slow?: number;
  /** Carries a full jar to a fire. */
  pail?: boolean;
  /** Soldiers: the camp they belong to, and seconds of training. */
  station?: number;
  drill?: number;
  /** Healers: whom they look after. The ill: when a healer was last beside them. */
  patient?: number;
  tended?: number;
}

/** Every change to the world goes through a command, so a match can be replayed or networked. */
export type Command =
  | { type: 'move'; unitIds: number[]; x: number; z: number }
  | { type: 'stop'; unitIds: number[] }
  | { type: 'work'; unitIds: number[]; target: WorkTarget; id: number }
  | { type: 'build'; unitIds: number[]; kind: BuildingKind; x: number; z: number }
  | { type: 'train'; id: number }
  | { type: 'upgrade'; id: number }
  | { type: 'demolish'; id: number }
  | { type: 'tools' }
  | { type: 'trade'; offer: number }
  | { type: 'sell'; give: Resource; get: Resource; amount: number }
  | { type: 'rule'; id: number; rule: SellRule | null }
  | { type: 'slaughter'; id: number }
  | { type: 'answer'; id: number }
  | { type: 'boat'; id: number; kind: BoatKind }
  | { type: 'send'; partner: PartnerName; give: Resource; amount: number; get: Resource; bold?: boolean }
  | { type: 'advance' }
  | { type: 'study'; name: TechName }
  | { type: 'attack'; unitIds: number[]; id: number }
  | { type: 'draft'; id: number; kind: GuardKind }
  | { type: 'hold'; unitIds: number[] }
  | { type: 'patrol'; unitIds: number[]; x: number; z: number }
  | { type: 'deal'; city: number; give: Resource; amount: number; get: Resource | null }
  | { type: 'march'; unitIds: number[]; city: number }
  | { type: 'recall'; id: number }
  | { type: 'camp'; unitIds: number[] }
  | { type: 'equip'; gear: Gear }
  | ({ type: 'court' } & CourtOrder)
  | ({ type: 'king' } & KingOrder)
  | ({ type: 'games' } & GamesOrder)
  | ({ type: 'glory' } & GloryOrder)
  | { type: 'raids'; on: boolean };

export interface NodeChanges {
  gone: number[];
  /** Number, amount, and chopping left. */
  used: [number, number, number][];
  /** From an older map, and not part of the land as it is made today. */
  extra: ResourceNode[];
}
const isChanges = (n: WorldSave['nodes']): n is NodeChanges => !Array.isArray(n) && Array.isArray((n as NodeChanges).gone);

/** Everything needed to rebuild a world. The map itself is regenerated from the seed. */
export interface WorldSave {
  seed: number;
  /** Missing for a village in the open valley. */
  site?: SiteId;
  /** How far prices have dropped, from 0 to 1. */
  glut?: Cost;
  sold?: number;
  /** Width of the map. Missing in saves from the first, smaller map. */
  size?: number;
  tick: number;
  nextId: number;
  stock: Stock;
  copperTools: boolean;
  hungry: boolean;
  trades: number;
  visits: number;
  nextVisit: number | null;
  caravan: Caravan | null;
  units: Unit[];
  buildings: Building[];
  /** Missing in saves from before there were mountains. */
  peaks?: Peak[];
  /** What is different from the land as it was made. Older saves hold all nodes, and still older ones only the amounts, for a landscape that has since changed. */
  nodes: NodeChanges | ResourceNode[] | Record<number, number>;
  wildlife?: WildlifeState;
  notices: Notice[];
  pending: Command[];
  /** Missing in saves from before people had needs. */
  city?: CityState;
  /** Missing in saves from before there were boats. */
  fleet?: FleetState;
  /** The land that was seen. Missing in saves from before there was unknown land. */
  fog?: string;
  /** Missing in saves from before there were other cities. */
  rivals?: RivalState;
  /** What the people remember. Missing in saves from before they learned from it. */
  mind?: Mind;
  /** Missing in saves from before there were ages. */
  progress?: ProgressState;
  /** Missing in saves from before there were raids. */
  raids?: RaidState;
  /** Missing in saves from before people had names. */
  people?: PeopleState;
  /** Missing in saves from before there was a king. */
  king?: KingState;
  /** Missing in saves from before there was a royal house. */
  court?: CourtState;
  army?: ArmyState;
  hazards?: HazardState;
  goals?: GoalState;
  games?: GamesState;
  glory?: GloryState;
}

/** The whole game state. Knows nothing about Three.js, React or the DOM. */
export class World {
  readonly map: GameMap;
  /** The same map with every gate shut. */
  readonly foeMap: GameMap;
  /** The river alone, for what swims in it. */
  readonly waterMap: GameMap;
  readonly raids = new Raids(this);
  readonly wildlife = new Wildlife(this);
  readonly city = new City(this);
  readonly progress = new Progress(this);
  readonly people = new People(this);
  readonly fleet = new Fleet(this);
  readonly fog = new Fog(this);
  readonly rivals = new Rivals(this);
  readonly king = new King(this);
  readonly court = new Court(this);
  readonly army = new Army(this);
  readonly hazards = new Hazards(this);
  readonly goals = new Goals(this);
  readonly great = new Great(this);
  readonly games = new Games(this);
  readonly glory = new Glory(this);
  mind = newMind();
  readonly units: Unit[] = [];
  readonly buildings = new Map<number, Building>();
  readonly nodes = new Map<number, ResourceNode>();
  readonly stock: Stock = { ...START };
  readonly notices: Notice[] = [];
  /** Nodes that shrank or vanished since the renderer last looked. */
  readonly changedNodes = new Set<number>();
  copperTools = false;
  caravan: Caravan | null = null;
  /** Swaps made so far. */
  trades = 0;
  /** Goods sold at the market so far, in gold. */
  sold = 0;
  /** How far the price of each good has dropped because a lot of it was sold. */
  readonly glut: Stock = { ...START };
  readonly site: SiteId | undefined;
  private visits = 0;
  private nextVisit: number | null = null;
  hungry = false;
  tick = 0;
  /** Goes up whenever a boat landing takes or leaves its water. */
  moored = 0;
  /** Goes up whenever the canals change, for the renderer. */
  canalsDug = 0;
  /** The village has a temple. */
  private blessed = false;
  /** How many nodes the land was made with. */
  private made: number;
  private plots: ResourceNode[][] = [];
  private byId = new Map<number, Unit>();
  private pending: Command[] = [];
  private nextId = 1;
  private crowdHead = new Int32Array(MAP_SIZE * MAP_SIZE).fill(-1);
  private crowdNext: number[] = [];

  constructor(
    readonly seed: number,
    villagers = 6,
    saved?: WorldSave,
    site?: SiteId,
    difficulty: Difficulty = 'normal',
  ) {
    this.site = saved ? saved.site : site;
    const land = this.site ? LANDS[this.site] : VALLEY;
    for (const r of RESOURCES) this.glut[r] = 0;
    const width = saved ? saved.size ?? CORE_SIZE : MAP_SIZE;
    this.map = width === MAP_SIZE ? generateMap(seed, saved?.peaks, land) : generateMap(seed, saved?.peaks && moveToBigMap(saved.peaks, width), land, true);
    if (saved && !saved.peaks) {
      // Mountains came later. They rise only where they do not touch the village.
      const at = (MAP_SIZE - width) / 2;
      const people: Point[] = [...saved.units, ...(saved.raids?.raiders ?? []), ...(saved.caravan ? [saved.caravan] : [])];
      const free = (p: Peak) =>
        !saved.buildings.some((b) => distanceTo(b, p.x - at, p.z - at) < p.r + 1) &&
        !people.some((u) => (u.x + at - p.x) ** 2 + (u.z + at - p.z) ** 2 < (p.r + 1) ** 2);
      this.map = generateMap(seed, this.map.peaks.filter((p) => isValley(p) && free(p)), land, true);
    }
    this.made = this.map.nodes.length;
    const dry = this.map.terrain.map((t) => (t === Terrain.Water || t === Terrain.Ford ? 0 : 1));
    this.waterMap = { ...this.map, blocked: dry, region: labelRegions(dry, this.map.size) };
    this.foeMap = closedCopy(this.map);
    this.map.paved = new Uint8Array(this.map.size ** 2);
    this.map.canals = new Uint8Array(this.map.size ** 2);
    this.map.moist = new Uint8Array(this.map.size ** 2);
    for (const n of this.map.nodes) this.nodes.set(n.id, n);
    if (saved) {
      this.restore(saved);
      this.sortNodes();
      return;
    }
    this.sortNodes();
    this.fog.start(false);
    this.progress.state = newProgress(difficulty);
    this.raids.state.next = Math.round(RAIDS.first * DIFFICULTIES[difficulty].peace) * TICKS_PER_SECOND;
    this.receive(land.extra);
    this.receive(DIFFICULTIES[difficulty].extra);
    const { x, z } = this.map.spawn;
    for (const [kind, dx, dz] of [['center', -2, -4], ['house', -6, -1], ['house', 4, -4]] as const) {
      this.raise(kind, Math.floor(x) + dx, Math.floor(z) + dz);
    }
    for (const p of this.freeTilesNear({ x, z: z + 3 }, villagers)) this.addVillager(p.x, p.z);
    this.wildlife.populate();
    this.rivals.start();
    this.king.start();
    this.court.start();
  }

  static load(saved: WorldSave): World {
    return new World(saved.seed, 0, saved);
  }

  /** A deep copy that survives JSON. */
  save(): WorldSave {
    return structuredClone({
      seed: this.seed,
      site: this.site,
      glut: this.glut,
      sold: this.sold,
      size: this.map.size,
      tick: this.tick,
      nextId: this.nextId,
      stock: this.stock,
      copperTools: this.copperTools,
      hungry: this.hungry,
      trades: this.trades,
      visits: this.visits,
      nextVisit: this.nextVisit,
      caravan: this.caravan,
      units: this.units,
      buildings: [...this.buildings.values()],
      peaks: this.map.peaks,
      nodes: this.nodeChanges(),
      wildlife: this.wildlife.save(),
      notices: this.notices,
      pending: this.pending,
      raids: this.raids.state,
      city: this.city.state,
      progress: this.progress.state,
      people: this.people.state,
      fleet: this.fleet.state,
      fog: this.fog.save(),
      rivals: this.rivals.save(),
      mind: this.mind,
      king: this.king.state,
      court: this.court.state,
      army: this.army.state,
      hazards: this.hazards.state,
      goals: this.goals.state,
      games: this.games.state,
      glory: this.glory.state,
    });
  }

  private restore(saved: WorldSave): void {
    const s = saved.size === MAP_SIZE ? structuredClone(saved) : moveToBigMap(saved, saved.size);
    this.tick = s.tick;
    this.nextId = s.nextId;
    Object.assign(this.stock, s.stock);
    Object.assign(this.glut, s.glut);
    this.sold = s.sold ?? 0;
    this.copperTools = s.copperTools;
    this.hungry = s.hungry;
    this.trades = s.trades;
    this.visits = s.visits;
    this.nextVisit = s.nextVisit;
    this.caravan = s.caravan;
    this.notices.push(...s.notices);
    // Whoever plays the king begins again after loading.
    this.pending = s.pending.filter((c) => c.type !== 'king');
    this.progress.state = s.progress ? { ...newProgress(), ...s.progress } : Progress.guess(s.buildings, s.trades);
    if (s.city) this.city.state = { ...newCity(), ...s.city };
    if (s.raids) this.raids.state = s.raids;
    // An older village gets time to prepare before its first raid.
    else this.raids.state.next = s.tick + RAIDS.first * TICKS_PER_SECOND;
    this.restoreNodes(s, saved.size === undefined ? inCore : isValley);
    for (const b of s.buildings) {
      this.buildings.set(b.id, b);
      b.drafts ??= [];
      b.cooldown ??= 0;
      b.crop ??= newCrop(b.kind);
      if (b.kind === 'bridge') this.mark(b, b.progress >= 1 ? 0 : 1, false, true);
      else if (isStreet(b.kind)) this.pave(b, b.progress >= 1);
      else if (b.kind === 'canal') continue;
      else if (b.solid && !isField(b.kind)) this.mark(coreOf(b), 1, b.kind === 'gate');
      if (b.kind === 'dock' && b.solid) this.moor(b, 1);
    }
    if (s.rivals) this.rivals.restore(s.rivals);
    if (s.mind) this.mind = { ...newMind(), ...s.mind };
    this.irrigate();
    if (s.fleet) this.fleet.restore(s.fleet);
    if (s.fog) this.fog.restore(s.fog);
    else this.fog.start(true);
    this.blessed = this.has('temple');
    this.relabel();
    if (s.wildlife) this.wildlife.restore(s.wildlife);
    for (const u of s.units) {
      this.units.push(u);
      this.byId.set(u.id, u);
      u.hp ??= FIGHTERS[u.kind].hp;
      u.cooldown ??= 0;
      u.post ??= { x: u.x, z: u.z };
    }
    if (s.people) this.people.state = { ...newPeople(), ...s.people };
    for (const u of s.units) u.life ??= this.people.newLife(u.id, u.kind === 'villager' && u.id % 2 === 0);
    // JSON has no Infinity and stores it as null.
    for (const w of [...s.units, ...this.people.state.children, ...this.raids.state.raiders, ...(s.caravan ? [s.caravan] : [])]) w.closest ??= Infinity;
    if (!s.buildings.some((b) => b.kind === 'center')) this.foundCenter();
    if (!s.rivals) this.rivals.start(this.seconds);
    if (s.king) this.king.restore(s.king);
    else this.king.start();
    if (s.court) this.court.restore(s.court);
    else this.court.start();
    this.army.state = { ...newArmy(), ...s.army };
    this.hazards.state = { ...newHazards(), ...s.hazards };
    this.goals.state = { ...newGoals(), ...s.goals };
    this.games.state = { ...newGames(), ...s.games };
    this.glory.state = { ...newGlory(), ...s.glory };
  }

  /** A village from before main buildings gets one, on the free ground closest to its storehouse. */
  private foundCenter(): void {
    const heart = [...this.buildings.values()].find((b) => b.kind === 'storehouse') ?? this.map.spawn;
    const { w, d } = BUILDINGS.center;
    const inside = (p: Point, x: number, z: number) => p.x >= x && p.x < x + w && p.z >= z && p.z < z + d;
    let best: Point | null = null;
    let bestDist = Infinity;
    for (let z = Math.floor(heart.z) - 30; z < heart.z + 30; z++) {
      for (let x = Math.floor(heart.x) - 30; x < heart.x + 30; x++) {
        const away = (x + w / 2 - heart.x) ** 2 + (z + d / 2 - heart.z) ** 2;
        if (away >= bestDist || this.placementProblem('center', x, z)) continue;
        // Leave a path all around it.
        if ([...this.buildings.values()].some((b) => x < b.x + b.w + 1 && x + w + 1 > b.x && z < b.z + b.d + 1 && z + d + 1 > b.z)) continue;
        if ([...this.units, ...this.raids.state.raiders, ...(this.caravan ? [this.caravan] : [])].some((u) => inside(u, x, z))) continue;
        best = { x, z };
        bestDist = away;
      }
    }
    if (!best) return;
    this.raise('center', best.x, best.z);
    this.notify('Your people built a main building. New villagers come from there.', 'good');
  }

  private nodeChanges(): NodeChanges {
    const out: NodeChanges = { gone: [], used: [], extra: [] };
    for (let id = 1; id <= this.made; id++) if (!this.nodes.has(id)) out.gone.push(id);
    for (const n of this.nodes.values()) {
      if (n.id > this.made) out.extra.push(n);
      else if (n.amount !== NODES[n.kind].amounts[n.size] || n.fell !== (NODES[n.kind].fell?.[n.size] ?? 0)) out.used.push([n.id, n.amount, n.fell]);
    }
    return out;
  }

  /** `known` tells which part of the map was already there when the village was saved. */
  private restoreNodes(s: WorldSave, known: (p: Point) => boolean): void {
    const { nodes, herds } = this.map;
    const drop = (n: ResourceNode) => {
      this.nodes.delete(n.id);
      this.mark({ x: n.x, z: n.z, w: 1, d: 1 }, 0);
    };
    const keep = (n: ResourceNode) => {
      this.nodes.set(n.id, n);
      this.mark({ x: n.x, z: n.z, w: 1, d: 1 }, 1);
    };
    if (isChanges(s.nodes)) {
      for (const id of s.nodes.gone) if (this.nodes.has(id)) drop(this.nodes.get(id)!);
      for (const [id, amount, fell] of s.nodes.used) Object.assign(this.nodes.get(id) ?? {}, { amount, fell });
      s.nodes.extra.forEach(keep);
      return;
    }
    if (Array.isArray(s.nodes)) {
      const old = new Map(s.nodes.map((n) => [n.z * this.map.size + n.x, n]));
      // Gold was found later. It turns up wherever nothing stands in its way.
      const noGold = !('gold' in s.stock);
      const taken = (n: ResourceNode) =>
        old.has(n.z * this.map.size + n.x) || onPeak(s.peaks ?? [], n.x, n.z) ||
        s.buildings.some((b) => distanceTo(b, n.x + 0.5, n.z + 0.5) < 1.6) ||
        [...s.units, ...this.raids.state.raiders, ...(s.caravan ? [s.caravan] : []), ...(s.wildlife?.animals ?? [])].some((w) => Math.floor(w.x) === n.x && Math.floor(w.z) === n.z);
      // The numbers of nodes have changed, so whoever works at one must learn the new one.
      const renamed = new Map<number, number>();
      for (const n of nodes) {
        if (!known(n)) continue;
        const was = old.get(n.z * this.map.size + n.x);
        if (was && was.kind === n.kind && was.size === n.size) {
          Object.assign(n, { amount: was.amount, fell: was.fell });
          renamed.set(was.id, n.id);
        } else if (!(noGold && n.kind === 'gold' && !taken(n))) drop(n);
      }
      let id = this.made;
      for (const n of s.nodes) {
        if (renamed.has(n.id) || (!s.peaks && onPeak(this.map.peaks, n.x, n.z))) continue;
        renamed.set(n.id, ++id);
        keep({ ...n, id });
      }
      for (const u of s.units) if (u.task.type === 'gather') u.task.id = renamed.get(u.task.id) ?? -1;
      // The land around the first map is new, with its own animals.
      if (known === inCore) for (const h of herds.slice(0, this.map.valleyHerds)) if (!inCore(h) && !ANIMALS[h.kind].swims) this.wildlife.add(h.kind, { x: h.x + 0.5, z: h.z + 0.5 });
      return;
    }
    // A village from before rocks and roaming animals: keep all of it, in a landscape that has grown back.
    const walkers: Walker[] = [...s.units, ...this.raids.state.raiders, ...(s.caravan ? [s.caravan] : [])];
    const kept = nodes.filter((n) =>
      !s.buildings.some((b) => n.x >= b.x && n.x < b.x + b.w && n.z >= b.z && n.z < b.z + b.d) &&
      !walkers.some((w) => Math.floor(w.x) === n.x && Math.floor(w.z) === n.z));
    const stays = new Set(kept);
    for (const n of nodes) if (!stays.has(n)) drop(n);
    for (const w of walkers) w.path = [];
    for (const u of s.units) if (u.task.type === 'gather') u.task = { type: u.carry ? 'deliver' : 'idle' };
    this.wildlife.populate();
  }

  private sortNodes(): void {
    this.plots = Array.from({ length: PLOTS * PLOTS }, () => []);
    for (const n of this.nodes.values()) this.plots[this.plotOf(n)].push(n);
  }

  /** All nodes in the squares around a place, one list for each square. */
  *plotsNear(x: number, z: number, reach: number): Generator<[number, readonly ResourceNode[]]> {
    const at = (v: number) => Math.min(PLOTS - 1, Math.max(0, Math.floor(v / PLOT)));
    for (let pz = at(z - reach); pz <= at(z + reach); pz++) for (let px = at(x - reach); px <= at(x + reach); px++) yield [pz * PLOTS + px, this.plots[pz * PLOTS + px]];
  }

  plotOf(n: Point): number {
    return Math.floor(n.z / PLOT) * PLOTS + Math.floor(n.x / PLOT);
  }

  /** The closest node of a kind that passes a test. */
  findNode(kind: NodeKind, near: Point, reach: number, fits: (n: ResourceNode) => boolean = () => true): ResourceNode | undefined {
    let best: ResourceNode | undefined;
    let bestDist = reach ** 2;
    const px = Math.floor(near.x / PLOT);
    const pz = Math.floor(near.z / PLOT);
    // Ring after ring of squares, until nothing closer can follow.
    for (let ring = 0; ring <= Math.ceil(reach / PLOT) && (Math.max(0, ring - 1) * PLOT) ** 2 < bestDist; ring++) {
      for (let z = Math.max(0, pz - ring); z <= Math.min(PLOTS - 1, pz + ring); z++) {
        const edge = Math.abs(z - pz) === ring;
        for (let x = px - ring; x <= px + ring; x += edge || !ring ? 1 : ring * 2) {
          if (x < 0 || x >= PLOTS) continue;
          for (const n of this.plots[z * PLOTS + x]) {
            if (n.kind !== kind) continue;
            const d = (n.x - near.x) ** 2 + (n.z - near.z) ** 2;
            if ((d < bestDist || (d === bestDist && best && n.id < best.id)) && fits(n)) {
              best = n;
              bestDist = d;
            }
          }
        }
      }
    }
    return best;
  }

  takeId(): number {
    return this.nextId++;
  }

  addVillager(x: number, z: number): Unit {
    return this.addUnit('villager', x, z);
  }

  /** `who` is somebody who was here before: a grown child, or a soldier who comes back. */
  addUnit(kind: Unit['kind'], x: number, z: number, who?: { id?: number; life?: Life }): Unit {
    const id = who?.id ?? this.nextId++;
    const unit: Unit = {
      id,
      kind,
      hp: FIGHTERS[kind].hp,
      pace: FIGHTERS[kind].pace,
      cooldown: 0,
      post: { x, z },
      x,
      z,
      prevX: x,
      prevZ: z,
      path: [],
      repaths: 0,
      nextRepathTick: 0,
      closest: Infinity,
      stalled: 0,
      task: { type: 'idle' },
      dropId: null,
      carry: null,
      work: 0,
      tries: 0,
      spot: tileAt(this.map, x, z),
      working: false,
      focus: null,
      life: who?.life ?? this.people.newLife(id, kind === 'villager' && id % 2 === 0),
    };
    this.units.push(unit);
    this.byId.set(unit.id, unit);
    return unit;
  }

  getUnit(id: number): Unit | undefined {
    return this.byId.get(id);
  }

  issue(command: Command): void {
    this.pending.push(command);
  }

  /** Whether raiders come, counting an order that waits for the next step. The menu shows it while the game is held. */
  /** How far the village has come. */
  get age(): Age {
    return this.progress.state.age;
  }

  get raidsOn(): boolean {
    const order = this.pending.filter((c) => c.type === 'raids').at(-1);
    return order ? order.on : this.raids.state.on;
  }

  step(): void {
    for (const command of this.pending) this.apply(command);
    this.pending.length = 0;
    for (const u of this.units) {
      u.prevX = u.x;
      u.prevZ = u.z;
      // The ill wait for a healer who is almost there.
      if (u.tended === undefined || this.tick - u.tended > 8) this.advance(u);
      else if (!u.life?.ill) delete u.tended;
    }
    for (const r of this.raids.state.raiders) {
      r.prevX = r.x;
      r.prevZ = r.z;
      this.advance(r);
    }
    this.wildlife.step();
    this.separate();
    for (const u of [...this.units]) if (!this.raids.command(u) && !this.wildlife.hunt(u)) this.think(u);
    this.raids.step();
    this.king.step();
    this.court.step();
    this.army.step();
    this.hazards.step();
    this.tick++;
    this.runBuildings();
    this.runTrade();
    this.fleet.step();
    this.rivals.step();
    this.runYear();
    this.city.step();
    this.people.step();
    this.progress.step();
    this.fog.step();
    this.great.step();
    this.goals.step();
    this.games.step();
    this.glory.step();
    if (this.tick % TICKS_PER_SECOND === 11) this.learn();
  }

  /** People draw their lessons from what happened to them. */
  private learn(): void {
    const { mind } = this;
    if (this.tick % (YEAR * TICKS_PER_SECOND) === 150 * TICKS_PER_SECOND + 11) {
      let fields = 0;
      for (const b of this.buildings.values()) if (b.kind === 'farm' && b.progress >= 1) fields++;
      if (fields > 2 && !this.has('reservoir')) mind.summers++;
    }
    for (const lesson of reflect(mind)) this.notify(`Your people have learned: ${LESSONS[lesson].name.toLowerCase()}. ${LESSONS[lesson].why}`, 'info');
  }

  private apply(command: Command): void {
    if (command.type === 'train' || command.type === 'upgrade' || command.type === 'demolish') {
      const b = this.buildings.get(command.id);
      if (!b) return;
      if (command.type === 'train') this.train(b);
      else if (command.type === 'upgrade') this.upgrade(b);
      else this.demolish(b);
      return;
    }
    if (command.type === 'king') {
      this.king.order(command);
      return;
    }
    if (command.type === 'raids') {
      this.raids.setOn(command.on);
      return;
    }
    if (command.type === 'draft') {
      const b = this.buildings.get(command.id);
      if (b) this.raids.draft(b, command.kind);
      return;
    }
    if (command.type === 'deal') {
      this.rivals.sendCart(command.city, command.give, command.amount, command.get);
      return;
    }
    if (command.type === 'march') {
      this.rivals.march(command.unitIds, command.city);
      return;
    }
    if (command.type === 'recall') {
      this.rivals.recall(command.id);
      return;
    }
    if (command.type === 'court') {
      this.court.order(command);
      return;
    }
    if (command.type === 'glory') {
      this.glory.order(command);
      return;
    }
    if (command.type === 'games') {
      this.games.order(command);
      return;
    }
    if (command.type === 'equip') {
      this.army.equip(command.gear);
      return;
    }
    if (command.type === 'sell') {
      if (this.has('market')) this.sell(command.give, command.get, command.amount);
      return;
    }
    if (command.type === 'rule') {
      const b = this.buildings.get(command.id);
      if (b?.kind === 'market') b.rule = command.rule;
      return;
    }
    if (command.type === 'advance') {
      this.progress.advance();
      return;
    }
    if (command.type === 'study') {
      this.progress.study(command.name);
      return;
    }
    if (command.type === 'answer') {
      this.city.answer(command.id);
      return;
    }
    if (command.type === 'send') {
      this.fleet.send(command.partner, command.give, command.amount, command.get, command.bold);
      return;
    }
    if (command.type === 'boat') {
      const b = this.buildings.get(command.id);
      if (b) this.fleet.build(b, command.kind);
      return;
    }
    if (command.type === 'slaughter') {
      const b = this.buildings.get(command.id);
      if (!b?.herd || b.progress < 1) return;
      b.herd--;
      this.stock.meat += HERD.meat;
      return;
    }
    if (command.type === 'trade') {
      this.trade(command.offer);
      return;
    }
    if (command.type === 'tools') {
      if (!this.copperTools && this.pay(COPPER_TOOLS.cost)) {
        this.copperTools = true;
        this.notify('Copper tools: everyone works faster.', 'good');
      }
      return;
    }
    const units = [...new Set(command.unitIds)]
      .map((id) => this.byId.get(id))
      .filter((u): u is Unit => !!u);
    if (command.type !== 'build') {
      // A new order puts an end to the old ones.
      for (const u of units) {
        delete u.hold;
        delete u.patrol;
        delete u.after;
        delete u.pail;
        delete u.station;
      }
    }
    if (command.type === 'camp') {
      for (const u of units) if (this.army.station(u)) this.rest(u);
      return;
    }
    if (command.type === 'hold') {
      for (const u of units) {
        this.rest(u);
        u.post = { x: u.x, z: u.z };
        if (u.kind !== 'villager') u.hold = true;
      }
      return;
    }
    if (command.type === 'patrol') {
      const men = units.filter((u) => u.kind !== 'villager');
      if (!men.length || !Number.isFinite(command.x) || !Number.isFinite(command.z)) return;
      const mid = { x: men.reduce((n, u) => n + u.x, 0) / men.length, z: men.reduce((n, u) => n + u.z, 0) / men.length };
      for (const u of men) {
        this.rest(u);
        // They keep their places beside each other.
        u.patrol = { a: { x: u.x, z: u.z }, b: { x: command.x + (u.x - mid.x) * 0.6, z: command.z + (u.z - mid.z) * 0.6 }, next: 'b' };
      }
      return;
    }
    if (command.type === 'stop') {
      for (const u of units) {
        this.rest(u);
        u.post = { x: u.x, z: u.z };
      }
      return;
    }
    if (command.type === 'attack') {
      for (const u of units) this.setTask(u, { type: 'attack', id: command.id });
      return;
    }
    if (command.type === 'work') {
      for (const u of units) this.assign(u, command.target, command.id);
      return;
    }
    if (command.type === 'build') {
      const { kind, x, z } = command;
      const builders = units.filter((u) => u.kind === 'villager');
      if (!builders.length || !this.progress.canBuild(kind) || this.placementProblem(kind, x, z) || !this.pay(BUILDINGS[kind].cost)) return;
      for (const o of [...this.buildings.values()]) if (this.replaces(kind, o) && o.x === x && o.z === z) this.removeBuilding(o);
      const b = this.addBuilding(kind, x, z);
      // Someone already busy on a site finishes it first, then moves on to this one.
      for (const u of builders) if (!this.isBuilding(u)) this.setTask(u, { type: 'build', id: b.id });
      return;
    }
    if (!Number.isFinite(command.x) || !Number.isFinite(command.z)) return;

    // Units cut off from the target walk to the closest point they can reach.
    const groups = new Map<number, Unit[]>();
    for (const u of units) {
      const region = this.map.region[tileAt(this.map, u.x, u.z)];
      const group = groups.get(region);
      if (group) group.push(u);
      else groups.set(region, [u]);
    }
    for (const [region, group] of groups) {
      const soldiers = group.some((u) => u.kind !== 'villager');
      const slots = soldiers ? this.formation(group, command, region) : this.freeTilesNear(command, group.length, region);
      const waiting = [...group];
      for (const slot of slots) {
        let best = 0;
        let bestDist = Infinity;
        waiting.forEach((u, i) => {
          if ('kind' in slot && slot.kind !== u.kind) return;
          const d = (u.x - slot.x) ** 2 + (u.z - slot.z) ** 2;
          if (d < bestDist) {
            best = i;
            bestDist = d;
          }
        });
        const [u] = waiting.splice(best, 1);
        this.setTask(u, { type: 'move' });
        u.sent = true;
        u.repaths = 0;
        u.post = { x: slot.x, z: slot.z };
        u.spot = tileAt(this.map, slot.x, slot.z);
        this.follow(u, findPath(this.map, u, slot));
      }
    }
  }

  /** Places for an army: a square block for each kind of soldier, side by side, facing the way they march. */
  private formation(group: Unit[], target: Point, region: number): (Point & { kind: Unit['kind'] })[] {
    const kinds = [...GUARD_KINDS, 'villager' as const].map((kind) => ({ kind, count: group.filter((u) => u.kind === kind).length })).filter((k) => k.count);
    const [middle] = this.freeTilesNear(target, 1, region);
    if (!middle) return [];
    const cx = group.reduce((sum, u) => sum + u.x, 0) / group.length;
    const cz = group.reduce((sum, u) => sum + u.z, 0) / group.length;
    const alongX = Math.abs(target.x - cx) > Math.abs(target.z - cz);
    const back = alongX ? -Math.sign(target.x - cx) : -Math.sign(target.z - cz) || 1;
    const widths = kinds.map((k) => Math.ceil(Math.sqrt(k.count)));
    let side = -Math.floor((widths.reduce((a, b) => a + b, 0) + widths.length - 1) / 2);
    const taken = new Set<number>();
    const slots: (Point & { kind: Unit['kind'] })[] = [];
    kinds.forEach(({ kind, count }, k) => {
      const width = widths[k];
      let left = count;
      // Rows that run into water or a house are finished further back.
      for (let i = 0; i < width * (width + 6) && left; i++) {
        const across = side + (i % width);
        const deep = Math.floor(i / width) * back;
        const p = alongX ? { x: middle.x + deep, z: middle.z + across } : { x: middle.x + across, z: middle.z + deep };
        const tile = tileAt(this.map, p.x, p.z);
        if (tile < 0 || this.map.region[tile] !== region || taken.has(tile)) continue;
        taken.add(tile);
        slots.push({ ...p, kind });
        left--;
      }
      for (const p of left ? this.freeTilesNear(target, group.length * 3, region) : []) {
        const tile = tileAt(this.map, p.x, p.z);
        if (!left || taken.has(tile)) continue;
        taken.add(tile);
        slots.push({ ...p, kind });
        left--;
      }
      side += width + 1;
    });
    return slots;
  }

  /** New soldiers go to the camp. Without one they line up in front of their house, each kind in its own block. */
  private fallIn(u: Unit, b: Building): void {
    if (this.army.station(u)) return;
    const block = GUARD_KINDS.indexOf(u.kind as GuardKind);
    const region = this.map.region[tileAt(this.map, u.x, u.z)];
    const posts = new Set(this.units.filter((o) => o !== u && o.kind !== 'villager').map((o) => tileAt(this.map, o.post.x, o.post.z)));
    for (let i = 0; i < 45; i++) {
      const p = {
        x: Math.floor(b.x + b.w / 2) - 10 + block * 4 + (i % 3) + 0.5,
        z: b.z + b.d + 2 + Math.floor(i / 3) + 0.5,
      };
      const tile = tileAt(this.map, p.x, p.z);
      if (tile < 0 || this.map.region[tile] !== region || posts.has(tile)) continue;
      const path = findPath(this.map, u, p);
      if (!path) continue;
      this.setTask(u, { type: 'move' });
      u.post = p;
      u.spot = tile;
      this.follow(u, path);
      return;
    }
  }

  /** Up to `count` distinct standing spots, spreading outwards from the tile nearest `target`. */
  spotsAround(target: Point, count: number, map: GameMap, region?: number): Point[] {
    return this.freeTilesNear(target, count, region, map);
  }

  center(tile: number): Point {
    const { size } = this.map;
    return { x: (tile % size) + 0.5, z: Math.floor(tile / size) + 0.5 };
  }

  private freeTilesNear(target: Point, count: number, wantedRegion?: number, map = this.map): Point[] {
    const { size, region } = map;
    const wanted = wantedRegion ?? region[tileAt(map, target.x, target.z)];
    if (!wanted) return [];
    let start = -1;
    let bestDist = Infinity;
    const cx = Math.min(size - 1, Math.max(0, Math.floor(target.x)));
    const cz = Math.min(size - 1, Math.max(0, Math.floor(target.z)));
    // Square after square around the target, until nothing closer can follow.
    for (let ring = 0; ring < size && (ring - 1) ** 2 <= bestDist; ring++) {
      for (let z = Math.max(0, cz - ring); z <= Math.min(size - 1, cz + ring); z++) {
        const edge = Math.abs(z - cz) === ring;
        for (let x = cx - ring; x <= cx + ring; x += edge || !ring ? 1 : ring * 2) {
          const i = z * size + x;
          if (x < 0 || x >= size || region[i] !== wanted) continue;
          const d = (x + 0.5 - target.x) ** 2 + (z + 0.5 - target.z) ** 2;
          if (d < bestDist || (d === bestDist && i < start)) {
            bestDist = d;
            start = i;
          }
        }
      }
    }
    if (start < 0) return [];

    const seen = new Set([start]);
    const queue = [start];
    for (let q = 0; q < queue.length && queue.length < count; q++) {
      const i = queue[q];
      const x = i % size;
      for (const [n, ok] of [
        [i - 1, x > 0],
        [i + 1, x < size - 1],
        [i - size, i >= size],
        [i + size, i < size * (size - 1)],
      ] as const) {
        if (ok && region[n] === wanted && !seen.has(n)) {
          seen.add(n);
          queue.push(n);
        }
      }
    }
    return queue
      .slice(0, count)
      .map((i) => ({ x: (i % size) + 0.5, z: Math.floor(i / size) + 0.5 }));
  }

  private mapFor(u: Walker): GameMap {
    return u.foe ? this.foeMap : u.swims ? this.waterMap : this.map;
  }

  follow(u: Walker, path: Point[] | null): void {
    u.path = path ?? [];
    u.closest = Infinity;
    u.stalled = 0;
  }

  private nextWaypoint(u: Walker): void {
    u.path.shift();
    u.closest = Infinity;
    u.stalled = 0;
    u.repaths = 0;
  }

  advance(u: Walker): void {
    if (!u.path.length) return;
    // Units sharing a corner would otherwise jostle for the exact same point forever.
    const gap = Math.sqrt((u.path[0].x - u.x) ** 2 + (u.path[0].z - u.z) ** 2);
    if (u.path.length > 1 && gap < CORNER_CUT && hasClearLine(this.mapFor(u), u, u.path[1])) {
      this.nextWaypoint(u);
    } else if (gap < u.closest - 0.01) {
      u.closest = gap;
      u.stalled = 0;
    } else if (++u.stalled > STALL_TICKS) {
      this.repath(u);
    }

    let budget = SPEED * (u.pace ?? 1) * ((u as Unit).ploughing ? PLOUGH_PACE : 1) * ((u as Unit).slow ?? 1);
    if (this.map.paved![Math.floor(u.z) * this.map.size + Math.floor(u.x)] && !u.foe && !u.swims) budget *= STREET_PACE;
    while (u.path.length && budget > 1e-9) {
      const target = u.path[0];
      const dx = target.x - u.x;
      const dz = target.z - u.z;
      const dist = Math.sqrt(dx * dx + dz * dz);
      const travel = Math.min(budget, dist);
      const nx = dist > 0 ? u.x + (dx / dist) * travel : u.x;
      const nz = dist > 0 ? u.z + (dz / dist) * travel : u.z;
      if (!isWalkable(this.mapFor(u), nx, nz)) {
        this.repath(u);
        return;
      }
      u.x = nx;
      u.z = nz;
      budget -= travel;
      if (dist - travel < 1e-6) this.nextWaypoint(u);
      else return;
    }
  }

  /** A shove from the crowd can put a corner in the way; plan again from where we are now. */
  private repath(u: Walker): void {
    if (this.tick < u.nextRepathTick) return;
    const goal = u.path[u.path.length - 1];
    u.nextRepathTick = this.tick + REPATH_COOLDOWN;
    this.follow(u, ++u.repaths > MAX_REPATHS ? null : findPath(this.mapFor(u), u, goal));
  }

  /** Gently push overlapping units apart, without pushing anyone into an obstacle. */
  private separate(): void {
    const { size } = this.map;
    const bodies: (Walker & { id: number })[] = [...this.units, ...this.raids.state.raiders];
    for (const a of this.wildlife.animals.values()) if (!a.dead && !a.swims) bodies.push(a);
    if (this.king.stands) bodies.push(this.king.state);
    // A linked list per tile, in arrays that are reused: this runs every tick for everyone.
    const { crowdHead: head, crowdNext: next } = this;
    const tiles = bodies.map((u) => tileAt(this.map, u.x, u.z));
    for (let i = bodies.length - 1; i >= 0; i--) {
      next[i] = head[tiles[i]];
      head[tiles[i]] = i;
    }
    for (const u of bodies) {
      const tx = Math.floor(u.x);
      const tz = Math.floor(u.z);
      for (let z = Math.max(0, tz - 1); z <= Math.min(size - 1, tz + 1); z++) {
        for (let x = Math.max(0, tx - 1); x <= Math.min(size - 1, tx + 1); x++) {
          for (let i = head[z * size + x]; i >= 0; i = next[i]) {
            const v = bodies[i];
            if (v.id <= u.id) continue;
            let dx = v.x - u.x;
            let dz = v.z - u.z;
            let dist = Math.sqrt(dx * dx + dz * dz);
            const overlap = UNIT_RADIUS * 2 - dist;
            if (overlap <= 0) continue;
            if (dist < 1e-6) {
              dx = 1;
              dz = 0;
              dist = 1;
            }
            const push = (overlap * 0.25) / dist;
            // The small sideways part lets units that meet head-on slip past each other.
            const px = (dx - dz * 0.4) * push;
            const pz = (dz + dx * 0.4) * push;
            this.shove(u, -px, -pz);
            this.shove(v, px, pz);
          }
        }
      }
    }
    for (const t of tiles) head[t] = -1;
  }

  private shove(u: Walker, dx: number, dz: number): void {
    const map = this.mapFor(u);
    if (isWalkable(map, u.x + dx, u.z)) u.x += dx;
    if (isWalkable(map, u.x, u.z + dz)) u.z += dz;
  }

  // ---- Economy -------------------------------------------------------------

  get seconds(): number {
    return this.tick / TICKS_PER_SECOND;
  }

  /** In a dry year the river hardly rises. */
  get flood(): number {
    return floodLevel(this.seconds) * (droughtAt(this.seconds, this.seed) ? 0.25 : 1);
  }

  /** How many people the village can house. Badly damaged homes stand empty. */
  get housing(): number {
    let total = 0;
    for (const b of this.buildings.values()) {
      if (b.progress < 1 || b.hp <= FLOOD.damage) continue;
      if (b.kind !== 'camp') total += b.kind === 'house' ? HOUSES[b.level].homes : HOMES[b.kind] ?? 0;
    }
    return total + this.soldiersHoused;
  }

  /** Only soldiers sleep in a camp, so it makes room for as many people as there are soldiers. */
  private get soldiersHoused(): number {
    const { beds } = this.army;
    if (!beds) return 0;
    let soldiers = this.rivals.away;
    for (const u of this.units) if (u.kind !== 'villager') soldiers++;
    for (const b of this.buildings.values()) soldiers += b.drafts.length;
    return Math.min(beds, soldiers);
  }

  canAfford(cost: Cost): boolean {
    return !shortOf(this.stock, cost).length;
  }

  has(kind: BuildingKind): boolean {
    for (const b of this.buildings.values()) if (b.kind === kind && b.progress >= 1) return true;
    return false;
  }

  /** How much one person carries. */
  get armful(): number {
    return this.progress.knows('baskets') ? CARRY * 1.5 : CARRY;
  }

  /** What one flood does to a building. */
  private get floodDamage(): number {
    return FLOOD.damage * (this.progress.knows('banks') ? 0.5 : 1);
  }

  hasWater(b: Building): boolean {
    const reach = this.progress.knows('wells') ? WATER_REACH * 1.5 : WATER_REACH;
    if (this.nearestRiver(b) <= WATER_REACH + 3.6 || this.onMoist(b)) return true;
    for (const w of this.buildings.values()) {
      if (w.water && distanceTo(b, w.x + w.w / 2, w.z + w.d / 2) <= RESERVOIR.reach) return true;
      if (w.kind === 'well' && w.progress >= 1 && distanceTo(b, w.x + 0.5, w.z + 0.5) <= reach) return true;
    }
    return false;
  }

  inFloodZone(r: Rect): boolean {
    return this.nearestRiver(r) < FLOOD_REACH;
  }

  /** How many more people can work somewhere. */
  freeSlots(b: Building): number {
    return isField(b.kind) || isWorkshop(b.kind) ? slotsOf(b.kind) - this.workersAt(b.id) : 0;
  }

  workersAt(id: number): number {
    return this.units.filter((u) => (u.task.type === 'farm' || u.task.type === 'craft') && u.task.id === id).length;
  }

  /** The ground a building would cover. A bridge always reaches from bank to bank. */
  footprint(kind: BuildingKind, x: number, z: number): Rect {
    const { w, d } = BUILDINGS[kind];
    if (kind !== 'bridge') return { x, z, w, d };
    const { size, terrain } = this.map;
    const water = (tx: number, tz: number) => tx >= 0 && tx < size && terrain[tz * size + tx] === Terrain.Water;
    let from = Infinity;
    let to = -Infinity;
    for (let tz = Math.max(0, z); tz < Math.min(size, z + d); tz++) {
      // The river tile in this row closest to the middle of where the player points.
      const middle = Math.floor(x + w / 2);
      let at = -1;
      for (let i = 0; i < 9 && at < 0; i++) at = water(middle + i, tz) ? middle + i : water(middle - i, tz) ? middle - i : -1;
      if (at < 0) continue;
      let left = at;
      let right = at;
      while (water(left - 1, tz)) left--;
      while (water(right + 1, tz)) right++;
      from = Math.min(from, left);
      to = Math.max(to, right + 1);
    }
    return to > from ? { x: from, z, w: to - from, d } : { x, z, w, d };
  }

  private bridgeProblem(r: Rect): string | null {
    const { map } = this;
    let water = 0;
    for (let z = r.z; z < r.z + r.d; z++) {
      let row = 0;
      for (let x = r.x; x < r.x + r.w; x++) {
        if (map.terrain[z * map.size + x] === Terrain.Water) row++;
        else if (map.blocked[z * map.size + x]) return 'Something is in the way';
      }
      if (row) water++;
    }
    if (water < r.d) return 'A bridge must cross the river';
    if (r.w > 16) return 'Too wide for a bridge';
    const open = (x: number) => Array.from({ length: r.d }, (_, i) => (r.z + i) * map.size + x).some((i) => !map.blocked[i]);
    return open(r.x - 1) && open(r.x + r.w) ? null : 'The bank is not free here';
  }

  /** Why a building cannot stand here, or null when it can. */
  placementProblem(kind: BuildingKind, x: number, z: number): string | null {
    const { map } = this;
    if (!Number.isInteger(x) || !Number.isInteger(z)) return 'Not on the grid';
    const r = this.footprint(kind, x, z);
    const { w, d } = r;
    x = r.x;
    if (x < 0 || z < 0 || x + w > map.size || z + d > map.size) return 'Outside the map';
    if (!this.fog.knows(x + w / 2, z + d / 2)) return 'Nobody has seen this land yet';
    if (this.glory.covers(x, z, w, d)) return 'An old ruin lies here. The king should look at it first';
    const owner = this.rivals.owner(x + w / 2, z + d / 2);
    if (owner) return `This land belongs to ${owner.name}`;
    let onWall = false;
    for (const b of this.buildings.values()) {
      if (x >= b.x + b.w || x + w <= b.x || z >= b.z + b.d || z + d <= b.z) continue;
      if (!this.replaces(kind, b)) return 'Another building is in the way';
      onWall = true;
    }
    if (kind === 'bridge') return this.bridgeProblem(r);
    if (kind === 'dock') return this.dockProblem(r);
    for (let tz = z; tz < z + d; tz++) {
      for (let tx = x; tx < x + w; tx++) {
        const i = tz * map.size + tx;
        if (map.terrain[i] === Terrain.Water || map.terrain[i] === Terrain.Ford) return 'Cannot build on water';
        if (map.blocked[i] && !onWall) return 'Something is in the way';
        if ((kind === 'farm' || kind === 'cottonField') && map.riverDist[i] > PLAIN_REACH && !map.moist![i]) return `Too dry here. Dig a canal from the river, or ${kind === 'farm' ? 'farm' : 'plant'} closer to it`;
      }
    }
    if (kind === 'greatDock' && this.nearestRiver(r) > 4) return 'Too far from the river: the basin needs its water';
    if (kind === 'shellCutter' && this.nearestRiver(r) > PLAIN_REACH) return 'Too far from the water, where the shells are';
    return null;
  }

  /** A landing needs firm ground at one end and open water at the other. */
  private dockProblem(r: Rect): string | null {
    const { map } = this;
    let water = 0;
    for (let z = r.z; z < r.z + r.d; z++) {
      for (let x = r.x; x < r.x + r.w; x++) {
        const i = z * map.size + x;
        if (map.terrain[i] === Terrain.Ford) return 'Too shallow for boats';
        if (map.terrain[i] === Terrain.Water) water++;
        else if (map.blocked[i]) return 'Something is in the way';
      }
    }
    const all = r.w * r.d;
    if (water < 4 || all - water < 4) return 'Must stand half on the bank and half in the water';
    if (this.fleet.berths(r as Building).length < 4) return 'Not enough open water for boats';
    return this.pickSpot({ x: r.x + r.w / 2, z: r.z + r.d / 2 }, r, false) < 0 ? 'The bank is not free here' : null;
  }

  /** Boats do not pass through a landing. */
  private moor(b: Building, value: 0 | 1): void {
    const { size, terrain } = this.map;
    for (let z = b.z; z < b.z + b.d; z++) for (let x = b.x; x < b.x + b.w; x++) if (terrain[z * size + x] === Terrain.Water) this.waterMap.blocked[z * size + x] = value;
    relabel(this.waterMap, b);
    this.moored++;
  }

  private quiet = false;

  /** Does many things on the map at once and only then looks at the ways and the water again. */
  allAtOnce(work: () => void): void {
    this.quiet = true;
    work();
    this.quiet = false;
    this.irrigate();
    this.relabel();
  }

  /** Lets the water run from the river through every canal that is joined to it, and moistens the land beside them. */
  private irrigate(): void {
    if (this.quiet) return;
    const { size, terrain, canals, moist } = this.map;
    canals!.fill(0);
    moist!.fill(0);
    const open: number[] = [];
    const all = [...[...this.buildings.values()].filter((b) => b.kind === 'canal' && b.progress >= 1), ...this.rivals.canals()].map((b) => b.z * size + b.x);
    for (const i of all) canals![i] = 1;
    const beside = (i: number) => [i % size > 0 ? i - 1 : -1, i % size < size - 1 ? i + 1 : -1, i - size, i + size].filter((n) => n >= 0 && n < size * size);
    all.forEach((i) => {
      if (beside(i).some((n) => terrain[n] === Terrain.Water || terrain[n] === Terrain.Ford)) {
        canals![i] = 2;
        open.push(i);
      }
    });
    while (open.length) {
      const i = open.pop()!;
      for (const n of beside(i)) {
        if (canals![n] !== 1) continue;
        canals![n] = 2;
        open.push(n);
      }
      const cx = i % size;
      const cz = Math.floor(i / size);
      for (let z = Math.max(0, cz - CANAL_REACH); z <= Math.min(size - 1, cz + CANAL_REACH); z++) {
        for (let x = Math.max(0, cx - CANAL_REACH); x <= Math.min(size - 1, cx + CANAL_REACH); x++) moist![z * size + x] = 1;
      }
    }
    // A tank with water in it keeps the fields around it moist.
    for (const b of this.buildings.values()) {
      if (!b.water) continue;
      const r = RESERVOIR.fields;
      for (let z = Math.max(0, b.z - r); z < Math.min(size, b.z + b.d + r); z++) for (let x = Math.max(0, b.x - r); x < Math.min(size, b.x + b.w + r); x++) moist![z * size + x] = 1;
    }
    this.canalsDug++;
  }

  /** Whether a canal on these tiles would get water from the river, or from one that has it. */
  joinsWater(tiles: Point[]): boolean {
    const { size, terrain, canals } = this.map;
    return tiles.some(({ x, z }) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => {
      const i = tileAt(this.map, x + dx, z + dz);
      return i >= 0 && i < size * size && (terrain[i] === Terrain.Water || terrain[i] === Terrain.Ford || canals![i] === 2);
    }));
  }

  private onMoist(r: Rect): boolean {
    for (let z = r.z; z < r.z + r.d; z++) for (let x = r.x; x < r.x + r.w; x++) if (this.map.moist![z * this.map.size + x]) return true;
    return false;
  }

  /** Gardens are watered by hand. Other fields wither without a river or a canal near them. */
  isDry(b: Building): boolean {
    return (b.kind === 'farm' || b.kind === 'cottonField') && this.nearestRiver(b) > PLAIN_REACH && !this.onMoist(b);
  }

  /** Towers and gates can take the place of a piece of wall. */
  private replaces(kind: BuildingKind, b: Building): boolean {
    if (isStreet(b.kind)) return kind === 'gate' || (kind === 'drain' && b.kind === 'road');
    return isWall(b.kind) && (kind in TOWERS || kind === 'gate');
  }

  private nearestRiver(r: Rect): number {
    let best = Infinity;
    for (let z = r.z; z < r.z + r.d; z++) {
      for (let x = r.x; x < r.x + r.w; x++) best = Math.min(best, this.map.riverDist[z * this.map.size + x]);
    }
    return best;
  }

  notify(text: string, tone: Notice['tone'], at?: Point): void {
    const n: Notice = { id: (this.notices.at(-1)?.id ?? 0) + 1, text, tone, time: Math.floor(this.seconds) };
    if (at) n.at = { x: Math.round(at.x), z: Math.round(at.z) };
    this.notices.push(n);
    if (this.notices.length > NOTICES) this.notices.shift();
  }

  /** Takes exactly these goods for a workshop. */
  private use(goods: Cost): boolean {
    const list = Object.entries(goods) as [Resource, number][];
    if (list.some(([r, n]) => this.stock[r] < n)) return false;
    for (const [r, n] of list) this.stock[r] -= n;
    return true;
  }

  pay(cost: Cost): boolean {
    if (!this.canAfford(cost)) return false;
    for (const r of RESOURCES) if (r !== 'food') this.stock[r] -= cost[r] ?? 0;
    this.eat(cost.food ?? 0, false);
    return true;
  }

  /** Takes food out of the store, whatever kind there is. Meals begin with what spoils first. */
  private eat(amount: number, meal: boolean): void {
    for (const r of meal ? [...FOODS].reverse() : FOODS) {
      const part = Math.min(amount, this.stock[r]);
      this.stock[r] -= part;
      amount -= part;
    }
  }

  receive(goods: Cost): void {
    for (const r of RESOURCES) this.stock[r] += goods[r] ?? 0;
  }

  private addBuilding(kind: BuildingKind, x: number, z: number): Building {
    const b: Building = {
      id: this.nextId++, kind, ...this.footprint(kind, x, z), progress: 0, solid: false, hp: 100, level: 1,
      upgrading: null, queue: 0, arriving: 0, fertile: false, drafts: [], cooldown: 0, crop: newCrop(kind),
    };
    if (kind === 'cattleShed') Object.assign(b, { herd: HERD.first, calf: 0 });
    if (kind === 'market') b.rule = null;
    if (kind === 'reservoir') b.water = 0;
    if (kind === 'burialGround') b.graves = 0;
    this.buildings.set(b.id, b);
    return b;
  }

  private mark(r: Rect, value: 0 | 1, foesOnly = false, waterOnly = false): void {
    for (let z = r.z; z < r.z + r.d; z++) {
      for (let x = r.x; x < r.x + r.w; x++) {
        const i = z * this.map.size + x;
        if (waterOnly && this.map.terrain[i] !== Terrain.Water) continue;
        this.foeMap.blocked[i] = value;
        if (!foesOnly) this.map.blocked[i] = value;
      }
    }
  }

  /** Streets change how fast people walk, but never stop anyone. 1 is a street, 2 one with a drain. */
  private pave(b: Building, there: boolean): void {
    this.map.paved![b.z * this.map.size + b.x] = there ? (b.kind === 'drain' ? 2 : 1) : 0;
  }

  streetAt(x: number, z: number): number {
    const { size, paved } = this.map;
    return x < 0 || z < 0 || x >= size || z >= size ? 0 : paved![z * size + x];
  }

  /** Without a place, everything is looked at again. */
  private relabel(r?: Rect): void {
    if (this.quiet) return;
    for (const map of [this.map, this.foeMap]) {
      if (r) relabel(map, r);
      else map.region = labelRegions(map.blocked, map.size);
    }
  }

  /** Puts up or takes away a building of another city. Its gates stand open for all. */
  settle(b: Building, there: boolean, live = true): void {
    if (isStreet(b.kind)) this.pave(b, there && b.progress >= 1);
    else if (b.kind === 'canal') {
      if (live) this.irrigate();
    } else if (!isField(b.kind) && b.kind !== 'gate') {
      if (there && live && this.map.blocked[b.z * this.map.size + b.x]) return;
      if (there && live) this.wildlife.makeRoom(b);
      this.mark(coreOf(b), there ? 1 : 0);
      if (live) this.relabel(b);
    }
  }

  /** Whether somebody stands on this ground. */
  isOccupied(r: Rect): boolean {
    const inside = (w: Point) => w.x > r.x - 0.4 && w.z > r.z - 0.4 && w.x < r.x + r.w + 0.4 && w.z < r.z + r.d + 0.4;
    for (const u of this.units) if (inside(u)) return true;
    for (const u of this.raids.state.raiders) if (inside(u)) return true;
    for (const a of this.wildlife.animals.values()) if (inside(a)) return true;
    return !!this.caravan && inside(this.caravan);
  }

  private setBlocked(r: Rect, value: 0 | 1, foesOnly = false): void {
    if (!r.w) return;
    this.mark(r, value, foesOnly);
    this.relabel(r);
  }

  /** Put up a finished building at once, without cost. For tests and scenarios. */
  raise(kind: BuildingKind, x: number, z: number): Building {
    const b = this.addBuilding(kind, x, z);
    b.progress = 1;
    this.solidify(b);
    return b;
  }

  clearNode(n: ResourceNode): void {
    n.amount = 0;
    this.changedNodes.add(n.id);
    this.removeNode(n);
  }

  hurtUnit(u: Unit, damage: number): void {
    u.hp -= damage / this.army.toughness(u);
    if (u.hp > 0 || !this.byId.has(u.id)) return;
    this.removeUnit(u);
    this.people.mourn(u.life?.name);
    this.notify(`${FIGHTERS[u.kind].article} ${FIGHTERS[u.kind].name.toLowerCase()} has fallen.`, 'bad', u);
  }

  /** Drop everything and make for the nearest store. */
  runHome(u: Unit): void {
    this.setTask(u, { type: 'move' });
    let home: Building | undefined;
    for (const b of this.buildings.values()) {
      if ((b.kind === 'center' || b.kind === 'storehouse') && (!home || distanceTo(b, u.x, u.z) < distanceTo(home, u.x, u.z))) home = b;
    }
    if (home) this.goTo(u, home, false);
  }

  removeUnit(u: Unit): void {
    this.units.splice(this.units.indexOf(u), 1);
    this.byId.delete(u.id);
  }

  /** Without a main building there are no new people, so the last one always survives. */
  isLastCenter(b: Building): boolean {
    if (b.kind !== 'center' || b.progress < 1) return false;
    for (const o of this.buildings.values()) if (o !== b && o.kind === 'center' && o.progress >= 1) return false;
    return true;
  }

  damageBuilding(b: Building, damage: number): void {
    b.hp -= (100 * damage) / strengthOf(b);
    if (b.hp > 0) return;
    if (this.isLastCenter(b)) {
      b.hp = 5;
      return;
    }
    this.mind.losses++;
    this.removeBuilding(b);
    this.notify(isWall(b.kind) || b.kind === 'gate' ? 'Raiders broke through the wall!' : `Raiders destroyed a ${BUILDINGS[b.kind].name.toLowerCase()}.`, 'bad', b);
  }

  private solidify(b: Building): void {
    b.solid = true;
    if (isStreet(b.kind)) {
      this.pave(b, b.progress >= 1);
      return;
    }
    if (b.kind === 'canal') {
      if (b.progress >= 1) this.irrigate();
      return;
    }
    if (b.kind === 'dock') {
      this.setBlocked(b, 1);
      this.moor(b, 1);
      return;
    }
    if (b.kind === 'bridge') {
      if (b.progress < 1) return;
      this.mark(b, 0, false, true);
      this.relabel(b);
      return;
    }
    if (!isField(b.kind) && !isYard(b.kind)) this.wildlife.makeRoom(b);
    if (!isField(b.kind)) this.setBlocked(coreOf(b), 1, b.kind === 'gate');
  }

  removeBuilding(b: Building): void {
    this.buildings.delete(b.id);
    if (b.kind === 'bridge') this.closeBridge(b);
    else if (isStreet(b.kind)) this.pave(b, false);
    else if (b.kind === 'canal' || b.water) {
      this.irrigate();
      if (b.water) this.setBlocked(b, 0);
    }
    else if (b.kind === 'dock') {
      if (b.solid) {
        this.leaveLand(b);
        this.moor(b, 0);
      }
    } else if (b.solid && !isField(b.kind)) this.setBlocked(coreOf(b), 0);
    // Anyone on their way here decides again right away instead of finishing the walk.
    for (const u of this.units) {
      if (u.dropId === b.id || ('id' in u.task && u.task.type !== 'gather' && u.task.type !== 'attack' && u.task.type !== 'hunt' && u.task.id === b.id)) this.follow(u, null);
    }
  }

  /** Frees the dry part of a landing; the rest is river again. */
  private leaveLand(b: Building): void {
    const { size, terrain, blocked } = this.map;
    for (let z = b.z; z < b.z + b.d; z++) for (let x = b.x; x < b.x + b.w; x++) if (terrain[z * size + x] !== Terrain.Water) blocked[z * size + x] = this.foeMap.blocked[z * size + x] = 0;
    this.relabel(b);
  }

  /** The river is in the way again. Whoever stood on the bridge makes it to the nearest bank. */
  private closeBridge(b: Building): void {
    this.mark(b, 1, false, true);
    this.relabel(b);
    const walkers: Walker[] = [...this.units, ...this.raids.state.raiders, ...this.wildlife.animals.values(), ...(this.caravan ? [this.caravan] : [])];
    for (const w of walkers) {
      if (w.swims || isWalkable(this.mapFor(w), w.x, w.z)) continue;
      const spot = this.pickSpot(w, b, false);
      if (spot >= 0) Object.assign(w, this.center(spot));
      this.follow(w, null);
    }
  }

  private removeNode(n: ResourceNode): void {
    this.nodes.delete(n.id);
    const plot = this.plots[this.plotOf(n)];
    plot.splice(plot.indexOf(n), 1);
    this.setBlocked({ x: n.x, z: n.z, w: 1, d: 1 }, 0);
  }

  private train(b: Building): void {
    if (b.kind !== 'center' || b.progress < 1 || b.queue >= VILLAGER.queue) return;
    if (this.pay(VILLAGER.cost)) b.queue++;
  }

  private upgrade(b: Building): void {
    if (b.kind !== 'house' || b.progress < 1 || b.level === 4 || b.upgrading !== null) return;
    if (!this.progress.canRaise((b.level + 1) as HouseLevel)) return;
    if (this.hasWater(b) && this.pay(HOUSES[(b.level + 1) as HouseLevel].cost)) b.upgrading = 0;
  }

  /** Unfinished work is refunded in full. The last main building stays, or the village could never recover. */
  private demolish(b: Building): void {
    if (b.progress < 1) {
      this.receive(this.great.spent(b));
    } else if (this.isLastCenter(b)) {
      return;
    }
    if (isBarracks(b.kind)) for (const kind of b.drafts) this.receive(FIGHTERS[kind].cost!);
    else this.stock.food += b.queue * (VILLAGER.cost.food ?? 0);
    this.removeBuilding(b);
  }

  private runBuildings(): void {
    this.blessed = this.has('temple');
    const weather = growthAt(this.seconds, this.seed);
    const mills = [...this.buildings.values()].filter((b) => b.kind === 'windmill' && b.progress >= 1);
    for (const r of RESOURCES) if (this.glut[r]) this.glut[r] = Math.max(0, this.glut[r] - MARKET.recovers / TICKS_PER_SECOND);
    if (this.tick % TICKS_PER_SECOND === 5) for (const b of this.buildings.values()) if (b.water !== undefined && b.progress >= 1) this.fillTank(b);
    const tanks = weather < 1 ? [...this.buildings.values()].filter((b) => b.water) : [];
    for (const b of this.buildings.values()) {
      if (b.crop?.stage === 'grow' && !this.underWater(b) && !this.isDry(b)) {
        const { grow, food } = CROPS[b.kind]!;
        const mill = mills.some((m) => distanceTo(b, m.x + 1, m.z + 1) <= WINDMILL.reach);
        b.crop.progress += ((b.fertile ? FERTILE_BONUS : 1) * (mill ? WINDMILL.bonus : 1) * (this.progress.knows('furrows') ? 1.2 : 1) * this.court.crops * (tanks.some((t) => near(t, b, RESERVOIR.fields)) ? 1 : weather)) / (grow * TICKS_PER_SECOND);
        if (b.crop.progress >= 1) b.crop = { stage: 'ripe', progress: 0, food };
      }
      if (b.upgrading !== null) {
        const next = (b.level + 1) as HouseLevel;
        b.upgrading += 1 / (HOUSES[next].time * TICKS_PER_SECOND);
        if (b.upgrading >= 1) {
          b.upgrading = null;
          b.level = next;
          b.hp = 100;
          this.notify(`${HOUSES[next].name} finished.`, 'good', b);
        }
      }
      if (!b.queue) continue;
      if (b.arriving < 1) b.arriving += 1 / ((b.drafts.length ? FIGHTERS[b.drafts[0]].time! : VILLAGER.time) * TICKS_PER_SECOND);
      if (b.arriving < 1 || this.units.length + this.rivals.away >= this.housing) continue;
      const door = this.pickSpot({ x: b.x + b.w / 2, z: b.z + b.d }, b, false);
      if (door < 0) continue;
      const { x, z } = this.center(door);
      const unit = this.addUnit(b.drafts.shift() ?? 'villager', x, z);
      if (unit.kind !== 'villager') this.fallIn(unit, b);
      b.queue--;
      b.arriving = 0;
    }
  }

  /** One second for a reservoir: rain, the river, a canal or the flood fill it; the sun, the homes and the fields empty it. */
  private fillTank(b: Building): void {
    const before = b.water!;
    let users = 0;
    for (const o of this.buildings.values()) if (o.progress >= 1 && ((o.kind === 'house' && near(b, o, RESERVOIR.reach)) || (o.crop && near(b, o, RESERVOIR.fields)))) users++;
    b.water = Math.max(0, Math.min(1, before + this.tankFlow(b) - users * RESERVOIR.user));
    // Dry fields come to life with the first water, and wither with the last.
    if (!before !== !b.water) this.irrigate();
    if (before && !b.water) this.notify('A reservoir has run dry.', 'bad', b);
  }

  /** What the weather and running water do to a tank in one second. */
  tankFlow(b: Building, seconds = this.seconds): number {
    const { size, canals } = this.map;
    let fed = this.nearestRiver(b) <= RESERVOIR.bank;
    for (let z = b.z - 1; z <= b.z + b.d && !fed; z++) for (let x = b.x - 1; x <= b.x + b.w && !fed; x++) if (canals![z * size + x] === 2) fed = true;
    const wet = this.inFloodZone(b) && !droughtAt(seconds, this.seed) ? floodLevel(seconds) : 0;
    return rainAt(seconds, this.seed) * RESERVOIR.rain + (fed ? RESERVOIR.stream : 0) + wet * RESERVOIR.flood - (seasonAt(seconds) === 'summer' ? RESERVOIR.sun * 3 : RESERVOIR.sun);
  }

  // ---- Trade ---------------------------------------------------------------

  /** What the market gives for some goods right now. */
  quote(give: Resource, get: Resource, amount: number): number {
    if (give === get || !(amount > 0)) return 0;
    const drop = this.dropFor(give, amount);
    // The price falls while the sale goes on, so the middle of the fall counts.
    const price = MARKET.worth[give] * this.glory.price(give) * this.court.prices * (1 - (this.glut[give] + drop) / 2);
    return Math.floor((amount * price * (1 - (this.progress.knows('weights') ? 0.05 : MARKET.fee))) / (MARKET.worth[get] * this.glory.price(get)) + 1e-9);
  }

  private dropFor(give: Resource, amount: number): number {
    return Math.min(MARKET.lowest, this.glut[give] + (0.1 * amount * MARKET.worth[give]) / MARKET.depth);
  }

  private sell(give: Resource, get: Resource, amount: number): boolean {
    const gain = Number.isInteger(amount) ? this.quote(give, get, amount) : 0;
    if (gain <= 0 || this.stock[give] < amount) return false;
    this.glut[give] = this.dropFor(give, amount);
    this.stock[give] -= amount;
    this.stock[get] += gain;
    this.sold += gain * MARKET.worth[get];
    return true;
  }

  tradingYard(): Building | undefined {
    for (const b of this.buildings.values()) if (b.kind === 'tradingYard' && b.progress >= 1) return b;
    return undefined;
  }

  private runTrade(): void {
    const yard = this.tradingYard();
    const c = this.caravan;
    if (!c) {
      if (!yard) this.nextVisit = null;
      else if (this.nextVisit === null) this.nextVisit = this.tick + TRADE.firstVisit * TICKS_PER_SECOND;
      else if (this.tick >= this.nextVisit) this.welcomeCaravan(yard);
      return;
    }
    c.prevX = c.x;
    c.prevZ = c.z;
    this.advance(c);
    if (c.phase !== 'leaving' && !yard) this.sendAway(c);
    if (c.phase === 'trading') {
      if (this.tick >= c.leaveAt) this.sendAway(c);
      return;
    }
    if (c.path.length) return;
    if (c.phase === 'coming') {
      if (distanceTo(yard!, c.x, c.z) <= REACH) {
        c.phase = 'trading';
        c.leaveAt = this.tick + TRADE.stay * TICKS_PER_SECOND;
        const toll = this.court.law('tolls') ? 4 : 0;
        this.stock.gold += toll;
        this.notify(`${c.name} have come to trade.${toll ? ` They paid ${toll} gold at the gate.` : ''}`, 'good', c);
      } else if (++c.tries > MAX_TRIES || !this.walkToYard(c, yard!)) {
        this.sendAway(c);
      }
    } else if (distanceTo({ ...c.exit, w: 0, d: 0 }, c.x, c.z) < 1 || ++c.tries > MAX_TRIES) {
      this.caravan = null;
      this.nextVisit = this.tick + TRADE.between * (this.progress.knows('carts') ? 0.6 : 1) * (this.court.law('tolls') ? 1.4 : 1) * TICKS_PER_SECOND;
    } else {
      this.follow(c, findPath(this.map, c, c.exit));
    }
  }

  /** Traders come in from the western edge of the valley, at the open spot closest to the yard. */
  private welcomeCaravan(yard: Building): void {
    this.nextVisit = this.tick + TRADE.between * TICKS_PER_SECOND;
    const { size, region } = this.map;
    const door = this.pickSpot({ x: yard.x, z: yard.z + yard.d }, yard, false);
    let row = -1;
    for (let z = VALLEY_START; z < VALLEY_START + VALLEY_SIZE; z++) {
      if (door >= 0 && region[z * size + VALLEY_START] === region[door] && (row < 0 || Math.abs(z - yard.z) < Math.abs(row - yard.z))) row = z;
    }
    if (row < 0) {
      this.notify('Traders could not find a way to your yard.', 'bad');
      return;
    }
    const visit = this.visits++;
    const rng = createRng(this.seed * 31 + visit);
    const party = TRADERS[(this.seed + visit) % TRADERS.length];
    const exit = { x: VALLEY_START + 0.5, z: row + 0.5 };
    const c: Caravan = {
      ...exit, prevX: exit.x, prevZ: exit.z, path: [], repaths: 0, nextRepathTick: 0, closest: Infinity, stalled: 0,
      phase: 'coming',
      name: party.name,
      offers: party.offers.map(({ give, get }) => {
        // Some years are better than others.
        const luck = 0.85 + rng() * 0.4;
        const goods: Cost = {};
        for (const r of RESOURCES) if (get[r]) goods[r] = Math.round(get[r] * luck);
        return { give: { ...give }, get: goods, left: this.progress.knows('carts') ? 5 : TRADE.deals };
      }),
      exit,
      leaveAt: 0,
      tries: 0,
    };
    if (this.walkToYard(c, yard)) this.caravan = c;
  }

  private walkToYard(c: Caravan, yard: Building): boolean {
    const { size } = this.map;
    const spot = this.pickSpot(c, yard, false, c);
    if (spot < 0) return false;
    const path = findPath(this.map, c, { x: (spot % size) + 0.5, z: Math.floor(spot / size) + 0.5 });
    if (path) this.follow(c, path);
    return !!path;
  }

  scareCaravan(): void {
    if (!this.caravan) return;
    this.notify('Bandits robbed the caravan. The traders are fleeing!', 'bad', this.caravan ?? undefined);
    this.sendAway(this.caravan);
  }

  private sendAway(c: Caravan): void {
    c.phase = 'leaving';
    c.tries = 0;
    c.repaths = 0;
    this.follow(c, findPath(this.map, c, c.exit));
  }

  private trade(index: number): void {
    const c = this.caravan;
    const offer = c?.offers[index];
    if (c?.phase !== 'trading' || !offer || offer.left <= 0 || !this.pay(offer.give)) return;
    this.progress.barter(offer.give);
    this.receive(this.city.sealed(offer.get));
    offer.left--;
    this.trades++;
  }

  private runYear(): void {
    if (this.tick % (MEAL_EVERY * TICKS_PER_SECOND) === 0) {
      const meal = Math.ceil((this.units.length + this.people.state.children.length / 2) * (this.has('granary') ? 0.75 : 1) * (this.has('greatGranary') ? 0.85 : 1) * this.court.helpings);
      const hungry = larder(this.stock) < meal;
      if (hungry && !this.hungry) this.mind.hunger++;
      if (hungry && !this.hungry) this.notify('Food has run out. Hungry villagers work at half pace.', 'bad');
      this.hungry = hungry;
      this.eat(meal, true);
    }
    const now = this.tick % (YEAR * TICKS_PER_SECOND);
    if (now === FLOOD.warning * TICKS_PER_SECOND) {
      this.notify('Storms in the hills. The river will flood soon.', 'info');
    } else if (now === FLOOD.peak * TICKS_PER_SECOND) {
      this.floodLand();
    }
  }

  private floodLand(): void {
    if (droughtAt(this.seconds, this.seed)) {
      for (const b of this.buildings.values()) b.fertile = false;
      this.notify('The river stays low this year. The fields get no fresh soil.', 'bad');
      return;
    }
    let hurt = 0;
    let where: Building | undefined;
    const lost: string[] = [];
    let farms = 0;
    let soaked = 0;
    for (const b of [...this.buildings.values()]) {
      const wet = this.inFloodZone(b);
      if (isField(b.kind)) {
        b.fertile = wet && b.progress >= 1;
        if (!b.fertile) continue;
        farms++;
        // The water takes half of what stands there.
        if (b.crop!.stage === 'ripe') b.crop!.food = Math.ceil(b.crop!.food / 2);
        else if (b.crop!.stage === 'grow') b.crop!.progress /= 2;
        else continue;
        soaked++;
      } else if (wet && !BUILDINGS[b.kind].floodproof && b.progress >= 1) {
        b.hp -= this.floodDamage;
        if (b.hp <= 0 && this.isLastCenter(b)) b.hp = 5;
        if (b.hp > 0) {
          hurt++;
          where ??= b;
        } else {
          lost.push(BUILDINGS[b.kind].name.toLowerCase());
          this.removeBuilding(b);
        }
      }
    }
    if (hurt || farms || lost.length) this.mind.floods++;
    this.mind.flooded += hurt + lost.length;
    if (soaked) this.notify(`The flood took half the crop of ${soaked} field${soaked > 1 ? 's' : ''}.`, 'bad');
    if (lost.length) this.notify(`Never repaired, washed away by the flood: ${lost.join(', ')}.`, 'bad');
    if (hurt) this.notify(`The flood damaged ${hurt} building${hurt > 1 ? 's' : ''}. Send villagers to repair.`, 'bad', where);
    if (farms) this.notify(`Fresh soil covers ${farms} farm${farms > 1 ? 's' : ''}: richer harvests this year.`, 'good');
    if (!hurt && !farms && !lost.length) this.notify('The river flooded, and your village stayed dry.', 'info');
  }

  // ---- Villagers -----------------------------------------------------------

  setTask(u: Unit, task: Task): void {
    u.task = task;
    if (task.type !== 'move' && task.type !== 'idle') delete u.sent;
    u.ploughing = false;
    u.dropId = null;
    u.tries = 0;
    u.work = 0;
    this.follow(u, null);
  }

  rest(u: Unit): void {
    this.setTask(u, { type: 'idle' });
    u.spot = tileAt(this.map, u.x, u.z);
  }

  private isBuilding(u: Unit): boolean {
    return u.task.type === 'build' && this.buildings.has(u.task.id);
  }

  private assign(u: Unit, target: WorkTarget, id: number): void {
    if (target === 'animal') {
      const a = this.wildlife.animals.get(id);
      if (a) this.setTask(u, { type: 'hunt', id, kind: a.kind });
      return;
    }
    if (u.kind !== 'villager') {
      const n = target === 'node' ? this.nodes.get(id) : undefined;
      const place = n ? { x: n.x, z: n.z, w: 1, d: 1 } : this.buildings.get(id);
      if (!place) return;
      this.setTask(u, { type: 'move' });
      if (this.goTo(u, place, false)) u.post = this.center(u.spot);
      return;
    }
    if (target === 'node') {
      const n = this.nodes.get(id);
      if (n) this.setTask(u, { type: 'gather', id, kind: n.kind, x: n.x, z: n.z });
      return;
    }
    const b = this.buildings.get(id);
    if (!b) return;
    if (b.fire) this.hazards.send(u, b);
    else if (b.progress < 1 || b.hp < 100) this.setTask(u, { type: 'build', id });
    else if (isField(b.kind)) this.setTask(u, { type: 'farm', id });
    else if (isWorkshop(b.kind)) this.setTask(u, { type: 'craft', id });
    else if (u.carry && BUILDINGS[b.kind].stores?.includes(u.carry.resource)) this.setTask(u, { type: 'deliver' });
    else {
      this.setTask(u, { type: 'move' });
      this.goTo(u, b, false);
    }
  }

  /** Decide what a villager does once it has finished walking. */
  private think(u: Unit): void {
    u.working = false;
    const busy = u.path.length > 0 && !u.ploughing;
    u.ploughing = false;
    if (busy) return;
    if (u.dropId !== null) {
      this.unload(u);
      return;
    }
    const { task } = u;
    switch (task.type) {
      case 'idle':
        if (u.patrol) this.patrolOn(u);
        else if (u.kind === 'villager') this.stroll(u);
        return;
      case 'move':
        this.rest(u);
        return;
      case 'deliver':
        if (u.carry) this.goHome(u);
        else this.rest(u);
        return;
      case 'gather':
        this.gather(u, task);
        return;
      case 'attack':
      case 'hunt':
        return; // Handled by the raids and wildlife modules.
      case 'douse':
        this.hazards.douse(u, task);
        return;
      case 'drill':
        this.army.drill(u, task);
        return;
      case 'serve':
        this.court.serve(u, task);
        return;
      case 'feast':
        this.court.celebrate(u);
        return;
      default: {
        const b = this.buildings.get(task.id);
        if (task.type === 'build') this.construct(u, b);
        else if (task.type === 'farm') this.farm(u, b);
        else this.craft(u, b);
      }
    }
  }

  /** Those with nothing to do walk over to a well or into the shade of a tree now and then. They stay idle, and can be called to work at any time. */
  private stroll(u: Unit): void {
    const every = 24 * TICKS_PER_SECOND;
    if (u.sent || (this.tick + u.id * 97) % every || this.raids.state.raiders.length || this.hungry) return;
    const luck = createRng(this.seed * 31 + u.id * 101 + Math.floor(this.tick / every) * 7);
    if (luck() < 0.35) return;
    const near = (p: Point) => Math.hypot(p.x - u.x, p.z - u.z);
    const hour = hourOf(this.seconds);
    // At noon they look around at the market, and in the evening they sit together by the fire.
    const market = hour > 0.42 && hour < 0.62 && luck() < 0.6 ? [...this.buildings.values()].find((b) => b.kind === 'market' && b.progress >= 1) : undefined;
    const fire = hour > EVENING[0] && hour < EVENING[1] ? this.hearth : undefined;
    const front = market ? { x: market.x + luck() * market.w, z: market.z + market.d + 0.6 + luck() * 1.6 } : fire && { x: fire.x + Math.sin(u.id * 1.7) * 1.9, z: fire.z + Math.cos(u.id * 1.7) * 1.7 };
    if (front && near(front) < 40) {
      const [seat] = this.freeTilesNear(front, 1, this.map.region[tileAt(this.map, u.x, u.z)]);
      const way = seat && Math.hypot(seat.x - front.x, seat.z - front.z) < 3 && (near(seat) < 1 ? [] : findPath(this.map, u, seat));
      if (way) {
        u.spot = tileAt(this.map, seat.x, seat.z);
        this.follow(u, way);
        return;
      }
    }
    const wells = [...this.buildings.values()].filter((b) => b.kind === 'well' && b.progress >= 1).map((b) => ({ x: b.x + b.w / 2, z: b.z + b.d / 2 })).filter((p) => near(p) < 16 && near(p) > 2);
    let to = wells.sort((a, b) => near(a) - near(b))[0];
    if (!to || luck() < 0.4) {
      const center = [...this.buildings.values()].find((b) => b.kind === 'center');
      if (!center || near(center) > 22) return;
      // They keep close to home.
      to = [...this.nodes.values()].filter((n) => n.kind === 'tree' && near(n) < 12 && Math.hypot(n.x - center.x, n.z - center.z) < 18).sort((a, b) => near(a) - near(b))[Math.floor(luck() * 3)] ?? to;
    }
    if (!to) return;
    const [spot] = this.freeTilesNear(to, 1, this.map.region[tileAt(this.map, u.x, u.z)]);
    const path = spot && Math.hypot(spot.x - to.x, spot.z - to.z) < 3.5 && findPath(this.map, u, spot);
    if (!path) return;
    u.spot = tileAt(this.map, spot.x, spot.z);
    this.follow(u, path);
  }

  /** Where the evening fire burns: before the main building. */
  get hearth(): Point | undefined {
    for (const b of this.buildings.values()) if (b.kind === 'center' && b.progress >= 1) return this.openGround({ x: b.x + b.w / 2, z: b.z + b.d + 3.5 });
    return undefined;
  }

  /** The nearest place with room for a fire and for people around it. */
  openGround(p: Point): Point {
    const free = (x: number, z: number) => {
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (!isWalkable(this.map, x + dx, z + dz)) return false;
      return ![...this.buildings.values()].some((b) => x > b.x - 1 && x < b.x + b.w + 1 && z > b.z - 1 && z < b.z + b.d + 1 && !isStreet(b.kind));
    };
    for (let r = 0; r <= 10; r++) {
      const steps = Math.max(1, r * 6);
      for (let i = 0; i < steps; i++) {
        const [x, z] = [p.x + Math.sin((i / steps) * Math.PI * 2) * r, p.z + Math.cos((i / steps) * Math.PI * 2) * r];
        if (free(x, z)) return { x, z };
      }
    }
    return p;
  }

  /** On to the other end of the round. */
  private patrolOn(u: Unit): void {
    const p = u.patrol!;
    if ((this.tick + u.id) % TICKS_PER_SECOND) return;
    const to = p[p.next];
    p.next = p.next === 'a' ? 'b' : 'a';
    const [spot] = this.freeTilesNear(to, 1, this.map.region[tileAt(this.map, u.x, u.z)]);
    const path = spot && findPath(this.map, u, spot);
    if (!path) return;
    this.setTask(u, { type: 'move' });
    u.spot = tileAt(this.map, spot.x, spot.z);
    this.follow(u, path);
  }

  /** How fast work goes, for everyone or for one of them. */
  pace(u?: Unit): number {
    return (u ? this.people.pace(u) : 1) * (this.hungry ? HUNGRY_PACE : 1) * (this.copperTools ? COPPER_TOOLS.bonus : 1) * (this.blessed ? TEMPLE_BONUS : 1) * this.city.pace * this.court.pace;
  }

  /** True when the villager can work now. Otherwise sends it on its way, giving up after a few tries. */
  atWork(u: Unit, target: Rect, inside: boolean): boolean {
    if (distanceTo(target, u.x, u.z) <= (inside ? 0.2 : REACH)) {
      u.tries = 0;
      u.working = true;
      u.focus = { x: target.x + target.w / 2, z: target.z + target.d / 2 };
      return true;
    }
    if (++u.tries > MAX_TRIES || !this.goTo(u, target, inside)) this.rest(u);
    return false;
  }

  load(u: Unit, resource: Resource): void {
    if (u.carry?.resource !== resource) u.carry = { resource, amount: 0 };
    u.carry.amount++;
  }

  private gather(u: Unit, task: Extract<Task, { type: 'gather' }>): void {
    const region = this.map.region[tileAt(this.map, u.x, u.z)];
    let node = this.nodes.get(task.id);
    if (!node || !this.touches(node, region)) {
      node = this.nearestNode(task.kind, task, region);
      if (!node) {
        this.setTask(u, { type: u.carry ? 'deliver' : 'idle' });
        return;
      }
      u.task = { type: 'gather', id: node.id, kind: node.kind, x: node.x, z: node.z };
    }
    const { resource, rate } = NODES[node.kind];
    if (u.carry?.resource === resource && u.carry.amount >= this.armful) {
      this.goHome(u);
      return;
    }
    if (!this.atWork(u, { x: node.x, z: node.z, w: 1, d: 1 }, false)) return;
    if (node.fell > 0) {
      node.fell = Math.max(0, node.fell - this.pace(u) / TICKS_PER_SECOND);
      if (node.fell === 0) this.changedNodes.add(node.id);
      return;
    }
    u.work += (rate * this.pace(u)) / TICKS_PER_SECOND;
    if (u.work < 1) return;
    u.work -= 1;
    this.load(u, resource);
    this.changedNodes.add(node.id);
    if (--node.amount <= 0) this.removeNode(node);
  }

  private farm(u: Unit, b: Building | undefined): void {
    if (!b || !this.claimSlot(u, b)) {
      const next = [...this.buildings.values()].find(
        (o) => isField(o.kind) && o.progress >= 1 && this.workersAt(o.id) < slotsOf(o.kind) && distanceTo(o, u.x, u.z) < 14,
      );
      this.setTask(u, next ? { type: 'farm', id: next.id } : { type: u.carry ? 'deliver' : 'idle' });
      return;
    }
    const crop = b.crop!;
    const { sow } = CROPS[b.kind]!;
    // Take home what is in the basket once it is full or the field is bare.
    if (u.carry && (u.carry.amount >= this.armful || crop.stage !== 'ripe')) {
      this.goHome(u);
      return;
    }
    if (!this.atWork(u, b, true)) return;
    if (this.underWater(b)) {
      u.working = false;
      return;
    }
    if (crop.stage === 'sow') {
      crop.progress += this.pace(u) / (sow * TICKS_PER_SECOND);
      if (crop.progress >= 1) {
        b.crop = { stage: 'grow', progress: 0, food: 0 };
        this.follow(u, null);
      } else if (b.kind === 'farm') this.plough(u, b, crop.progress);
      return;
    }
    if (u.path.length) this.follow(u, null);
    if (crop.stage === 'grow') return; // Weeding and watering; the sun does the rest.
    // The reapers follow the standing crop, row by row, from the front of the field to the back.
    const row = Math.min(b.d - 1, Math.floor((Math.max(0, crop.food - 1) / CROPS[b.kind]!.food) * b.d));
    if (Math.floor(u.z) !== b.z + row) {
      u.working = false;
      this.follow(u, [{ x: b.x + 0.5 + (u.id % 3) * ((b.w - 1) / 2), z: b.z + row + 0.5 }]);
      return;
    }
    u.work += (HARVEST_RATE * this.pace(u)) / TICKS_PER_SECOND;
    if (u.work < 1) return;
    u.work -= 1;
    this.load(u, CROPS[b.kind]!.gives ?? 'food');
    if (--crop.food <= 0) b.crop = newCrop(b.kind);
  }

  /** The first farmer drives the oxen up one furrow and down the next, while the others sow by hand. */
  private plough(u: Unit, b: Building, done: number): void {
    for (const o of this.units) {
      if (o === u) break;
      if (o.task.type === 'farm' && o.task.id === b.id) return;
    }
    u.ploughing = true;
    if (u.path.length) return;
    const row = Math.min(b.d - 1, Math.floor(done * b.d));
    const end = { x: b.x + (row % 2 ? 1 : b.w - 1), z: b.z + row + 0.5 };
    if (Math.abs(u.x - end.x) + Math.abs(u.z - end.z) > 0.3) this.follow(u, [end]);
  }

  private underWater(b: Building): boolean {
    return this.flood > 0.3 && this.inFloodZone(b);
  }

  private craft(u: Unit, b: Building | undefined): void {
    if (b?.kind === 'market') {
      this.keepShop(u, b);
      return;
    }
    if (b?.kind === 'dock') {
      // The boats do the rest: see Fleet.
      if (this.claimSlot(u, b)) this.atWork(u, b, false);
      else this.rest(u);
      return;
    }
    if (b?.kind === 'healer') {
      if (!this.claimSlot(u, b)) this.rest(u);
      // With nobody ill, they grind herbs in front of the house.
      else if (!this.people.heal(u)) this.atWork(u, b, false);
      return;
    }
    const recipe = b && RECIPES[b.kind];
    if (!b || !recipe || !this.claimSlot(u, b)) {
      this.rest(u);
      return;
    }
    if (!this.atWork(u, b, false)) return;
    let speed = this.progress.skill(b.kind) * practised(this.mind, b.kind) * this.court.craft(b);
    if (b.herd !== undefined) {
      if (!b.herd) {
        // The last animal was taken. A neighbour lends a cow, in time.
        speed = 0;
      } else speed = b.herd / HERD.usual;
      if (b.herd < HERD.most) b.calf = (b.calf ?? 0) + 1 / (HERD.calf * TICKS_PER_SECOND);
      if (b.calf! >= 1) {
        b.herd++;
        b.calf = 0;
      }
    }
    if (u.work < 1) u.work += (speed * this.pace(u)) / (recipe.time * TICKS_PER_SECOND);
    if (u.work < 1) return;
    if (!this.use(recipe.uses) && !(recipe.or && this.use(recipe.or))) {
      u.working = false;
      return;
    }
    u.work -= 1;
    this.receive(recipe.makes);
    const before = practised(this.mind, b.kind);
    this.mind.practice[b.kind] = (this.mind.practice[b.kind] ?? 0) + 1;
    if (practised(this.mind, b.kind) > before) this.notify(`Practice makes perfect: your people are now quicker at the ${BUILDINGS[b.kind].name.toLowerCase()}.`, 'good', b);
  }

  /** A seller sells a few at a time, and waits when there is nothing to spare. */
  private keepShop(u: Unit, b: Building): void {
    if (!this.claimSlot(u, b)) {
      this.rest(u);
      return;
    }
    if (!this.atWork(u, b, false)) return;
    const { rule } = b;
    if (!rule || this.stock[rule.give] < rule.keep + MARKET.batch) {
      u.working = false;
      return;
    }
    u.work += this.pace(u) / (MARKET.every * TICKS_PER_SECOND);
    if (u.work < 1) return;
    u.work -= 1;
    // Cheap goods do not add up to one piece of gold. Then the seller waits for more.
    if (!this.sell(rule.give, rule.get, MARKET.batch) && this.stock[rule.give] >= rule.keep + MARKET.batch * 4) this.sell(rule.give, rule.get, MARKET.batch * 4);
  }

  /** Workplaces hold a few people; the earliest-born villagers keep their place. */
  private claimSlot(u: Unit, b: Building): boolean {
    if (b.progress < 1) return false;
    let ahead = 0;
    for (const o of this.units) {
      if (o === u) break;
      if ((o.task.type === 'farm' || o.task.type === 'craft') && o.task.id === b.id) ahead++;
    }
    return ahead < slotsOf(b.kind);
  }

  private construct(u: Unit, b: Building | undefined): void {
    if (!b) {
      this.nextSite(u);
      return;
    }
    if (b.progress >= 1 && b.hp >= 100) {
      if (isField(b.kind)) this.setTask(u, { type: 'farm', id: b.id });
      else if (isWorkshop(b.kind)) this.setTask(u, { type: 'craft', id: b.id });
      else this.nextSite(u);
      return;
    }
    if (!this.atWork(u, b, false)) return;
    if (!b.solid && !isField(b.kind) && !isLow(b.kind) && this.raids.state.raiders.some((r) => distanceTo(b, r.x, r.z) === 0)) return;
    if (!b.solid && !isOpen(b)) {
      const inTheWay = this.units.filter((o) => distanceTo(b, o.x, o.z) === 0);
      for (const o of inTheWay) if (!o.path.length) this.goTo(o, b, false);
      if (inTheWay.length) return;
    }
    if (!b.solid) this.solidify(b);
    if (b.fire) {
      this.hazards.send(u, b);
      return;
    }
    const effort = (this.pace(u) * this.court.builders) / TICKS_PER_SECOND;
    if (b.progress >= 1) {
      b.hp = Math.min(100, b.hp + (100 / REPAIR_TIME) * effort);
      return;
    }
    if (!this.great.goesOn(b)) {
      this.rest(u);
      return;
    }
    b.progress = Math.min(this.great.limit(b), b.progress + effort / BUILDINGS[b.kind].work);
    // Walls come by the dozen; announcing each piece would bury everything else.
    if (b.progress >= 1 && (b.kind === 'bridge' || isLow(b.kind))) this.solidify(b);
    if (b.progress >= 1 && !isLine(b.kind)) this.notify(`${BUILDINGS[b.kind].name} finished.`, 'good', b);
    if (b.progress >= 1) this.great.celebrate(b);
  }

  private nextSite(u: Unit): void {
    let best: Building | undefined;
    let bestDist = 16;
    for (const b of this.buildings.values()) {
      const d = distanceTo(b, u.x, u.z);
      if (b.progress < 1 && !b.waits && d < bestDist) {
        best = b;
        bestDist = d;
      }
    }
    if (best) this.setTask(u, { type: 'build', id: best.id });
    else this.rest(u);
  }

  goHome(u: Unit): void {
    const { carry } = u;
    const stores = [...this.buildings.values()]
      .filter((b) => b.progress >= 1 && carry && BUILDINGS[b.kind].stores?.includes(carry.resource))
      .sort((a, b) => distanceTo(a, u.x, u.z) - distanceTo(b, u.x, u.z) || a.id - b.id);
    for (const b of stores) {
      if (!this.goTo(u, b, false)) continue;
      u.dropId = b.id;
      return;
    }
    this.rest(u);
  }

  private unload(u: Unit): void {
    const b = this.buildings.get(u.dropId!);
    u.dropId = null;
    if (!u.carry) return;
    if (b && distanceTo(b, u.x, u.z) <= REACH) {
      this.stock[u.carry.resource] += u.carry.amount;
      u.carry = null;
      u.tries = 0;
    } else if (++u.tries > MAX_TRIES) {
      this.rest(u);
    } else {
      this.goHome(u);
    }
  }

  private nearestNode(kind: NodeKind, near: Point, region: number): ResourceNode | undefined {
    return this.findNode(kind, near, 15, (n) => this.touches(n, region));
  }

  private touches(n: ResourceNode, region: number): boolean {
    const { size } = this.map;
    for (let z = Math.max(0, n.z - 1); z <= Math.min(size - 1, n.z + 1); z++) {
      for (let x = Math.max(0, n.x - 1); x <= Math.min(size - 1, n.x + 1); x++) {
        if (this.map.region[z * size + x] === region) return true;
      }
    }
    return false;
  }

  private goTo(u: Unit, target: Rect, inside: boolean): boolean {
    const spot = this.pickSpot(u, target, inside, u);
    if (spot < 0) return false;
    const { size } = this.map;
    const path = findPath(this.map, u, { x: (spot % size) + 0.5, z: Math.floor(spot / size) + 0.5 });
    if (!path) return false;
    u.spot = spot;
    u.repaths = 0;
    this.follow(u, path);
    return true;
  }

  /** The closest standing tile in or around a target, preferring ones nobody else has taken. */
  pickSpot(from: Point, r: Rect, inside: boolean, u?: Walker, map = this.map): number {
    const { size, region } = map;
    const home = u ? region[tileAt(this.map, u.x, u.z)] : 0;
    const taken = new Map<number, number>();
    for (const o of this.units) if (o !== u) taken.set(o.spot, (taken.get(o.spot) ?? 0) + 1);
    for (const o of this.raids.state.raiders) if (o !== u) taken.set(o.spot, (taken.get(o.spot) ?? 0) + 1);
    const edge = inside ? 0 : 1;
    let best = -1;
    let bestScore = Infinity;
    for (let z = Math.max(0, r.z - edge); z < Math.min(size, r.z + r.d + edge); z++) {
      for (let x = Math.max(0, r.x - edge); x < Math.min(size, r.x + r.w + edge); x++) {
        const i = z * size + x;
        if (!region[i] || (home && region[i] !== home)) continue;
        if (!inside && x >= r.x && x < r.x + r.w && z >= r.z && z < r.z + r.d) continue;
        const dx = x + 0.5 - from.x;
        const dz = z + 0.5 - from.z;
        const score = Math.sqrt(dx * dx + dz * dz) + (taken.get(i) ?? 0) * 3;
        if (score < bestScore) {
          best = i;
          bestScore = score;
        }
      }
    }
    return best;
  }
}

/** Distance from a point to the edge of a rectangle, 0 inside it. */
export function distanceTo(r: Rect, x: number, z: number): number {
  const dx = Math.max(r.x - x, 0, x - (r.x + r.w));
  const dz = Math.max(r.z - z, 0, z - (r.z + r.d));
  return Math.sqrt(dx * dx + dz * dz);
}

/** Whether some part of `b` lies within so many tiles of the edge of `a`. */
const near = (a: Rect, b: Rect, reach: number) => b.x < a.x + a.w + reach && b.x + b.w > a.x - reach && b.z < a.z + a.d + reach && b.z + b.d > a.z - reach;

/** Farms and gardens: open ground that grows food. */
export const isField = (kind: BuildingKind) => kind in CROPS;

/** Places where villagers stay and make or sell things. */
export const isWorkshop = (kind: BuildingKind) => kind in RECIPES || kind === 'market' || kind === 'dock' || kind === 'healer';

/** How many people can work somewhere at once. */
export const slotsOf = (kind: BuildingKind) => CROPS[kind]?.slots ?? RECIPES[kind]?.slots ?? (kind === 'dock' ? BOATS.fishing.most : kind === 'healer' ? 2 : WORKPLACE_SLOTS);

/** The part of a building that stands in the way. In a camp only the tents at the back do; all the rest is open ground. */
export const coreOf = (b: Rect & { kind: BuildingKind }): Rect => (isYard(b.kind) ? { x: b.x, z: b.z, w: 0, d: 0 } : b.kind === 'camp' ? { x: b.x, z: b.z, w: b.w, d: CAMP_TENTS } : b);
export const CAMP_TENTS = 3;

const newCrop = (kind: BuildingKind): Building['crop'] => (isField(kind) ? { stage: 'sow', progress: 0, food: 0 } : null);
