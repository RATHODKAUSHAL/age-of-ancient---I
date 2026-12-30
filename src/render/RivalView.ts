import * as THREE from 'three';
import type { GuardKind, Resource } from '../sim/defs';
import { type March, type Rival, RING } from '../sim/rivals';
import { noise } from '../sim/rng';
import type { Building, Unit, World } from '../sim/world';
import { BuildingView, type Town } from './BuildingView';
import type { Window } from './CameraRig';
import { CaravanView } from './CaravanView';
import type { Ground } from './scenery';
import { EXTRAS, extra } from './Watch';

/** Most soldiers of one army that are drawn. */
const MOST_MEN = 24;
/** The streets of a city, and the ends of them, counted from its middle. */
const LINES = [-RING + 1, -9, 0, 9, RING - 1];
const LANES = new Set([-9, 0, 9]);
const PACE = 1.15;
const RANKS: GuardKind[] = ['swordsman', 'spearman', 'archer', 'spearman', 'slinger'];
const LOADS: Resource[] = ['wood', 'clay', 'pottery', 'food', 'cotton', 'stone'];

interface Stroller {
  /** Where they stand in LINES, and where they go. */
  at: [number, number];
  to: [number, number] | null;
  x: number;
  z: number;
  rest: number;
  steps: number;
}

/** Other cities as they look from above: the one near the view with its people, and all carts and armies on the way. */
export class RivalView {
  readonly group = new THREE.Group();
  /** The city near the view, or nothing. */
  city: Rival | null = null;
  readonly town: Town & { age: Rival['age'] };
  readonly carts: CaravanView[];
  private buildings: BuildingView;
  private key = '';
  private strollers: Stroller[] = [];
  private facing = new Map<number, number>();

  constructor(private world: World, ground: Ground, own: BuildingView) {
    this.town = { buildings: new Map<number, Building>(), age: 1, streetAt: (x, z) => world.streetAt(x, z) };
    this.buildings = new BuildingView(this.town, ground, own);
    this.carts = Array.from({ length: 5 }, () => new CaravanView(ground));
    this.group.add(this.buildings.group, ...this.carts.map((c) => c.group));
  }

  blazes(night: number) {
    return this.city ? this.buildings.blazes(night) : [];
  }

  update(window: Window, alpha: number, dt: number, night: number, wind: number) {
    const { rivals, fog } = this.world;
    const near = rivals.cities.map((c) => ({ c, away: Math.hypot(rivals.middle(c).x - window.x, rivals.middle(c).z - window.z) })).sort((a, b) => a.away - b.away)[0];
    this.city = near && near.away < window.r + 32 ? near.c : null;
    this.buildings.group.visible = !!this.city;
    if (this.city) {
      const c = this.city;
      const key = `${c.id}:${rivals.turnOf[c.id - 1]}:${fog.turn}`;
      if (key !== this.key) {
        if (!this.key.startsWith(`${c.id}:`)) this.strollers = [];
        this.key = key;
        this.town.age = c.age;
        const { buildings } = this.town;
        buildings.clear();
        for (const b of c.buildings) if (fog.knows(b.x + b.w / 2, b.z + b.d / 2)) buildings.set(b.id, b);
      }
      this.buildings.update(dt, night, wind);
    }
    const carts = rivals.marches.filter((m) => m.kind === 'cart' && this.shows(m, window));
    this.carts.forEach((v, i) => v.update(carts[i] ?? null, alpha, dt));
  }

  /** The crop on a field of the city, for the tools of its farmers. */
  stageOf(id: number): string | undefined {
    return this.town.buildings.get(id)?.crop?.stage;
  }

  private shows(m: March, w: Window): boolean {
    return Math.hypot(m.x - w.x, m.z - w.z) < w.r + 8 && (!m.from || this.world.fog.knows(m.x, m.z));
  }

  /** Everybody to draw: people in the streets and fields of the city, its guard, and armies. */
  people(window: Window, alpha: number, dt: number): Unit[] {
    const out: Unit[] = [];
    if (this.city) {
      this.townsfolk(this.city, dt, out);
      out.push(...this.buildings.watch(this.enemies(this.city), dt));
    }
    for (const m of this.world.rivals.marches) if (m.kind === 'army' && this.shows(m, window)) this.army(m, alpha, dt, out);
    return out;
  }

  /** Armies in front of the walls. */
  private enemies(c: Rival): { x: number; z: number }[] {
    const { x, z } = this.world.rivals.middle(c);
    return this.world.rivals.marches.filter((m) => m.kind === 'army' && m.from !== c.id && m.to === c.id && Math.hypot(m.x - x, m.z - z) < RING + 22);
  }

