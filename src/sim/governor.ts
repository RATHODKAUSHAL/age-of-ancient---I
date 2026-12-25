/** A careful player who goes for happiness and trade. For tests: it shows that every age can be reached. */
import { type Age, AGES, LAST_AGE, TECH_LIST, VICTORY } from './ages';
import { type BuildingKind, BUILDINGS, type Cost, HOUSES, type HouseLevel, larder, type NodeKind, type Resource } from './defs';
import { type Building, type World } from './world';

const GATHER: Partial<Record<Resource, NodeKind>> = { wood: 'tree', stone: 'stone', clay: 'clay', copper: 'copper' };
const MAKERS: Partial<Record<Resource, BuildingKind[]>> = {
  food: ['farm', 'garden'], milk: ['cattleShed'], bricks: ['brickyard'], pottery: ['kiln'], cotton: ['cottonField'], cloth: ['weaver'], beads: ['beadMaker'], bangles: ['shellCutter'],
};
const ROOM: Partial<Record<BuildingKind, number>> = { farm: 3, garden: 1, cottonField: 2 };

export class Governor {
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
    if (!center.queue && world.units.length < world.housing && larder(world.stock) > 60) world.issue({ type: 'train', id: center.id });
    this.construct(all, center);
    this.trade();
    if (Math.floor(world.seconds) % 8 === 0) this.assign(all);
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
    let best = null;
    let bestDist = reach;
    for (let z = Math.floor(near.z - reach); z <= near.z + reach; z++) {
      for (let x = Math.floor(near.x - reach); x <= near.x + reach; x++) {
        const dist = Math.hypot(x + w / 2 - near.x, z + d / 2 - near.z);
        if (dist >= bestDist || world.placementProblem(kind, x, z)) continue;
        if (lane && [...world.buildings.values()].some((b) => x < b.x + b.w + 2 && x + w + 2 > b.x && z < b.z + b.d + 2 && z + d + 2 > b.z)) continue;
        if (kind !== 'farm' && kind !== 'cottonField' && kind !== 'well' && lane && world.inFloodZone({ x, z, w, d })) continue;
        best = { x, z };
        bestDist = dist;
      }
    }
    return best;
  }

  private construct(all: Building[], center: Building): void {
    const { world } = this;
    const { progress } = world;
    const open = all.filter((b) => b.progress < 1 || b.hp < 100);
    if (open.length) {
      const builders = world.units.filter((u) => u.task.type === 'build').length;
      const free = world.units.filter((u) => u.kind === 'villager' && u.task.type !== 'build' && !u.carry);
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
      world.issue({ type: 'build', unitIds: world.units.filter((u) => u.kind === 'villager').slice(-3).map((u) => u.id), kind, ...at });
      return true;
    };
    for (const home of homes) {
      const middle = { x: home.x + home.w / 2, z: home.z + home.d / 2 };
      if (!world.hasWater(home) && this.spare(BUILDINGS.well.cost, {}) && start('well', middle, 8, false)) return;
      const street = (n: number) => all.some((b) => (b.kind === 'drain' || (n < 2 && b.kind === 'road')) && b.x >= home.x - 2 && b.x <= home.x + home.w + 1 && b.z >= home.z - 2 && b.z <= home.z + home.d + 1);
      if (people >= 18 && !street(progress.canBuild('drain') ? 2 : 1) && start(progress.canBuild('drain') ? 'drain' : 'road', middle, 3.2, false)) return;
      const next = (home.level + 1) as HouseLevel;
      if (home.level < 4 && home.upgrading === null && people > world.housing - 6 && progress.canRaise(next) && this.spare(HOUSES[next].cost)) return world.issue({ type: 'upgrade', id: home.id });
    }
    const wants: [BuildingKind, boolean][] = [
      ['farm', count('farm') < 1], ['house', count('house') < 2], ['brickyard', !count('brickyard')], ['kiln', !count('kiln')], ['farm', count('farm') < 2],
      ['market', !count('market')], ['house', count('house') < 4], ['cattleShed', !count('cattleShed')], ['tradingYard', !count('tradingYard')], ['farm', count('farm') < people / 9],
      ['cottonField', count('cottonField') < 2], ['weaver', !count('weaver')], ['house', count('house') < 6], ['temple', !count('temple')], ['garden', people > 25 && count('garden') < 4],
      ['beadMaker', !count('beadMaker')], ['greatBath', !count('greatBath')],
    ];
    const next = wants.find(([kind, wanted]) => wanted && progress.canBuild(kind))?.[0];
    if (next && this.spare(BUILDINGS[next].cost, {})) start(next, { x: center.x + 2, z: center.z + 2 }, 40, true);
    else if (!progress.state.study) {
      const tech = TECH_LIST.find(([name, t]) => !progress.knows(name) && t.age <= progress.state.age && this.spare(t.cost));
      if (tech) world.issue({ type: 'study', name: tech[0] });
    }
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
      food: 120 + people * 6, milk: 40, wood: 200, stone: 80, clay: 80, copper: 70, bricks: 200, pottery: 40, cotton: 40, cloth: 35, beads: 20,
    };
    const jobs = (Object.entries(aim) as [Resource, number][]).map(([r, n]) => {
      const places = (MAKERS[r] ?? []).flatMap((kind) => all.filter((b) => b.kind === kind && b.progress >= 1).map((b) => ({ b, room: (ROOM[kind] ?? 4) - world.workersAt(b.id) })));
      const node = GATHER[r];
      const lack = Math.max(0.02, 1 - stock[r] / n) * (r === 'food' ? 2.5 : 1);
      const at = world.units.filter((u) => u.task.type === 'gather' && node === u.task.kind).length + places.reduce((sum, p) => sum + (ROOM[p.b.kind] ?? 4) - p.room, 0);
      return { r, node, places, lack, at };
    });
    const idle = world.units.filter((u) => u.kind === 'villager' && u.task.type === 'idle');
    const busy = world.units.filter((u) => u.kind === 'villager' && u.task.type !== 'idle' && u.task.type !== 'build' && !u.carry);
    const turn = Math.floor(world.seconds / 8) % Math.max(1, busy.length);
    for (const u of [...idle, ...busy.slice(turn, turn + 1)]) {
      const uses: Partial<Record<Resource, Resource>> = { bricks: 'clay', pottery: 'clay', cloth: 'cotton', beads: 'stone' };
      const open = jobs.filter((j) => (j.node || j.places.some((p) => p.room > 0)) && (!uses[j.r] || stock[uses[j.r]!] >= 6));
      const job = open.sort((a, b) => b.lack / (b.at + 1) - a.lack / (a.at + 1))[0];
      if (!job) return;
      job.at++;
      const spot = job.places.find((p) => p.room > 0);
      if (spot) {
        spot.room--;
        world.issue({ type: 'work', unitIds: [u.id], target: 'building', id: spot.b.id });
        continue;
      }
      let best = -1;
      let bestDist = Infinity;
      for (const n of world.nodes.values()) {
        const dist = Math.hypot(n.x - u.x, n.z - u.z);
        if (n.kind === job.node && dist < bestDist) [best, bestDist] = [n.id, dist];
      }
      if (best >= 0) world.issue({ type: 'work', unitIds: [u.id], target: 'node', id: best });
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
