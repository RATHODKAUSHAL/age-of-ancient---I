import { describe, expect, it } from 'vitest';
import { build, playerTurn, rich, run } from './testkit';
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
  }, 60_000);

  it('keeps a visiting caravan and an order given just before saving', () => {
    const world = new World(5);
    rich(world);
    build(world, world.units, 'tradingYard', false);
    for (let s = 0; s < 180 && world.caravan?.phase !== 'coming'; s++) run(world, 1);
    expect(world.caravan?.phase).toBe('coming');
    world.issue({ type: 'move', unitIds: [world.units[0].id], x: 20, z: 40 });
    const loaded = reload(world);
    for (const w of [world, loaded]) run(w, 200);
    expect(loaded.save()).toEqual(world.save());
  });

  it('is a copy: playing on does not change it', () => {
    const world = new World(3);
    const saved = world.save();
    const text = JSON.stringify(saved);
    world.issue({ type: 'move', unitIds: [world.units[0].id], x: 20, z: 40 });
    run(world, 30);
    expect(JSON.stringify(saved)).toBe(text);
  });
});
