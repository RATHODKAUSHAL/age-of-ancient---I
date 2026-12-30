import { expect, it } from 'vitest';
import { Governor } from './governor';
import { playerTurn, run } from './testkit';
import { World } from './world';

it('takes over a village that somebody else began', () => {
  const world = new World(7);
  run(world, 200, () => playerTurn(world));
  const { people, kinds } = { people: world.units.length, kinds: new Set([...world.buildings.values()].map((b) => b.kind)).size };
  const auto = new Governor(World.load(JSON.parse(JSON.stringify(world.save()))));
  const next = (auto as unknown as { world: World }).world;
  run(next, 300, () => auto.turn());
  expect(next.units.length).toBeGreaterThan(people);
  expect(new Set([...next.buildings.values()].map((b) => b.kind)).size).toBeGreaterThan(kinds);
  expect(auto.doing).not.toBe('Looking around');
}, 60_000);

it('leaves the people alone whom the player has chosen', () => {
  const world = new World(7);
  const auto = new Governor(world);
  const [mine] = world.units;
  auto.busy = new Set([mine.id]);
  run(world, 60, () => {
    auto.turn();
    expect(mine.task.type).toBe('idle');
  });
  expect(world.units.some((u) => u !== mine && u.task.type !== 'idle')).toBe(true);
});

it('goes on when a building can never be finished', () => {
  const world = new World(7);
  const auto = new Governor(world);
  const site = world.raise('storehouse', Math.floor(world.map.spawn.x) + 8, Math.floor(world.map.spawn.z) + 8);
  run(world, 240, () => {
    site.progress = 0.1;
    auto.turn();
  });
  expect(world.has('farm') && world.has('brickyard')).toBe(true);
}, 60_000);

it('trains soldiers once there are raids', () => {
  const world = new World(1, 6, undefined, undefined, 'normal');
  const auto = new Governor(world);
  run(world, 420, () => auto.turn());
  expect(world.units.some((u) => u.kind !== 'villager')).toBe(true);
}, 60_000);
