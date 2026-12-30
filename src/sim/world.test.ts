import { describe, expect, it } from 'vitest';
import { isWalkable, tileAt, Terrain } from './map';
import { findPath } from './pathfinding';
import { World } from './world';

const SEEDS = [1, 7, 42, 2600, 99999];

function run(world: World, ticks: number) {
  for (let i = 0; i < ticks; i++) {
    world.step();
    for (const u of world.units) {
      if (!isWalkable(world.map, u.x, u.z)) throw new Error(`unit ${u.id} is inside an obstacle`);
    }
  }
}

describe.each(SEEDS)('seed %i', (seed) => {
  it('lets villagers cross the river by a ford', () => {
    const { map, units } = new World(seed);
    const start = { x: units[0].x, z: units[0].z };
    let east = -1;
    for (let x = map.size - 1; x > 0 && east < 0; x--) {
      if (map.region[352 * map.size + x] === map.region[tileAt(map, start.x, start.z)]) east = x;
    }
    const path = findPath(map, start, { x: east + 0.5, z: 352.5 });
    expect(path).not.toBeNull();
    let from = start;
    let usedFord = false;
    for (const p of path!) {
      for (let t = 0; t <= 1; t += 0.01) {
        const i = tileAt(map, from.x + (p.x - from.x) * t, from.z + (p.z - from.z) * t);
        expect(map.blocked[i]).toBe(0);
        if (map.terrain[i] === Terrain.Ford) usedFord = true;
      }
      from = p;
    }
    expect(usedFord).toBe(true);
  });

  it('moves a group through the village to separate spots', () => {
    const world = new World(seed, 40);
    const target = { x: world.map.spawn.x, z: world.map.spawn.z - 7 };
    world.issue({ type: 'move', unitIds: world.units.map((u) => u.id), ...target });
    run(world, 1200);
    expect(world.units.every((u) => u.path.length === 0)).toBe(true);
    for (const u of world.units) {
      expect(Math.hypot(u.x - target.x, u.z - target.z)).toBeLessThan(10);
      for (const v of world.units) {
        if (v.id > u.id) expect(Math.hypot(u.x - v.x, u.z - v.z)).toBeGreaterThan(0.5);
      }
    }
  });
});

it('walks to the nearest reachable spot when the target is a building or off the map', () => {
  const world = new World(1, 1);
  const [u] = world.units;
  const store = [...world.buildings.values()][0];
  const target = { x: store.x + 1.5, z: store.z + 1.5 };
  world.issue({ type: 'move', unitIds: [u.id], ...target });
  run(world, 600);
  expect(Math.hypot(u.x - target.x, u.z - target.z)).toBeLessThan(4);
  world.issue({ type: 'move', unitIds: [u.id], x: -50, z: 352 });
  run(world, 3200);
  expect(u.x).toBeLessThan(12);
});

it('stops on command and ignores unknown units', () => {
  const world = new World(1, 2);
  world.issue({ type: 'move', unitIds: [world.units[0].id, 999], x: 330, z: 330 });
  run(world, 10);
  world.issue({ type: 'stop', unitIds: [world.units[0].id] });
  run(world, 1);
  const { x, z } = world.units[0];
  run(world, 20);
  expect(world.units[0]).toMatchObject({ x, z });
});

it('gives identical results for identical commands', () => {
  const play = () => {
    const world = new World(42, 30);
    const ids = world.units.map((u) => u.id);
    world.issue({ type: 'move', unitIds: ids, x: 374, z: 324 });
    run(world, 200);
    world.issue({ type: 'move', unitIds: ids.slice(0, 15), x: 314, z: 364 });
    run(world, 300);
    return world.units.map((u) => [u.x, u.z]);
  };
  expect(play()).toEqual(play());
});
