import { describe, expect, it } from 'vitest';
import { labelRegions } from './map';
import { FIRST_WAR, moodOf } from './rivals';
import { run } from './testkit';
import { World, type WorldSave } from './world';

const reload = (w: World) => World.load(JSON.parse(JSON.stringify(w.save())) as WorldSave);
/** A village with stores, soldiers and a trading yard that has met every city. */
function neighbour(seed = 2600) {
  const w = new World(seed);
  Object.assign(w.stock, { food: 3000, wood: 900, stone: 500, pottery: 100 });
  const { x, z } = w.map.spawn;
  for (let d = 6; d < 40 && !w.tradingYard(); d++) for (const [dx, dz] of [[d, 0], [-d, 0], [0, d], [0, -d], [d, d], [-d, -d]]) {
    const at = [Math.floor(x) + dx, Math.floor(z) + dz] as const;
    if (!w.tradingYard() && !w.placementProblem('tradingYard', ...at)) w.raise('tradingYard', ...at);
  }
  w.issue({ type: 'raids', on: false });
  for (const c of w.rivals.cities) c.met = true;
  return w;
}

describe('other cities', () => {
  it('grow, learn and build by themselves', () => {
    const w = new World(5);
    const before = w.rivals.cities.map((c) => w.rivals.wealth(c.id));
    expect(before.length).toBeGreaterThanOrEqual(3);
    expect(new Set(w.rivals.cities.map((c) => c.name)).size).toBe(before.length);
    run(w, 940);
    w.rivals.cities.forEach((c, i) => {
      expect(w.rivals.wealth(c.id), c.name).toBeGreaterThan(before[i] * 1.5);
      expect(c.people, c.name).toBeGreaterThan(12);
    });
    expect(w.rivals.cities.some((c) => c.age >= 2)).toBe(true);
    // The first floods taught those who build by a river.
    expect(w.rivals.cities.some((c) => c.mind.lessons.includes('highFields'))).toBe(true);
    // Whatever they built, the paths are still right.
    const fresh = labelRegions(w.map.blocked, w.map.size);
    const same = new Map<number, number>();
    for (let i = 0; i < fresh.length; i++) {
      if (!fresh[i] !== !w.map.region[i]) throw new Error(`tile ${i} is wrong`);
      if (fresh[i] && (same.get(fresh[i]) ?? w.map.region[i]) !== w.map.region[i]) throw new Error(`region of tile ${i} is wrong`);
      same.set(fresh[i], w.map.region[i]);
    }
  }, 180_000);

  it('trade with the player: the cart goes there and comes back', () => {
    const w = neighbour();
    const c = [...w.rivals.cities].sort((a, b) => Math.hypot(w.rivals.middle(a).x - w.map.spawn.x, w.rivals.middle(a).z - w.map.spawn.z) - Math.hypot(w.rivals.middle(b).x - w.map.spawn.x, w.rivals.middle(b).z - w.map.spawn.z))[0];
    c.stock.stone = 400;
    c.stock.pottery = 0;
    const { stone, pottery } = w.stock;
    const amount = Math.min(20, w.rivals.room('pottery'));
    const gain = w.rivals.quote(c.id, 'pottery', amount, 'stone');
    expect(gain).toBeGreaterThan(0);
    const feel = c.feel[0];
    w.issue({ type: 'deal', city: c.id, give: 'pottery', amount, get: 'stone' });
    w.step();
    expect(w.stock.pottery).toBe(pottery - amount);
    expect(w.fleet.base(false)).toBeFalsy();
    for (let s = 0; s < 500 && w.rivals.marches.some((m) => !m.from); s++) run(w, 1);
    expect(w.stock.stone).toBe(stone + gain);
    expect(c.feel[0]).toBeGreaterThan(feel);
  }, 180_000);

  it('are won over by gifts and offended by war', () => {
    const w = neighbour();
    const [c] = w.rivals.cities;
    c.feel[0] = -30;
    expect(moodOf(c.feel[0])).toBe('hostile');
    expect(w.rivals.quote(c.id, 'pottery', 10, 'stone')).toBe(0);
    w.issue({ type: 'deal', city: c.id, give: 'pottery', amount: 10, get: null });
    for (let s = 0; s < 600 && (s < 2 || w.rivals.marches.some((m) => !m.from)); s++) run(w, 1);
    expect(moodOf(c.feel[0])).not.toBe('hostile');
    const before = c.feel[0];
    const men = Array.from({ length: 12 }, () => w.addUnit('swordsman', w.units[0].x, w.units[0].z).id);
    c.soldiers = 0;
    w.issue({ type: 'march', unitIds: men, city: c.id });
    w.step();
    expect(w.units.filter((u) => u.kind === 'swordsman')).toHaveLength(0);
    expect(c.feel[0]).toBeLessThan(before);
    for (let s = 0; s < 600 && w.rivals.marches.some((m) => !m.from); s++) run(w, 1);
    // They won, and brought something home.
    expect(c.lost).toBe(1);
    expect(c.mind.lessons).toContain('walls');
    expect(w.units.filter((u) => u.kind === 'swordsman').length).toBeGreaterThan(5);
  }, 180_000);

  it('come back when they are called', () => {
    const w = neighbour();
    const men = [0, 1, 2].map(() => w.addUnit('archer', w.units[0].x, w.units[0].z).id);
    w.issue({ type: 'march', unitIds: men, city: 1 });
    run(w, 8);
    const [m] = w.rivals.marches.filter((o) => !o.from);
    w.issue({ type: 'recall', id: m.id });
    for (let s = 0; s < 60 && w.rivals.marches.some((o) => !o.from); s++) run(w, 1);
    expect(w.units.filter((u) => u.kind === 'archer')).toHaveLength(3);
  });

  it('attack the player only when raids are on, and fight like raiders', () => {
    for (const on of [true, false]) {
      const w = neighbour();
      w.issue({ type: 'raids', on });
      w.step();
      const [c] = w.rivals.cities;
      c.soldiers = 12;
      w.rivals.declare(c, 0, 10);
      let seen = 0;
      for (let s = 0; s < 400 && (w.rivals.marches.some((m) => m.kind === 'army' && !m.to) || w.raids.state.raiders.some((r) => r.city)); s++) {
        run(w, 1);
        seen = Math.max(seen, w.raids.state.raiders.filter((r) => r.city === c.id).length);
      }
      expect(seen > 0).toBe(on);
      if (on) {
        expect(w.mind.sides[c.name]).toBe(1);
        expect(w.mind.lessons).toContain('neighbours');
      }
    }
  }, 180_000);

  it('never march on the player in the first quarter of an hour', () => {
    const w = new World(3);
    run(w, 300);
    expect(FIRST_WAR).toBeGreaterThan(300);
    expect(w.rivals.marches.some((m) => m.kind === 'army' && !m.to)).toBe(false);
  }, 180_000);

  it('are saved with their carts, armies and memories', () => {
    const w = neighbour(7);
    run(w, 330);
    w.rivals.cities[0].soldiers = 9;
    w.rivals.declare(w.rivals.cities[0], 2, 6);
    run(w, 5);
    const again = reload(w);
    expect(again.map.blocked).toEqual(w.map.blocked);
    for (const o of [w, again]) run(o, 120);
    expect(again.save()).toEqual(w.save());
    expect(JSON.stringify(w.save()).length).toBeLessThan(300_000);
  }, 180_000);

  it('appear in a village from before there were any', () => {
    const w = new World(4);
    run(w, 30);
    const old = JSON.parse(JSON.stringify(w.save())) as WorldSave;
    delete (old as Partial<WorldSave>).rivals;
    delete (old as Partial<WorldSave>).mind;
    const again = World.load(old);
    expect(again.rivals.cities.length).toBe(w.rivals.cities.length);
    expect(again.mind.lessons).toEqual([]);
    run(again, 30);
  });
});
