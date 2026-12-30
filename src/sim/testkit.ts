/** Helpers shared by the tests. Not part of the game. */
import { expect } from 'vitest';
import { type BuildingKind, BUILDINGS, larder, type NodeKind } from './defs';
import { isWalkable, type ResourceNode } from './map';
import { type Building, type Unit, World, type WorldSave } from './world';

export function run(world: World, seconds: number, each?: () => void) {
  for (let i = 0; i < seconds * 20; i++) {
    if (each && i % 20 === 0) each();
    world.step();
    for (const u of world.units) {
      if (!isWalkable(world.map, u.x, u.z)) throw new Error(`unit ${u.id} is inside an obstacle`);
    }
    for (const [r, n] of Object.entries(world.stock)) if (n < 0) throw new Error(`${r} went negative`);
  }
}

export function nearestNode(world: World, kind: NodeKind) {
  const { spawn } = world.map;
  return [...world.nodes.values()]
    .filter((n) => n.kind === kind)
    .sort((a, b) => Math.hypot(a.x - spawn.x, a.z - spawn.z) - Math.hypot(b.x - spawn.x, b.z - spawn.z))[0];
}

export function send(world: World, units: Unit[], kind: NodeKind) {
  const node = nearestNode(world, kind);
  if (node) world.issue({ type: 'work', unitIds: units.map((u) => u.id), target: 'node', id: node.id });
}

/** Closest valid place for a building, optionally insisting on dry or flooded land. */
export function findPlace(world: World, kind: BuildingKind, flooded?: boolean) {
  const { spawn } = world.map;
  const { w, d } = BUILDINGS[kind];
  let best: { x: number; z: number } | null = null;
  let bestDist = Infinity;
  for (let z = Math.floor(spawn.z) - 42; z < spawn.z + 42; z++) {
    for (let x = Math.floor(spawn.x) - 42; x < spawn.x + 42; x++) {
      const dist = Math.hypot(x - spawn.x, z - spawn.z);
      if (dist < 6 || dist >= bestDist || world.placementProblem(kind, x, z)) continue;
      if (flooded !== undefined && world.inFloodZone({ x, z, w, d }) !== flooded) continue;
      // Leave a lane so the village never walls itself in.
      const crowded = [...world.buildings.values()].some(
        (b) => x < b.x + b.w + 1 && x + w + 1 > b.x && z < b.z + b.d + 1 && z + d + 1 > b.z,
      );
      if (crowded) continue;
      best = { x, z };
      bestDist = dist;
    }
  }
  return best;
}

export function build(world: World, units: Unit[], kind: BuildingKind, flooded?: boolean): Building {
  const place = findPlace(world, kind, flooded)!;
  world.issue({ type: 'build', unitIds: units.map((u) => u.id), kind, ...place });
  world.step();
  return [...world.buildings.values()].find((b) => b.x === place.x && b.z === place.z)!;
}

/** Plenty of everything, and every building allowed. */
export const rich = (world: World) => {
  world.progress.state.age = 4;
  Object.assign(world.stock, { food: 5000, wood: 5000, stone: 5000, clay: 5000, bricks: 5000, pottery: 500, copper: 5000, gold: 500, cotton: 500, cloth: 500, beads: 500, bangles: 500, vessels: 500 });
};

/** One decision of a simple player, using only the commands a real player has. Call once a second. */
export function playerTurn(world: World) {
  const sites = () => [...world.buildings.values()];
  const count = (kind: BuildingKind) => sites().filter((b) => b.kind === kind).length;
  const wants: [BuildingKind, boolean][] = [
    ['farm', count('farm') < 1],
    ['brickyard', count('brickyard') < 1],
    ['house', count('house') < 5 && world.units.length >= world.housing - 2],
    ['farm', count('farm') < 3 && world.units.length > 10],
    ['greatBath', count('greatBath') < 1],
  ];
  const open = sites().find((b) => b.progress < 1 || b.hp < 100);
  const next = wants.find(([, wanted]) => wanted)?.[0];
  if (open) {
    const helpers = world.units.filter((u) => u.task.type !== 'build').slice(-3);
    const building = world.units.filter((u) => u.task.type === 'build').length;
    if (building < 3) world.issue({ type: 'work', unitIds: helpers.map((u) => u.id), target: 'building', id: open.id });
  } else if (next && world.canAfford(BUILDINGS[next].cost)) {
    const place = findPlace(world, next, next === 'farm' ? undefined : false);
    if (place) world.issue({ type: 'build', unitIds: world.units.slice(-3).map((u) => u.id), kind: next, ...place });
  }
  const store = sites().find((b) => b.kind === 'center')!;
  if (!store.queue && world.units.length < Math.min(18, world.housing) && larder(world.stock) > 90) world.issue({ type: 'train', id: store.id });

  for (const u of world.units.filter((u) => u.task.type === 'idle')) {
    const at = (kind: BuildingKind) => sites().find((b) => b.kind === kind && b.progress >= 1 && world.workersAt(b.id) < 3);
    const busy = (kind: NodeKind) => world.units.filter((o) => o.task.type === 'gather' && o.task.kind === kind).length;
    const farm = at('farm');
    const yard = at('brickyard');
    if (farm) world.issue({ type: 'work', unitIds: [u.id], target: 'building', id: farm.id });
    else if (yard && world.stock.clay > 10 && world.workersAt(yard.id) < 2) world.issue({ type: 'work', unitIds: [u.id], target: 'building', id: yard.id });
    else {
      const kinds: NodeKind[] = ['bush', 'tree', 'clay', 'copper', 'stone'];
      send(world, [u], kinds.sort((a, b) => busy(a) - busy(b))[0]);
    }
    world.step();
  }
}

export function expectGreatBath(seed: number) {
  const world = new World(seed);
  world.progress.state.age = 4;
  let done = 0;
  run(world, 1500, () => {
    if (!done && world.has('greatBath')) done = world.seconds;
    if (!done) playerTurn(world);
  });
  expect(done, JSON.stringify({ stock: world.stock, people: world.units.length })).toBeGreaterThan(300);
}

/** What a village looked like when the map was `size` tiles wide: every node was stored, and each place counted from another corner. */
export function asBefore(world: World, size: number): WorldSave {
  const by = (world.map.size - size) / 2;
  const old = JSON.parse(JSON.stringify({ ...world.save(), nodes: [...world.nodes.values()] }, (key, v) => {
    if (typeof v !== 'number') return v;
    if (['x', 'z', 'prevX', 'prevZ'].includes(key)) return v - by;
    if (key === 'spot' && v >= 0) return (Math.floor(v / world.map.size) - by) * size + (v % world.map.size) - by;
    return v;
  })) as WorldSave;
  const inside = (p: { x: number; z: number }) => p.x >= 0 && p.z >= 0 && p.x < size && p.z < size;
  // The numbers of nodes were others then.
  old.nodes = (old.nodes as ResourceNode[]).filter(inside).map((n) => ({ ...n, id: n.id + 5000 }));
  for (const u of old.units) if (u.task.type === 'gather') u.task.id += 5000;
  old.wildlife!.animals = old.wildlife!.animals.filter((a) => inside(a.home));
  delete old.wildlife!.woken;
  old.peaks = old.peaks!.filter(inside);
  if (size === 96) {
    delete old.size;
    delete old.peaks;
  } else old.size = size;
  return old;
}
