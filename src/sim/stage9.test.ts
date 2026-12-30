import { describe, expect, it } from 'vitest';
import { BUILDINGS, CROPS, FINE_GOODS, MARKET, NEEDS, RECIPES, REQUESTS, RESOURCES, SEAL, STREET_PACE } from './defs';
import { findPath } from './pathfinding';
import { build, findPlace, rich, run } from './testkit';
import { World } from './world';

const place = (w: World, kind: Parameters<World['raise']>[0]) => {
  const p = findPlace(w, kind, kind === 'farm' || kind === 'cottonField' ? undefined : false)!;
  return raise(w, kind, p.x, p.z);
};
/** A building out of nowhere must not land on anybody. */
const raise = (w: World, kind: Parameters<World['raise']>[0], x: number, z: number) => {
  const b = w.raise(kind, x, z);
  for (const u of w.units) if (w.map.blocked[Math.floor(u.z) * w.map.size + Math.floor(u.x)]) Object.assign(u, w.center(w.pickSpot(u, b, false)));
  return b;
};
const grow = (w: World, people: number) => { while (w.units.length < people) w.addVillager(w.map.spawn.x + (w.units.length % 5), w.map.spawn.z + 3); };
const peace = (w: World) => { w.issue({ type: 'raids', on: false }); w.step(); };
/** An open row of tiles beside the village. */
const row = (w: World, long: number) => {
  const { spawn } = w.map;
  for (let z = Math.floor(spawn.z) - 25; z < spawn.z + 25; z++) for (let x = Math.floor(spawn.x) - 30; x < spawn.x; x++) {
    let ok = true;
    for (let dz = -2; dz <= 2 && ok; dz++) for (let i = 0; i < long && ok; i++) ok = !w.placementProblem('road', x + i, z + dz);
    if (ok) return { x, z };
  }
  throw new Error('no room');
};

describe('new goods', () => {
  it('cotton is grown, carried home and woven', () => {
    const w = new World(2600, 6);
    peace(w);
    rich(w);
    const field = place(w, 'cottonField');
    const weaver = place(w, 'weaver');
    w.issue({ type: 'work', unitIds: w.units.slice(0, 2).map((u) => u.id), target: 'building', id: field.id });
    w.issue({ type: 'work', unitIds: w.units.slice(2, 4).map((u) => u.id), target: 'building', id: weaver.id });
    let carried = false;
    run(w, 150, () => { carried ||= w.units.some((u) => u.carry?.resource === 'cotton'); });
    expect(carried).toBe(true);
    expect(w.stock.cloth).toBeGreaterThan(5);
  });

  it('every workshop makes a profit, but none is far better than the rest', () => {
    for (const kind of ['kiln', 'weaver', 'beadMaker', 'shellCutter', 'coppersmith', 'sealCutter'] as const) {
      const { uses, makes, time } = RECIPES[kind]!;
      const value = (c: object) => Object.entries(c).reduce((sum, [r, n]) => sum + MARKET.worth[r as 'food'] * n, 0);
      const gain = (value(makes) - value(uses)) / time;
      expect(gain, kind).toBeGreaterThan(0.15);
      expect(gain, kind).toBeLessThan(0.3);
    }
    for (const r of RESOURCES) expect(MARKET.worth[r]).toBeGreaterThan(0);
    expect(CROPS.cottonField!.gives).toBe('cotton');
  });

  it('shells need water nearby, and cotton moist ground', () => {
    const w = new World(2600, 2);
    w.fog.start(true);
    const far = { x: 239, z: 239 };
    for (let x = 235; x < 294; x++) if (!w.placementProblem('house', x, 239)) { far.x = x; break; }
    expect(w.placementProblem('shellCutter', far.x, 239)).toMatch(/water/);
    expect(w.placementProblem('cottonField', far.x, 239)).toBeTruthy();
    expect(findPlace(w, 'shellCutter')).toBeTruthy();
  });
});

