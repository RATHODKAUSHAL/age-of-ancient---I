import { describe, expect, it } from 'vitest';
import { larder, ANIMALS, type AnimalKind, BUILDINGS, FIGHTERS, GUARD_KINDS, PREDATORS } from './defs';
import { isWalkable, onPeak, Terrain, tileAt } from './map';
import { findPath } from './pathfinding';
import { build, rich, run } from './testkit';
import { type Building, World } from './world';

const center = (world: World) => [...world.buildings.values()].find((b) => b.kind === 'center')!;
const roomy = (seed = 5) => {
  const world = new World(seed);
  world.raids.setOn(false);
  rich(world);
  return world;
};
const raise = (world: World, kind: 'guardhouse') => {
  const b = build(world, world.units, kind, false);
  run(world, 40);
  expect(b.progress).toBe(1);
  return b;
};
/** A place to bridge the river near the village. */
const crossing = (world: World) => {
  const { spawn, size } = world.map;
  for (let dz = 0; dz < 30; dz++) {
    for (let x = Math.floor(spawn.x); x < size - 8; x++) {
      const z = Math.floor(spawn.z) - 6 + dz;
      if (world.map.terrain[z * size + x] === Terrain.Water && !world.placementProblem('bridge', x - 4, z)) return { x: x - 4, z };
    }
  }
  throw new Error('no crossing');
};

describe('new people', () => {
  it('come from the main building for 10 food, in under a second each', () => {
    const world = new World(5);
    const food = world.stock.food;
    for (let i = 0; i < 4; i++) world.issue({ type: 'train', id: center(world).id });
    world.step();
    expect(world.stock.food).toBe(food - 40);
    run(world, 4);
    expect(world.units.length).toBe(10);
  });

  it('cannot come from a storehouse', () => {
    const world = roomy();
    const store = build(world, world.units, 'storehouse', false);
    run(world, 30);
    world.issue({ type: 'train', id: store.id });
    run(world, 3);
    expect(world.units.length).toBe(6);
  });

  it('train as soldiers for the promised price, 5 to 10 seconds each', () => {
    expect(BUILDINGS.guardhouse.cost).toEqual({ food: 20, wood: 10 });
    expect(FIGHTERS.swordsman.cost).toEqual({ food: 10, wood: 10 });
    expect(FIGHTERS.spearman.cost).toEqual({ food: 10, wood: 15 });
    expect(FIGHTERS.horseman.cost).toEqual({ food: 20, wood: 20 });
    for (const kind of GUARD_KINDS) {
      expect(FIGHTERS[kind].time).toBeGreaterThanOrEqual(5);
      expect(FIGHTERS[kind].time).toBeLessThanOrEqual(10);
    }
  });

  it('stand in a block of their own kind, at home and after a march', () => {
    const world = roomy();
    const house = raise(world, 'guardhouse');
    const kinds = ['swordsman', 'spearman', 'horseman'] as const;
    for (let i = 0; i < 12; i++) world.issue({ type: 'draft', id: house.id, kind: kinds[i % 3] });
    run(world, 110);
    const soldiers = world.units.filter((u) => u.kind !== 'villager');
    expect(soldiers.length).toBe(12);
    const inBlocks = () => {
      for (const u of soldiers) {
        const [nearest] = soldiers.filter((o) => o !== u).sort((a, b) => Math.hypot(a.x - u.x, a.z - u.z) - Math.hypot(b.x - u.x, b.z - u.z));
        expect(nearest.kind, `${u.kind} at ${u.x},${u.z}`).toBe(u.kind);
        expect(u.path.length).toBe(0);
      }
    };
    inBlocks();
    world.issue({ type: 'move', unitIds: soldiers.map((u) => u.id), x: world.map.spawn.x - 3, z: world.map.spawn.z + 12 });
    run(world, 30);
    inBlocks();
  });
});

