import { describe, expect, it } from 'vitest';
import { downloadSave, openSaveFile } from '../storage';
import { RESERVOIR, YEAR } from './defs';
import { Ledger, workplaces } from './ledger';
import { rich, run } from './testkit';
import { type Building, World, type WorldSave } from './world';

function tank(w: World): Building {
  const { x, z } = w.map.spawn;
  for (let d = 6; d < 40; d++) for (let dz = -d; dz <= d; dz++) for (const dx of [-d, d]) {
    const [tx, tz] = [Math.floor(x) + dx, Math.floor(z) + dz];
    if (!w.placementProblem('reservoir', tx, tz)) return w.raise('reservoir', tx, tz);
  }
  throw new Error('no room');
}

describe('reservoirs', () => {
  it('fill and sink with the seasons', () => {
    const w = new World(2600);
    rich(w);
    const b = tank(w);
    b.water = 0.5;
    const flows = Array.from({ length: YEAR }, (_, s) => w.tankFlow(b, s));
    expect(Math.max(...flows)).toBeGreaterThan(0);
    expect(b.water).toBe(0.5);
    let [low, high] = [1, 0];
    run(w, YEAR * 2, () => {
      if (w.seconds < 20) return;
      low = Math.min(low, b.water!);
      high = Math.max(high, b.water!);
    });
    expect(high - low).toBeGreaterThan(0.15);
    expect(high).toBeLessThanOrEqual(1);
    expect(low).toBeGreaterThanOrEqual(0);
  }, 180_000);

  it('give water to homes and make dry ground good for fields, until they are empty', () => {
    const w = new World(2600);
    rich(w);
    const b = tank(w);
    const at = { x: b.x + b.w + 1, z: b.z };
    const home = { x: b.x, z: b.z + b.d + 2, w: 3, d: 3 } as Building;
    b.water = 0;
    run(w, 2);
    b.water = 0.8;
    run(w, 2);
    expect(w.map.moist![at.z * w.map.size + at.x]).toBe(1);
    expect(w.hasWater(home)).toBe(true);
    expect(RESERVOIR.fields).toBeGreaterThan(1);
    const again = World.load(JSON.parse(JSON.stringify(w.save())) as WorldSave);
    expect(again.buildings.get(b.id)!.water).toBe(b.water);
    expect(again.map.moist).toEqual(w.map.moist);
  });
});

describe('soldiers', () => {
  const camp = () => {
    const w = new World(2600);
    w.mind.raids = 0;
    const at = w.raids.openNear({ x: w.map.spawn.x + 9, z: w.map.spawn.z + 9 })!;
    return { w, u: w.addUnit('swordsman', at.x, at.z) };
  };

  it('hold their place while others chase', () => {
    for (const hold of [true, false]) {
      const { w, u } = camp();
      run(w, 1);
      const from = { x: u.x, z: u.z };
      if (hold) w.issue({ type: 'hold', unitIds: [u.id] });
      run(w, 1);
      const r = w.raids.addRaider('bowman', w.raids.openNear({ x: u.x + 6, z: u.z })!);
      r.hp = 5000;
      run(w, 6);
      const moved = Math.hypot(u.x - from.x, u.z - from.z);
      if (hold) expect(moved).toBeLessThan(1.5);
      else expect(moved).toBeGreaterThan(1.5);
      // Any other order lets them go.
      w.issue({ type: 'stop', unitIds: [u.id] });
      w.step();
      expect(u.hold).toBeUndefined();
    }
  });

  it('walk to and fro on patrol, also after loading', () => {
    const { w, u } = camp();
    const from = { x: u.x, z: u.z };
    const to = w.raids.openNear({ x: u.x + 10, z: u.z + 4 })!;
    w.issue({ type: 'patrol', unitIds: [u.id, w.units[0].id], ...to });
    let [turns, side] = [0, 'a'];
    run(w, 60, () => {
      const now = Math.hypot(u.x - from.x, u.z - from.z) < 1.5 ? 'a' : Math.hypot(u.x - to.x, u.z - to.z) < 1.5 ? 'b' : side;
      if (now !== side) turns++;
      side = now;
    });
    expect(turns).toBeGreaterThan(3);
    // Villagers do not patrol.
    expect(w.units[0].patrol).toBeUndefined();
    const again = World.load(JSON.parse(JSON.stringify(w.save())) as WorldSave);
    for (const o of [w, again]) run(o, 20);
    expect(again.save()).toEqual(w.save());
  });
});

describe('the city report', () => {
  it('counts what comes in and goes out in a minute', () => {
    const w = new World(2600);
    const book = new Ledger(w);
    for (let i = 0; i < 20 * 60; i++) {
      if (i % 20 === 0) w.stock.gold += 2;
      if (i % 40 === 10) w.stock.gold -= 1;
      book.tick();
    }
    const { gold, copper } = book.rates();
    expect(gold.in).toBeGreaterThan(110);
    expect(gold.in).toBeLessThan(131);
    expect(gold.out).toBeGreaterThan(27);
    expect(gold.out).toBeLessThan(33);
    expect(copper).toEqual({ in: 0, out: 0 });
  });

  it('tells where hands and goods are missing', () => {
    const w = new World(2600);
    const { x, z } = w.map.spawn;
    w.raise('kiln', Math.floor(x) + 8, Math.floor(z) + 8);
    w.stock.clay = 0;
    const [kiln] = workplaces(w);
    expect(kiln).toMatchObject({ kind: 'kiln', count: 1, workers: 0 });
    expect(kiln.short).toContain('clay');
    expect(kiln.slots).toBeGreaterThan(0);
  });
});

describe('save files', () => {
  const file = (data: unknown) => new Blob([typeof data === 'string' ? data : JSON.stringify(data)]);
  const good = () => {
    const w = new World(9);
    run(w, 5);
    return { file: 'age-of-ancients', version: 1, world: w.save(), goals: ['x'], camera: { x: 1, z: 2 }, story: ['a'] };
  };
  const play = (world: WorldSave) => void World.load(world);

  it('bring a village back as it was', async () => {
    const data = good();
    const opened = await openSaveFile(file(data), (w) => play(structuredClone(w)));
    expect(opened).toEqual({ world: JSON.parse(JSON.stringify(data.world)), goals: ['x'], camera: { x: 1, z: 2 }, story: ['a'] });
    expect(typeof downloadSave).toBe('function');
  });

  it('refuse everything else', async () => {
    const data = good();
    await expect(openSaveFile(file('hello'), play)).rejects.toThrow('not a village');
    await expect(openSaveFile(file('null'), play)).rejects.toThrow('not a village');
    await expect(openSaveFile(file({ ...data, file: 'other' }), play)).rejects.toThrow('not a village');
    await expect(openSaveFile(file({ ...data, version: 7 }), play)).rejects.toThrow('another version');
    await expect(openSaveFile(file({ ...data, world: { ...data.world, site: '../x' } }), play)).rejects.toThrow('another version');
    await expect(openSaveFile(file({ ...data, world: { ...data.world, buildings: [{ id: 1 }] } }), play)).rejects.toThrow('damaged');
  });
});
