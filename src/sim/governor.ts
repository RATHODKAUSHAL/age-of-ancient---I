/** A careful player who goes for happiness and trade, with the same orders a person has. It runs the village in auto mode, and shows in tests that every age can be reached. */
import { type Age, AGES, LAST_AGE, TECH_LIST, VICTORY } from './ages';
import { type BuildingKind, BUILDINGS, type Cost, FIGHTERS, FINE_GOODS, type GuardKind, HOUSES, type HouseLevel, isLow, isWall, larder, MARKET, type NodeKind, type RaiderKind, type Resource, TOWERS } from './defs';
import { GEAR_LIST } from './army';
import { FEASTS, OFFICE_LIST, ROOM_LIST, ROOMS } from './courtdefs';
import { EVENTS } from './events';
import { PATCH, PATCHES } from './fog';
import { isWalkable, PLAIN_REACH, Terrain } from './map';
import type { Lesson } from './mind';
import type { Point } from './pathfinding';
import { type Job, jobAt } from './people';
import { type Building, isField, type Rect, type Unit, type World } from './world';

const GATHER: Partial<Record<Resource, NodeKind>> = { wood: 'tree', stone: 'stone', clay: 'clay', copper: 'copper' };
const MAKERS: Partial<Record<Resource, BuildingKind[]>> = {
  food: ['farm', 'garden'], milk: ['cattleShed'], dried: ['dryingYard'], ghee: ['dairy'], bricks: ['brickyard'], pottery: ['kiln'], cotton: ['cottonField'], cloth: ['weaver'], beads: ['beadMaker'], bangles: ['shellCutter'],
};
const SKILL_FOR: Partial<Record<Resource, Job>> = { wood: 'wood', ...Object.fromEntries(Object.entries(MAKERS).map(([r, [kind]]) => [r, jobAt(kind)!])) };
const ROOM: Partial<Record<BuildingKind, number>> = { farm: 3, garden: 1, cottonField: 2, dryingYard: 3, dairy: 2 };

const ARMY: GuardKind[] = ['swordsman', 'spearman', 'archer'];
/** Who fights best against each kind of raider. */
const AGAINST: Record<RaiderKind, GuardKind[]> = { bandit: ['swordsman', 'archer'], bowman: ['horseman', 'slinger'], brute: ['spearman'] };
/** Tiles from one gate in the city wall to the next. */
const GATE_EVERY = 12;
/** How far from the village the scout goes. */
const SCOUTING = 185;
/** Seconds before it tries again where it found no room, or where building does not get on. */
const PATIENCE = 45;

/** Steps to all tiles around, the nearest first. */
const AROUND = (() => {
  const steps: [number, number, number][] = [];
  for (let z = -41; z <= 41; z++) for (let x = -41; x <= 41; x++) steps.push([x, z, Math.hypot(x, z)]);
  return steps.sort((a, b) => a[2] - b[2]);
})();

export class Governor {
  /** What the village is working towards, in a few words. */
  doing = 'Looking around';
  /** People the player is directing. They are left alone. */
  busy: ReadonlySet<number> = new Set();
  /** Kinds of building without room, and until when. */
  /** Until when nothing else is begun, so that there is wood for the first canal. */
  private saveUntil: number | null = null;
  private full = new Map<BuildingKind, number>();
  /** Sites under work: how far they were, and when that last changed. */
  private sites = new Map<number, { done: number; since: number }>();
  /** Who looks around in the unknown land, and where that led to nothing. */
  private scout: number | null = null;
  private vain = new Set<number>();
  /** Tiles of wall that turned out to be impossible, and until when. */
  private noWall = new Map<number, number>();
  private nextCart = 0;
  /** When each age began, and when the game was won, in seconds. */
  readonly log: Record<string, number> = {};

  constructor(private world: World) {}

  /** Call once a second. */
  turn(): void {
    const { world } = this;
    const { progress } = world;
    if (progress.ripe) world.issue({ type: 'advance' });
    this.log[progress.state.age] ??= Math.round(world.seconds);
    if (progress.state.won !== null) this.log.won ??= Math.round(world.seconds);
    const all = [...world.buildings.values()];
    const center = all.find((b) => b.kind === 'center');
    if (!center) return;
    const guards = world.units.filter((u) => u.kind !== 'villager').length;
    // While soldiers are missing, the free homes are for them. Even a village that was never attacked keeps two.
    const drafting = world.raidsOn && guards < (this.knows('soldiers') ? this.army : Math.min(2, this.army)) && world.units.length > 16 && (world.has('guardhouse') || world.has('camp'));
    if (!center.queue && !drafting && world.units.length < world.housing && larder(world.stock) > 60) world.issue({ type: 'train', id: center.id });
    this.defend(all);
    this.rule(all);
    this.construct(all, center);
    this.trade();
    this.visit();
    this.explore();
    if (Math.floor(world.seconds) % 8 === 0) this.assign(all);
  }

