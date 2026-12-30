import { describe, expect, it } from 'vitest';
import { DAY, growthAt, hourOf, rainAt, seasonAt } from './climate';
import { FLOOD, HERD, HOUSES, MARKET, NODES, YEAR } from './defs';
import { FLOOD_REACH, generateMap, isWalkable, Terrain } from './map';
import { LANDS, SITE_IDS } from './sites';
import { asBefore, build, findPlace, nearestNode, playerTurn, rich, run } from './testkit';
import { World, type WorldSave } from './world';

const ids = (world: World, n = 99) => world.units.slice(0, n).map((u) => u.id);
const copy = (world: World) => JSON.parse(JSON.stringify(world.save())) as WorldSave;
const quiet = (seed = 5) => {
  const world = new World(seed);
  rich(world);
  world.issue({ type: 'raids', on: false });
  world.step();
  return world;
};

describe('gold', () => {
  it('lies within walking distance of every village', () => {
    for (const seed of [1, 5, 2600]) {
      const world = new World(seed);
      const rock = nearestNode(world, 'gold');
      expect(Math.hypot(rock.x - world.map.spawn.x, rock.z - world.map.spawn.z)).toBeLessThan(30);
      expect(NODES.gold.amounts).toContain(rock.amount);
    }
  });

  it('turns up in villages saved before there was gold, but never under a house or a person', () => {
    const world = new World(2600);
    run(world, 20);
    const old = asBefore(world, 216);
    for (const r of ['gold', 'fish', 'meat', 'milk'] as const) delete (old.stock as Partial<WorldSave['stock']>)[r];
    old.nodes = (old.nodes as { kind: string }[]).filter((n) => n.kind !== 'gold') as WorldSave['nodes'];
    const vein = nearestNode(world, 'gold');
    Object.assign(old.units[0], { x: vein.x - 234 + 0.5, z: vein.z - 234 + 0.5, path: [] });
    const loaded = World.load(old);
    const gold = [...loaded.nodes.values()].filter((n) => n.kind === 'gold');
    expect(gold.length).toBeGreaterThan(10);
    expect(new Set([...loaded.nodes.values()].map((n) => n.id)).size).toBe(loaded.nodes.size);
    expect(gold.some((n) => n.x === vein.x && n.z === vein.z)).toBe(false);
    expect(loaded.stock).toMatchObject({ gold: 0, fish: 0, meat: 0, milk: 0 });
    run(loaded, 30);
  });
});

describe('food', () => {
  it('of any kind pays a price in food, grain first', () => {
    const world = quiet();
    Object.assign(world.stock, { food: 4, fish: 3, meat: 50, milk: 0 });
    expect(world.canAfford({ food: 57 })).toBe(true);
    expect(world.canAfford({ food: 58 })).toBe(false);
    expect(world.canAfford({ food: 10, meat: 50 })).toBe(false);
    world.pay({ food: 10 });
    expect(world.stock).toMatchObject({ food: 0, fish: 0, meat: 47 });
  });

  it('that spoils is eaten first', () => {
    const world = quiet();
    Object.assign(world.stock, { food: 100, fish: 0, meat: 4, milk: 1 });
    while (world.tick % 400) world.step();
    expect(world.stock).toMatchObject({ food: 99, meat: 0, milk: 0 });
    expect(world.hungry).toBe(false);
  });
});

