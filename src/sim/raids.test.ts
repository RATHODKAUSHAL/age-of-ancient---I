import { describe, expect, it } from 'vitest';
import { BUILDINGS, FIGHTERS, type GuardKind, RAIDS, type RaiderKind } from './defs';
import { build, rich, run } from './testkit';
import { type Building, World, type WorldSave } from './world';

function until(world: World, limit: number, ready: () => boolean) {
  for (let s = 0; s < limit && !ready(); s++) run(world, 1);
  expect(ready()).toBe(true);
}

/** Open ground west of the village, where a fight disturbs nobody. */
function field(world: World) {
  return world.spotsAround({ x: world.map.spawn.x - 8, z: world.map.spawn.z }, 40, world.map);
}

function battle(guard: GuardKind, raider: RaiderKind, each = 4) {
  const world = new World(5);
  rich(world);
  const spots = field(world);
  for (let i = 0; i < each; i++) {
    world.addUnit(guard, spots[i].x, spots[i].z);
    const at = world.spotsAround({ x: spots[i].x, z: spots[i].z + 6 }, each, world.map)[i];
    world.raids.addRaider(raider, at);
  }
  const guards = () => world.units.filter((u) => u.kind === guard);
  // Stop as soon as it is decided, before the wounded recover.
  for (let s = 0; s < 50 && guards().length && world.raids.state.raiders.length; s++) run(world, 1);
  const hp = guards().reduce((s, u) => s + u.hp, 0) / (each * FIGHTERS[guard].hp);
  return { guards: guards().length, raiders: world.raids.state.raiders.filter((r) => r.goal === 'raid').length, hp };
}

describe('fighting', () => {
  it.each([['spearman', 'brute'], ['archer', 'bandit'], ['slinger', 'bowman']] as const)('%s beats %s', (guard, raider) => {
    const result = battle(guard, raider);
    expect(result.raiders).toBe(0);
    expect(result.guards).toBeGreaterThanOrEqual(2);
  });

  it.each([['spearman', 'bowman', 'slinger'], ['archer', 'brute', 'spearman']] as const)(
    'choosing %s against %s is worse than %s', (wrong, raider, right) => {
      expect(battle(wrong, raider).hp).toBeLessThan(battle(right, raider).hp);
    });

  it('leaves workers alone, but not those who attack', () => {
    const world = new World(5);
    const [a, b] = world.units;
    const near = world.spotsAround(a, 8, world.map).at(-1)!;
    const r = world.raids.addRaider('brute', near);
    run(world, 5);
    expect(a.hp).toBe(FIGHTERS.villager.hp);
    world.issue({ type: 'attack', unitIds: [b.id], id: r.id });
    until(world, 40, () => b.hp < FIGHTERS.villager.hp);
  });

  it('sends guards back to their post afterwards', () => {
    const world = new World(5);
    const [post, , , , , , , far] = field(world);
    const u = world.addUnit('spearman', post.x, post.z);
    const r = world.raids.addRaider('bandit', far);
    until(world, 60, () => !world.raids.state.raiders.includes(r));
    until(world, 30, () => u.task.type === 'idle');
    expect(Math.hypot(u.x - post.x, u.z - post.z)).toBeLessThan(2);
  });

  it('trains guards who take up homes but do not do chores', () => {
    const world = new World(5);
    rich(world);
    const house = build(world, world.units, 'guardhouse', false);
    until(world, 60, () => house.progress >= 1);
    for (const kind of ['spearman', 'archer', 'slinger'] as const) world.issue({ type: 'draft', id: house.id, kind });
    until(world, 50, () => world.units.length === 9);
    const guards = world.units.filter((u) => u.kind !== 'villager');
    expect(guards.map((u) => u.kind)).toEqual(['spearman', 'archer', 'slinger']);
    const count = world.buildings.size;
    world.issue({ type: 'work', unitIds: guards.map((u) => u.id), target: 'node', id: [...world.nodes.keys()][0] });
    world.issue({ type: 'build', unitIds: guards.map((u) => u.id), kind: 'house', x: 10, z: 40 });
    run(world, 2);
    expect(world.buildings.size).toBe(count);
    expect(guards.every((u) => u.task.type === 'move' || u.task.type === 'idle')).toBe(true);
  });
});

describe('raids', () => {
  it('warns first, then steals and gets away from an undefended village', () => {
    const world = new World(5);
    world.stock.wood = 500;
    until(world, RAIDS.first, () => !!world.raids.state.from);
    expect(world.raids.state.raiders).toHaveLength(0);
    until(world, RAIDS.warning + 2, () => world.raids.state.raiders.length === 2);
    until(world, RAIDS.stay + 60, () => world.raids.state.raiders.length === 0);
    expect(world.stock.wood).toBe(500 - 2 * RAIDS.loot);
    expect(world.raids.state.beaten).toBe(0);
    expect(world.units.length).toBe(6);
  });

  it('gives the loot back when the thief is caught', () => {
    const world = new World(5);
    world.stock.wood = 500;
    const [spot] = field(world);
    const thief = world.raids.addRaider('bandit', spot);
    until(world, 40, () => !!thief.carry);
    expect(world.stock.wood).toBe(500 - RAIDS.loot);
    for (let i = 0; i < 3; i++) world.addUnit('archer', thief.x + 0.1 * i, thief.z);
    until(world, 20, () => world.raids.state.raiders.length === 0);
    expect(world.stock.wood).toBe(500);
    expect(world.raids.state.beaten).toBe(1);
  });

  it('lets a watchtower defend on its own', () => {
    const world = new World(5);
    rich(world);
    const tower = build(world, world.units, 'tower', false);
    until(world, 60, () => tower.progress >= 1);
    const at = world.spotsAround({ x: tower.x - 5, z: tower.z }, 1, world.map)[0];
    world.raids.addRaider('bandit', at);
    until(world, 30, () => world.raids.state.raiders.length === 0);
    expect(world.raids.state.beaten).toBe(1);
  });

  it('can be switched off, and on again', () => {
    const world = new World(5);
    world.issue({ type: 'raids', on: false });
    run(world, RAIDS.first + 60);
    expect(world.raids.state.count).toBe(0);
    world.issue({ type: 'raids', on: true });
    run(world, RAIDS.between + 5);
    expect(world.raids.state.count).toBe(1);
  });

  it('never leaves the village without a storehouse', () => {
    const world = new World(5);
    const store = [...world.buildings.values()][0];
    world.damageBuilding(store, 1e6);
    expect(world.buildings.has(store.id)).toBe(true);
  });
});