  private get people(): Unit[] {
    return this.world.units.filter((u) => u.kind === 'villager' && !this.busy.has(u.id) && u.id !== this.scout && !this.world.court.officeOf(u.id) && u.task.type !== 'douse' && u.task.type !== 'feast');
  }

  private knows(lesson: Lesson): boolean {
    return this.world.mind.lessons.includes(lesson);
  }

  /** How many soldiers the village keeps. Every attack teaches it to keep more. */
  private get army(): number {
    const { units, mind } = this.world;
    const calm = Math.min(9, Math.floor(units.length / 5));
    if (!this.knows('soldiers')) return calm;
    return Math.min(this.knows('neighbours') ? 24 : 16, Math.floor(units.length * (this.knows('neighbours') ? 0.28 : 0.22)), calm + 2 + mind.raids);
  }

  /** The kind of soldier that is missing most, judged by who attacked so far. */
  private recruit(guards: Unit[]): GuardKind {
    const foes = Object.entries(this.world.mind.foes) as [RaiderKind, number][];
    if (!foes.length) return ARMY[guards.length % ARMY.length];
    const all = foes.reduce((sum, [, n]) => sum + n, 0);
    const want = new Map<GuardKind, number>();
    for (const [foe, n] of foes) for (const kind of AGAINST[foe]) want.set(kind, (want.get(kind) ?? 0) + n / all / AGAINST[foe].length);
    const lack = (kind: GuardKind) => want.get(kind)! * (guards.length + 1) - guards.filter((u) => u.kind === kind).length;
    return [...want.keys()].sort((a, b) => lack(b) - lack(a))[0];
  }

  /** A few soldiers from the time raids begin, all sent against the raiders. */
  private defend(all: Building[]): void {
    const { world } = this;
    if (!world.raidsOn) return;
    const guards = world.units.filter((u) => u.kind !== 'villager');
    if (guards.length > 1 && this.world.seconds % 20 < 1) this.standGuard(guards);
    const { raiders } = world.raids.state;
    if (raiders.length) {
      const ready = guards.filter((u) => u.task.type !== 'attack' && !this.busy.has(u.id) && !u.hold && !u.patrol && u.station === undefined);
      if (ready.length) world.issue({ type: 'attack', unitIds: ready.map((u) => u.id), id: this.closest(raiders).id });
    }
    else {
      const loose = guards.filter((u) => u.station === undefined && !this.busy.has(u.id) && !u.hold && !u.patrol && u.id !== this.scout);
      if (loose.length && world.has('camp')) world.issue({ type: 'camp', unitIds: loose.map((u) => u.id) });
    }
    const house = all.find((b) => b.kind === 'camp' && b.progress >= 1) ?? all.find((b) => b.kind === 'guardhouse' && b.progress >= 1);
    const kind = this.recruit(guards);
    if (house && !house.queue && guards.length < this.army && world.units.length < world.housing && larder(world.stock) > (this.knows('soldiers') ? 40 : 80) && this.spare(FIGHTERS[kind].cost!, this.knows('soldiers') ? {} : this.saving)) world.issue({ type: 'draft', id: house.id, kind });
  }

  /** The raider closest to the main building. */
  private closest<T extends Point>(list: T[]): T {
    const { spawn } = this.world.map;
    const away = (p: Point) => (p.x - spawn.x) ** 2 + (p.z - spawn.z) ** 2;
    return list.reduce((a, b) => (away(b) < away(a) ? b : a));
  }

  /** Soldiers with nothing to do gather on the side where most attacks came from. */
  private standGuard(guards: Unit[]): void {
    const { world } = this;
    const { ring, sides } = world.mind;
    if (!ring || world.raids.state.raiders.length) return;
    const side = (['north', 'south', 'west', 'east'] as const).filter((s) => sides[s]).sort((a, b) => sides[b] - sides[a])[0];
    if (!side) return;
    const post = { x: side === 'west' ? ring.x + 4 : side === 'east' ? ring.x + ring.w - 4 : ring.x + ring.w / 2, z: side === 'north' ? ring.z + 4 : side === 'south' ? ring.z + ring.d - 4 : ring.z + ring.d / 2 };
    const idle = guards.filter((u) => u.task.type === 'idle' && u.station === undefined && !this.busy.has(u.id) && !u.hold && !u.patrol && u.id !== this.scout && Math.hypot(u.post.x - post.x, u.post.z - post.z) > 9);
    if (idle.length > guards.length / 2) world.issue({ type: 'move', unitIds: idle.map((u) => u.id), ...post });
  }

