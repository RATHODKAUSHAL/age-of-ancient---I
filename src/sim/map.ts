import { type AnimalKind, type NodeKind, NODES, type Size } from './defs';
import { createRng, noise } from './rng';
import { type Land, VALLEY } from './sites';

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

/** A hill in a small mountain range. Nobody can walk or build on it. */
export interface Peak {
  x: number;
  z: number;
  r: number;
  h: number;
}
/** The tiles closer to a peak than this share of its radius are too steep. */
const STEEP = 0.85;
export const onPeak = (peaks: readonly Peak[], x: number, z: number) =>
  peaks.some((p) => (x + 0.5 - p.x) ** 2 + (z + 0.5 - p.z) ** 2 < (p.r * STEEP) ** 2);

/** One tile is one world unit. Tile (i, j) covers [i, i+1) by [j, j+1). */
export interface GameMap {
  size: number;
  terrain: Uint8Array;
  blocked: Uint8Array;
  /** Connected-area label per tile, 0 when blocked. Equal labels are mutually reachable. */
  region: Int32Array;
  /** Distance in tiles from each tile to the middle of the closest river, as if every river had the same width. By the sea, it is counted from just off the shore. */
  riverDist: Float32Array;
  nodes: ResourceNode[];
  peaks: Peak[];
  /** Where animals graze at the start, and where new ones settle. */
  herds: { kind: AnimalKind; x: number; z: number }[];
  land: Land;
  /** Streets: 0 is none, 1 a street, 2 a street with a drain. */
  paved?: Uint8Array;
  /** Canals: 0 is none, 1 a dry one, 2 one with water. */
  canals?: Uint8Array;
  /** 1 where a canal keeps the ground moist. */
  moist?: Uint8Array;
  /** Middle of the starting village. */
  spawn: { x: number; z: number };
}

/** The map was 96 tiles wide at first. That landscape is unchanged, and lies in the middle of today's map. */
export const CORE_SIZE = 96;
export const CORE_OFFSET = 60;
/** Five times the land of the first map. */
export const MAP_SIZE = CORE_SIZE + 2 * CORE_OFFSET;
const RIVER_HALF_WIDTH = 3.6;
/** Counted from the edge of the core, like every place in the generator. */
const FORDS = [-36, 24, 70, 126];
const VILLAGE_Z = 48;
/** Land this close to the river goes under water every year. */
export const FLOOD_REACH = 9.6;
/** Land this close to the river is moist enough to farm. */
export const PLAIN_REACH = 15;

