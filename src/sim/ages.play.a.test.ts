import { expect, it } from 'vitest';
import { Governor } from './governor';
import { World } from './world';

it('can be played from the first hut to victory (normal)', () => {
  const world = new World(1, 6, undefined, undefined, 'normal');
  world.raids.setOn(true);
  const player = new Governor(world);
  while (world.seconds < 1500 && world.progress.state.won === null && !world.progress.state.lost) {
    player.turn();
    for (let i = 0; i < 20; i++) world.step();
  }
  expect(world.progress.state.won, player.report()).not.toBeNull();
  // Not in a rush either.
  expect(world.seconds).toBeGreaterThan(600);
}, 120_000);