  /** What a careful king decides: he answers those who come to him, fills his offices, and holds a feast when the stores are full. */
  private rule(all: Building[]): void {
    const { world } = this;
    const { court } = world;
    const { state } = court;
    const now = Math.floor(world.seconds);
    if (state.matter && world.tick > state.matter.until - 45 * 20) {
      const { choices } = EVENTS[state.matter.kind];
      const { args } = state.matter;
      const choice = choices.findIndex((c) => !c.blocked?.(world, args) && (!c.cost || this.spare(typeof c.cost === 'function' ? c.cost(world, args) : c.cost, { ...this.saving, food: 60 })));
      world.issue({ type: 'court', act: 'choose', id: state.matter.id, choice: choice < 0 ? EVENTS[state.matter.kind].mild : choice });
    }
    if (now % 15 !== 4) return;
    const mood = world.city.state.happiness;
    const people = world.units.length;
    if (state.duty && court.heirMayGo) world.issue({ type: 'court', act: 'duty', heir: true });
    // While the city still has to grow into its next age, every bit of happiness counts.
    const { happiness } = world.progress.goal;
    const officers = OFFICE_LIST.filter((o) => state.offices[o] !== undefined).length;
    const tax = officers && mood > happiness + 8 ? 'light' : mood < happiness + 3 ? 'none' : state.tax;
    if (tax !== state.tax) world.issue({ type: 'court', act: 'tax', tax });
    if (!state.party && mood < 92 && people > 24) {
      const feast = (['water', 'harvest'] as const).find((f) => !court.notNow(f) && this.spare(court.price(FEASTS[f].cost), { ...this.saving, food: 150, cloth: 20 }));
      if (feast) world.issue({ type: 'court', act: 'feast', feast });
    }
    if (court.palace && !state.works) {
      const room = ROOM_LIST.find((r) => !state.rooms.includes(r) && this.spare(ROOMS[r].cost, { bricks: 60, wood: 60 }));
      if (room) world.issue({ type: 'court', act: 'room', room });
    }
    // One officer for every eight people, and only with gold for the wages.
    if (people >= 26 && officers < people / 8 - 2 && world.stock.gold > 20 + (this.saving.gold ?? 0)) {
      const office = OFFICE_LIST.find((o) => state.offices[o] === undefined && !court.closed(o) && world.units.some((u) => court.suits(o, u)));
      const who = office && world.units.filter((u) => court.suits(office, u) && !this.busy.has(u.id) && u.id !== this.scout && !u.after).sort((a, b) => court.fitness(office, b) - court.fitness(office, a))[0];
      if (who) world.issue({ type: 'court', act: 'office', office, unitId: who.id });
    }
    const gear = GEAR_LIST.find(([name, g]) => !world.army.state.gear.includes(name) && this.spare(g.cost, { ...this.saving, copper: 20 }));
    if (gear && all.some((b) => b.kind === 'armoury' && b.progress >= 1)) world.issue({ type: 'equip', gear: gear[0] });
  }

  private get saving(): Cost {
    return this.world.progress.goal.cost ?? {};
  }

  private spare(cost: Cost, keep = this.saving): boolean {
    return Object.entries(cost).every(([r, n]) => this.world.stock[r as Resource] >= n + (keep[r as Resource] ?? 0));
  }

  private place(kind: BuildingKind, near: { x: number; z: number }, reach: number, lane: boolean): { x: number; z: number } | null {
    const { world } = this;
    const { w, d } = BUILDINGS[kind];
    const buildings = [...world.buildings.values()];
    const field = kind === 'farm' || kind === 'cottonField';
    const { ring } = world.mind;
    const dry = lane && kind !== 'well' && (!field || this.knows('highFields'));
    for (const [dx, dz, dist] of AROUND) {
      if (dist >= reach) return null;
      const x = Math.round(near.x - w / 2) + dx;
      const z = Math.round(near.z - d / 2) + dz;
      if (lane && buildings.some((b) => x < b.x + b.w + 2 && x + w + 2 > b.x && z < b.z + b.d + 2 && z + d + 2 > b.z)) continue;
      if (dry && world.inFloodZone({ x, z, w, d })) continue;
      // Nothing may stand where the city wall runs.
      if (ring && lane && onRing(ring, { x, z, w, d })) continue;
      if (!world.placementProblem(kind, x, z)) return { x, z };
    }
    return null;
  }

  /** Whether work on a building still gets on. One that nobody can reach must not hold up all others. */
  private moves(b: Building): boolean {
    const now = this.world.seconds;
    const done = b.progress + b.hp;
    const site = this.sites.get(b.id);
    if (!site || site.done !== done || now - site.since > PATIENCE * 3) {
      this.sites.set(b.id, { done, since: now });
      return true;
    }
    return now - site.since < PATIENCE;
  }

