import { describe, expect, it } from 'vitest';
import { ANIMALS, type AnimalKind, CROPS, FIGHTERS, larder, NODES, type NodeKind } from './defs';
import { build, nearestNode, rich, run, send } from './testkit';
import { World, type WorldSave } from './world';

const ids = (world: World, n = 99) => world.units.slice(0, n).map((u) => u.id);
/** Food delivered or in hand, ignoring meals. */
const watchFood = (world: World) => {
  world.stock.food = 100000;
  let eaten = 0;
  let last = larder(world.stock);
  const start = last;
  return {
    tick: () => {
      const now = larder(world.stock);
      if (now < last) eaten += last - now;
      last = now;
    },
    total: () => larder(world.stock) + eaten - start + world.units.reduce((s, u) => s + (u.carry?.amount ?? 0), 0),
  };
};
const step = (world: World, seconds: number, each: () => void) => {
  for (let i = 0; i < seconds * 20; i++) {
    world.step();
    each();
  }
};

describe('sizes', () => {
  it.each(Object.keys(NODES) as NodeKind[])('every %s holds what its size says, and all sizes occur', (kind) => {
    const sizes = new Set<number>();
    for (const seed of [1, 2, 3]) {
      for (const n of new World(seed).nodes.values()) {
        if (n.kind !== kind) continue;
        sizes.add(n.size);
        expect(n.amount).toBe(NODES[kind].amounts[n.size]);
      }
    }
    expect([...sizes].sort()).toEqual([0, 1, 2]);
  });

  it('uses the agreed amounts', () => {
    expect(NODES.tree.amounts).toEqual([30, 60, 100]);
    expect(NODES.stone.amounts).toEqual([30, 60, 100]);
    expect(Object.values(ANIMALS).map((a) => a.food)).toEqual([20, 20, 50, 50, 85, 30, 10, 20]);
    expect([CROPS.farm!.food, CROPS.garden!.food]).toEqual([50, 30]);
  });
});

it('fells a tree before taking wood from it', () => {
  const world = new World(3);
  const tree = nearestNode(world, 'tree');
  send(world, world.units.slice(0, 1), 'tree');
  while (!world.units[0].working) world.step();
  const full = tree.amount;
  run(world, 2);
  expect(tree.fell).toBeGreaterThan(0);
  expect(tree.amount).toBe(full);
  run(world, 14);
  expect(tree.fell).toBe(0);
  expect(tree.amount).toBeLessThan(full);
});

describe('fields', () => {
  it.each(['farm', 'garden'] as const)('a %s gives its full crop, is sown again, and gives another', (kind) => {
    const world = new World(5);
    rich(world);
    const field = build(world, world.units.slice(0, 1), kind);
    while (field.progress < 1) world.step();
    const { food } = CROPS[kind]!;
    const watch = watchFood(world);
    const stages: string[] = [];
    step(world, 230, () => {
      watch.tick();
      if (stages.at(-1) !== field.crop!.stage) stages.push(field.crop!.stage);
      expect(field.crop!.food).toBeLessThanOrEqual(food);
      if (stages.length === 4) expect(watch.total()).toBe(food); // Bare again: exactly one crop came off.
    });
    expect(stages.slice(0, 6)).toEqual(['sow', 'grow', 'ripe', 'sow', 'grow', 'ripe']);
  });
});

describe('animals', () => {
  it('roam near home without ending up in water or walls', () => {
    const world = new World(7);
    const before = new Map([...world.wildlife.animals.values()].map((a) => [a.id, { x: a.x, z: a.z }]));
    run(world, 60);
    let moved = 0;
    for (const a of world.wildlife.animals.values()) {
      const from = before.get(a.id)!;
      // Hunts can lead a goat, and the lion behind it, far away. Fish have a test of their own.
      if (a.swims || !from || a.dead || a.prey != null || a.pace !== ANIMALS[a.kind].pace) continue;
      if (Math.hypot(a.x - from.x, a.z - from.z) > 0.5) moved++;
      expect(Math.hypot(a.x - a.home.x, a.z - a.home.z)).toBeLessThan(12);
      expect(world.map.blocked[Math.floor(a.z) * world.map.size + Math.floor(a.x)]).toBe(0);
    }
    expect(moved).toBeGreaterThan([...world.wildlife.animals.values()].filter((a) => !a.swims).length / 2);
  });

  it.each(Object.keys(ANIMALS) as AnimalKind[])('six hunters bring home all the food of a %s, and live', (kind) => {
    const world = new World(5);
    // One animal of its kind, so nobody moves on to the next.
    world.wildlife.animals.clear();
    const prey = world.wildlife.add(kind, world.spotsAround({ x: world.units[0].x - 7, z: world.units[0].z }, 1, world.map)[0]);
    const watch = watchFood(world);
    world.issue({ type: 'work', unitIds: ids(world), target: 'animal', id: prey.id });
    // New animals settle every 75 seconds, so stop before one does.
    step(world, 70, watch.tick);
    expect(prey.dead).toBe(true);
    expect(watch.total()).toBe(ANIMALS[kind].food);
    expect(world.units).toHaveLength(6);
  });

  it('a lone hunter runs from a tiger instead of dying', () => {
    const world = new World(5);
    const [u] = world.units;
    const tiger = world.wildlife.add('tiger', world.spotsAround({ x: u.x - 7, z: u.z }, 1, world.map)[0]);
    world.issue({ type: 'work', unitIds: [u.id], target: 'animal', id: tiger.id });
    let lowest: number = FIGHTERS.villager.hp;
    step(world, 60, () => (lowest = Math.min(lowest, u.hp)));
    expect(lowest).toBeLessThan(FIGHTERS.villager.hp * 0.5);
    expect(world.units).toContain(u);
    expect(tiger.dead).toBe(false);
  });

  it('come back after being hunted out', () => {
    const world = new World(5);
    world.wildlife.animals.clear();
    run(world, 320);
    expect([...world.wildlife.animals.values()].filter((a) => !a.swims).length).toBe(4);
  });

  it('make way for buildings', () => {
    const world = new World(5);
    rich(world);
    const goat = [...world.wildlife.animals.values()][0];
    const x = Math.floor(goat.x) - 1;
    const z = Math.floor(goat.z) - 1;
    for (const n of [...world.nodes.values()]) if (n.x >= x && n.x < x + 3 && n.z >= z && n.z < z + 3) world.clearNode(n);
    world.raise('storehouse', x, z);
    expect(goat.x < x || goat.x > x + 3 || goat.z < z || goat.z > z + 3).toBe(true);
  });
});

it('keeps an older village, in a landscape that has grown back', () => {
  const world = new World(2600);
  send(world, world.units, 'tree');
  run(world, 60);
  const old = JSON.parse(JSON.stringify(world.save())) as WorldSave;
  // The shape saves had before rocks and roaming animals.
  delete old.wildlife;
  old.nodes = Object.fromEntries((old.nodes as { id: number; amount: number }[]).map((n) => [n.id, n.amount]));
  delete (old.stock as Partial<WorldSave['stock']>).stone;
  for (const b of old.buildings) delete (b as Partial<typeof b>).crop;
  const loaded = World.load(old);
  expect(loaded.stock).toMatchObject({ ...old.stock, stone: 30 });
  expect(loaded.buildings.size).toBe(world.buildings.size);
  expect(loaded.wildlife.animals.size).toBeGreaterThan(20);
  run(loaded, 60);
  send(loaded, loaded.units, 'stone');
  run(loaded, 60);
  expect(loaded.stock.stone).toBeGreaterThan(30);
});
