import { describe, expect, it } from 'vitest';
import { AGES, ageOf, FROM_AGE, LEAVING, TECH_LIST, TECHS, VICTORY } from './ages';
import { type BuildingKind, BUILDINGS, type Cost, type Resource } from './defs';
import { build, findPlace, rich, run } from './testkit';
import { type Building, World, type WorldSave } from './world';

const quiet = (difficulty?: 'easy' | 'normal' | 'hard') => {
  const world = new World(3, 6, undefined, undefined, difficulty);
  world.raids.setOn(false);
  return world;
};
const crowd = (world: World, n: number) => {
  while (world.units.length < n) world.addVillager(world.map.spawn.x, world.map.spawn.z);
};
const stocked = (world: World, cost: Cost) => Object.entries(cost).forEach(([r, n]) => (world.stock[r as Resource] = n));

describe('ages', () => {
  it('starts as a village, where the buildings of later ages cannot be built', () => {
    const world = quiet();
    rich(world);
    world.progress.state.age = 1;
    for (const kind of Object.keys(FROM_AGE) as BuildingKind[]) {
      const place = findPlace(world, kind);
      if (!place) continue;
      const before = world.buildings.size;
      world.issue({ type: 'build', unitIds: [world.units[0].id], kind, ...place });
      world.step();
      expect(world.buildings.size, kind).toBe(before);
    }
    expect(build(world, world.units, 'kiln').kind).toBe('kiln');
  });

  it('needs people, happiness, trade and the price before the next age', () => {
    const world = quiet();
    const needs = AGES[2].needs!;
    const tryIt = () => {
      world.issue({ type: 'advance' });
      world.step();
      return world.progress.state.age;
    };
    stocked(world, needs.cost);
    expect(tryIt()).toBe(1);
    crowd(world, needs.people);
    expect(tryIt()).toBe(1);
    world.sold = needs.traded;
    world.city.state.happiness = needs.happiness - 5;
    expect(tryIt()).toBe(1);
    world.city.state.happiness = needs.happiness + 5;
    world.stock.wood = 0;
    expect(tryIt()).toBe(1);
    world.stock.wood = needs.cost.wood!;
    expect(tryIt()).toBe(2);
    expect(world.stock.wood).toBe(0);
    expect(tryIt()).toBe(2);
  });

  it('counts sales, barter and requests as trade', () => {
    const world = quiet();
    rich(world);
    run(world, 1);
    build(world, world.units, 'market');
    run(world, 60);
    world.issue({ type: 'sell', give: 'pottery', get: 'gold', amount: 5 });
    world.step();
    const sold = world.progress.traded;
    expect(sold).toBeGreaterThan(2);
    world.city.state.requests = [{ id: 1, who: 0, want: 'pottery', amount: 6, reward: { gold: 9 }, until: 1e9 }];
    world.issue({ type: 'answer', id: 1 });
    world.step();
    expect(world.progress.traded).toBeCloseTo(sold + 6);
  });

  it('raises houses only as far as the age allows', () => {
    const world = quiet();
    rich(world);
    const house = build(world, world.units, 'house');
    const { x, z } = house;
    run(world, 40);
    build(world, world.units, 'well');
    run(world, 30);
    world.hasWater = (() => true) as World['hasWater'];
    house.level = 2;
    world.progress.state.age = 1;
    world.issue({ type: 'upgrade', id: house.id });
    world.step();
    expect(house.upgrading, `${x},${z}`).toBeNull();
    world.progress.state.age = 2;
    world.issue({ type: 'upgrade', id: house.id });
    world.step();
    expect(house.upgrading).not.toBeNull();
  });
});

