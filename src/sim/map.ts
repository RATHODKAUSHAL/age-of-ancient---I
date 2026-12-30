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
  /** How many of the herds, and of the nodes, belong to the valley around the village. They come first. */
  valleyHerds: number;
  /** Where other cities stand, and the beaten tracks between all of them. The village itself is number 0. */
  cities: { x: number; z: number }[];
  tracks: Track[];
}

/** A way between two cities, as points on open ground. */
export interface Track {
  a: number;
  b: number;
  points: { x: number; z: number }[];
}

/** The map was 96 tiles wide at first, and later 216. Both landscapes are unchanged, one inside the other, in the middle of today's map. */
export const CORE_SIZE = 96;
const VALLEY_OFFSET = 60;
export const VALLEY_SIZE = CORE_SIZE + 2 * VALLEY_OFFSET;
/** Where the valley begins on the map. */
export const VALLEY_START = 234;
export const CORE_OFFSET = VALLEY_START + VALLEY_OFFSET;
/** Ten times the land of the valley. */
export const MAP_SIZE = VALLEY_SIZE + 2 * VALLEY_START;
const RIVER_HALF_WIDTH = 3.6;
/** Counted from the edge of the core, like every place in the generator. */
const FORDS = [-270, -215, -160, -100, -36, 24, 70, 126, 185, 240, 300, 352];
const VILLAGE_Z = 48;
/** Land this close to the river goes under water every year. */
export const FLOOD_REACH = 9.6;
/** Land this close to the river is moist enough to farm. */
export const PLAIN_REACH = 15;

const inValley = (x: number, z: number) => x >= -VALLEY_OFFSET && z >= -VALLEY_OFFSET && x < CORE_SIZE + VALLEY_OFFSET && z < CORE_SIZE + VALLEY_OFFSET;

/** `saved` are the mountains a village kept: all of them, or only those `ofValley`. A new map gets its own. */
export function generateMap(seed: number, saved?: Peak[], land = VALLEY, ofValley = false): GameMap {
  if (saved) return makeMap(seed, saved, land, ofValley);
  let made = drawn.find((d) => d.seed === seed && d.land === land);
  if (!made) {
    made = { seed, land, map: makeMap(seed, undefined, land, false) };
    drawn = [made, ...drawn.slice(0, 1)];
  }
  const { map } = made;
  return { ...map, blocked: map.blocked.slice(), region: map.region.slice(), nodes: map.nodes.map((n) => ({ ...n })), herds: map.herds.slice(), peaks: map.peaks.slice() };
}
/** The last maps that were made. Playing again on the same land need not wait for it. */
let drawn: { seed: number; land: Land; map: GameMap }[] = [];