describe('walls', () => {
  /** A ring of finished wall around the village, with one gate in the west. */
  function walled(seed: number) {
    const world = new World(seed);
    rich(world);
    const { x, z } = world.map.spawn;
    const [cx, cz] = [Math.floor(x), Math.floor(z)];
    // Open ground in front of the gate, where the tests put raiders.
    for (const n of [...world.nodes.values()]) {
      if (Math.abs(n.z - cz) < 4 && n.x < cx - 9 && n.x > cx - 20) world.clearNode(n);
    }
    const ring: Building[] = [];
    for (let dz = -8; dz <= 8; dz++) {
      for (let dx = -9; dx <= 9; dx++) {
        if (Math.abs(dx) !== 9 && Math.abs(dz) !== 8) continue;
        const kind = dx === -9 && dz === 0 ? 'gate' : 'wall';
        for (const n of [...world.nodes.values()]) {
          if (n.x === cx + dx && n.z === cz + dz) world.clearNode(n);
        }
        ring.push(world.raise(kind, cx + dx, cz + dz));
      }
    }
    return { world, ring, gate: ring.find((b) => b.kind === 'gate')! };
  }

  it('lets villagers and traders through the gate, but not raiders', () => {
    const { world, gate } = walled(5);
    const u = world.units[0];
    world.issue({ type: 'move', unitIds: [u.id], x: gate.x - 4, z: gate.z });
    run(world, 15);
    expect(u.x).toBeLessThan(gate.x);
    const r = world.raids.addRaider('bandit', world.spotsAround({ x: gate.x - 6, z: gate.z }, 1, world.foeMap)[0]);
    run(world, 12);
    expect(r.x).toBeLessThan(gate.x);
    expect(world.stock.wood).toBe(5000);
  });

  it('holds raiders up until they break in', () => {
    const { world, gate, ring } = walled(5);
    const at = world.spotsAround({ x: gate.x - 6, z: gate.z }, 3, world.foeMap);
    for (const p of at) world.raids.addRaider('brute', p);
    run(world, 8);
    expect(ring.every((b) => world.buildings.has(b.id))).toBe(true);
    until(world, 60, () => ring.some((b) => !world.buildings.has(b.id)));
  });

  it('protects better than nothing', () => {
    const lost = (world: World) => {
      world.stock.food = 0; // Meals would blur the count.
      const total = () => world.stock.wood + world.stock.bricks + world.stock.clay + world.stock.copper;
      const before = total();
      const spots = world.spotsAround({ x: 2, z: world.map.spawn.z }, 4, world.foeMap);
      for (const p of spots) world.raids.addRaider('bandit', p);
      run(world, 170);
      expect(world.raids.state.raiders).toHaveLength(0);
      return before - total();
    };
    const open = new World(5);
    rich(open);
    expect(lost(walled(5).world)).toBeLessThan(lost(open));
  });

  it('builds a whole line of wall from one set of orders', () => {
    const world = new World(5);
    rich(world);
    const ids = world.units.map((u) => u.id);
    const { x, z } = world.map.spawn;
    for (let i = 0; i < 12; i++) world.issue({ type: 'build', unitIds: ids, kind: 'wall', x: Math.floor(x) - 6 + i, z: Math.floor(z) - 7 });
    run(world, 60);
    const walls = [...world.buildings.values()].filter((b) => b.kind === 'wall');
    expect(walls.length).toBeGreaterThanOrEqual(10);
    expect(walls.every((b) => b.progress === 1)).toBe(true);
    expect(world.stock.bricks).toBe(5000 - walls.length * BUILDINGS.wall.cost.bricks!);
  });
});

describe('saving with raids', () => {
  const copy = (save: WorldSave) => JSON.parse(JSON.stringify(save)) as WorldSave;

  it('continues a raid exactly where it was', () => {
    const world = new World(5);
    world.stock.wood = 500;
    const [a, b] = field(world);
    world.addUnit('archer', a.x, a.z);
    world.addUnit('spearman', b.x, b.z);
    const gate = world.raise('gate', Math.floor(world.map.spawn.x) - 12, Math.floor(world.map.spawn.z) - 6);
    run(world, RAIDS.first + 15);
    expect(world.raids.state.raiders.length).toBeGreaterThan(0);
    const loaded = World.load(copy(world.save()));
    expect(loaded.foeMap.blocked).toEqual(world.foeMap.blocked);
    expect(loaded.foeMap.blocked[gate.z * 96 + gate.x]).toBe(1);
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
