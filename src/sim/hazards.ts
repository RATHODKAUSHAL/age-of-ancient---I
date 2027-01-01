import { BUILDINGS, type BuildingKind, type Resource, TICKS_PER_SECOND, YEAR } from './defs';
import { droughtAt, rainAt, seasonAt } from './climate';
import { Terrain } from './map';
import { createRng } from './rng';
import { type Building, distanceTo, isField, type Rect, type Task, type Unit, type World } from './world';

export const FIRE = {
  /** Smaller villages watch their ovens closely. */
  from: 16,
  /** The chance that sparks from one busy oven set something alight, in each look (every 10 s), and how far they fly. */
  spark: 0.007, flies: 5,
  /** Chance to jump to one neighbour, every 5 s, and how far. */
  spreads: 0.09, jumps: 2.5,
  /** Growth in a second, and seconds until a building in full flames has burned down. */
  grows: 0.022, burns: 70,
  /** What one jar of water, or one basket of sand, takes away. */
  water: 0.15, sand: 0.08,
  /** So many come to help, from so far. */
  helpers: 8, reach: 45,
};
/** Ovens with an open fire. */
const OVENS: Partial<Record<BuildingKind, number>> = { kiln: 1, coppersmith: 1.2, brickyard: 0.7 };
/** Every 30 seconds this share of a pile spoils. Small piles are eaten in time. */
export const SPOILS: Partial<Record<Resource, number>> = { fish: 0.07, meat: 0.05, milk: 0.09 };
/** Grain only suffers from the damp of the rains, and only without a granary. */
const DAMP = 0.02;
const SPOIL_EVERY = 30;

export interface HazardState {
  fires: number;
  burned: number;
  /** Food spoiled since the player was last told, and when that was. */
  spoiled: number;
  told: number;
}
export const newHazards = (): HazardState => ({ fires: 0, burned: 0, spoiled: 0, told: -999 });

/** Whether a building can catch fire: baked brick and stone do not. */
export const canBurn = (b: Pick<Building, 'kind'>) => !BUILDINGS[b.kind].floodproof && !isField(b.kind) && !(b.kind in OVENS);

/** Fire, drought and spoiled food. */
export class Hazards {
  state = newHazards();
  /** Where the water for each burning building comes from. Null means there is only sand. */
  private wells = new Map<number, Rect | null>();

  constructor(private world: World) {}

  get burning(): Building[] {
    return [...this.world.buildings.values()].filter((b) => b.fire);
  }

  step(): void {
    const { world } = this;
    const { tick } = world;
    if (tick % (10 * TICKS_PER_SECOND) === 90) this.sparks();
    if (tick % TICKS_PER_SECOND === 3) this.burn();
    if (tick % (SPOIL_EVERY * TICKS_PER_SECOND) === 410) this.spoil();
    if (tick % (YEAR * TICKS_PER_SECOND) === 70 * TICKS_PER_SECOND && droughtAt(world.seconds, world.seed)) {
      world.mind.summers++;
      world.notify('The winter rains have failed: a dry year. Crops grow slowly and the river stays low. Fields beside a reservoir have enough water.', 'bad');
    }
  }

  // ---- Fire ----------------------------------------------------------------------

  private sparks(): void {
    const { world } = this;
    if (world.units.length < FIRE.from || rainAt(world.seconds, world.seed) > 0.1) return;
    const luck = createRng(world.seed * 71 + world.tick);
    const dry = seasonAt(world.seconds) === 'summer' ? 1.6 : 1;
    for (const oven of world.buildings.values()) {
      const heat = oven.progress >= 1 && OVENS[oven.kind];
      if (!heat || !world.workersAt(oven.id)) continue;
      if (luck() > FIRE.spark * heat * dry * world.progress.rules.sickness * world.court.fireRisk) continue;
      const near = [...world.buildings.values()].filter((b) => b !== oven && b.progress >= 1 && !b.fire && canBurn(b) && gapOf(oven, b) <= FIRE.flies);
      if (near.length) this.ignite(near[Math.floor(luck() * near.length)], `Sparks from the ${BUILDINGS[oven.kind].name.toLowerCase()}`);
    }
  }

  ignite(b: Building, why?: string): void {
    if (b.fire || !canBurn(b) || b.progress < 1) return;
    b.fire = 0.15;
    this.state.fires++;
    if (why) this.world.notify(`Fire! ${why} set a ${BUILDINGS[b.kind].name.toLowerCase()} alight. People run for water.`, 'bad', b);
  }

  /** One second for everything that burns. */
  private burn(): void {
    const { world } = this;
    const fires = this.burning;
    if (!fires.length) {
      this.wells.clear();
      this.release();
      return;
    }
    const rain = rainAt(world.seconds, world.seed);
    const luck = createRng(world.seed * 73 + world.tick);
    for (const b of fires) {
      b.fire = Math.min(1, b.fire! + FIRE.grows - (rain > 0.2 ? 0.06 : 0));
      if (b.fire <= 0) {
        this.quench(b);
        continue;
      }
      b.hp -= (100 * b.fire) / FIRE.burns;
      if (b.fire > 0.5 && rain <= 0.2 && Math.floor(world.seconds) % 5 === 0) {
        for (const o of world.buildings.values()) if (!o.fire && gapOf(b, o) <= FIRE.jumps && luck() < FIRE.spreads) this.ignite(o, 'The flames');
      }
      if (b.hp > 0) continue;
      this.state.burned++;
      this.wells.delete(b.id);
      world.removeBuilding(b);
      world.notify(`A ${BUILDINGS[b.kind].name.toLowerCase()} has burned down.`, 'bad', b);
    }
    // While raiders are about, everybody has something else to do.
    if (!world.raids.state.raiders.length) this.callHelp(this.burning);
  }