describe('bridges', () => {
  it('reach from bank to bank, carry people over, and close again when torn down', () => {
    const world = roomy();
    const at = crossing(world);
    const { spawn, size, terrain, riverDist } = world.map;
    const far = { x: at.x + 14.5, z: at.z + 0.5 };
    expect(isWalkable(world.map, far.x, far.z)).toBe(true);
    const direct = () => findPath(world.map, { x: at.x - 4.5, z: at.z + 0.5 }, far)?.reduce((sum, p, i, l) => sum + (i ? Math.hypot(p.x - l[i - 1].x, p.z - l[i - 1].z) : 0), 0) ?? Infinity;
    const before = direct();
    world.issue({ type: 'build', unitIds: world.units.map((u) => u.id), kind: 'bridge', ...at });
    run(world, 45);
    const bridge = [...world.buildings.values()].find((b) => b.kind === 'bridge')!;
    expect(bridge.progress).toBe(1);
    expect(world.stock.wood).toBe(5000 - BUILDINGS.bridge.cost.wood!);
    for (const x of [bridge.x - 1, bridge.x + bridge.w]) expect(terrain[at.z * size + x] === Terrain.Water && riverDist[at.z * size + x] < 3.6).toBe(false);
    expect(direct()).toBeLessThan(Math.min(before, 25));
    world.issue({ type: 'move', unitIds: world.units.map((u) => u.id), ...far });
    run(world, 30);
    for (const u of world.units) expect(u.x).toBeGreaterThan(bridge.x + bridge.w / 2);
    const loaded = World.load(JSON.parse(JSON.stringify(world.save())));
    expect(loaded.map.blocked).toEqual(world.map.blocked);
    world.issue({ type: 'move', unitIds: world.units.map((u) => u.id), x: bridge.x + bridge.w / 2, z: bridge.z + 1 });
    run(world, 12);
    world.issue({ type: 'demolish', id: bridge.id });
    run(world, 2);
    expect(world.map.blocked[bridge.z * size + bridge.x + 3]).toBe(1);
    expect(Math.abs(spawn.x - at.x)).toBeLessThan(40);
  });

  it('are refused on land', () => {
    const world = new World(5);
    expect(world.placementProblem('bridge', Math.floor(world.map.spawn.x) - 12, Math.floor(world.map.spawn.z))).toBeTruthy();
  });
});

describe('walls and towers', () => {
  it('cost 5 stone or 5 wood a block, and a tower can take the place of a block', () => {
    const world = roomy();
    const { x, z } = { x: Math.floor(world.map.spawn.x) - 5, z: Math.floor(world.map.spawn.z) + 5 };
    const ids = world.units.map((u) => u.id);
    const free = [0, 1, 2].filter((i) => !world.placementProblem('wall', x + i, z));
    expect(free.length).toBe(3);
    world.issue({ type: 'build', unitIds: ids, kind: 'wall', x, z });
    world.issue({ type: 'build', unitIds: ids, kind: 'woodWall', x: x + 1, z });
    run(world, 20);
    expect(world.stock.stone).toBe(4995);
    expect(world.stock.wood).toBe(4995);
    expect(world.placementProblem('house', x, z)).toBeTruthy();
    expect(world.placementProblem('tower', x, z)).toBeNull();
    world.issue({ type: 'build', unitIds: ids, kind: 'tower', x, z });
    run(world, 25);
    const there = [...world.buildings.values()].filter((b) => b.x === x && b.z === z);
    expect(there.map((b) => b.kind)).toEqual(['tower']);
    expect(there[0].progress).toBe(1);
  });

  it('does not let a tower stand on a tree', () => {
    const world = new World(5);
    const tree = [...world.nodes.values()].find((n) => n.kind === 'tree')!;
    expect(world.placementProblem('tower', tree.x, tree.z)).toBeTruthy();
  });

  it.each(['tower', 'woodTower'] as const)('lets a %s shoot', (kind) => {
    const world = roomy();
    const { spawn } = world.map;
    let at = { x: 0, z: 0 };
    for (let i = 0; i < 12 && !at.x; i++) if (!world.placementProblem(kind, Math.floor(spawn.x) - 9 + i, Math.floor(spawn.z) + 4)) at = { x: Math.floor(spawn.x) - 9 + i, z: Math.floor(spawn.z) + 4 };
    world.raise(kind, at.x, at.z);
    const r = world.raids.addRaider('bandit', world.spotsAround({ x: at.x - 4, z: at.z }, 1, world.foeMap)[0]);
    const { hp } = r;
    run(world, 2);
    expect(r.hp).toBeLessThan(hp);
  });
});