function makeMap(seed: number, saved: Peak[] | undefined, land: Land, ofValley: boolean): GameMap {
  const size = MAP_SIZE;
  const core = CORE_SIZE;
  // The valley comes first, exactly as it was when it was the whole map. Then the wide country around it.
  let from = -VALLEY_OFFSET;
  let to = core + VALLEY_OFFSET;
  const tile = (x: number, z: number) => (z + CORE_OFFSET) * size + x + CORE_OFFSET;
  let rng = createRng(seed);
  const terrain = new Uint8Array(size * size);
  const blocked = new Uint8Array(size * size);
  const riverDist = new Float32Array(size * size);
  const nodes: ResourceNode[] = [];
  const known: [Map<number, number>, Map<number, number>] = [new Map(), new Map()];
  /** Where the middle of a river is, remembered because every tile of a row asks. */
  const course = (n: 0 | 1, z: number) => {
    let x = known[n].get(z);
    if (x === undefined) known[n].set(z, (x = core * 0.68 - n * 42 + (noise(z / 20, n ? 7.5 : 0.5, seed) - 0.5) * land.wave));
    return x;
  };
  const riverX = (z: number) => course(0, z);
  const secondX = (z: number) => course(1, z);
  /** From a point to the middle of the nearest water. In the sea it is 0. */
  const toWater = (x: number, z: number) => {
    const d = x - riverX(z);
    if (land.water === 'coast') return Math.max(0, -d);
    return land.water === 'streams' ? Math.min(Math.abs(d), Math.abs(x - secondX(z))) : Math.abs(d);
  };
  const fords = land.water === 'coast' ? [] : FORDS;
  const village = { x: Math.floor(riverX(VILLAGE_Z)) - 17, z: VILLAGE_Z };
  const herds: GameMap['herds'] = [];
  const cities = placeCities(riverX, village, land.water);
  const nearCity = (x: number, z: number, reach: number) => cities.some((c) => (x - c.x) ** 2 + (z - c.z) ** 2 < reach ** 2);
  let peaks: Peak[];
  if (saved && !ofValley) peaks = saved;
  else {
    const middle = { x: village.x + VALLEY_OFFSET, z: village.z + VALLEY_OFFSET };
    peaks = saved ?? raisePeaks(seed, VALLEY_SIZE, land.hills, (x, z) => toWater(x - VALLEY_OFFSET, z - VALLEY_OFFSET), middle).map((p) => ({ ...p, x: p.x + VALLEY_START, z: p.z + VALLEY_START }));
    peaks = [...peaks, ...raiseRanges(seed, size, land.hills * 8, (x, z) => toWater(x - CORE_OFFSET, z - CORE_OFFSET), (x, z, r) => nearCity(x - CORE_OFFSET, z - CORE_OFFSET, r))];
  }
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

  let { woods } = land;
  const grow = (wanted: (x: number, z: number) => boolean, bare: (x: number, z: number) => boolean) => {
    for (let z = from; z < to; z++) {
      const ford = fords.some((f) => Math.abs(z - f) <= 2);
      for (let x = from; x < to; x++) {
        if (!wanted(x, z)) continue;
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
        const meadow = dryness > 0.62 && dist > 62 && noise(x / 16, z / 16, seed + 3) > 0.62;
        terrain[i] = dryness > 0.62 && !meadow ? Terrain.Dry : Terrain.Grass;

        const nearVillage = (x - village.x) ** 2 + (z - village.z) ** 2 < 17 ** 2;
        const nearFord = dist < 9 && fords.some((f) => Math.abs(z - f) <= 4);
        const density = noise(x / 7, z / 7, seed + 2);
        if (!steep[i] && !nearVillage && !bare(x, z) && !nearFord && density > woods && rng() < (density - (woods - 0.12)) * 1.7) add('tree', x, z);
      }
    }
  };
  grow(() => true, () => false);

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
  // The wide country: each stretch of land has something worth the walk.
  const STEP = 20;
  const spread = (skip: (x: number, z: number) => boolean) => {
    for (let z = from + STEP / 2; z < to; z += STEP) {
      for (let x = from + STEP / 2; x < to; x += STEP) {
        if (skip(x, z)) continue;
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
  };
  spread((x, z) => x > 0 && z > 0 && x < core && z < core);
  // Life in the river: shoals in the middle, and a crocodile here and there, never right beside the village.
  const stock = (skip: (z: number) => boolean) => {
    for (let z = from + 4; z < to - 4; z += 9) {
      if (skip(z)) continue;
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
  };
  stock(() => false);
  const valleyHerds = herds.length;

  // Gold came last, with its own luck, so that the rest of the land stays as it was. One vein lies near the village.
  const chance = createRng(seed * 17 + 3);
  let grazed = new Set(herds.map((h) => h.z * size + h.x));
  const vein = (cx: number, cz: number, count: number) => {
    const spots: { x: number; z: number; d: number }[] = [];
    for (let z = Math.max(from + 1, cz - 9); z <= Math.min(to - 2, cz + 9); z++) {
      for (let x = Math.max(from + 1, cx - 9); x <= Math.min(to - 2, cx + 9); x++) {
        if (blocked[tile(x, z)] || terrain[tile(x, z)] > Terrain.Dry || (x - village.x) ** 2 + (z - village.z) ** 2 < 12 ** 2) continue;
        if (grazed.has(tile(x, z))) continue;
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
  for (let i = 0; i < land.gold; i++) vein(Math.floor(from + 8 + chance() * (VALLEY_SIZE - 16)), Math.floor(from + 8 + chance() * (VALLEY_SIZE - 16)), 3 + Math.floor(chance() * 3));

  // The country around the valley, with its own luck.
  from = -CORE_OFFSET;
  to = size - CORE_OFFSET;
  rng = createRng(seed * 29 + 11);
  const valleyNodes = nodes.length;
  // Woods are thinner out there, or there would be too much to keep in mind.
  woods = land.woods + 0.07;
  grow((x, z) => !inValley(x, z), (x, z) => nearCity(x, z, CITY_REACH));
  const { tracks, beaten } = beatTracks(size, terrain, steep, [village, ...cities].map((c) => ({ x: c.x + CORE_OFFSET, z: c.z + CORE_OFFSET })));
  // Carts keep a way open through the woods.
  const cleared = nodes.splice(valleyNodes).filter((n) => {
    if (beaten[n.z * size + n.x]) blocked[n.z * size + n.x] = 0;
    return !beaten[n.z * size + n.x];
  });
  for (const n of cleared) {
    n.id = nodes.length + 1;
    nodes.push(n);
  }
  // Nothing else grows on the tracks, or where a city stands.
  const kept: number[] = [];
  for (let i = 0; i < beaten.length; i++) if (!blocked[i] && (beaten[i] || nearCity((i % size) - CORE_OFFSET, Math.floor(i / size) - CORE_OFFSET, CITY_REACH))) kept.push(i);
  for (const i of kept) blocked[i] = 1;
  spread((x, z) => inValley(x - 8, z - 8) || inValley(x + 8, z + 8) || inValley(x - 8, z + 8) || inValley(x + 8, z - 8));
  stock((z) => z > -VALLEY_OFFSET - 4 && z < core + VALLEY_OFFSET + 4);
  grazed = new Set(herds.map((h) => h.z * size + h.x));
  for (let i = 0; i < land.gold * 9; i++) {
    const [x, z] = [Math.floor(from + 12 + chance() * (size - 24)), Math.floor(from + 12 + chance() * (size - 24))];
    if (!inValley(x - 9, z - 9) && !inValley(x + 9, z + 9) && !inValley(x - 9, z + 9) && !inValley(x + 9, z - 9)) vein(x, z, 3 + Math.floor(chance() * 3));
  }
  for (const i of kept) blocked[i] = 0;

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
    valleyHerds,
    cities: cities.map((c) => ({ x: c.x + CORE_OFFSET, z: c.z + CORE_OFFSET })),
    tracks,
  };
}

/** Nothing grows this close to the middle of another city, so that it has room. */
export const CITY_REACH = 25;

/** The neighbours: up and down the river, out in the west, and beyond the river unless there is the sea. */
function placeCities(riverX: (z: number) => number, village: { x: number; z: number }, water: Land['water']) {
  const beside = (z: number) => ({ x: Math.floor(riverX(z)) - (water === 'streams' ? 74 : 28), z });
  const list = [beside(VILLAGE_Z - 172), beside(VILLAGE_Z + 178), { x: village.x - 180, z: VILLAGE_Z + 40 }];
  if (water !== 'coast') list.push({ x: Math.floor(riverX(VILLAGE_Z)) + 165, z: VILLAGE_Z - 45 });
  return list;
}

/** The land is measured in squares of this many tiles when looking for a way across it. */
const STRIDE = 4;

/** The shortest ways between all cities, around water and mountains and over the fords. */
function beatTracks(size: number, terrain: Uint8Array, steep: Uint8Array, cities: { x: number; z: number }[]): { tracks: Track[]; beaten: Uint8Array } {
  const wide = Math.floor(size / STRIDE);
  const at = (c: number) => ({ x: (c % wide) * STRIDE + 2, z: Math.floor(c / wide) * STRIDE + 2 });
  const free = (x: number, z: number) => terrain[z * size + x] !== Terrain.Water && !steep[z * size + x];
  const open = new Uint8Array(wide * wide);
  for (let c = 0; c < open.length; c++) {
    const p = at(c);
    if (free(p.x, p.z) && free(p.x - 1, p.z) && free(p.x + 1, p.z)) open[c] = 1;
  }
  const clear = (a: { x: number; z: number }, b: { x: number; z: number }) => {
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) * 2);
    for (let s = 0; s <= steps; s++) {
      const x = a.x + ((b.x - a.x) * s) / steps;
      const z = a.z + ((b.z - a.z) * s) / steps;
      if (!free(Math.floor(x - 0.7), Math.floor(z - 0.7)) || !free(Math.floor(x + 0.7), Math.floor(z + 0.7)) || !free(Math.floor(x + 0.7), Math.floor(z - 0.7)) || !free(Math.floor(x - 0.7), Math.floor(z + 0.7))) return false;
    }
    return true;
  };
  const cellOf = (p: { x: number; z: number }) => Math.floor(p.z / STRIDE) * wide + Math.floor(p.x / STRIDE);
  const tracks: Track[] = [];
  const beaten = new Uint8Array(size * size);
  for (let a = 0; a < cities.length; a++) {
    // Rings of equal effort around one city reach all the others: straight steps cost 5, slanted ones 7.
    const parent = new Int32Array(wide * wide).fill(-1);
    const cost = new Int32Array(wide * wide).fill(1 << 30);
    const rings: number[][] = Array.from({ length: 8 }, () => []);
    let left = 1;
    const reach = (n: number, from: number, effort: number) => {
      if (!open[n] || cost[n] <= effort) return;
      cost[n] = effort;
      parent[n] = from;
      rings[effort & 7].push(n);
      left++;
    };
    const start = cellOf(cities[a]);
    cost[start] = 0;
    rings[0].push(start);
    for (let d = 0; left; d++) {
      const ring = rings[d & 7];
      left -= ring.length;
      for (const c of ring) {
        if (cost[c] !== d) continue;
        const cx = c % wide;
        if (cx < 2 || cx > wide - 3 || c < wide * 2 || c >= wide * (wide - 2)) continue;
        const [e, w, n, s] = [open[c + 1], open[c - 1], open[c - wide], open[c + wide]];
        reach(c + 1, c, d + 5);
        reach(c - 1, c, d + 5);
        reach(c + wide, c, d + 5);
        reach(c - wide, c, d + 5);
        if (e && s) reach(c + wide + 1, c, d + 7);
        if (e && n) reach(c - wide + 1, c, d + 7);
        if (w && s) reach(c + wide - 1, c, d + 7);
        if (w && n) reach(c - wide - 1, c, d + 7);
      }
      ring.length = 0;
    }
    for (let b = a + 1; b < cities.length; b++) {
      let c = cellOf(cities[b]);
      if (parent[c] < 0) continue;
      const cells = [{ x: cities[b].x + 0.5, z: cities[b].z + 0.5 }];
      for (c = parent[c]; c >= 0 && parent[c] >= 0; c = parent[c]) cells.push({ x: at(c).x + 0.5, z: at(c).z + 0.5 });
      cells.push({ x: cities[a].x + 0.5, z: cities[a].z + 0.5 });
      cells.reverse();
      const points = [cells[0]];
      for (let i = 0; i < cells.length - 1;) {
        let next = i + 1;
        while (next + 1 < cells.length && next - i < 9 && clear(cells[i], cells[next + 1])) next++;
        points.push(cells[next]);
        i = next;
      }
      tracks.push({ a, b, points });
      for (let i = 1; i < points.length; i++) {
        const [p, q] = [points[i - 1], points[i]];
        const steps = Math.ceil(Math.hypot(q.x - p.x, q.z - p.z) * 2);
        for (let s = 0; s <= steps; s++) {
          const x = Math.floor(p.x + ((q.x - p.x) * s) / steps - 0.5);
          const z = Math.floor(p.z + ((q.z - p.z) * s) / steps - 0.5);
          for (const [dx, dz] of [[0, 0], [1, 0], [0, 1], [1, 1]]) if (x + dx < size && z + dz < size && x + dx >= 0 && z + dz >= 0) beaten[(z + dz) * size + x + dx] = 1;
        }
      }
    }
  }
  return { tracks, beaten };
}

/** Longer rows of hills in the country around the valley. */
function raiseRanges(seed: number, size: number, rows: number, toWater: (x: number, z: number) => number, nearCity: (x: number, z: number, r: number) => boolean): Peak[] {
  const rng = createRng(seed * 19 + 7);
  const peaks: Peak[] = [];
  const end = VALLEY_START + VALLEY_SIZE;
  for (let tries = 0, made = 0; tries < rows * 5 && made < rows; tries++) {
    const [cx, cz, angle, count] = [rng() * size, rng() * size, rng() * Math.PI, 3 + Math.floor(rng() * 6)];
    const list: Peak[] = [];
    for (let i = 0; i < count; i++) {
      const t = (i - (count - 1) / 2) * 4.6;
      const middle = 1 - Math.abs(i - (count - 1) / 2) / count;
      list.push({ x: cx + Math.cos(angle) * t + (rng() - 0.5) * 2, z: cz + Math.sin(angle) * t + (rng() - 0.5) * 2, r: 3.2 + middle * 2.2 + rng() * 0.8, h: 2.4 + middle * 3.6 + rng() * 1.4 });
    }
    const fits = list.every((p) =>
      p.x > p.r + 2 && p.z > p.r + 2 && p.x < size - p.r - 2 && p.z < size - p.r - 2 &&
      !(p.x > VALLEY_START - p.r - 3 && p.z > VALLEY_START - p.r - 3 && p.x < end + p.r + 3 && p.z < end + p.r + 3) &&
      toWater(p.x, p.z) > p.r + 9 && !nearCity(p.x, p.z, 38) && !peaks.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < 17));
    if (!fits) continue;
    peaks.push(...list);
    made++;
  }
  return peaks;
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

/** True for land that was already there on the map before this one. */
export const isValley = (p: { x: number; z: number }) =>
  p.x >= VALLEY_START && p.z >= VALLEY_START && p.x < VALLEY_START + VALLEY_SIZE && p.z < VALLEY_START + VALLEY_SIZE;

/** Moves everything in a save from a map that was `size` tiles wide to its place on the big one. */
export function moveToBigMap<T>(value: T, size = CORE_SIZE): T {
  const by = (MAP_SIZE - size) / 2;
  if (Array.isArray(value)) return value.map((v) => moveToBigMap(v, size)) as T;
  if (!value || typeof value !== 'object') return value;
  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(value)) {
    if (typeof v !== 'number') out[key] = moveToBigMap(v, size);
    else if (key === 'x' || key === 'z' || key === 'prevX' || key === 'prevZ') out[key] = v + by;
    // A tile number.
    else if (key === 'spot' && v >= 0) out[key] = (Math.floor(v / size) + by) * MAP_SIZE + (v % size) + by;
    else out[key] = v;
  }
  return out as T;
}

let stack = new Int32Array(0);

/** Gives all free tiles joined to `start` a label. */
function flood(blocked: Uint8Array, region: Int32Array, size: number, start: number, label: number): void {
  if (stack.length < region.length) stack = new Int32Array(region.length);
  let top = 0;
  region[start] = label;
  stack[top++] = start;
  const last = size * (size - 1);
  while (top) {
    const i = stack[--top];
    const x = i % size;
    if (x > 0 && !blocked[i - 1] && region[i - 1] !== label) { region[i - 1] = label; stack[top++] = i - 1; }
    if (x < size - 1 && !blocked[i + 1] && region[i + 1] !== label) { region[i + 1] = label; stack[top++] = i + 1; }
    if (i >= size && !blocked[i - size] && region[i - size] !== label) { region[i - size] = label; stack[top++] = i - size; }
    if (i < last && !blocked[i + size] && region[i + size] !== label) { region[i + size] = label; stack[top++] = i + size; }
  }
}

/** Finds out from nothing which tiles can be reached from each other. For small changes there is `relabel`. */
export function labelRegions(blocked: Uint8Array, size: number): Int32Array {
  const region = new Int32Array(size * size);
  let label = 0;
  for (let start = 0; start < region.length; start++) if (!blocked[start] && !region[start]) flood(blocked, region, size, start, ++label);
  return region;
}

/** How far around a change it looks, step by step, before it looks at the whole map. */
const NEAR = [24, 90];

/** Call whenever `blocked` changed inside a rectangle. It looks at the whole map only when great stretches of land were cut in two or joined. */
export function relabel(map: Pick<GameMap, 'size' | 'blocked' | 'region'>, r: { x: number; z: number; w: number; d: number }): void {
  for (const reach of NEAR) if (relabelNear(map, r, reach)) return;
  map.region = labelRegions(map.blocked, map.size);
}

/** Labels the land in a window around the change. False if that is not enough to know what is joined to what. */
function relabelNear({ size, blocked, region }: Pick<GameMap, 'size' | 'blocked' | 'region'>, r: { x: number; z: number; w: number; d: number }, reach: number): boolean {
  const [ax, az, bx, bz] = [Math.max(0, r.x - reach), Math.max(0, r.z - reach), Math.min(size - 1, r.x + r.w + reach), Math.min(size - 1, r.z + r.d + reach)];
  const [x0, z0, x1, z1] = [Math.max(0, r.x - 1), Math.max(0, r.z - 1), Math.min(size - 1, r.x + r.w), Math.min(size - 1, r.z + r.d)];
  const wide = bx - ax + 1;
  const seen = new Uint8Array(wide * (bz - az + 1));
  const inside = (x: number, z: number) => x >= r.x && x < r.x + r.w && z >= r.z && z < r.z + r.d;
  const patches: { tiles: number[]; label: number }[] = [];
  const known = new Set<number>();
  for (let sz = z0; sz <= z1; sz++) {
    for (let sx = x0; sx <= x1; sx++) {
      if (blocked[sz * size + sx] || seen[(sz - az) * wide + sx - ax]) continue;
      const tiles = [sz * size + sx];
      seen[(sz - az) * wide + sx - ax] = 1;
      // The label of the land outside the window that this patch belongs to. 0 for a patch that ends inside it.
      let label = 0;
      for (let q = 0; q < tiles.length; q++) {
        const x = tiles[q] % size;
        const z = (tiles[q] - x) / size;
        if (((x === ax && ax) || (z === az && az) || (x === bx && bx < size - 1) || (z === bz && bz < size - 1)) && !inside(x, z)) {
          if (label && label !== region[tiles[q]]) return false;
          label = region[tiles[q]];
        }
        for (let k = 0; k < 4; k++) {
          const nx = x + (k === 0 ? 1 : k === 1 ? -1 : 0);
          const nz = z + (k === 2 ? 1 : k === 3 ? -1 : 0);
          if (nx < ax || nz < az || nx > bx || nz > bz || blocked[nz * size + nx]) continue;
          const i = (nz - az) * wide + nx - ax;
          if (seen[i]) continue;
          seen[i] = 1;
          tiles.push(nz * size + nx);
        }
      }
      if (label) {
        // Two patches of what was one land may still meet somewhere further out.
        if (known.has(label)) return false;
        known.add(label);
      }
      patches.push({ tiles, label });
    }
  }
  let next = 0;
  for (const { tiles, label } of patches) {
    let mark = label;
    if (!mark) {
      if (!next) for (const n of region) if (n > next) next = n;
      mark = ++next;
    }
    for (const i of tiles) region[i] = mark;
  }
  for (let z = r.z; z < r.z + r.d; z++) for (let x = r.x; x < r.x + r.w; x++) if (blocked[z * size + x]) region[z * size + x] = 0;
  return true;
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