describe('discoveries', () => {
  it('learns one thing at a time, and only what the age allows', () => {
    const world = quiet();
    rich(world);
    world.progress.state.age = 1;
    const study = (name: keyof typeof TECHS) => {
      world.issue({ type: 'study', name });
      world.step();
    };
    study('wheel');
    expect(world.progress.state.study).toBeNull();
    study('baskets');
    study('furrows');
    expect(world.progress.state.study?.name).toBe('baskets');
    const { food } = world.stock;
    expect(food).toBeGreaterThan(5000 - 40);
    run(world, TECHS.baskets.time + 1);
    expect(world.progress.knows('baskets')).toBe(true);
    expect(world.armful).toBe(15);
    study('baskets');
    expect(world.progress.state.study).toBeNull();
  });

  it('has a use for every discovery', () => {
    const world = quiet();
    const { known } = world.progress.state;
    known.push(...TECH_LIST.map(([name]) => name));
    for (const kind of ['brickyard', 'kiln', 'beadMaker', 'shellCutter', 'sealCutter', 'coppersmith'] as const) expect(world.progress.skill(kind), kind).toBeGreaterThan(1.3);
    expect(world.progress.skill('weaver')).toBe(1);
    const plain = quiet();
    expect(world.quote('pottery', 'gold', 10)).toBeGreaterThan(plain.quote('pottery', 'gold', 10));
  });

  it('makes bricks faster with moulds', () => {
    const bricks = (moulds: boolean) => {
      const world = quiet();
      rich(world);
      if (moulds) world.progress.state.known.push('moulds');
      const yard = build(world, world.units, 'brickyard');
      run(world, 40);
      const before = world.stock.bricks;
      world.issue({ type: 'work', unitIds: world.units.slice(0, 4).map((u) => u.id), target: 'building', id: yard.id });
      run(world, 60);
      return world.stock.bricks - before;
    };
    expect(bricks(true) / bricks(false)).toBeGreaterThan(1.2);
  });
});

describe('difficulty', () => {
  it('changes what a village starts with and when raiders come', () => {
    const [easy, normal, hard] = [new World(3, 6, undefined, undefined, 'easy'), new World(3), new World(3, 6, undefined, undefined, 'hard')];
    expect(easy.stock.food).toBeGreaterThan(normal.stock.food);
    expect(easy.raids.state.next!).toBeGreaterThan(normal.raids.state.next!);
    expect(hard.raids.state.next!).toBeLessThan(normal.raids.state.next!);
    expect(hard.progress.goal.traded).toBeGreaterThan(normal.progress.goal.traded);
    expect(normal.progress.state.difficulty).toBe('normal');
  });
});

describe('the end', () => {
  const starve = (difficulty: 'easy' | 'normal') => {
    const world = quiet(difficulty);
    world.city.state.happiness = 5;
    run(world, LEAVING.patience + LEAVING.every * 10, () => {
      Object.assign(world.stock, { food: 0, fish: 0, meat: 0, milk: 0 });
      world.city.state.happiness = Math.min(5, world.city.state.happiness);
    });
    return world;
  };

  it('is lost when everybody has left', () => {
    const world = starve('normal');
    expect(world.units.filter((u) => u.kind === 'villager')).toHaveLength(0);
    expect(world.progress.state.lost).toBe(true);
  });

  it('never comes on easy', () => {
    const world = starve('easy');
    expect(world.units).toHaveLength(6);
    expect(world.progress.state.lost).toBe(false);
  });

  it('is won with the Great Bath, happiness and trade in the last age, and play goes on', () => {
    const world = quiet();
    rich(world);
    crowd(world, VICTORY.people);
    build(world, world.units, 'greatBath');
    const happy = () => {
      world.city.state.happiness = 95;
    };
    run(world, 60, happy);
    expect(world.has('greatBath')).toBe(true);
    expect(world.progress.state.won).toBeNull();
    world.sold = VICTORY.traded;
    run(world, 2, happy);
    const { won } = world.progress.state;
    expect(won).not.toBeNull();
    run(world, 5, happy);
    expect(world.progress.state.won).toBe(won);
  });
});

describe('saving', () => {
  it('keeps age, discoveries and difficulty', () => {
    const world = quiet('hard');
    rich(world);
    world.issue({ type: 'study', name: 'baskets' });
    run(world, 5);
    const copy = World.load(JSON.parse(JSON.stringify(world.save())) as WorldSave);
    expect(copy.progress.state).toEqual(world.progress.state);
    run(world, 30);
    run(copy, 30);
    expect(copy.save()).toEqual(world.save());
  });

  it('gives an old village the age its buildings come from', () => {
    const world = quiet();
    rich(world);
    const old = (kind: BuildingKind): World => {
      const b: Building = build(world, world.units, kind);
      expect(b.kind).toBe(kind);
      const save = world.save();
      delete save.progress;
      return World.load(JSON.parse(JSON.stringify(save)) as WorldSave);
    };
    expect(old('kiln').progress.state.age).toBe(1);
    expect(old('granary').progress.state.age).toBe(2);
    expect(old('temple').progress.state.age).toBe(3);
    expect(old('greatBath').progress.state).toMatchObject({ age: 4, difficulty: 'normal', lost: false });
    expect(Object.keys(BUILDINGS).every((k) => ageOf(k as BuildingKind) >= 1)).toBe(true);
  });
});