  private construct(all: Building[], center: Building): void {
    const { world } = this;
    const { progress } = world;
    const open = all.filter((b) => (b.progress < 1 || b.hp < 100) && !b.waits && !b.fire && this.moves(b));
    if (open.length) {
      const builders = world.units.filter((u) => u.task.type === 'build').length;
      const free = this.people.filter((u) => u.task.type !== 'build' && !u.carry);
      this.doing = `${open[0].progress < 1 ? 'Building' : 'Repairing'}: ${BUILDINGS[open[0].kind].name}`;
      const count = Math.min(5, Math.ceil(world.units.length / 4)) - builders;
      if (count > 0) world.issue({ type: 'work', unitIds: free.slice(0, count).map((u) => u.id), target: 'building', id: open[0].id });
      if (open.length > 1) return;
    }
    const people = world.units.length;
    const count = (kind: BuildingKind) => all.filter((b) => b.kind === kind).length;
    const homes = all.filter((b) => b.kind === 'house' && b.progress >= 1);
    const start = (kind: BuildingKind, near: { x: number; z: number }, reach: number, lane: boolean) => {
      const at = this.place(kind, near, reach, lane);
      if (!at) return false;
      world.issue({ type: 'build', unitIds: this.people.slice(-3).map((u) => u.id), kind, ...at });
      return true;
    };
    for (const home of homes) {
      const middle = { x: home.x + home.w / 2, z: home.z + home.d / 2 };
      if (!world.hasWater(home) && !open.some((b) => b.kind === 'well') && this.spare(BUILDINGS.well.cost, {}) && start('well', middle, 8, false)) return;
      const street = (n: number) => all.some((b) => (b.kind === 'drain' || (n < 2 && b.kind === 'road')) && b.x >= home.x - 2 && b.x <= home.x + home.w + 1 && b.z >= home.z - 2 && b.z <= home.z + home.d + 1);
      if (people >= 18 && !street(progress.canBuild('drain') ? 2 : 1) && start(progress.canBuild('drain') ? 'drain' : 'road', middle, 3.2, false)) return;
      const next = (home.level + 1) as HouseLevel;
      if (home.level < 4 && home.upgrading === null && people > world.housing - 6 && progress.canRaise(next) && this.spare(HOUSES[next].cost)) return world.issue({ type: 'upgrade', id: home.id });
    }
    if (this.learnFromFlood(all, center, open)) return;
    if (this.fortify(all, center)) return;
    const farms = this.knows('highFields') ? all.filter((b) => b.kind === 'farm' && !world.inFloodZone(b)).length : count('farm');
    const fields = people / 9 + (this.knows('stores') ? Math.min(3, world.mind.hunger) : 0);
    const wants: [BuildingKind, boolean][] = [
      ['guardhouse', this.knows('soldiers') && world.raidsOn && !count('guardhouse')], ['camp', this.knows('soldiers') && world.raidsOn && this.army > 8 && !count('camp')],
      ['farm', count('farm') < 1], ['house', count('house') < 2], ['brickyard', !count('brickyard')], ['kiln', !count('kiln')], ['farm', count('farm') < 2], ['healer', people >= 12 && !count('healer')], ['burialGround', world.people.state.deaths > 0 && !count('burialGround')],
      ['market', !count('market')], ['house', count('house') < 4], ['cattleShed', !count('cattleShed')], ['guardhouse', world.raidsOn && people >= 14 && !count('guardhouse')], ['tradingYard', !count('tradingYard')], ['farm', farms < fields],
      ['granary', this.knows('stores') && !count('granary')], ['reservoir', this.knows('tanks') && !count('reservoir')], ['cottonField', count('cottonField') < 2], ['weaver', !count('weaver')], ['house', count('house') < 6], ['house', this.knows('soldiers') && people > world.housing - 3 && count('house') < 10], ['temple', !count('temple')], ['garden', people > 25 && count('garden') < 4],
      ['beadMaker', !count('beadMaker')], ['greatBath', !count('greatBath')],
      ['dryingYard', world.stock.fish + world.stock.meat > 60 && !count('dryingYard')], ['drillYard', count('camp') > 0 && !count('drillYard')], ['dairy', world.stock.milk > 60 && !count('dairy')], ['palace', count('greatBath') > 0 && !count('palace')], ['armoury', count('camp') > 0 && count('palace') > 0 && !count('armoury')],
    ];
    for (const [kind, wanted] of wants) {
      if (!wanted || !progress.canBuild(kind) || (this.full.get(kind) ?? 0) > world.seconds) continue;
      if (!this.spare(BUILDINGS[kind].cost, {})) {
        this.doing = `Gathering for: ${BUILDINGS[kind].name}`;
        break;
      }
      if (start(kind, { x: center.x + 2, z: center.z + 2 }, 40, true)) return;
      this.full.set(kind, world.seconds + PATIENCE);
    }
    if (progress.state.study) return;
    const tech = TECH_LIST.find(([name, t]) => !progress.knows(name) && t.age <= progress.state.age && this.spare(t.cost));
    if (tech) {
      this.doing = `Learning: ${tech[1].name}`;
      world.issue({ type: 'study', name: tech[0] });
    }
  }

