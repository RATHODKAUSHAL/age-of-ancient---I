import { describe, expect, it } from 'vitest';
import { RAIDS } from './defs';
import { run } from './testkit';
import { World, type WorldSave } from './world';

describe('saving with raids', () => {
  const copy = (save: WorldSave) => JSON.parse(JSON.stringify(save)) as WorldSave;

  it('continues a raid exactly where it was', () => {
    const world = new World(5);
    world.stock.wood = 500;
    const [a, b] = world.spotsAround({ x: world.map.spawn.x - 9, z: world.map.spawn.z }, 2, world.map);
    world.addUnit('archer', a.x, a.z);
    world.addUnit('spearman', b.x, b.z);
    const gate = world.raise('gate', Math.floor(world.map.spawn.x) - 12, Math.floor(world.map.spawn.z) - 6);
    run(world, RAIDS.first + 15);
    expect(world.raids.state.raiders.length).toBeGreaterThan(0);
    const loaded = World.load(copy(world.save()));
    expect(loaded.foeMap.blocked).toEqual(world.foeMap.blocked);
    expect(loaded.foeMap.blocked[gate.z * world.map.size + gate.x]).toBe(1);
    for (const w of [world, loaded]) run(w, 200);
    expect(loaded.save()).toEqual(world.save());
  });

  it('loads a village saved before raids existed', () => {
    const world = new World(2600);
    run(world, 500);
    const old = copy(world.save());
    delete old.raids;
    for (const u of old.units) for (const key of ['hp', 'cooldown', 'post', 'pace']) delete (u as never)[key];
    for (const b of old.buildings) for (const key of ['drafts', 'cooldown']) delete (b as never)[key];
    const loaded = World.load(old);
    run(loaded, RAIDS.first - RAIDS.warning - 5);
    expect(loaded.raids.state.count).toBe(0);
    run(loaded, 200);
    expect(loaded.raids.state.count).toBe(1);
    expect(loaded.units.every((u) => u.hp > 0)).toBe(true);
  });
});