describe('the market', () => {
  const withMarket = () => {
    const world = quiet();
    const market = build(world, world.units, 'market');
    while (market.progress < 1) world.step();
    world.issue({ type: 'stop', unitIds: ids(world) });
    world.step();
    rich(world);
    return { world, market };
  };

  it('sells goods for gold or for food, at the price it named', () => {
    const { world } = withMarket();
    const before = { ...world.stock };
    const gold = world.quote('pottery', 'gold', 12);
    expect(gold).toBeGreaterThan(7);
    world.issue({ type: 'sell', give: 'pottery', get: 'gold', amount: 12 });
    world.step();
    expect(world.stock.pottery).toBe(before.pottery - 12);
    expect(world.stock.gold).toBe(before.gold + gold);
    const food = world.quote('copper', 'food', 10);
    world.issue({ type: 'sell', give: 'copper', get: 'food', amount: 10 });
    world.step();
    expect(world.stock.food).toBe(before.food + food);
  });

  it('pays less when flooded with one good, and recovers', () => {
    const { world } = withMarket();
    const first = world.quote('pottery', 'gold', 20);
    world.issue({ type: 'sell', give: 'pottery', get: 'gold', amount: 40 });
    world.step();
    expect(world.quote('pottery', 'gold', 20)).toBeLessThan(first);
    run(world, 150);
    expect(world.quote('pottery', 'gold', 20)).toBe(first);
  });

  it('never makes goods out of nothing', () => {
    const { world } = withMarket();
    for (const amount of [-5, 0, 0.5, Number.NaN, 1e9]) world.issue({ type: 'sell', give: 'gold', get: 'food', amount });
    world.issue({ type: 'sell', give: 'wood', get: 'wood', amount: 10 });
    const before = { ...world.stock };
    world.step();
    expect(world.stock).toEqual(before);
    // There and back again always costs something.
    for (const r of ['food', 'pottery', 'copper', 'bricks'] as const) expect(world.quote('gold', r, world.quote(r, 'gold', 100))).toBeLessThan(100);
  });

  it('needs a market house', () => {
    const world = quiet();
    world.issue({ type: 'sell', give: 'pottery', get: 'gold', amount: 10 });
    world.step();
    expect(world.stock.gold).toBe(500);
  });

  it('has sellers who sell by themselves and leave what the player wants to keep', () => {
    const { world, market } = withMarket();
    world.stock.pottery = 60;
    world.issue({ type: 'work', unitIds: ids(world, 3), target: 'building', id: market.id });
    run(world, 15);
    expect(world.stock.pottery).toBe(60);
    world.issue({ type: 'rule', id: market.id, rule: { give: 'pottery', get: 'gold', keep: 20 } });
    run(world, 60);
    expect(world.stock.pottery).toBe(20);
    expect(world.stock.gold).toBeGreaterThan(500 + 40 * 0.4);
    expect(world.units.filter((u) => u.task.type === 'craft')).toHaveLength(3);
  });

  it('collects cheap goods until they are worth a piece of gold', () => {
    const { world, market } = withMarket();
    world.stock.clay = 100;
    expect(world.quote('clay', 'gold', MARKET.batch)).toBe(0);
    world.issue({ type: 'rule', id: market.id, rule: { give: 'clay', get: 'gold', keep: 0 } });
    world.issue({ type: 'work', unitIds: ids(world, 1), target: 'building', id: market.id });
    run(world, 40);
    expect(world.stock.gold).toBeGreaterThan(500);
  });
});

it('keeps cattle: herders bring milk, calves are born, and one can be taken for meat', () => {
  const world = quiet();
  const shed = build(world, world.units, 'cattleShed');
  run(world, 30);
  expect(shed.progress).toBe(1);
  // The builders stay and look after the animals.
  expect(shed.herd).toBeGreaterThanOrEqual(HERD.first);
  shed.herd = HERD.first;
  world.issue({ type: 'work', unitIds: ids(world, 2), target: 'building', id: shed.id });
  let milk = 0;
  let last = 0;
  run(world, 90, () => {
    milk += Math.max(0, world.stock.milk - last);
    last = world.stock.milk;
  });
  expect(milk).toBeGreaterThan(20);
  expect(shed.herd).toBeGreaterThan(HERD.first);
  run(world, 200);
  expect(shed.herd).toBe(HERD.most);
  const { meat } = world.stock;
  for (let i = 0; i < 9; i++) world.issue({ type: 'slaughter', id: shed.id });
  world.step();
  expect(world.stock.meat - meat).toBe(HERD.most * HERD.meat);
  expect(shed.herd).toBe(0);
  run(world, 60);
  expect(shed.herd).toBeGreaterThan(0);
});

describe('farming', () => {
  it('one farmer ploughs behind the oxen, from one end of the field to the other', () => {
    const world = quiet();
    const farm = build(world, world.units.slice(0, 3), 'farm');
    while (farm.progress < 1) world.step();
    const seen = new Set<string>();
    let most = 0;
    for (let i = 0; i < 1200 && farm.crop!.stage === 'sow'; i++) {
      world.step();
      const team = world.units.filter((u) => u.ploughing);
      most = Math.max(most, team.length);
      for (const u of team) seen.add(`${Math.floor(u.x) - farm.x},${Math.floor(u.z) - farm.z}`);
    }
    expect(farm.crop!.stage).toBe('grow');
    expect(most).toBe(1);
    expect(seen.size).toBeGreaterThan(5);
    run(world, 2);
    expect(world.units.some((u) => u.ploughing)).toBe(false);
  });

  it('lets a ploughing farmer be called away', () => {
    const world = quiet();
    const farm = build(world, world.units.slice(0, 1), 'farm');
    const [u] = world.units;
    while (!u.ploughing) world.step();
    const to = world.map.spawn;
    world.issue({ type: 'move', unitIds: [u.id], x: to.x, z: to.z });
    run(world, 25);
    expect(u.ploughing).toBe(false);
    expect(Math.hypot(u.x - to.x, u.z - to.z)).toBeLessThan(2);
    expect(world.workersAt(farm.id)).toBe(0);
  });

  it('is quicker beside a windmill', () => {
    const time = (mill: boolean) => {
      const world = quiet();
      const farm = build(world, world.units, 'farm');
      if (mill) {
        for (let z = farm.z - 6, done = false; z < farm.z + 6 && !done; z++) {
          for (let x = farm.x - 9; x < farm.x - 2 && !done; x++) if (!world.placementProblem('windmill', x, z)) done = !!world.raise('windmill', x, z);
        }
        expect(world.has('windmill')).toBe(true);
      }
      while (farm.crop!.stage !== 'grow') world.step();
      const from = world.tick;
      while (farm.crop!.stage === 'grow') world.step();
      return world.tick - from;
    };
    expect(time(true)).toBeLessThan(time(false) * 0.85);
  });
});

