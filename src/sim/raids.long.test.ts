import { expect, it } from 'vitest';
import { RAIDS } from './defs';
import { rich, run } from './testkit';
import { World } from './world';

it.each([1, 7, 42, 2600])('never gets stuck over many raids (seed %i)', (seed) => {
  const world = new World(seed);
  rich(world);
  run(world, RAIDS.first + RAIDS.between * 6 - 5, () => {
    world.stock.food = 5000;
    // By the time the next raid is due, the last one must be over.
    const { next, raiders } = world.raids.state;
    if (next! - world.tick < 200) expect(raiders).toHaveLength(0);
  });
  expect(world.raids.state.count).toBe(6);
});