  private townsfolk(c: Rival, dt: number, out: Unit[]) {
    const { world, strollers } = this;
    const { x: cx, z: cz } = world.rivals.middle(c);
    const wanted = Math.min(20, Math.round(c.people * 0.35));
    while (strollers.length < wanted) {
      const n = strollers.length;
      const at: [number, number] = [1 + Math.floor(noise(n, 1, 141) * 3), 1 + Math.floor(noise(n, 2, 141) * 3)];
      strollers.push({ at, to: null, x: cx + LINES[at[0]] + 0.5, z: cz + LINES[at[1]] + 0.5, rest: noise(n, 3, 141) * 5, steps: n * 7 });
    }
    strollers.length = Math.min(strollers.length, wanted);
    strollers.forEach((s, i) => {
      if (!s.to) {
        s.rest -= dt;
        if (s.rest <= 0) this.choose(s, i, cx, cz);
      } else {
        const [tx, tz] = [cx + LINES[s.to[0]] + 0.5, cz + LINES[s.to[1]] + 0.5];
        const left = Math.hypot(tx - s.x, tz - s.z);
        const go = Math.min(left, PACE * dt);
        if (left > 0.05) {
          s.x += ((tx - s.x) / left) * go;
          s.z += ((tz - s.z) / left) * go;
        } else {
          s.at = s.to;
          s.to = null;
          s.rest = noise(i, s.steps, 143) < 0.35 ? noise(i, s.steps, 144) * 6 : 0;
        }
      }
      // They keep to one side of the street, each a little differently.
      const aside = (noise(i, 5, 145) - 0.5) * 0.5;
      if (!world.fog.knows(s.x, s.z)) return;
      const path = s.to ? [{ x: cx + LINES[s.to[0]] + 0.5 + aside, z: cz + LINES[s.to[1]] + 0.5 + aside }] : [];
      const carry = i % 3 === 0 && s.to ? { resource: LOADS[i % LOADS.length], amount: 10 } : null;
      out.push(extra(EXTRAS + c.id * 1000 + i, 'villager', s.x + aside, s.z + aside, path, { carry }));
    });
    let n = 0;
    for (const b of this.town.buildings.values()) {
      if (!b.crop || b.progress < 1 || n >= 10) continue;
      for (let k = 0; k < 2; k++, n++) {
        const [x, z] = [b.x + b.w * (0.3 + k * 0.4), b.z + b.d * (0.3 + noise(b.id, k, 146) * 0.4)];
        out.push(extra(EXTRAS + c.id * 1000 + 100 + n, 'villager', x, z, [], { task: { type: 'farm', id: b.id }, working: true, focus: { x, z: z + 0.6 } }));
      }
    }
    // The guard stands in two rows in front of the army house.
    const house = [...this.town.buildings.values()].find((b) => b.kind === 'guardhouse' && b.progress >= 1);
    if (house) {
      for (let i = 0; i < Math.min(10, c.soldiers); i++) {
        out.push(extra(EXTRAS + c.id * 1000 + 200 + i, RANKS[i % RANKS.length], house.x + 0.4 + (i % 5) * 0.8, house.z + house.d + 0.7 + Math.floor(i / 5) * 0.8));
      }
    }
  }

  /** The next corner: along a street that is not blocked. */
  private choose(s: Stroller, i: number, cx: number, cz: number) {
    const { map } = this.world;
    s.steps++;
    const ways = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).filter(([dx, dz]) => {
      const [x, z] = [s.at[0] + dx, s.at[1] + dz];
      if (LINES[x] === undefined || LINES[z] === undefined || !LANES.has(dx ? LINES[s.at[1]] : LINES[s.at[0]])) return false;
      const [ax, az, bx, bz] = [cx + LINES[s.at[0]], cz + LINES[s.at[1]], cx + LINES[x], cz + LINES[z]];
      const steps = Math.abs(bx - ax) + Math.abs(bz - az);
      for (let k = 0; k <= steps; k++) if (map.blocked[Math.floor(az + ((bz - az) * k) / steps) * map.size + Math.floor(ax + ((bx - ax) * k) / steps)]) return false;
      return true;
    });
    const way = ways[Math.floor(noise(i, s.steps, 142) * ways.length)];
    if (way) s.to = [s.at[0] + way[0], s.at[1] + way[1]];
    else s.rest = 4;
  }

  /** Rows of four behind the one who leads. */
  private army(m: March, alpha: number, dt: number, out: Unit[]) {
    const x = m.prevX + (m.x - m.prevX) * alpha;
    const z = m.prevZ + (m.z - m.prevZ) * alpha;
    const [next] = m.path;
    let facing = this.facing.get(m.id);
    if (next) {
      const want = Math.atan2(next.x - m.x, next.z - m.z);
      facing ??= want;
      facing += Math.atan2(Math.sin(want - facing), Math.cos(want - facing)) * (1 - Math.exp(-dt * 2));
    }
    facing ??= 0;
    this.facing.set(m.id, facing);
    if (this.facing.size > 40) this.facing.clear();
    const [sin, cos] = [Math.sin(facing), Math.cos(facing)];
    const kinds = m.troops?.map((t) => t.kind) ?? Array.from({ length: m.men }, (_, i) => RANKS[i % RANKS.length]);
    kinds.slice(0, MOST_MEN).forEach((kind, i) => {
      const [side, back] = [((i % 4) - 1.5) * 0.85, Math.floor(i / 4) * 1.05];
      const [px, pz] = [x + cos * side - sin * back, z - sin * side - cos * back];
      out.push(extra(EXTRAS + 100_000 + (m.id % 10_000) * 30 + i, kind, px, pz, next && m.phase !== 'there' ? [{ x: px + sin * 3, z: pz + cos * 3 }] : []));
    });
  }

  dispose() {
    this.buildings.dispose();
  }
}