describe('streets', () => {
  it('are walked on, faster than open ground', () => {
    const time = (paved: boolean) => {
      const w = new World(2600, 1);
      peace(w);
      const { x, z } = row(w, 16);
      if (paved) for (let i = 0; i < 16; i++) w.raise('road', x + i, z);
      const [u] = w.units;
      Object.assign(u, { x: x + 0.5, z: z + 0.5 });
      w.issue({ type: 'move', unitIds: [u.id], x: x + 15.5, z: z + 0.5 });
      let t = 0;
      do { w.step(); t++; } while (u.path.length && t < 2000);
      expect(u.x).toBeCloseTo(x + 15.5, 1);
      return t;
    };
    expect(time(false) / time(true)).toBeCloseTo(STREET_PACE, 1);
  });

  it('are worth a small detour, and never block anyone', () => {
    const w = new World(2600, 1);
    const { x, z } = row(w, 16);
    for (let i = 0; i < 16; i++) w.raise('road', x + i, z);
    expect(w.map.blocked[z * w.map.size + x]).toBe(0);
    const from = { x: x + 0.5, z: z + 1.5 };
    const to = { x: x + 15.5, z: z + 1.5 };
    const path = findPath(w.map, from, to)!;
    const onStreet = path.some((p) => Math.floor(p.z) === z);
    expect(onStreet).toBe(true);
    // Raiders do not know the short cuts.
    expect(findPath(w.foeMap, from, to)).toEqual([to]);
  });

  it('can be built, dragged over, given a drain and torn down', () => {
    const w = new World(2600, 6);
    peace(w);
    rich(w);
    const { x, z } = row(w, 8);
    const unitIds = w.units.map((u) => u.id);
    for (let i = 0; i < 8; i++) w.issue({ type: 'build', unitIds, kind: 'road', x: x + i, z });
    run(w, 60);
    expect([0, 3, 7].map((i) => w.streetAt(x + i, z))).toEqual([1, 1, 1]);
    expect(w.placementProblem('road', x, z)).toBeTruthy();
    w.issue({ type: 'build', unitIds, kind: 'drain', x, z });
    run(w, 20);
    expect(w.streetAt(x, z)).toBe(2);
    const b = [...w.buildings.values()].find((o) => o.x === x && o.z === z)!;
    w.issue({ type: 'demolish', id: b.id });
    w.step();
    expect(w.streetAt(x, z)).toBe(0);
    const again = World.load(JSON.parse(JSON.stringify(w.save())));
    expect(again.streetAt(x + 3, z)).toBe(1);
    expect(again.map.blocked[z * w.map.size + x + 3]).toBe(0);
  });
});

describe('happiness', () => {
  it('grows with what people have, and makes them work faster', () => {
    const mood = (good: boolean) => {
      const w = new World(2600, 6);
      peace(w);
      rich(w);
      Object.assign(w.stock, good ? { fish: 500, meat: 500, cloth: 500 } : { pottery: 0, cloth: 0 });
      place(w, 'center');
      grow(w, 26);
      if (good) for (const b of [...w.buildings.values()]) if (b.kind === 'house') for (let x = b.x; x < b.x + b.w; x++) if (!w.placementProblem('road', x, b.z + b.d)) w.raise('road', x, b.z + b.d);
      run(w, 150);
      return { h: w.city.state.happiness, pace: w.city.pace, pots: w.stock.pottery };
    };
    const good = mood(true);
    const bad = mood(false);
    expect(good.h).toBeGreaterThan(85);
    expect(good.pace).toBeGreaterThan(1.14);
    expect(good.pots).toBeLessThan(500);
    expect(bad.h).toBeLessThan(55);
    expect(bad.pace).toBeLessThan(good.pace);
  });

  it('asks little of a small village', () => {
    const w = new World(2600, 6);
    run(w, 5);
    expect(w.city.needs.map((n) => n.name)).toEqual(['water', 'food']);
    expect(w.city.pace).toBeGreaterThanOrEqual(1);
  });

  it('brings new people to a famous town with room', () => {
    const w = new World(2600, 6);
    peace(w);
    rich(w);
    for (let i = 0; i < 4; i++) place(w, 'house');
    for (const b of [...w.buildings.values()]) {
      if (b.kind !== 'house' || w.hasWater(b)) continue;
      const spots = Array.from({ length: 81 }, (_, i) => [b.x + (i % 9) - 4, b.z + Math.floor(i / 9) - 4] as const);
      const [x, z] = spots.find(([x, z]) => !w.placementProblem('well', x, z))!;
      raise(w, 'well', x, z);
    }
    grow(w, 16);
    Object.assign(w.stock, { fish: 900, meat: 900 });
    run(w, NEEDS.newcomer * 3 + 60);
    expect(w.units.length, JSON.stringify([w.city.state, w.city.needs, w.housing])).toBeGreaterThan(16);
    expect(w.units.length).toBeLessThanOrEqual(w.housing);
  });
});

