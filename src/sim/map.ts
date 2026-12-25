import { type AnimalKind, type NodeKind, NODES, type Size } from './defs';
import { createRng, noise } from './rng';

export enum Terrain {
  Grass,
  Dry,
  Bank,
  Water,
  Ford,
}

export interface ResourceNode {
  id: number;
  kind: NodeKind;
  /** The tile it occupies. */
  x: number;
  z: number;
  amount: number;
  size: Size;
  /** Seconds of chopping before a tree comes down; 0 once it lies on the ground. */
  fell: number;
}

/** One tile is one world unit. Tile (i, j) covers [i, i+1) by [j, j+1). */
export interface GameMap {
  size: number;
  terrain: Uint8Array;
  blocked: Uint8Array;
  /** Connected-area label per tile, 0 when blocked. Equal labels are mutually reachable. */
  region: Int32Array;
  /** Distance in tiles from each tile to the middle of the river. */
  riverDist: Float32Array;
  nodes: ResourceNode[];
  /** Where animals graze at the start, and where new ones settle. */
  herds: { kind: AnimalKind; x: number; z: number }[];
  /** Middle of the starting village. */
  spawn: { x: number; z: number };
}

export const MAP_SIZE = 96;
const RIVER_HALF_WIDTH = 3.6;
const FORDS = [24, 70];
const VILLAGE_Z = 48;
/** Land this close to the river goes under water every year. */
export const FLOOD_REACH = 9.6;
/** Land this close to the river is moist enough to farm. */
export const PLAIN_REACH = 15;

