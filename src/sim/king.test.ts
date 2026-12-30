import { describe, expect, it } from 'vitest';
import { FIGHTERS, type KingWeapon } from './defs';
import { KING_ID, KING_PACE } from './king';
import { isWalkable } from './map';
import { World } from './world';

const steps = (w: World, n: number) => {
  for (let i = 0; i < n; i++) w.step();
};
const lead = () => {
  const w = new World(2600);
  w.issue({ type: 'king', act: 'lead', on: true });
  w.step();
  return w;
};
/** Open ground with room to run, away from the village. */
const field = (w: World, reach = 9) => {
  const { spawn } = w.map;
  for (let r = 12; r < 90; r++) {
    for (let a = 0; a < 48; a++) {
      const p = { x: Math.floor(spawn.x + Math.cos(a / 7.6) * r) + 0.5, z: Math.floor(spawn.z + Math.sin(a / 7.6) * r) + 0.5 };
      let open = true;
      for (let dz = -2; dz <= 2 && open; dz++) for (let dx = -2; dx <= reach && open; dx++) open = isWalkable(w.map, p.x + dx, p.z + dz);
      if (open) return p;
    }
  }
  throw new Error('no open field');
};
const put = (w: World, p: { x: number; z: number }) => {
  Object.assign(w.king.state, { ...p, prevX: p.x, prevZ: p.z });
  Object.assign(w.king.state.horse, { ...p, prevX: p.x, prevZ: p.z });
  w.wildlife.animals.clear();
};
const EAST = Math.PI / 2;