describe('requests', () => {
  const town = () => {
    const w = new World(2600, 6);
    peace(w);
    rich(w);
    place(w, 'market');
    return w;
  };
  it('come only with a market or a trading yard, and pay better than the market', () => {
    const quiet = new World(2600, 4);
    peace(quiet);
    run(quiet, REQUESTS.first + 5);
    expect(quiet.city.state.requests).toHaveLength(0);
    const w = town();
    run(w, REQUESTS.first + 5);
    const [r] = w.city.state.requests;
    expect(r).toBeTruthy();
    const [[pays, n]] = Object.entries(r.reward);
    expect(n * MARKET.worth[pays as 'gold']).toBeGreaterThan(r.amount * MARKET.worth[r.want] * 1.2);
    const before = { ...w.stock };
    w.issue({ type: 'answer', id: r.id });
    w.step();
    expect(w.stock[r.want]).toBe(before[r.want] - r.amount);
    expect(w.stock[pays as 'gold']).toBe(before[pays as 'gold'] + n);
    expect(w.city.state.answered).toBe(1);
    w.issue({ type: 'answer', id: r.id });
    w.step();
    expect(w.city.state.answered).toBe(1);
  });

  it('end when nobody answers, and never pile up', () => {
    const w = town();
    let most = 0;
    run(w, REQUESTS.first + REQUESTS.patience + REQUESTS.between * 2, () => { most = Math.max(most, w.city.state.requests.length); });
    expect(most).toBe(REQUESTS.most);
    expect(w.city.state.requests.every((r) => r.until > w.tick)).toBe(true);
    expect(w.city.state.asked).toBeGreaterThan(2);
  });

  it('a seal raises the reward and is used up', () => {
    const w = town();
    w.stock.seals = 1;
    expect(w.city.sealed({ gold: 20 })).toEqual({ gold: 20 * SEAL.bonus });
    expect(w.stock.seals).toBe(0);
    expect(w.city.sealed({ gold: 20 })).toEqual({ gold: 20 });
  });

  it('survive saving, and older saves start without them', () => {
    const w = town();
    run(w, REQUESTS.first + 5);
    const save = JSON.parse(JSON.stringify(w.save()));
    const same = World.load(save);
    expect(same.city.state).toEqual(w.city.state);
    run(w, 30);
    run(same, 30);
    expect(same.save()).toEqual(w.save());
    delete save.city;
    for (const r of FINE_GOODS) delete save.stock[r];
    const old = World.load(save);
    run(old, 10);
    expect(old.stock.cloth).toBe(0);
    expect(old.city.state.happiness).toBeGreaterThan(40);
  });
});

it('builders finish a workshop and stay to work in it', () => {
  const w = new World(2600, 4);
  peace(w);
  rich(w);
  const b = build(w, w.units, 'coppersmith', false);
  run(w, BUILDINGS.coppersmith.work + 60);
  expect(b.progress).toBe(1);
  expect(w.stock.vessels).toBeGreaterThan(2);
});