export function generateMap(seed: number): GameMap {
  const size = MAP_SIZE;
  const rng = createRng(seed);
  const terrain = new Uint8Array(size * size);
  const blocked = new Uint8Array(size * size);
  const riverDist = new Float32Array(size * size);
  const nodes: ResourceNode[] = [];
  const riverX = (z: number) => size * 0.68 + (noise(z / 20, 0.5, seed) - 0.5) * 22;
  const village = { x: Math.floor(riverX(VILLAGE_Z)) - 17, z: VILLAGE_Z };
  const herds: GameMap['herds'] = [];
  const add = (kind: NodeKind, x: number, z: number) => {
    blocked[z * size + x] = 1;
    const luck = rng();
    const s: Size = luck < 0.4 ? 0 : luck < 0.75 ? 1 : 2;
    nodes.push({ id: nodes.length + 1, kind, x, z, size: s, amount: NODES[kind].amounts[s], fell: NODES[kind].fell?.[s] ?? 0 });
  };

  for (let z = 0; z < size; z++) {
    const middle = riverX(z);
    const ford = FORDS.some((f) => Math.abs(z - f) <= 2);
    for (let x = 0; x < size; x++) {
      const i = z * size + x;
      const dist = Math.abs(x + 0.5 - middle);
      riverDist[i] = dist;
      if (dist < RIVER_HALF_WIDTH) {
        terrain[i] = ford ? Terrain.Ford : Terrain.Water;
        blocked[i] = ford ? 0 : 1;
        continue;
      }
      if (dist < RIVER_HALF_WIDTH + 1.6) {
        terrain[i] = Terrain.Bank;
        continue;
      }
      // The flood plain is green; land further from the river dries out.
      const dryness = dist / 32 + noise(x / 9, z / 9, seed + 1) * 0.45;
      terrain[i] = dryness > 0.62 ? Terrain.Dry : Terrain.Grass;

      const nearVillage = (x - village.x) ** 2 + (z - village.z) ** 2 < 17 ** 2;
      const nearFord = dist < 9 && FORDS.some((f) => Math.abs(z - f) <= 4);
      const density = noise(x / 7, z / 7, seed + 2);
      if (!nearVillage && !nearFord && density > 0.62 && rng() < (density - 0.5) * 1.7) add('tree', x, z);
    }
  }

  /** Scatter a cluster on the free land tiles closest to a point. */
  const scatter = (cx: number, cz: number, count: number, gap: number, put: (x: number, z: number) => void) => {
    const spots: { x: number; z: number; d: number }[] = [];
    for (let z = Math.max(1, cz - 7); z <= Math.min(size - 2, cz + 7); z++) {
      for (let x = Math.max(1, cx - 7); x <= Math.min(size - 2, cx + 7); x++) {
        const i = z * size + x;
        if (blocked[i] || terrain[i] === Terrain.Ford) continue;
        spots.push({ x, z, d: (x - cx) ** 2 + (z - cz) ** 2 + rng() * 6 });
      }
    }
    spots.sort((a, b) => a.d - b.d || a.z - b.z || a.x - b.x);
    const placed: { x: number; z: number }[] = [];
    for (const s of spots) {
      if (placed.length >= count) break;
      if (placed.some((p) => Math.max(Math.abs(p.x - s.x), Math.abs(p.z - s.z)) < gap)) continue;
      placed.push(s);
      put(s.x, s.z);
    }
  };
  const cluster = (kind: NodeKind, cx: number, cz: number, count: number, gap: number) =>
    scatter(cx, cz, count, gap, (x, z) => add(kind, x, z));
  const herd = (kind: AnimalKind, cx: number, cz: number, count: number, gap: number) =>
    scatter(cx, cz, count, gap, (x, z) => herds.push({ kind, x, z }));
  // Every village starts with everything it needs in walking distance.
  const { x: vx, z: vz } = village;
  const bank = (z: number) => Math.floor(riverX(z) - RIVER_HALF_WIDTH) - 2;
  cluster('tree', vx - 9, vz - 8, 16, 1);
  cluster('tree', vx + 1, vz + 14, 10, 1);
  cluster('bush', vx - 4, vz + 8, 6, 2);
  cluster('clay', bank(vz - 11), vz - 11, 5, 2);
  cluster('copper', vx - 14, vz - 1, 7, 2);
  cluster('stone', vx + 5, vz - 11, 8, 2);
  // Richer ground further out, on both sides of the river.
  cluster('stone', 12, 34, 9, 2);
  cluster('stone', size - 10, 80, 9, 2);
  cluster('copper', 12, 80, 8, 2);
  cluster('clay', bank(82), 82, 6, 2);
  cluster('bush', size - 9, 20, 8, 2);
  cluster('copper', size - 8, 60, 8, 2);
  // Animals come last, so they never start inside a rock.
  herd('goat', vx - 11, vz + 8, 6, 2);
  herd('pig', vx - 6, vz - 15, 5, 2);
  herd('goat', 14, 16, 6, 2);
  herd('pig', size - 10, 34, 5, 2);
  herd('tiger', vx - 20, vz - 22, 2, 3);
  herd('lion', vx - 22, vz + 25, 2, 3);
  herd('elephant', vx - 4, vz + 27, 3, 4);
  herd('elephant', size - 12, 48, 3, 4);

  return {
    size,
    terrain,
    blocked,
    region: labelRegions(blocked, size),
    riverDist,
    nodes,
    herds,
    spawn: { x: village.x + 0.5, z: village.z + 0.5 },
  };
}

/** Call again whenever `blocked` changes. */
export function labelRegions(blocked: Uint8Array, size: number): Int32Array {
  const region = new Int32Array(size * size);
  const stack: number[] = [];
  let label = 0;
  for (let start = 0; start < region.length; start++) {
    if (blocked[start] || region[start]) continue;
    region[start] = ++label;
    stack.push(start);
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % size;
      const visit = (n: number) => {
        if (!blocked[n] && !region[n]) {
          region[n] = label;
          stack.push(n);
        }
      };
      if (x > 0) visit(i - 1);
      if (x < size - 1) visit(i + 1);
      if (i >= size) visit(i - size);
      if (i < size * (size - 1)) visit(i + size);
    }
  }
  return region;
}

/** Tile index for a world position, or -1 when outside the map. */
export function tileAt(map: GameMap, x: number, z: number): number {
  const tx = Math.floor(x);
  const tz = Math.floor(z);
  if (tx < 0 || tz < 0 || tx >= map.size || tz >= map.size) return -1;
  return tz * map.size + tx;
}

export function isWalkable(map: GameMap, x: number, z: number): boolean {
  const i = tileAt(map, x, z);
  return i >= 0 && !map.blocked[i];
}