describe('the king', () => {
  it('walks, runs and rides faster and faster', () => {
    const way = (fast: boolean, mounted: boolean) => {
      const w = lead();
      put(w, field(w, 26));
      if (mounted) w.issue({ type: 'king', act: 'mount' });
      w.issue({ type: 'king', act: 'steer', x: 1, z: 0, fast });
      const from = w.king.state.x;
      steps(w, 40);
      return w.king.state.x - from;
    };
    const [walk, run, trot, gallop] = [way(false, false), way(true, false), way(false, true), way(true, true)];
    expect(walk).toBeGreaterThan(KING_PACE.walk * 1.7);
    expect(run).toBeGreaterThan(walk * 1.4);
    expect(gallop).toBeGreaterThan(run * 1.4);
    expect(gallop).toBeGreaterThan(trot * 1.4);
  });

  it('never walks into water, houses or trees, whatever the player does', () => {
    const w = lead();
    w.issue({ type: 'king', act: 'mount' });
    for (let i = 0; i < 260; i++) {
      w.issue({ type: 'king', act: 'steer', x: Math.sin(i * 0.7), z: Math.cos(i * 0.31), fast: i % 3 > 0 });
      if (i % 40 === 0) w.issue({ type: 'king', act: 'mount' });
      for (let k = 0; k < 8; k++) {
        w.step();
        expect(isWalkable(w.map, w.king.state.x, w.king.state.z)).toBe(true);
      }
    }
  });

  it.each<[KingWeapon, number]>([['sword', 1.2], ['spear', 2.4], ['bow', 9], ['mace', 1.2]])('beats a bandit with the %s', (weapon, away) => {
    const w = lead();
    const p = field(w, 12);
    put(w, p);
    w.issue({ type: 'king', act: 'arm', weapon });
    w.step();
    const r = w.raids.addRaider('bandit', { x: p.x + away, z: p.z });
    for (let i = 0; i < 160 && r.hp > 0; i++) {
      w.issue({ type: 'king', act: 'strike', facing: Math.atan2(r.x - w.king.state.x, r.z - w.king.state.z) });
      w.step();
    }
    expect(r.hp).toBeLessThanOrEqual(0);
    expect(w.raids.state.raiders).toHaveLength(0);
    expect(w.king.state.foes).toBe(1);
  });

  it('misses whoever stands behind him or out of reach', () => {
    const w = lead();
    const p = field(w, 12);
    put(w, p);
    const r = w.raids.addRaider('brute', { x: p.x + 1.2, z: p.z });
    w.issue({ type: 'king', act: 'strike', facing: -EAST });
    steps(w, 9);
    expect(r.hp).toBe(FIGHTERS.brute.hp);
  });

  it('is attacked only while the player leads him, and is carried home when beaten', () => {
    const w = new World(2600);
    const p = field(w);
    put(w, p);
    for (let i = 0; i < 3; i++) w.raids.addRaider('brute', { x: p.x + 1, z: p.z + i * 0.6 });
    steps(w, 60);
    expect(w.king.state.hp).toBe(FIGHTERS.king.hp);

    const led = lead();
    put(led, p);
    for (let i = 0; i < 3; i++) led.raids.addRaider('brute', { x: p.x + 1, z: p.z + i * 0.6 });
    steps(led, 60);
    expect(led.king.state.hp).toBeLessThan(FIGHTERS.king.hp);
    led.king.state.hp = 5;
    for (let i = 0; i < 200 && !led.king.state.hurt; i++) led.step();
    expect(led.king.state.hurt).toBeGreaterThan(0);
    expect(Math.hypot(led.king.state.x - led.map.spawn.x, led.king.state.z - led.map.spawn.z)).toBeLessThan(8);
    steps(led, 110);
    expect(led.king.stands).toBe(true);
  });

  it('is protected by his shield', () => {
    const lost = (guard: boolean) => {
      const w = lead();
      const p = field(w);
      put(w, p);
      w.king.state.facing = EAST;
      w.issue({ type: 'king', act: 'guard', on: guard });
      w.step();
      w.king.hurt(20, { x: p.x + 1, z: p.z });
      return FIGHTERS.king.hp - w.king.state.hp;
    };
    expect(lost(true)).toBeLessThan(lost(false) / 2);
  });

  it('gets off beside his horse, never inside it, even in a narrow place', () => {
    const w = lead();
    w.issue({ type: 'king', act: 'mount' });
    for (let i = 0; i < 60; i++) {
      w.issue({ type: 'king', act: 'steer', x: Math.sin(i), z: Math.cos(i * 0.4), fast: true });
      steps(w, 20);
      w.issue({ type: 'king', act: 'mount' });
      w.step();
      const { horse, x, z, mounted } = w.king.state;
      if (!mounted) expect(Math.hypot(horse.x - x, horse.z - z)).toBeGreaterThan(0.7);
      w.issue({ type: 'king', act: 'mount' });
      w.step();
    }
  });

  it('is found by his horse from anywhere', () => {
    const w = lead();
    const p = field(w);
    Object.assign(w.king.state, { ...p, prevX: p.x, prevZ: p.z });
    w.issue({ type: 'king', act: 'whistle' });
    steps(w, 260);
    const { horse, x, z } = w.king.state;
    expect(Math.hypot(horse.x - x, horse.z - z)).toBeLessThan(2.4);
    w.issue({ type: 'king', act: 'mount' });
    w.step();
    expect(w.king.state.mounted).toBe(true);
  });

  it('hunts, takes the meat, and is attacked back by a lion', () => {
    const w = lead();
    const p = field(w);
    put(w, p);
    const lion = w.wildlife.add('lion', { x: p.x + 1.3, z: p.z });
    steps(w, 80);
    expect(lion.angry).toBe(KING_ID);
    expect(w.king.state.hp).toBeLessThan(FIGHTERS.king.hp);
    for (let i = 0; i < 200 && !lion.dead; i++) {
      w.issue({ type: 'king', act: 'strike', facing: Math.atan2(lion.x - w.king.state.x, lion.z - w.king.state.z) });
      w.step();
    }
    expect(lion.dead).toBe(true);
    const { meat } = w.stock;
    w.issue({ type: 'king', act: 'take' });
    w.step();
    expect(w.stock.meat).toBeGreaterThan(meat);
    expect(w.wildlife.animals.has(lion.id)).toBe(false);
  });

  it('is followed by his soldiers', () => {
    const w = lead();
    const { spawn } = w.map;
    const men = w.spotsAround({ x: spawn.x, z: spawn.z + 3 }, 4, w.map).map((s) => w.addUnit('spearman', s.x, s.z));
    put(w, field(w));
    w.issue({ type: 'king', act: 'rally', on: true });
    steps(w, 700);
    for (const u of men) expect(Math.hypot(u.x - w.king.state.x, u.z - w.king.state.z)).toBeLessThan(8);
    expect(w.king.followers).toBe(4);
  });

  it('discovers land as he rides, and is saved with the village', () => {
    const w = lead();
    const before = w.fog.share;
    put(w, { x: w.map.spawn.x - 90, z: w.map.spawn.z });
    steps(w, 25);
    expect(w.fog.share).toBeGreaterThan(before);
    w.king.state.weapon = 'bow';
    const again = World.load(JSON.parse(JSON.stringify(w.save())));
    expect(again.king.state).toMatchObject({ weapon: 'bow', led: false, x: w.king.state.x });
    steps(again, 20);
    const old = JSON.parse(JSON.stringify(w.save()));
    delete old.king;
    expect(World.load(old).king.state.weapon).toBe('sword');
  });
});
