import { TICKS_PER_SECOND } from './defs';
import { MAP_SIZE, VALLEY_SIZE, VALLEY_START } from './map';
import type { Point } from './pathfinding';
import { type World } from './world';

/** Land is discovered in squares of this many tiles. */
export const PATCH = 4;
export const PATCHES = Math.ceil(MAP_SIZE / PATCH);
/** How far people, boats and buildings can see, in tiles. */
const SIGHT = { person: 15, king: 30, rider: 40, boat: 19, building: 20, start: 46 };

/** Which land the village has seen. What was seen once is never forgotten. */
export class Fog {
  readonly seen = new Uint8Array(PATCHES * PATCHES);
  /** Goes up whenever new land appears, for the renderer. */
  turn = 0;
  private lookouts = new Set<number>();

  constructor(private world: World) {}

  /** A village from before there was unknown land knows its valley. */
  start(older: boolean): void {
    const { spawn } = this.world.map;
    if (!older) {
      this.reveal(spawn, SIGHT.start);
      return;
    }
    for (let z = VALLEY_START; z < VALLEY_START + VALLEY_SIZE; z += PATCH) for (let x = VALLEY_START; x < VALLEY_START + VALLEY_SIZE; x += PATCH) this.seen[this.cell(x, z)] = 1;
    this.turn++;
  }

  private cell(x: number, z: number): number {
    return Math.floor(z / PATCH) * PATCHES + Math.floor(x / PATCH);
  }

  knows(x: number, z: number): boolean {
    return x >= 0 && z >= 0 && x < MAP_SIZE && z < MAP_SIZE && this.seen[this.cell(x, z)] === 1;
  }

  /** The share of all land that is known. */
  get share(): number {
    let n = 0;
    for (const s of this.seen) n += s;
    return n / this.seen.length;
  }

  reveal(at: Point, reach: number): void {
    let found = false;
    const [cx, cz, r] = [at.x / PATCH, at.z / PATCH, reach / PATCH];
    for (let z = Math.max(0, Math.floor(cz - r)); z <= Math.min(PATCHES - 1, cz + r); z++) {
      for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(PATCHES - 1, cx + r); x++) {
        if (this.seen[z * PATCHES + x] || (x + 0.5 - cx) ** 2 + (z + 0.5 - cz) ** 2 > r * r) continue;
        this.seen[z * PATCHES + x] = 1;
        found = true;
      }
    }
    if (found) this.turn++;
  }

  step(): void {
    const { world } = this;
    if (world.tick % TICKS_PER_SECOND !== 3) return;
    for (const u of world.units) this.reveal(u, SIGHT.person);
    if (world.king.stands) this.reveal(world.king.state, world.king.state.mounted ? SIGHT.rider : SIGHT.king);
    for (const o of world.fleet.state.boats) this.reveal(o, SIGHT.boat);
    for (const v of world.fleet.state.voyages) this.reveal(v, v.swims ? SIGHT.boat : SIGHT.person);
    for (const m of world.rivals.marches) if (!m.from) this.reveal(m, SIGHT.person);
    for (const b of world.buildings.values()) {
      if (b.progress < 1 || this.lookouts.has(b.id)) continue;
      this.lookouts.add(b.id);
      this.reveal({ x: b.x + b.w / 2, z: b.z + b.d / 2 }, SIGHT.building);
    }
  }

  /** One bit for each square, as text. */
  save(): string {
    const bytes = new Uint8Array(Math.ceil(this.seen.length / 8));
    this.seen.forEach((s, i) => s && (bytes[i >> 3] |= 1 << (i & 7)));
    let text = '';
    for (const b of bytes) text += String.fromCharCode(b);
    return btoa(text);
  }

  restore(text: string): void {
    const bytes = atob(text);
    for (let i = 0; i < this.seen.length; i++) this.seen[i] = (bytes.charCodeAt(i >> 3) >> (i & 7)) & 1;
    this.turn++;
  }
}