  private quench(b: Building): void {
    delete b.fire;
    this.wells.delete(b.id);
    if (!this.burning.length) this.world.notify('The fire is out.', 'good', b);
  }

  /** Those who are close leave their work and form a chain with jars of water. */
  private callHelp(fires: Building[]): void {
    const { world } = this;
    for (const b of fires) {
      let there = world.units.filter((u) => u.task.type === 'douse' && u.task.id === b.id).length;
      if (there >= FIRE.helpers) continue;
      const free = world.units.filter((u) => u.kind === 'villager' && !u.after && !u.sent && !u.life?.ill && u.patient === undefined && u.dropId === null && ['idle', 'gather', 'farm', 'craft', 'serve'].includes(u.task.type) && distanceTo(b, u.x, u.z) < FIRE.reach)
        .sort((p, q) => distanceTo(b, p.x, p.z) - distanceTo(b, q.x, q.z) || p.id - q.id);
      for (const u of free) {
        if (there++ >= FIRE.helpers) break;
        const { task } = u;
        this.send(u, b);
        if (task.type !== 'idle') u.after = task;
      }
    }
  }

  send(u: Unit, b: Building): void {
    this.world.setTask(u, { type: 'douse', id: b.id });
    delete u.pail;
  }

  /** Back to what they did before. */
  private release(): void {
    const { world } = this;
    if (world.raids.state.raiders.length || world.court.feasting) return;
    for (const u of world.units) {
      if (!u.after || u.task.type !== 'idle') continue;
      world.setTask(u, u.after);
      delete u.after;
    }
  }

  /** Fetch water, run back, throw it, and again. */
  douse(u: Unit, task: Extract<Task, { type: 'douse' }>): void {
    const { world } = this;
    const b = world.buildings.get(task.id);
    if (!b?.fire) {
      delete u.pail;
      const next = this.burning.filter((o) => distanceTo(o, u.x, u.z) < FIRE.reach)[0];
      if (next) world.setTask(u, { type: 'douse', id: next.id });
      else world.rest(u);
      return;
    }
    const source = this.waterFor(b);
    if (!u.pail) {
      if (source && !world.atWork(u, source, false)) return;
      u.working = true;
      u.work += 1 / ((source ? 1 : 4) * TICKS_PER_SECOND);
      if (u.work < 1) return;
      u.work = 0;
      u.pail = true;
      return;
    }
    if (!world.atWork(u, b, false)) return;
    u.work += 1 / (0.7 * TICKS_PER_SECOND);
    if (u.work < 1) return;
    u.work = 0;
    delete u.pail;
    b.fire -= source ? FIRE.water : FIRE.sand;
    if (b.fire <= 0) this.quench(b);
  }

  /** The nearest well, tank, canal or river bank. */
  private waterFor(b: Building): Rect | null {
    const known = this.wells.get(b.id);
    if (known !== undefined) return known;
    const { world } = this;
    const { size, terrain, canals } = world.map;
    let best: Rect | null = null;
    let least = 26;
    for (const w of world.buildings.values()) {
      if (!(w.kind === 'well' && w.progress >= 1) && !w.water) continue;
      const d = distanceTo(w, b.x + b.w / 2, b.z + b.d / 2);
      if (d < least) [best, least] = [{ x: w.x, z: w.z, w: w.w, d: w.d }, d];
    }
    const cx = Math.floor(b.x + b.w / 2);
    const cz = Math.floor(b.z + b.d / 2);
    const reach = Math.ceil(least);
    const door = world.map.region[Math.max(0, world.pickSpot(b, b, false))];
    for (let z = Math.max(0, cz - reach); z < Math.min(size, cz + reach); z++) {
      for (let x = Math.max(0, cx - reach); x < Math.min(size, cx + reach); x++) {
        const i = z * size + x;
        const d = Math.hypot(x + 0.5 - cx, z + 0.5 - cz);
        if (d >= least || (terrain[i] !== Terrain.Water && terrain[i] !== Terrain.Ford && canals![i] !== 2)) continue;
        const r = { x, z, w: 1, d: 1 };
        const bank = world.pickSpot(b, r, false);
        if (bank >= 0 && world.map.region[bank] === door) [best, least] = [r, d];
      }
    }
    this.wells.set(b.id, best);
    return best;
  }

  // ---- Food ----------------------------------------------------------------------

  private spoil(): void {
    if (this.world.has('greatGranary')) return;
    const { world, state } = this;
    const { stock } = world;
    const keep = world.court.storage;
    let lost = 0;
    for (const [r, share] of Object.entries(SPOILS) as [Resource, number][]) {
      const gone = Math.floor(stock[r] * share * keep);
      stock[r] -= gone;
      lost += gone;
    }
    const damp = seasonAt(world.seconds) === 'rains' && world.units.length >= FIRE.from && !world.has('granary') ? Math.floor(stock.food * DAMP * keep) : 0;
    stock.food -= damp;
    state.spoiled += lost + damp;
    if (state.spoiled < 25 || world.seconds - state.told < 240) return;
    world.notify(damp > lost ? `${state.spoiled} grain got damp and spoiled. A granary keeps it dry.` : `${state.spoiled} fish, meat and milk have spoiled. A drying yard and a dairy make food that keeps.`, 'bad');
    state.spoiled = 0;
    state.told = world.seconds;
  }
}

/** Tiles between the edges of two buildings. */
export function gapOf(a: Rect, b: Rect): number {
  const dx = Math.max(a.x - b.x - b.w, 0, b.x - a.x - a.w);
  const dz = Math.max(a.z - b.z - b.d, 0, b.z - a.z - a.d);
  return Math.hypot(dx, dz);
}

