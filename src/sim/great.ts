import { type BuildingKind, BUILDINGS, type Cost, GREAT, type GreatKind, TICKS_PER_SECOND } from './defs';
import type { Building, World } from './world';

export const isGreat = (kind: BuildingKind): kind is GreatKind => Object.hasOwn(GREAT, kind);

/** Buildings so large that they are paid for and built in stages. Each gives the city a power for good. */
export class Great {
  /** The one finished last, for the page to celebrate. */
  last: { kind: BuildingKind; x: number; z: number; tick: number } | null = null;

  constructor(private world: World) {}

  get finished(): number {
    let n = 0;
    for (const b of this.world.buildings.values()) if (b.progress >= 1 && isGreat(b.kind)) n++;
    return n;
  }

  /** How far it can be built with the stages paid so far. */
  limit(b: Building): number {
    return isGreat(b.kind) ? (b.paid ?? 1) / GREAT[b.kind].stages.length : 1;
  }

  /** What the next stage costs, or null when all are paid. */
  next(b: Building): { name: string; cost: Cost } | null {
    return isGreat(b.kind) ? GREAT[b.kind].stages[b.paid ?? 1] ?? null : null;
  }

  /** True when work can go on. Pays for the next stage once the last one is done. */
  goesOn(b: Building): boolean {
    if (b.progress < this.limit(b) - 1e-9) return true;
    const stage = this.next(b);
    if (!stage) return true;
    if (!this.world.pay(stage.cost)) {
      if (!b.waits) this.world.notify(`${BUILDINGS[b.kind].name}: ready for the next stage, ${stage.name.toLowerCase()}. It goes on as soon as the goods are in store.`, 'info', b);
      b.waits = true;
      return false;
    }
    b.paid = (b.paid ?? 1) + 1;
    delete b.waits;
    this.world.notify(`${BUILDINGS[b.kind].name}: ${stage.name.toLowerCase()} begins.`, 'good', b);
    return true;
  }

  /** What was spent on it so far. */
  spent(b: Building): Cost {
    if (!isGreat(b.kind)) return BUILDINGS[b.kind].cost;
    const sum: Cost = {};
    for (const { cost } of GREAT[b.kind].stages.slice(0, b.paid ?? 1)) for (const [r, n] of Object.entries(cost)) sum[r as keyof Cost] = (sum[r as keyof Cost] ?? 0) + n;
    return sum;
  }

  /** Once the goods have come in, some people with nothing to do go back to the site. */
  step(): void {
    const { world } = this;
    if (world.tick % (2 * TICKS_PER_SECOND) !== 9) return;
    for (const b of world.buildings.values()) {
      if (!b.waits || !this.goesOn(b)) continue;
      const free = world.units.filter((u) => u.kind === 'villager' && u.task.type === 'idle' && !u.sent && !u.life?.ill);
      const near = free.sort((p, q) => Math.hypot(p.x - b.x, p.z - b.z) - Math.hypot(q.x - b.x, q.z - b.z)).slice(0, 5);
      if (near.length) world.issue({ type: 'work', unitIds: near.map((u) => u.id), target: 'building', id: b.id });
    }
  }

  celebrate(b: Building): void {
    if (!isGreat(b.kind) && b.kind !== 'greatBath') return;
    this.last = { kind: b.kind, x: b.x + b.w / 2, z: b.z + b.d / 2, tick: this.world.tick };
    this.world.court.cheer(`The ${BUILDINGS[b.kind].name.toLowerCase()} stands`, 10, 240);
  }
}
