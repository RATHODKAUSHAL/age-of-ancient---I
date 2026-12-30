import { type BuildingKind, type Cost, FIGHTERS, HOMES, TICKS_PER_SECOND, type FighterKind } from './defs';
import { hourOf } from './climate';
import { tileAt } from './map';
import { findPath, type Point } from './pathfinding';
import { type Building, distanceTo, type Task, type Unit, type World } from './world';

/** What training makes of a recruit. `from` is in seconds of drill; every blow in a real fight counts for two. */
export const RANKS = [
  { name: 'Recruit', from: 0, might: 1, tough: 1 },
  { name: 'Trained', from: 60, might: 1.12, tough: 1.1 },
  { name: 'Veteran', from: 200, might: 1.24, tough: 1.2 },
  { name: 'Champion', from: 500, might: 1.4, tough: 1.35 },
] as const;
export const rankOf = (drill = 0) => RANKS.reduce((best, r, i) => (drill >= r.from ? i : best), 0);

export type Gear = 'blades' | 'shields' | 'bows';
/** Better arms for the whole army, made once at an armoury. */
export const GEAR: Record<Gear, { name: string; about: string; cost: Cost }> = {
  blades: { name: 'Copper blades', about: 'Swords, spears and horsemen strike 15% harder.', cost: { copper: 40, wood: 30 } },
  shields: { name: 'Hide shields', about: 'All soldiers lose 15% less strength.', cost: { meat: 30, wood: 50 } },
  bows: { name: 'Strong bows and slings', about: 'Archers and slingers strike 15% harder.', cost: { wood: 60, meat: 10, clay: 20 } },
};
export const GEAR_LIST = Object.entries(GEAR) as [Gear, (typeof GEAR)[Gear]][];

/** Places where soldiers are trained and live. */
export const isBarracks = (kind: BuildingKind) => kind === 'guardhouse' || kind === 'camp';
/** So many can drill at once on a training ground. */
export const DRILLS = { most: 12, yard: 1, camp: 0.4, shift: 40, sight: 55 };

export interface ArmyState {
  gear: Gear[];
}
export const newArmy = (): ArmyState => ({ gear: [] });

const isGuard = (u: Unit) => u.kind !== 'villager';

/** Camps, training and arms. Fighting itself is in Raids. */
export class Army {
  state = newArmy();

  constructor(private world: World) {}

  /** How hard somebody strikes, compared to a recruit with plain arms. */
  might(u: Unit): number {
    if (!isGuard(u)) return 1;
    const far = u.kind === 'archer' || u.kind === 'slinger';
    return RANKS[rankOf(u.drill)].might * (this.state.gear.includes(far ? 'bows' : 'blades') ? 1.15 : 1) * this.world.court.valour;
  }

  toughness(u: Unit): number {
    return isGuard(u) ? RANKS[rankOf(u.drill)].tough * (this.state.gear.includes('shields') ? 1.18 : 1) : 1;
  }

  /** Beds in all camps. Only soldiers may use them. */
  get beds(): number {
    let n = 0;
    for (const b of this.world.buildings.values()) if (b.kind === 'camp' && b.progress >= 1) n += HOMES.camp!;
    return n;
  }

  equip(name: Gear): void {
    const { world, state } = this;
    const gear = Object.hasOwn(GEAR, name) ? GEAR[name] : undefined;
    if (!gear || state.gear.includes(name) || !world.has('armoury') || !world.pay(gear.cost)) return;
    state.gear.push(name);
    world.notify(`${gear.name}: ${gear.about}`, 'good');
  }

  /** Sends soldiers to live in a camp. True if there is one with a free bed. */
  station(u: Unit, near: Point = u): boolean {
    const { world } = this;
    if (!isGuard(u)) return false;
    let best: Building | undefined;
    let least = Infinity;
    for (const b of world.buildings.values()) {
      if (b.kind !== 'camp' || b.progress < 1 || this.membersOf(b.id).length >= HOMES.camp!) continue;
      const d = distanceTo(b, near.x, near.z);
      if (d < least) [best, least] = [b, d];
    }
    if (!best) return false;
    u.station = best.id;
    delete u.hold;
    delete u.patrol;
    return true;
  }

  membersOf(id: number): Unit[] {
    return this.world.units.filter((u) => u.station === id);
  }

