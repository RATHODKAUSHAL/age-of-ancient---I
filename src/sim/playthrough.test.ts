import { expect, it } from 'vitest';
import { playerTurn, run } from './testkit';
import { World } from './world';

it.each([2600, 1, 7])('can be played from first hut to Great Bath (seed %i)', (seed) => {
  const world = new World(seed);
  let done = 0;
  run(world, 1500, () => {
    if (!done && world.has('greatBath')) done = world.seconds;
    if (!done) playerTurn(world);
  });
  expect(done, JSON.stringify({ stock: world.stock, people: world.units.length })).toBeGreaterThan(300);
}, 60_000);
