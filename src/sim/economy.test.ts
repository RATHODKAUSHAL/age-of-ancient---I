import { describe, expect, it } from 'vitest';
import { type BuildingKind, BUILDINGS, CROPS, FLOOD, HOUSES, YEAR } from './defs';
import { isWalkable } from './map';
import { build, findPlace, nearestNode, rich, run, send } from './testkit';
import { World } from './world';

describe('gathering', () => {
  it.each(['tree', 'bush', 'stone', 'clay', 'copper', 'gold'] as const)('brings %s back to the main building', (kind) => {
    const world = new World(3);
    const before = { ...world.stock };
    send(world, world.units, kind);
    run(world, 70);
    const resource = { tree: 'wood', bush: 'food', stone: 'stone', clay: 'clay', copper: 'copper', gold: 'gold' }[kind] as 'wood';
    // Food is also being eaten, six portions at each of three meals.
    expect(world.stock[resource] - before[resource]).toBeGreaterThan(['food', 'gold'].includes(resource) ? 20 : 40);
  });

  it('moves on to the next tree, frees the tile, and never creates wood', () => {
    const world = new World(3);
    const total = () =>
      world.stock.wood +
      [...world.nodes.values()].reduce((s, n) => s + (n.kind === 'tree' ? n.amount : 0), 0) +
      world.units.reduce((s, u) => s + (u.carry?.amount ?? 0), 0);
    const start = total();
    const trees = world.nodes.size;
    const first = nearestNode(world, 'tree');
    send(world, world.units, 'tree');
    run(world, 150);
    expect(world.nodes.size).toBeLessThan(trees);
    expect(world.nodes.has(first.id)).toBe(false);
    expect(isWalkable(world.map, first.x + 0.5, first.z + 0.5)).toBe(true);
    expect(world.units.every((u) => u.task.type === 'gather')).toBe(true);
    expect(total()).toBe(start);
  });
});

describe('building', () => {
  it.each((Object.keys(BUILDINGS) as BuildingKind[]).filter((k) => k !== 'bridge'))('constructs a %s', (kind) => {
    const world = new World(5);
    rich(world);
    const b = build(world, world.units, kind);
    run(world, 60);
    expect(b.progress).toBe(1);
    expect(isWalkable(world.map, b.x + 0.5, b.z + 0.5)).toBe(['canal', 'farm', 'garden', 'cottonField', 'road', 'drain', 'gate', 'drillYard'].includes(kind));
  });

  it('refuses bad ground, overlaps and empty pockets', () => {
    const world = new World(5);
    const { spawn, size } = world.map;
    const ids = world.units.map((u) => u.id);
    const count = world.buildings.size;
    const wood = world.stock.wood;
    world.issue({ type: 'build', unitIds: ids, kind: 'house', x: Math.floor(spawn.x), z: Math.floor(spawn.z) - 2 });
    world.issue({ type: 'build', unitIds: ids, kind: 'house', x: size - 1, z: 5 });
    world.issue({ type: 'build', unitIds: ids, kind: 'house', x: 5.5, z: 5 });
    world.issue({ type: 'build', unitIds: ids, kind: 'greatBath', ...findPlace(world, 'greatBath')! });
    world.step();
    expect(world.buildings.size).toBe(count);
    expect(world.stock.wood).toBe(wood);
    world.fog.reveal({ x: 246, z: 281 }, 12);
    expect(world.placementProblem('farm', 244, 279)).toMatch(/river|way/);
  });

  it('clears villagers off the plot, then builds', () => {
    const world = new World(5);
    rich(world);
    const [builder, ...idlers] = world.units;
    const place = findPlace(world, 'granary')!;
    world.issue({ type: 'move', unitIds: idlers.map((u) => u.id), x: place.x + 3, z: place.z + 2 });
    run(world, 15);
    world.issue({ type: 'build', unitIds: [builder.id], kind: 'granary', ...place });
    run(world, 90);
    expect(world.has('granary')).toBe(true);
  });

  it('refunds a cancelled site and protects the last main building', () => {
    const world = new World(5);
    const wood = world.stock.wood;
    const b = build(world, world.units, 'house');
    expect(world.stock.wood).toBe(wood - 30);
    world.issue({ type: 'demolish', id: b.id });
    world.issue({ type: 'demolish', id: [...world.buildings.values()][0].id });
    run(world, 1);
    expect(world.stock.wood).toBe(wood);
    expect(world.has('center')).toBe(true);
    expect(world.units.every((u) => u.task.type === 'idle')).toBe(true);
  });
});