it('a temple lifts the pace, and a house can become a great house', () => {
  const world = quiet();
  const before = world.pace();
  world.raise('temple', ...Object.values(findPlace(world, 'temple')!) as [number, number]);
  world.step();
  expect(world.pace()).toBeCloseTo(before * 1.1);
  const house = [...world.buildings.values()].find((b) => b.kind === 'house')!;
  if (!world.hasWater(house)) world.raise('well', ...Object.values(findPlace(world, 'well')!) as [number, number]);
  for (const level of [2, 3, 4] as const) {
    world.issue({ type: 'upgrade', id: house.id });
    run(world, HOUSES[level].time + 1);
    expect(house.level).toBe(level);
  }
  const { gold } = world.stock;
  world.issue({ type: 'upgrade', id: house.id });
  run(world, 1);
  expect(world.stock.gold).toBe(gold);
});

describe('the climate', () => {
  it('turns through all seasons and a day', () => {
    const seasons = Array.from({ length: YEAR }, (_, s) => seasonAt(s));
    expect(new Set(seasons).size).toBe(4);
    expect(seasonAt(FLOOD.peak)).toBe('rains');
    expect(hourOf(0)).toBeGreaterThan(0.25);
    expect(hourOf(DAY * 3)).toBeCloseTo(hourOf(0));
  });

  it('rains in the rainy season, now and then in winter, and never in summer', () => {
    const wet = { winter: 0, summer: 0, rains: 0, autumn: 0 };
    for (let s = 0; s < YEAR * 20; s++) {
      const rain = rainAt(s, 5);
      expect(rain).toBeGreaterThanOrEqual(0);
      expect(rain).toBeLessThanOrEqual(1);
      if (rain > 0.2) wet[seasonAt(s)]++;
    }
    expect(wet.summer + wet.autumn).toBe(0);
    expect(wet.winter).toBeGreaterThan(0);
    expect(wet.rains).toBeGreaterThan(wet.winter * 3);
    expect(growthAt(100, 5)).toBeLessThan(1);
  });
});

describe('places', () => {
  it.each(SITE_IDS)('%s can be lived in', (site) => {
    const { seed } = LANDS[site];
    const world = new World(seed, 6, undefined, site);
    const { spawn } = world.map;
    expect(isWalkable(world.map, spawn.x, spawn.z)).toBe(true);
    for (const kind of ['tree', 'bush', 'stone', 'clay', 'copper', 'gold'] as const) {
      const n = nearestNode(world, kind);
      expect(Math.hypot(n.x - spawn.x, n.z - spawn.z), kind).toBeLessThan(36);
    }
    for (const kind of ['farm', 'house', 'temple', 'greatBath', 'market', 'cattleShed'] as const) expect(findPlace(world, kind), kind).not.toBeNull();
    expect([...world.wildlife.animals.values()].filter((a) => a.swims && Math.hypot(a.x - spawn.x, a.z - spawn.z) < 40).length).toBeGreaterThan(3);
    run(world, 100, () => playerTurn(world));
    const loaded = World.load(copy(world));
    expect(loaded.site).toBe(site);
    expect(loaded.map.terrain).toEqual(world.map.terrain);
    for (const w of [world, loaded]) run(w, 40, () => playerTurn(w));
    expect(copy(loaded)).toEqual(copy(world));
  }, 180_000);

  it('differ: a sea at the ports, two streams at Dholavira', () => {
    const land = (site: (typeof SITE_IDS)[number]) => generateMap(LANDS[site].seed, undefined, LANDS[site]);
    const sea = land('lothal');
    for (let z = 0; z < sea.size; z++) expect(sea.terrain[z * sea.size + sea.size - 1]).toBe(Terrain.Water);
    expect(sea.terrain).not.toContain(Terrain.Ford);
    const island = land('dholavira');
    const row = Math.floor(island.spawn.z) * island.size;
    let rivers = 0;
    for (let x = 1; x < island.size; x++) if (island.terrain[row + x] === Terrain.Water && island.terrain[row + x - 1] !== Terrain.Water) rivers++;
    expect(rivers).toBe(2);
    expect(island.riverDist[row + Math.floor(island.spawn.x)]).toBeGreaterThan(FLOOD_REACH);
  });

  it('has no bridge across the sea', () => {
    const world = new World(LANDS.lothal.seed, 6, undefined, 'lothal');
    const z = Math.floor(world.map.spawn.z);
    const x = Array.from({ length: world.map.size }, (_, i) => i).find((i) => world.map.terrain[z * world.map.size + i] === Terrain.Water)!;
    expect(world.placementProblem('bridge', x, z)).toBeTruthy();
  });
});
