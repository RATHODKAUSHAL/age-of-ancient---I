import { describe, expect, it } from 'vitest';
import { HOUSES, TICKS_PER_SECOND } from './defs';
import { ageOf, ILL, LIFE } from './people';
import { build, playerTurn, rich, run, send } from './testkit';
import { World, type WorldSave } from './world';

const reload = (world: World) => World.load(JSON.parse(JSON.stringify(world.save())) as WorldSave);
const years = (n: number) => n * LIFE.year * TICKS_PER_SECOND;

describe('names and families', () => {
  it('gives everyone a name of their own, an age and a home', () => {
    const world = new World(2600);
    run(world, 10);
    const lives = world.units.map((u) => u.life!);
    expect(new Set(lives.map((l) => l.name)).size).toBe(6);
    for (const l of lives) {
      expect(ageOf(l, world.tick)).toBeGreaterThanOrEqual(LIFE.young[0]);
      expect(world.buildings.has(l.home!)).toBe(true);
    }
    const perHome = new Map<number, number>();
    for (const l of lives) perHome.set(l.home!, (perHome.get(l.home!) ?? 0) + 1);
    for (const [id, n] of perHome) if (world.buildings.get(id)!.kind === 'house') expect(n).toBeLessThanOrEqual(HOUSES[1].homes);
  });

  it('couples have children, who grow up with their skills and start to work', () => {
    const world = new World(2600);
    rich(world);
    world.raids.setOn(false);
    send(world, world.units, 'tree');
    for (let s = 0; s < 600 && !world.people.state.children.length; s++) run(world, 1);
    const [child] = world.people.state.children;
    expect(child).toBeDefined();
    const [mother, father] = child.life.parents.map((p) => world.getUnit(p.id)!);
    expect(mother.life!.mate).toBe(father.id);
    expect(mother.life!.home).toBe(child.life.home);
    child.life.born = world.tick - years(LIFE.grown);
    run(world, 2);
    const grown = world.getUnit(child.id)!;
    expect(grown.life!.name).toBe(child.life.name);
    expect(grown.life!.skills.wood).toBeGreaterThan(0);
    expect(grown.task.type).toBe('gather');
    expect(world.people.state.children).not.toContain(child);
  });

  it('brothers and sisters do not marry', () => {
    const world = new World(2600);
    for (const u of world.units) u.life!.parents = [{ id: 9999, name: 'Amma' }];
    run(world, 40);
    expect(world.units.every((u) => u.life!.mate === null)).toBe(true);
  });
});

describe('old age', () => {
  it('slows people down, and ends', () => {
    const world = new World(2600);
    const [a, b] = world.units;
    a.life!.born = world.tick - years(LIFE.old);
    b.life!.ends = world.tick;
    run(world, 2);
    expect(a.old).toBe(true);
    expect(a.slow).toBeLessThan(1);
    expect(world.units).not.toContain(b);
    expect(world.notices.some((n) => n.text.includes(b.life!.name) && n.text.includes('old age'))).toBe(true);
  });

  it('is easier to bear with a burial ground', () => {
    const grief = (ground: boolean) => {
      const world = new World(2600);
      rich(world);
      const g = ground ? build(world, world.units, 'burialGround', false) : null;
      run(world, 60);
      world.units[0].life!.ends = world.tick;
      run(world, 2);
      if (g) expect(g.graves).toBe(1);
      return world.people.state.grief;
    };
    expect(grief(true)).toBeLessThan(grief(false) / 2);
  });
});

it('practice makes people faster', () => {
  const world = new World(2600);
  const [u] = world.units;
  send(world, [u], 'tree');
  run(world, 60);
  expect(u.life!.skills.wood).toBeGreaterThan(20);
  const before = world.pace(u);
  u.life!.skills.wood = 1000;
  expect(world.pace(u)).toBeCloseTo(before * 1.25);
  // It helps only with the same work.
  u.life!.skills = { kiln: 1000 };
  expect(world.pace(u)).toBeCloseTo(before);
});

describe('sickness', () => {
  const big = (people = 24) => {
    const world = new World(2600, people);
    rich(world);
    world.raids.setOn(false);
    return world;
  };

  it('comes from dirty water and missing drains', () => {
    const cases = (clean: boolean) => {
      const world = big(40);
      // Room for nearly everyone: only those with a home gain from clean streets.
      for (const b of world.buildings.values()) if (b.kind === 'house') b.level = 4;
      const { city } = world;
      world.hasWater = () => clean;
      city.beside = () => clean;
      const ill = new Set<number>();
      run(world, 400, () => world.units.forEach((u) => u.life!.ill && ill.add(u.id)));
      return ill.size;
    };
    const [clean, dirty] = [cases(true), cases(false)];
    expect(dirty).toBeGreaterThan(5);
    expect(clean).toBeLessThan(dirty / 3);
  });

  it('slows people down, until a healer finds and cures them', () => {
    const world = big();
    const house = build(world, world.units.slice(0, 5), 'healer', false);
    run(world, 30);
    const patient = world.units.at(-1)!;
    const well = world.pace(patient);
    patient.life!.ill = { kind: 'fever', since: world.tick };
    expect(world.pace(patient)).toBeCloseTo(well / 2);
    world.issue({ type: 'work', unitIds: [world.units[0].id], target: 'building', id: house.id });
    run(world, 45);
    expect(patient.life!.ill).toBeUndefined();
    expect(world.people.state.cured).toBeGreaterThan(0);
    expect(world.units[0].life!.skills.heal).toBeGreaterThan(0);
  });

  it('is over by itself after a while, and small villages stay healthy', () => {
    const world = new World(2600);
    world.hasWater = () => false;
    run(world, 200);
    expect(world.people.ill).toBe(0);
    const town = big();
    town.progress.state.difficulty = 'easy';
    const u = town.units[3];
    u.life!.ill = { kind: 'stomach', since: 0 };
    for (let s = 0; s < ILL.lasts + 10; s++) run(town, 1);
    expect(u.life!.ill).toBeUndefined();
  });
});

it('people of an older save get names, and children are saved', () => {
  const world = new World(2600);
  run(world, 60, () => playerTurn(world));
  const old = JSON.parse(JSON.stringify(world.save())) as WorldSave;
  delete old.people;
  for (const u of old.units) delete u.life;
  const loaded = World.load(old);
  expect(loaded.units.every((u) => u.life!.name)).toBe(true);
  run(loaded, 30, () => playerTurn(loaded));

  const young = new World(2600);
  rich(young);
  young.raids.setOn(false);
  for (let s = 0; s < 600 && !young.people.state.children.length; s++) run(young, 1);
  // Old enough to run about.
  young.people.state.children[0].life.born -= years(6);
  run(young, 40);
  const again = reload(young);
  expect(again.save()).toEqual(young.save());
  for (const w of [young, again]) run(w, 60);
  expect(again.save()).toEqual(young.save());
});
