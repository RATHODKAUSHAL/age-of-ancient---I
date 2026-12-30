import { ANIMALS } from './defs';
import { describe, expect, it } from 'vitest';
import { asBefore, build, playerTurn, rich, run } from './testkit';
import { World, type WorldSave } from './world';

const reload = (world: World) => World.load(JSON.parse(JSON.stringify(world.save())) as WorldSave);

describe('saving', () => {
  // Whatever moment it is saved, a loaded game must carry on exactly like the original.
  it.each([[42, 45], [7, 203], [2600, 330]])('continues identically (seed %i, saved at %i s)', (seed, when) => {
    const original = new World(seed);
    run(original, when, () => playerTurn(original));
    const loaded = reload(original);
    expect(loaded.save()).toEqual(original.save());
    expect(loaded.map.blocked).toEqual(original.map.blocked);
    for (const w of [original, loaded]) run(w, 150, () => playerTurn(w));
    expect(loaded.save()).toEqual(original.save());
  }, 180_000);

  it('keeps a visiting caravan and an order given just before saving', () => {
    const world = new World(5);
    rich(world);
    build(world, world.units, 'tradingYard', false);
    for (let s = 0; s < 180 && world.caravan?.phase !== 'coming'; s++) run(world, 1);
    expect(world.caravan?.phase).toBe('coming');
    world.issue({ type: 'move', unitIds: [world.units[0].id], x: 314, z: 334 });
    const loaded = reload(world);
    for (const w of [world, loaded]) run(w, 200);
    expect(loaded.save()).toEqual(world.save());
  });

  it('is a copy: playing on does not change it', () => {
    const world = new World(3);
    const saved = world.save();
    const text = JSON.stringify(saved);
    world.issue({ type: 'move', unitIds: [world.units[0].id], x: 314, z: 334 });
    run(world, 30);
    expect(JSON.stringify(saved)).toBe(text);
  });
});

it.each([96, 216])('moves a village from a map %i tiles wide to the middle of the big one', (size) => {
  const world = new World(2600);
  run(world, 90, () => playerTurn(world));
  const loaded = World.load(asBefore(world, size));
  expect(loaded.units).toEqual(world.units);
  expect([...loaded.buildings.values()]).toEqual([...world.buildings.values()]);
  expect(loaded.nodes.size).toBe(world.nodes.size);
  expect(loaded.save().nodes).toEqual(world.save().nodes);
  expect(loaded.save().peaks).toEqual(world.save().peaks);
  // Animals of the old part stay as they were; the land around it gets fresh herds.
  const middle = (p: { x: number; z: number }) => Math.max(Math.abs(p.x - world.map.size / 2), Math.abs(p.z - world.map.size / 2)) < size / 2;
  const onLand = (w: World) => [...w.wildlife.animals.values()].filter((a) => !a.swims);
  const known = (w: World) => onLand(w).filter((a) => middle(a.home)).map((a) => a.id);
  expect(known(loaded)).toEqual(known(world));
  expect(onLand(loaded).length - known(loaded).length).toBe(
    size === 216 ? 0 : loaded.map.herds.slice(0, loaded.map.valleyHerds).filter((h) => !ANIMALS[h.kind].swims && !middle({ x: h.x + 0.5, z: h.z + 0.5 })).length);
  expect(loaded.map.blocked).toEqual(world.map.blocked);
  run(loaded, 60, () => playerTurn(loaded));
});

it('stays small: only what changed on the land is stored', () => {
  const world = new World(2600);
  run(world, 90, () => playerTurn(world));
  expect(JSON.stringify(world.save()).length).toBeLessThan(200_000);
});
