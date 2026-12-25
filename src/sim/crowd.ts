import { CORE_OFFSET, CORE_SIZE, isWalkable } from './map';
import { createRng } from './rng';
import { World } from './world';

/** Test helper: sends a crowd to random places and reports anything that goes wrong. */
export function crowdStaysMobile(seed: number): string[] {
  const problems: string[] = [];
  const rng = createRng(seed);
  const world = new World(seed, 40);
  for (let order = 0; order < 4; order++) {
    const target = { x: CORE_OFFSET + rng() * CORE_SIZE, z: CORE_OFFSET + rng() * CORE_SIZE };
    world.issue({ type: 'move', unitIds: world.units.map((u) => u.id), ...target });
    for (let i = 0; i < 1600; i++) {
      world.step();
      for (const u of world.units) {
        if (!isWalkable(world.map, u.x, u.z)) return [`order ${order}: unit ${u.id} is inside an obstacle`];
      }
    }
    const [first] = world.units;
    for (const u of world.units) {
      if (u.path.length) problems.push(`order ${order}: unit ${u.id} still walking`);
      if (Math.hypot(u.x - first.x, u.z - first.z) > 25) problems.push(`order ${order}: unit ${u.id} left behind`);
    }
  }
  return problems;
}