  /** After a flood, canals lead water to high ground, and the fields move there one by one. */
  private learnFromFlood(all: Building[], center: Building, open: Building[]): boolean {
    const { world } = this;
    if (!this.knows('canals') || open.length) return false;
    const low = all.filter((b) => b.kind === 'farm' && b.progress >= 1 && world.inFloodZone(b));
    const high = all.filter((b) => b.kind === 'farm' && b.progress >= 1 && !world.inFloodZone(b));
    const dug = all.filter((b) => b.kind === 'canal').length;
    // The longest one takes 26 wood. Later ones wait until there is more to spare.
    const wood = dug ? 60 : 32;
    if ((this.full.get('canal') ?? 0) <= world.seconds && dug < 60 && world.stock.wood > wood) {
      this.full.set('canal', world.seconds + PATIENCE * 2);
      if (this.digCanal(center)) return true;
    }
    // Walls and houses would use up all the wood, so the village saves for its first canal, but not for ever.
    if (!dug && world.stock.wood <= wood && !world.raids.state.raiders.length && (this.full.get('canal') ?? 0) <= world.seconds) {
      this.saveUntil ??= world.seconds + PATIENCE * 2;
      if (world.seconds < this.saveUntil) {
        this.doing = 'Gathering wood for a canal';
        return true;
      }
    }
    if (!low.length || high.length < 2 || world.mind.floods < 1) return false;
    // One field for one: the old one goes only when a new one is there.
    if (high.length + low.length <= world.units.length / 9 + 1) {
      const at = this.spare(BUILDINGS.farm.cost, {}) && (this.full.get('farm') ?? 0) <= world.seconds && this.place('farm', { x: center.x + 2, z: center.z + 2 }, 40, true);
      if (!at) {
        // No room: the others will have to do.
        if (high.length > 3) world.issue({ type: 'demolish', id: low[0].id });
        return false;
      }
      this.doing = 'Moving a field away from the river';
      world.issue({ type: 'build', unitIds: this.people.slice(-3).map((u) => u.id), kind: 'farm', ...at });
      return true;
    }
    world.issue({ type: 'demolish', id: low[0].id });
    return false;
  }

  /** A straight ditch from the river to where the ground is dry. */
  private digCanal(center: Building): boolean {
    const { world } = this;
    const { map } = world;
    const { size, terrain, riverDist, canals } = map;
    if (map.land.water === 'coast') return false;
    let best: Point[] = [];
    let bestScore = Infinity;
    for (let dz = -16; dz <= 18; dz++) {
      const z = center.z + dz;
      for (const step of [-1, 1]) {
        // Out from the middle of the village until there is water, and back again as far as the ground is moist by itself.
        let x = center.x + 2;
        while (Math.abs(x - center.x) < 34 && terrain[z * size + x] < Terrain.Water) x += step;
        if (terrain[z * size + x] !== Terrain.Water) continue;
        const tiles: Point[] = [];
        for (x -= step; tiles.length < 26 && riverDist[z * size + x] < PLAIN_REACH + 5; x -= step) {
          if (canals![z * size + x] || world.placementProblem('canal', x, z) || (world.mind.ring && onRing(world.mind.ring, { x, z, w: 1, d: 1 }) && !world.raidsOn)) break;
          tiles.push({ x, z });
        }
        const end = tiles.at(-1);
        // A second ditch right beside the first helps nobody.
        if (!end || riverDist[z * size + end.x] < PLAIN_REACH - 1 || map.moist![z * size + end.x]) continue;
        const score = Math.abs(dz) + tiles.length;
        if (score < bestScore) [best, bestScore] = [tiles, score];
      }
    }
    if (!best.length) return false;
    this.doing = 'Digging a canal, as the flood has taught';
    const unitIds = this.people.slice(-4).map((u) => u.id);
    for (const t of best) world.issue({ type: 'build', unitIds, kind: 'canal', ...t });
    return true;
  }