  /** Where the n-th soldier of a camp stands: in rows on the open ground before the tents. */
  slot(b: Building, n: number): Point {
    const wide = b.w - 1;
    return { x: b.x + 1 + (n % wide), z: b.z + b.d - 0.7 - Math.floor(n / wide) * 1.05 };
  }

  step(): void {
    const { world } = this;
    if (world.tick % TICKS_PER_SECOND !== 9) return;
    const camps = [...world.buildings.values()].filter((b) => b.kind === 'camp' && b.progress >= 1);
    for (const u of world.units) if (u.station !== undefined && !camps.some((b) => b.id === u.station)) this.leave(u);
    if (!camps.length || world.king.state.rally) return;
    for (const camp of camps) this.runCamp(camp);
  }

  private leave(u: Unit): void {
    delete u.station;
    if (u.task.type === 'drill') this.world.rest(u);
  }

  private runCamp(camp: Building): void {
    const { world } = this;
    const men = this.membersOf(camp.id);
    if (!men.length) return;
    const foe = world.raids.nearestRaider({ x: camp.x + camp.w / 2, z: camp.z + camp.d / 2 }, DRILLS.sight);
    const hour = hourOf(world.seconds);
    const day = hour > 0.24 && hour < 0.78;
    const yard = [...world.buildings.values()].find((b) => b.kind === 'drillYard' && b.progress >= 1);
    const shift = Math.floor(world.seconds / DRILLS.shift);
    const groups = Math.max(1, Math.ceil(men.length / DRILLS.most));
    men.forEach((u, n) => {
      if (u.hold || u.patrol) return;
      if (foe) {
        // Everybody marches out, wherever the raiders are.
        if (u.task.type !== 'attack') world.setTask(u, { type: 'attack', id: foe.id });
        return;
      }
      if (u.task.type === 'attack' || u.task.type === 'hunt' || u.task.type === 'move') return;
      const place = this.slot(camp, n);
      u.post = place;
      const ground = !day ? undefined : yard && Math.floor(n / DRILLS.most) === shift % groups ? yard : camp;
      if (ground) {
        if (u.task.type !== 'drill' || u.task.id !== ground.id) world.setTask(u, { type: 'drill', id: ground.id });
        return;
      }
      if (u.task.type === 'drill') world.rest(u);
      this.walk(u, place);
    });
  }

  private walk(u: Unit, to: Point): boolean {
    const { world } = this;
    if (Math.hypot(u.x - to.x, u.z - to.z) < 0.6) return true;
    if (u.path.length) return false;
    const path = findPath(world.map, u, to);
    if (path) {
      u.spot = tileAt(world.map, to.x, to.z);
      world.follow(u, path);
    }
    return false;
  }

  /** Training: in rows on the ground of the camp, or two by two on the training ground, where it goes much faster. */
  drill(u: Unit, task: Extract<Task, { type: 'drill' }>): void {
    const { world } = this;
    const b = world.buildings.get(task.id);
    if (!b || b.progress < 1 || u.station === undefined) {
      world.rest(u);
      return;
    }
    const men = this.membersOf(u.station);
    const n = men.indexOf(u);
    const inYard = b.kind === 'drillYard';
    const at = inYard ? this.pair(b, n % DRILLS.most) : this.slot(b, n);
    if (!this.walk(u, at)) return;
    u.working = true;
    u.focus = inYard ? { x: at.x, z: at.z + (Math.floor((n % DRILLS.most) / 6) ? -1.7 : 1.7) } : { x: at.x, z: at.z + 5 };
    const before = rankOf(u.drill);
    u.drill = (u.drill ?? 0) + ((inYard ? DRILLS.yard : DRILLS.camp) * world.court.training) / TICKS_PER_SECOND;
    const now = rankOf(u.drill);
    if (now > before && now === RANKS.length - 1) world.notify(`${u.life?.name ?? FIGHTERS[u.kind as FighterKind].name} is now a champion of the army.`, 'good', u);
  }

  /** Two rows that face each other. */
  private pair(b: Building, n: number): Point {
    return { x: b.x + 1.2 + (n % 6) * ((b.w - 2.4) / 5), z: b.z + b.d / 2 + (n < 6 ? -0.85 : 0.85) };
  }

  /** A real fight teaches more than any drill. */
  fought(u: Unit): void {
    if (isGuard(u)) u.drill = (u.drill ?? 0) + 2;
  }
}
