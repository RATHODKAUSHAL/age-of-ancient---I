import { describe, expect, it } from 'vitest';
import { FLOOD, HOUSES, RESOURCES, TRADE, TRADERS } from './defs';
import { build, rich, run } from './testkit';
import { World } from './world';

function until(world: World, limit: number, ready: () => boolean) {
  for (let s = 0; s < limit && !ready(); s++) run(world, 1);
  expect(ready()).toBe(true);
}

function withYard(seed = 5) {
  const world = new World(seed);
  rich(world);
  const yard = build(world, world.units, 'tradingYard', false);
  until(world, 90, () => yard.progress >= 1);
  return { world, yard };
}

describe('pottery', () => {
  it('turns clay and firewood into pots, and waits when either runs out', () => {
    const world = new World(5);
    rich(world);
    const kiln = build(world, world.units.slice(0, 4), 'kiln');
    until(world, 60, () => kiln.progress >= 1);
    Object.assign(world.stock, { clay: 100, wood: 10, pottery: 0 });
    run(world, 90);
    expect(world.stock).toMatchObject({ clay: 80, wood: 0, pottery: 10 });
    expect(world.workersAt(kiln.id)).toBe(4);
  });

  it('is needed for a courtyard house', () => {
    const world = new World(5);
    rich(world);
    const house = [...world.buildings.values()].find((b) => b.kind === 'house' && world.hasWater(b))
      ?? build(world, world.units, 'house', true);
    until(world, 40, () => house.progress >= 1);
    const homes = world.housing;
    world.issue({ type: 'upgrade', id: house.id });
    run(world, HOUSES[2].time + 1);
    world.stock.pottery = 0;
    world.issue({ type: 'upgrade', id: house.id });
    run(world, HOUSES[3].time + 1);
    expect(house.level).toBe(2);
    world.stock.pottery = 12;
    world.issue({ type: 'upgrade', id: house.id });
    run(world, HOUSES[3].time + 1);
    expect(house.level).toBe(3);
    expect(world.stock.pottery).toBe(0);
    if (house.hp > FLOOD.damage) expect(world.housing - homes).toBe(6);
  });
});

describe('trade', () => {
  it.each([1, 5, 7, 42, 2600])('brings every kind of trader in turn (seed %i)', (seed) => {
    const { world } = withYard(seed);
    // Seven visits take long enough for raiders to come and wreck the yard.
    world.issue({ type: 'raids', on: false });
    const seen = new Set<string>();
    for (let visit = 0; visit < TRADERS.length; visit++) {
      until(world, 200, () => world.caravan?.phase === 'trading');
      seen.add(world.caravan!.name);
      until(world, TRADE.stay + 90, () => !world.caravan);
    }
    expect(seen.size).toBe(TRADERS.length);
  });

  it('swaps goods, up to the limit, and only while the traders are here', () => {
    const { world } = withYard();
    until(world, 90, () => !!world.caravan);
    world.issue({ type: 'trade', offer: 0 });
    world.step();
    expect(world.trades).toBe(0);
    until(world, 90, () => world.caravan?.phase === 'trading');
    const { give, get } = world.caravan!.offers[0];
    const before = { ...world.stock };
    for (let i = 0; i < TRADE.deals + 2; i++) world.issue({ type: 'trade', offer: 0 });
    world.issue({ type: 'trade', offer: 99 });
    world.step();
    expect(world.trades).toBe(TRADE.deals);
    for (const r of RESOURCES) {
      if (r !== 'food') expect(world.stock[r] - before[r]).toBe(TRADE.deals * ((get[r] ?? 0) - (give[r] ?? 0)));
    }
  });

  it('refuses a swap the village cannot pay for', () => {
    const { world } = withYard();
    until(world, 120, () => world.caravan?.phase === 'trading');
    for (const r of RESOURCES) world.stock[r] = 0;
    for (let i = 0; i < 3; i++) world.issue({ type: 'trade', offer: i });
    world.step();
    expect(world.trades).toBe(0);
  });

  it('sends traders home when the yard is torn down', () => {
    const { world, yard } = withYard();
    until(world, 120, () => world.caravan?.phase === 'trading');
    world.issue({ type: 'demolish', id: yard.id });
    run(world, 1);
    expect(world.caravan?.phase).toBe('leaving');
    until(world, 120, () => !world.caravan);
    run(world, 120);
    expect(world.caravan).toBeNull();
  });
});