it('grows only while there are homes', () => {
  const world = new World(5);
  rich(world);
  const store = [...world.buildings.values()][0];
  for (let i = 0; i < 12; i++) world.issue({ type: 'train', id: store.id });
  run(world, 60);
  expect(store.queue).toBe(4); // Homes for 14 let 8 arrive.
  expect(world.units.length).toBe(14);
});

it('upgrades a house only when it has water', () => {
  const world = new World(5);
  rich(world);
  const place = { x: 0, z: 0 };
  world.fog.reveal({ x: 245, z: 284 }, 60);
  search: for (let z = 264; z < 304; z++) {
    for (let x = 236; x < 254; x++) {
      if (!world.placementProblem('house', x, z) && !world.placementProblem('well', x + 4, z)) {
        Object.assign(place, { x, z });
        break search;
      }
    }
  }
  const ids = world.units.map((u) => u.id);
  world.issue({ type: 'build', unitIds: ids, kind: 'house', ...place });
  run(world, 90);
  const house = [...world.buildings.values()].at(-1)!;
  expect(house.progress).toBe(1);
  const { bricks } = world.stock;
  world.issue({ type: 'upgrade', id: house.id });
  run(world, 1);
  expect(world.stock.bricks).toBe(bricks);
  world.issue({ type: 'build', unitIds: ids, kind: 'well', x: place.x + 4, z: place.z });
  run(world, 20);
  world.issue({ type: 'upgrade', id: house.id });
  run(world, HOUSES[2].time + 1);
  expect(house.level).toBe(2);
});

it('floods: damages homes, enriches farms, and villagers can repair', () => {
  const world = new World(5);
  rich(world);
  const house = build(world, world.units.slice(0, 3), 'house', true);
  const farm = build(world, world.units.slice(3), 'farm', true);
  const granary = build(world, world.units.slice(0, 3), 'granary', true);
  run(world, 90);
  expect(granary.progress).toBe(1);
  world.issue({ type: 'work', unitIds: world.units.slice(0, 3).map((u) => u.id), target: 'building', id: house.id });
  run(world, 20);
  expect(house.progress).toBe(1);
  while (world.seconds < FLOOD.peak + 1) run(world, 1);
  expect(granary.hp).toBe(100);
  expect(house.hp).toBe(50);
  expect(farm.fertile).toBe(true);
  world.issue({ type: 'work', unitIds: [world.units[0].id], target: 'building', id: house.id });
  run(world, 40);
  expect(house.hp).toBe(100);
  world.issue({ type: 'stop', unitIds: world.units.map((u) => u.id) });
  run(world, YEAR * 2);
  expect(world.buildings.has(house.id)).toBe(false);
  expect(world.notices.some((n) => /washed away.*small house/.test(n.text))).toBe(true);
  expect(world.buildings.has(granary.id)).toBe(true);
});

it('limits a farm to three farmers', () => {
  const world = new World(5);
  rich(world);
  const farm = build(world, world.units, 'farm');
  run(world, 40);
  expect(world.workersAt(farm.id)).toBe(CROPS.farm!.slots);
});

it('slows hungry villagers down but recovers after a harvest', () => {
  const world = new World(5);
  world.stock.food = 0;
  run(world, 21);
  expect(world.hungry).toBe(true);
  send(world, world.units, 'bush');
  run(world, 80);
  expect(world.hungry).toBe(false);
});