  /** After the first attack a wall with gates and towers grows around the city, beginning where the enemy came from. */
  private fortify(all: Building[], center: Building): boolean {
    const { world } = this;
    const { mind, map } = world;
    if (!this.knows('walls') || !world.raidsOn || world.units.length < 14) return false;
    mind.ring ??= this.planRing(all, center);
    const { ring } = mind;
    const now = world.seconds;
    const there = new Map<string, Building>();
    for (const b of all) if (b.w === 1 && b.d === 1) there.set(`${b.x},${b.z}`, b);
    const danger = Object.entries(mind.sides).sort((a, b) => b[1] - a[1]).map(([s]) => s);
    const rank = (side: string) => (danger.includes(side) ? danger.indexOf(side) : 9);
    const unitIds = this.people.slice(-4).map((u) => u.id);
    const strong = world.progress.canBuild('tower');
    const jobs: { x: number; z: number; kind: BuildingKind; order: number }[] = [];
    for (const t of ringTiles(ring)) {
      const i = t.z * map.size + t.x;
      if ((this.noWall.get(i) ?? 0) > now || !this.nearSide(center, t)) continue;
      const b = there.get(`${t.x},${t.z}`);
      const gate = t.along % GATE_EVERY === GATE_EVERY / 2 && isWalkable(map, t.x + t.out.x + 0.5, t.z + t.out.z + 0.5) && isWalkable(map, t.x - t.out.x + 0.5, t.z - t.out.z + 0.5);
      const tower = this.knows('towers') && !gate && (t.corner || t.along % GATE_EVERY === GATE_EVERY / 2 + 2);
      if (b && (b.kind === 'gate' || b.kind in TOWERS || (isWall(b.kind) && !tower) || (b.progress < 1 && !isLow(b.kind)))) continue;
      const kind: BuildingKind = gate ? 'gate' : tower ? (strong && this.spare(BUILDINGS.tower.cost, { stone: 30 }) ? 'tower' : 'woodTower') : strong && world.stock.stone > 90 ? 'wall' : 'woodWall';
      jobs.push({ x: t.x, z: t.z, kind, order: (b ? 60 : 0) + rank(t.side) * 10 + (gate ? 0 : tower ? 2 : 1) });
    }
    jobs.sort((a, b) => a.order - b.order);
    let placed = 0;
    const left = { ...world.stock };
    for (const { x, z, kind } of jobs) {
      if (placed >= 6) break;
      if (world.placementProblem(kind, x, z)) {
        this.noWall.set(z * map.size + x, now + PATIENCE);
        continue;
      }
      const { cost } = BUILDINGS[kind];
      // The city goes on growing while the wall does.
      if ((left.wood -= cost.wood ?? 0) < 45 || (left.stone -= cost.stone ?? 0) < 0) break;
      world.issue({ type: 'build', unitIds, kind, x, z });
      placed++;
    }
    if (placed) this.doing = `Raising the city wall: ${jobs.length} blocks to go`;
    return placed > 0;
  }

  /** The ground a wall goes around: everything but the fields, with room to grow. */
  private planRing(all: Building[], center: Building): Rect {
    const inside = all.filter((b) => !isField(b.kind) && !isLow(b.kind) && b.kind !== 'dock' && b.kind !== 'bridge' && Math.hypot(b.x - center.x, b.z - center.z) < 30);
    const room = 5;
    let [x0, z0, x1, z1] = [Math.min(center.x - 13, ...inside.map((b) => b.x - room)), Math.min(center.z - 13, ...inside.map((b) => b.z - room)), Math.max(center.x + 16, ...inside.map((b) => b.x + b.w + room)), Math.max(center.z + 16, ...inside.map((b) => b.z + b.d + room))];
    // Each side moves outwards until it no longer runs through a field or a house.
    const free = (r: Rect) => !all.some((b) => !isLow(b.kind) && b.x < r.x + r.w && b.x + b.w > r.x && b.z < r.z + r.d && b.z + b.d > r.z);
    for (let i = 0; i < 9 && !free({ x: x0, z: z0, w: 1, d: z1 - z0 }); i++) x0--;
    for (let i = 0; i < 9 && !free({ x: x1, z: z0, w: 1, d: z1 - z0 }); i++) x1++;
    for (let i = 0; i < 9 && !free({ x: x0, z: z0, w: x1 - x0, d: 1 }); i++) z0--;
    for (let i = 0; i < 9 && !free({ x: x0, z: z1, w: x1 - x0, d: 1 }); i++) z1++;
    return { x: x0, z: z0, w: x1 - x0 + 1, d: z1 - z0 + 1 };
  }

  /** Whether no river runs between the main building and a tile. The river is wall enough. */
  private nearSide(center: Building, t: Point): boolean {
    const { size, terrain } = this.world.map;
    const step = Math.sign(t.x - center.x - 2) || 1;
    for (let x = center.x + 2; x !== t.x; x += step) if (terrain[t.z * size + x] >= Terrain.Water) return false;
    return terrain[t.z * size + t.x] < Terrain.Water;
  }

  /** The cart goes to other cities: with a gift where they are angry, or else with goods where they are wanted. */
  private visit(): void {
    const { world } = this;
    const { rivals, stock } = world;
    if (world.seconds < this.nextCart || !world.fleet.base(false)) return;
    this.nextCart = world.seconds + 12;
    const met = rivals.cities.filter((c) => c.met);
    const spare = (['pottery', 'cloth', 'beads', 'bricks', 'wood', 'milk', ...FINE_GOODS] as Resource[]).filter((r) => stock[r] * MARKET.worth[r] > 14 && this.spare({ [r]: Math.ceil(9 / MARKET.worth[r]) }, { ...this.saving, wood: 260, bricks: 220 }));
    if (!spare.length || !met.length) return;
    const angry = this.knows('neighbours') ? met.filter((c) => c.feel[0] < -12).sort((a, b) => a.feel[0] - b.feel[0])[0] : undefined;
    if (angry) {
      const give = spare[0];
      this.nextCart = world.seconds + 90;
      return world.issue({ type: 'deal', city: angry.id, give, amount: Math.min(rivals.room(give), Math.ceil(9 / MARKET.worth[give])), get: null });
    }
    let best: { city: number; give: Resource; amount: number; get: Resource } | null = null;
    let bestGain = 1.15;
    for (const c of met) {
      for (const give of spare) {
        for (const get of ['gold', 'copper', 'stone', 'cloth', 'beads'] as const) {
          const amount = Math.min(rivals.room(give), Math.floor(stock[give] * 0.4));
          const gain = (rivals.quote(c.id, give, amount, get) * MARKET.worth[get]) / (amount * MARKET.worth[give]);
          if (gain > bestGain) [best, bestGain] = [{ city: c.id, give, amount, get }, gain];
        }
      }
    }
    if (best) world.issue({ type: 'deal', ...best });
  }

