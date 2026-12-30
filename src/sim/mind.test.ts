import { describe, expect, it } from 'vitest';
import { Governor } from './governor';
import { newMind, practised, reflect } from './mind';
import { rich, run } from './testkit';
import { World } from './world';

describe('learning', () => {
  it('follows from what happened, and each lesson comes once', () => {
    const m = newMind();
    expect(reflect(m)).toEqual([]);
    m.floods++;
    expect(reflect(m)).toEqual(['highFields', 'canals']);
    m.raids++;
    m.sides.north = 1;
    expect(reflect(m)).toEqual(['shelter', 'soldiers', 'walls']);
    m.sides.Amri = 1;
    m.losses++;
    expect(reflect(m)).toEqual(['towers', 'neighbours']);
    expect(reflect(m)).toEqual([]);
  });

  it('makes practised hands quicker', () => {
    const m = newMind();
    expect(practised(m, 'kiln')).toBe(1);
    m.practice.kiln = 400;
    expect(practised(m, 'kiln')).toBeCloseTo(1.1);
  });

  it('changes how auto mode builds: walls after an attack, canals and high fields after a flood', () => {
    const w = new World(2600);
    const auto = new Governor(w);
    let [walls, canals] = [0, 0];
    const count = (...kinds: string[]) => [...w.buildings.values()].filter((b) => kinds.includes(b.kind)).length;
    run(w, 620, () => {
      auto.turn();
      if (!w.mind.lessons.includes('walls')) walls = count('wall', 'woodWall', 'gate');
      if (!w.mind.lessons.includes('canals')) canals = count('canal');
    });
    expect([walls, canals]).toEqual([0, 0]);
    expect(count('wall', 'woodWall')).toBeGreaterThan(8);
    expect(count('gate')).toBeGreaterThan(0);
    expect(count('canal')).toBeGreaterThan(5);
    expect([...w.buildings.values()].filter((b) => b.kind === 'farm' && b.progress >= 1 && !w.inFloodZone(b)).length).toBeGreaterThan(1);
    expect(w.units.filter((u) => u.kind !== 'villager').length).toBeGreaterThan(4);
  }, 180_000);

  it('sends people without weapons home when raiders come near, and back to work', () => {
    const w = new World(2600);
    rich(w);
    const [u] = w.units;
    const tree = w.findNode('tree', u, 80)!;
    w.issue({ type: 'work', unitIds: [u.id], target: 'node', id: tree.id });
    run(w, 12);
    w.mind.raids = 1;
    run(w, 2);
    const at = w.raids.openNear({ x: u.x + 5, z: u.z })!;
    const r = w.raids.addRaider('bandit', at);
    for (let s = 0; s < 6 && !u.after; s++) run(w, 1);
    expect(u.after?.type).toBe('gather');
    w.raids.state.raiders.splice(w.raids.state.raiders.indexOf(r), 1);
    run(w, 40);
    expect(u.after).toBeUndefined();
    expect(['gather', 'deliver']).toContain(u.task.type);
  });
});