describe('the river', () => {
  /** Put one animal in the river beside the village, alone. */
  const lone = (world: World, kind: AnimalKind) => {
    world.wildlife.animals.clear();
    const { size, terrain } = world.map;
    const z = Math.floor(world.map.spawn.z) - 3;
    const x = Array.from({ length: size }, (_, i) => i).find((i) => terrain[z * size + i] === Terrain.Water)!;
    return world.wildlife.add(kind, { x: x + 3.5, z: z + 0.5 });
  };

  it.each(['fish', 'bigFish', 'crocodile'] as const)('gives food from a %s, caught from the bank', (kind) => {
    expect({ fish: 10, bigFish: 20, crocodile: 30 }[kind]).toBe(ANIMALS[kind].food);
    const world = roomy();
    const a = lone(world, kind);
    world.stock.food = 1000;
    let meals = 0;
    world.issue({ type: 'work', unitIds: world.units.map((u) => u.id), target: 'animal', id: a.id });
    run(world, 60, () => {
      if (world.tick > 0 && world.tick % 400 === 0) meals += Math.ceil(world.units.length + world.people.state.children.length / 2);
    });
    expect(world.wildlife.animals.has(a.id)).toBe(false);
    // Some of the meat has spoiled by then.
    expect(larder(world.stock) + world.hazards.state.spoiled).toBeGreaterThanOrEqual(1000 + ANIMALS[kind].food - meals - world.units.length - world.people.state.children.length);
    expect(larder(world.stock)).toBeLessThanOrEqual(1000 + ANIMALS[kind].food);
  });

  it('keeps its animals in the water', () => {
    const world = new World(7);
    const swimmers = [...world.wildlife.animals.values()].filter((a) => ANIMALS[a.kind].swims);
    expect(new Set(swimmers.map((a) => a.kind)).size).toBe(3);
    run(world, 120);
    for (const a of swimmers) expect([Terrain.Water, Terrain.Ford]).toContain(world.map.terrain[tileAt(world.map, a.x, a.z)]);
  });
});

describe('hunters of the wild', () => {
  it.each(['tiger', 'lion'] as const)('a hungry %s runs down a goat, eats it and rests', (kind) => {
    const world = new World(5);
    world.wildlife.animals.clear();
    const [a, b] = [world.map.spawn, { x: world.map.spawn.x - 7, z: world.map.spawn.z + 4 }].map((p) => world.spotsAround(p, 1, world.map)[0]);
    const hunter = world.wildlife.add(kind, a);
    const goat = world.wildlife.add('goat', b);
    hunter.fullUntil = 0;
    run(world, 45);
    expect(world.wildlife.animals.has(goat.id)).toBe(false);
    expect(hunter.fullUntil! / 20).toBeGreaterThan(PREDATORS.rest);
    expect(hunter.prey).toBeNull();
  });
});

describe('mountains', () => {
  it.each([1, 5, 7, 42, 2600])('stand clear of the village and the river (seed %i)', (seed) => {
    const world = new World(seed);
    const { peaks, spawn, size, riverDist, blocked } = world.map;
    expect(peaks.length).toBeGreaterThan(20);
    for (const p of peaks) {
      expect(Math.hypot(p.x - spawn.x, p.z - spawn.z)).toBeGreaterThan(25);
      expect(riverDist[Math.floor(p.z) * size + Math.floor(p.x)]).toBeGreaterThan(p.r + 6);
      expect(blocked[Math.floor(p.z) * size + Math.floor(p.x)]).toBe(1);
    }
    for (const n of world.nodes.values()) expect(onPeak(peaks, n.x, n.z)).toBe(false);
    // The corners of the valley have them.
    for (const [cx, cz] of [[234, 234], [450, 234], [234, 450], [450, 450]]) expect(peaks.some((p) => Math.hypot(p.x - cx, p.z - cz) < 45), `corner ${cx},${cz}`).toBe(true);
  });
});

it('gives a village from before this stage a main building, mountains and fish', () => {
  const world = new World(5);
  const heart = center(world);
  const { x, z } = heart;
  const old = JSON.parse(JSON.stringify(world.save()));
  delete old.peaks;
  delete old.wildlife.shoals;
  old.wildlife.animals = old.wildlife.animals.filter((a: { swims?: boolean }) => !a.swims);
  Object.assign(old.buildings.find((b: Building) => b.kind === 'center'), { kind: 'storehouse', w: 3, d: 3 });
  const peak = world.map.peaks[8];
  old.buildings.push({ ...old.buildings[1], id: 9001, x: Math.floor(peak.x), z: Math.floor(peak.z) });
  const loaded = World.load(old);
  const found = center(loaded);
  expect(Math.hypot(found.x - x, found.z - z)).toBeLessThan(12);
  expect(loaded.map.peaks.length).toBe(world.map.peaks.length - 1 - world.map.peaks.filter((p) => p !== peak && Math.hypot(p.x - peak.x, p.z - peak.z) < p.r + 1).length);
  expect([...loaded.wildlife.animals.values()].some((a) => a.kind === 'fish')).toBe(true);
  run(loaded, 30);
  const again = World.load(JSON.parse(JSON.stringify(loaded.save())));
  expect(again.map.blocked).toEqual(loaded.map.blocked);
  expect(again.save()).toEqual(loaded.save());
});