  /** One of the people walks through unknown land, a little further each time. */
  private explore(): void {
    const { world } = this;
    if (world.units.length < 16 || world.raids.state.raiders.length) return;
    let who = this.scout === null ? undefined : world.getUnit(this.scout);
    if (!who || this.busy.has(who.id)) {
      const free = world.units.filter((u) => !this.busy.has(u.id) && !u.carry && (u.kind === 'villager' ? u.task.type === 'idle' || u.task.type === 'gather' : u.task.type === 'idle'));
      who = free.find((u) => u.kind === 'horseman') ?? free.find((u) => u.kind === 'villager');
      if (!who) return;
      this.scout = who.id;
      world.issue({ type: 'stop', unitIds: [who.id] });
    }
    if (who.task.type !== 'idle') return;
    const { spawn } = world.map;
    // A track leads somewhere: that is worth more than any other unknown ground.
    let trail: Point | null = null;
    for (const { points } of world.map.tracks) {
      points.forEach((p, k) => {
        if (world.fog.knows(p.x, p.z) || this.vain.has(tileOf(p)) || ![points[k - 1], points[k + 1]].some((q) => q && world.fog.knows(q.x, q.z))) return;
        if (!trail || Math.hypot(p.x - spawn.x, p.z - spawn.z) < Math.hypot(trail.x - spawn.x, trail.z - spawn.z)) trail = p;
      });
    }
    if (trail) {
      this.vain.add(tileOf(trail));
      return world.issue({ type: 'move', unitIds: [who.id], ...(trail as Point) });
    }
    let best = -1;
    let bestScore = Infinity;
    for (let i = 0; i < world.fog.seen.length; i++) {
      if (world.fog.seen[i] || this.vain.has(i)) continue;
      const x = ((i % PATCHES) + 0.5) * PATCH;
      const z = (Math.floor(i / PATCHES) + 0.5) * PATCH;
      const home = Math.hypot(x - spawn.x, z - spawn.z);
      if (home > SCOUTING) continue;
      const score = Math.hypot(x - who.x, z - who.z) + home * 0.8;
      if (score < bestScore) [best, bestScore] = [i, score];
    }
    if (best < 0) {
      this.scout = null;
      return;
    }
    // What was not seen on the way there will not be seen later either.
    this.vain.add(best);
    world.issue({ type: 'move', unitIds: [who.id], x: ((best % PATCHES) + 0.5) * PATCH, z: (Math.floor(best / PATCHES) + 0.5) * PATCH });
  }

  private trade(): void {
    const { world } = this;
    for (const r of world.city.state.requests) if (this.spare({ [r.want]: r.amount }, {})) return world.issue({ type: 'answer', id: r.id });
    const offer = world.caravan?.offers.findIndex((o) => o.left > 0 && this.spare(o.give, { ...this.saving, food: 80, pottery: 8 })) ?? -1;
    if (offer >= 0) return world.issue({ type: 'trade', offer });
    if (!world.has('market')) return;
    for (const [give, keep] of [['pottery', 25], ['beads', 6], ['cloth', 24], ['bricks', 220], ['wood', 260]] as [Resource, number][]) {
      if (world.stock[give] >= keep + 5) return world.issue({ type: 'sell', give, get: 'gold', amount: 5 });
    }
  }