/** `peaks` are those a saved village kept; a new map gets its own. */
export function generateMap(seed: number, saved?: Peak[], land = VALLEY): GameMap {
  const size = MAP_SIZE;
  const core = CORE_SIZE;
  const from = -CORE_OFFSET;
  const to = size - CORE_OFFSET;
  const tile = (x: number, z: number) => (z + CORE_OFFSET) * size + x + CORE_OFFSET;
  const rng = createRng(seed);
  const terrain = new Uint8Array(size * size);
  const blocked = new Uint8Array(size * size);
  const riverDist = new Float32Array(size * size);
  const nodes: ResourceNode[] = [];
  const riverX = (z: number) => core * 0.68 + (noise(z / 20, 0.5, seed) - 0.5) * land.wave;
  const secondX = (z: number) => core * 0.68 - 42 + (noise(z / 20, 7.5, seed) - 0.5) * land.wave;
  /** From a point to the middle of the nearest water. In the sea it is 0. */
  const toWater = (x: number, z: number) => {
    const d = x - riverX(z);
    if (land.water === 'coast') return Math.max(0, -d);
    return land.water === 'streams' ? Math.min(Math.abs(d), Math.abs(x - secondX(z))) : Math.abs(d);
  };
  const fords = land.water === 'coast' ? [] : FORDS;
  const village = { x: Math.floor(riverX(VILLAGE_Z)) - 17, z: VILLAGE_Z };
  const herds: GameMap['herds'] = [];
  const peaks = saved ?? raisePeaks(seed, size, land.hills, (x, z) => toWater(x - CORE_OFFSET, z - CORE_OFFSET), { x: village.x + CORE_OFFSET, z: village.z + CORE_OFFSET });
  const steep = new Uint8Array(size * size);
  for (const p of peaks) {
    for (let z = Math.max(0, Math.floor(p.z - p.r)); z <= Math.min(size - 1, p.z + p.r); z++) {
      for (let x = Math.max(0, Math.floor(p.x - p.r)); x <= Math.min(size - 1, p.x + p.r); x++) {
        if (onPeak([p], x, z)) steep[z * size + x] = blocked[z * size + x] = 1;
      }
    }
  }
  const add = (kind: NodeKind, x: number, z: number) => {
    blocked[tile(x, z)] = 1;
    const luck = rng();
    const s: Size = luck < 0.4 ? 0 : luck < 0.75 ? 1 : 2;
    nodes.push({ id: nodes.length + 1, kind, x: x + CORE_OFFSET, z: z + CORE_OFFSET, size: s, amount: NODES[kind].amounts[s], fell: NODES[kind].fell?.[s] ?? 0 });
  };

  for (let z = from; z < to; z++) {
    const ford = fords.some((f) => Math.abs(z - f) <= 2);
    for (let x = from; x < to; x++) {
      const i = tile(x, z);
      // A wider or narrower river moves its banks; everything else is counted from the bank.
      const dist = toWater(x + 0.5, z) + (RIVER_HALF_WIDTH - land.half);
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
      const dryness = dist / 32 + noise(x / 9, z / 9, seed + 1) * 0.45 + land.dry;
      // Far out, rain in the hills keeps some meadows green.
      const meadow = dist > 62 && noise(x / 16, z / 16, seed + 3) > 0.62;
      terrain[i] = dryness > 0.62 && !meadow ? Terrain.Dry : Terrain.Grass;

      const nearVillage = (x - village.x) ** 2 + (z - village.z) ** 2 < 17 ** 2;
      const nearFord = dist < 9 && fords.some((f) => Math.abs(z - f) <= 4);
      const density = noise(x / 7, z / 7, seed + 2);
      if (!steep[i] && !nearVillage && !nearFord && density > land.woods && rng() < (density - (land.woods - 0.12)) * 1.7) add('tree', x, z);
    }
  }

  /** Scatter a cluster on the free land tiles closest to a point. */
  const scatter = (cx: number, cz: number, count: number, gap: number, put: (x: number, z: number) => void) => {
    const spots: { x: number; z: number; d: number }[] = [];
    for (let z = Math.max(from + 1, cz - 7); z <= Math.min(to - 2, cz + 7); z++) {
      for (let x = Math.max(from + 1, cx - 7); x <= Math.min(to - 2, cx + 7); x++) {
        const i = tile(x, z);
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
    scatter(cx, cz, count, gap, (x, z) => herds.push({ kind, x: x + CORE_OFFSET, z: z + CORE_OFFSET }));
  // Every village starts with everything it needs in walking distance.
  const { x: vx, z: vz } = village;
  const bank = (z: number) => Math.floor(riverX(z) - land.half) - 2;
  cluster('tree', vx - 9, vz - 8, 16, 1);
  cluster('tree', vx + 1, vz + 14, 10, 1);
  cluster('bush', vx - 4, vz + 8, 6, 2);
  cluster('clay', bank(vz - 11), vz - 11, 5, 2);
  cluster('copper', vx - 14, vz - 1, 7, 2);
  cluster('stone', vx + 5, vz - 11, 8, 2);
  // Richer ground further out, on both sides of the river.
  cluster('stone', 12, 34, 9, 2);
  cluster('stone', core - 10, 80, 9, 2);
  cluster('copper', 12, 80, 8, 2);
  cluster('clay', bank(82), 82, 6, 2);
  cluster('bush', core - 9, 20, 8, 2);
  cluster('copper', core - 8, 60, 8, 2);
  // Animals come last, so they never start inside a rock.
  herd('goat', vx - 11, vz + 8, 6, 2);
  herd('pig', vx - 6, vz - 15, 5, 2);
  herd('goat', 14, 16, 6, 2);
  herd('pig', core - 10, 34, 5, 2);
  herd('tiger', vx - 20, vz - 22, 2, 3);
  herd('lion', vx - 22, vz + 25, 2, 3);
  herd('elephant', vx - 4, vz + 27, 3, 4);
  herd('elephant', core - 12, 48, 3, 4);
  // The wide country around the core: each stretch of land has something worth the walk.
  const STEP = 20;
  for (let z = from + STEP / 2; z < to; z += STEP) {
    for (let x = from + STEP / 2; x < to; x += STEP) {
      if (x > 0 && z > 0 && x < core && z < core) continue;
      const cx = Math.floor(x + (rng() - 0.5) * 9);
      const cz = Math.floor(z + (rng() - 0.5) * 9);
      const find = rng();
      const kind: NodeKind = find < 0.3 ? 'stone' : find < 0.52 ? 'copper' : find < 0.78 ? 'bush' : 'tree';
      cluster(kind, cx, cz, 6 + Math.floor(rng() * 6), kind === 'tree' ? 1 : 2);
      if (Math.abs(x - riverX(z)) < STEP) cluster('clay', bank(cz), cz, 5, 2);
      const life = rng();
      if (life < 0.09) herd('goat', cx, cz + 6, 5, 2);
      else if (life < 0.17) herd('pig', cx, cz + 6, 4, 2);
      else if (life < 0.21) herd('tiger', cx, cz + 6, 2, 3);
      else if (life < 0.25) herd('lion', cx, cz + 6, 2, 3);
      else if (life < 0.3) herd('elephant', cx, cz + 6, 3, 4);
    }
  }
  // Life in the river: shoals in the middle, and a crocodile here and there, never right beside the village.
  for (let z = from + 4; z < to - 4; z += 9) {
    if (fords.some((f) => Math.abs(z - f) <= 5)) continue;
    const middle = Math.floor(riverX(z));
    const luck = rng();
    const far = Math.abs(z - vz) > 16;
    if (far && luck < 0.3 && land.water === 'river') herds.push({ kind: 'crocodile', x: middle + (luck < 0.15 ? 2 : -2) + CORE_OFFSET, z: z + CORE_OFFSET });
    else {
      const kind = luck > 0.7 ? 'bigFish' : 'fish';
      for (let i = 0; i < (kind === 'fish' ? 3 : 2); i++) herds.push({ kind, x: middle + (i % 2) + CORE_OFFSET, z: z + i + CORE_OFFSET });
    }
  }

  // Gold came last, with its own luck, so that the rest of the land stays as it was. One vein lies near the village.
  const chance = createRng(seed * 17 + 3);
  const vein = (cx: number, cz: number, count: number) => {
    const spots: { x: number; z: number; d: number }[] = [];
    for (let z = Math.max(from + 1, cz - 9); z <= Math.min(to - 2, cz + 9); z++) {
      for (let x = Math.max(from + 1, cx - 9); x <= Math.min(to - 2, cx + 9); x++) {
        if (blocked[tile(x, z)] || terrain[tile(x, z)] > Terrain.Dry || (x - village.x) ** 2 + (z - village.z) ** 2 < 12 ** 2) continue;
        if (herds.some((h) => h.x === x + CORE_OFFSET && h.z === z + CORE_OFFSET)) continue;
        spots.push({ x, z, d: (x - cx) ** 2 + (z - cz) ** 2 + chance() * 5 });
      }
    }
    const placed: { x: number; z: number }[] = [];
    for (const s of spots.sort((a, b) => a.d - b.d || a.z - b.z || a.x - b.x)) {
      if (placed.length >= count) break;
      if (placed.some((p) => Math.max(Math.abs(p.x - s.x), Math.abs(p.z - s.z)) < 2)) continue;
      placed.push(s);
      blocked[tile(s.x, s.z)] = 1;
      const luck = chance();
      const big: Size = luck < 0.4 ? 0 : luck < 0.75 ? 1 : 2;
      nodes.push({ id: nodes.length + 1, kind: 'gold', x: s.x + CORE_OFFSET, z: s.z + CORE_OFFSET, size: big, amount: NODES.gold.amounts[big], fell: 0 });
    }
  };
  vein(vx - 16, vz + 7, 4);
  for (let i = 0; i < land.gold; i++) vein(Math.floor(from + 8 + chance() * (size - 16)), Math.floor(from + 8 + chance() * (size - 16)), 3 + Math.floor(chance() * 3));

  return {
    size,
    land,
    peaks,
    terrain,
    blocked,
    region: labelRegions(blocked, size),
    riverDist,
    nodes,
    herds,
    spawn: { x: village.x + CORE_OFFSET + 0.5, z: village.z + CORE_OFFSET + 0.5 },
  };
}

/** Short rows of hills: one across each corner of the map, and a few in the open country. */
function raisePeaks(seed: number, size: number, hills: number, toWater: (x: number, z: number) => number, village: { x: number; z: number }): Peak[] {
  const rng = createRng(seed * 13 + 5);
  const peaks: Peak[] = [];
  const row = (cx: number, cz: number, angle: number, count: number) => {
    const list: Peak[] = [];
    for (let i = 0; i < count; i++) {
      const t = (i - (count - 1) / 2) * 4.6;
      const middle = 1 - Math.abs(i - (count - 1) / 2) / count;
      list.push({
        x: cx + Math.cos(angle) * t + (rng() - 0.5) * 1.6,
        z: cz + Math.sin(angle) * t + (rng() - 0.5) * 1.6,
        r: 3.2 + middle * 1.6 + rng() * 0.6,
        h: 2.4 + middle * 2.6 + rng() * 1.2,
      });
    }
    const fits = list.every((p) =>
      p.x > p.r + 2 && p.z > p.r + 2 && p.x < size - p.r - 2 && p.z < size - p.r - 2 &&
      toWater(p.x, p.z) > p.r + 9 && Math.hypot(p.x - village.x, p.z - village.z) > 27 &&
      !peaks.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < 17));
    if (fits) peaks.push(...list);
    return fits;
  };
  const near = 17;
  const far = size - near;
  row(near, near, -Math.PI / 4, 5);
  row(far, far, -Math.PI / 4, 5);
  row(near, far, Math.PI / 4, 5);
  row(far, near, Math.PI / 4, 5);
  for (let tries = 0, rows = 0; tries < 60 + (hills - 7) * 8 && rows < hills; tries++) {
    if (row(rng() * size, rng() * size, rng() * Math.PI, 3 + Math.floor(rng() * 3))) rows++;
  }
  return peaks;
}

/** True for land that was already there on the first, smaller map. */
export const inCore = (p: { x: number; z: number }) =>
  p.x >= CORE_OFFSET && p.z >= CORE_OFFSET && p.x < CORE_OFFSET + CORE_SIZE && p.z < CORE_OFFSET + CORE_SIZE;

/** Moves everything in a save from the first map to its place on the big one. */
export function moveToBigMap<T>(value: T): T {
  if (Array.isArray(value)) return value.map(moveToBigMap) as T;
  if (!value || typeof value !== 'object') return value;
  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(value)) {
    if (typeof v !== 'number') out[key] = moveToBigMap(v);
    else if (key === 'x' || key === 'z' || key === 'prevX' || key === 'prevZ') out[key] = v + CORE_OFFSET;
    // A tile number.
    else if (key === 'spot' && v >= 0) out[key] = (Math.floor(v / CORE_SIZE) + CORE_OFFSET) * MAP_SIZE + (v % CORE_SIZE) + CORE_OFFSET;
    else out[key] = v;
  }
  return out as T;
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