  private assign(all: Building[]): void {
    const { world } = this;
    const { stock } = world;
    const people = world.units.length;
    const aim: Partial<Record<Resource, number>> = {
      food: 120 + people * 6, milk: 40, ...(world.has('dryingYard') ? { dried: 50 } : {}), ...(world.has('dairy') ? { ghee: 25 } : {}), wood: 200, stone: 80, clay: 80, copper: 70, bricks: 200, pottery: 40, cotton: 40, cloth: 35, beads: 20,
    };
    const jobs = (Object.entries(aim) as [Resource, number][]).map(([r, n]) => {
      const places = (MAKERS[r] ?? []).flatMap((kind) => all.filter((b) => b.kind === kind && b.progress >= 1).map((b) => ({ b, room: (ROOM[kind] ?? 4) - world.workersAt(b.id) })));
      const node = GATHER[r];
      const lack = Math.max(0.02, 1 - stock[r] / n) * (r === 'food' ? 2.5 : 1);
      const at = world.units.filter((u) => u.task.type === 'gather' && node === u.task.kind).length + places.reduce((sum, p) => sum + (ROOM[p.b.kind] ?? 4) - p.room, 0);
      return { r, node, places, lack, at };
    });
    const heals = (u: Unit) => u.task.type === 'craft' && world.buildings.get(u.task.id)?.kind === 'healer';
    const house = all.find((b) => b.kind === 'healer' && b.progress >= 1);
    const idle = this.people.filter((u) => u.task.type === 'idle');
    if (house && world.workersAt(house.id) < (world.people.ill > 3 ? 2 : 1)) {
      // The one with the most practice, if there is one.
      const healer = this.people.filter((u) => u.task.type !== 'build' && !u.carry && !u.life?.ill).sort((a, b) => (b.life?.skills.heal ?? 0) - (a.life?.skills.heal ?? 0) || Number(b.task.type === 'idle') - Number(a.task.type === 'idle'))[0];
      if (healer) {
        world.issue({ type: 'work', unitIds: [healer.id], target: 'building', id: house.id });
        if (idle.includes(healer)) idle.splice(idle.indexOf(healer), 1);
      }
    }
    const busy = this.people.filter((u) => u.task.type !== 'idle' && !heals(u) && u.task.type !== 'build' && !u.carry);
    const turn = Math.floor(world.seconds / 8) % Math.max(1, busy.length);
    for (const u of [...idle, ...busy.slice(turn, turn + 1)]) {
      const uses: Partial<Record<Resource, Resource>> = { bricks: 'clay', pottery: 'clay', cloth: 'cotton', beads: 'stone', ghee: 'milk', dried: stock.meat > stock.fish ? 'meat' : 'fish' };
      const open = jobs.filter((j) => (j.node || j.places.some((p) => p.room > 0)) && (!uses[j.r] || stock[uses[j.r]!] >= 6));
      // Among equals, people do what they are good at.
      const worth = (j: (typeof jobs)[number]) => (j.lack / (j.at + 1)) * world.people.skill(u, SKILL_FOR[j.r] ?? 'mine');
      const job = open.sort((a, b) => worth(b) - worth(a))[0];
      if (!job) return;
      job.at++;
      const spot = job.places.find((p) => p.room > 0);
      if (spot) {
        spot.room--;
        world.issue({ type: 'work', unitIds: [u.id], target: 'building', id: spot.b.id });
        continue;
      }
      const best = job.node && world.findNode(job.node, u, 200);
      if (best) world.issue({ type: 'work', unitIds: [u.id], target: 'node', id: best.id });
    }
  }

  /** What is still missing, for the message of a failed test. */
  report(): string {
    const { world } = this;
    const { age } = world.progress.state;
    const next = age < LAST_AGE ? AGES[(age + 1) as Age].needs : VICTORY;
    return JSON.stringify({
      log: this.log, people: world.units.length, housing: world.housing, happy: Math.round(world.city.state.happiness), traded: Math.round(world.progress.traded), next,
      needs: world.city.needs.map((n) => `${n.name} ${n.met.toFixed(1)}`).join(', '), stock: world.stock, known: world.progress.state.known.length, built: [...world.buildings.values()].map((b) => b.kind + (b.progress < 1 ? '…' : '')).sort().join(' '),
    });
  }
}

const tileOf = (p: Point) => Math.floor(p.z / PATCH) * PATCHES + Math.floor(p.x / PATCH);
const SIDES = ['north', 'south', 'west', 'east'] as const;

/** All tiles of a wall around some ground, with the side they belong to and the way out. */
function* ringTiles(r: Rect): Generator<Point & { side: string; along: number; corner: boolean; out: Point }> {
  for (let i = 0; i < r.w; i++) {
    const corner = i === 0 || i === r.w - 1;
    yield { x: r.x + i, z: r.z, side: SIDES[0], along: i, corner, out: { x: 0, z: -1 } };
    yield { x: r.x + i, z: r.z + r.d - 1, side: SIDES[1], along: i, corner, out: { x: 0, z: 1 } };
  }
  for (let i = 1; i < r.d - 1; i++) {
    yield { x: r.x, z: r.z + i, side: SIDES[2], along: i, corner: false, out: { x: -1, z: 0 } };
    yield { x: r.x + r.w - 1, z: r.z + i, side: SIDES[3], along: i, corner: false, out: { x: 1, z: 0 } };
  }
}

/** Whether a building would stand on the line of the wall, or right beside it. */
function onRing(ring: Rect, r: Rect): boolean {
  const inside = r.x > ring.x + 1 && r.z > ring.z + 1 && r.x + r.w < ring.x + ring.w - 1 && r.z + r.d < ring.z + ring.d - 1;
  const outside = r.x > ring.x + ring.w || r.z > ring.z + ring.d || r.x + r.w < ring.x || r.z + r.d < ring.z;
  return !inside && !outside;
}
