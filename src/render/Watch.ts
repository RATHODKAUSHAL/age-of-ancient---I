import { TOWERS } from '../sim/defs';
import type { Building, Unit } from '../sim/world';
import { gateTurn, type Joins, LOOKOUT } from './defences';

/** Ids for people who are only drawn. */
export const EXTRAS = 2_000_000;
const PACE = 1.2;

/** Someone who is only drawn. */
export function extra(id: number, kind: Unit['kind'], x: number, z: number, path: { x: number; z: number }[] = [], more: Partial<Unit> & { lift?: number; gaze?: number } = {}): Unit {
  return {
    id, kind, x, z, prevX: x, prevZ: z, path, repaths: 0, nextRepathTick: 0, closest: 0, stalled: 0, hp: 100, cooldown: 0,
    post: { x, z }, task: { type: path.length ? 'move' : 'idle' }, dropId: null, carry: null, work: 0, tries: 0, spot: -1, working: false, focus: null, ...more,
  } as Unit;
}

interface Sentry {
  gate: number;
  side: number;
  x: number;
  z: number;
  /** 1 outside, -1 inside. */
  at: number;
  way: { x: number; z: number }[];
}

/** The lookouts on the towers and the guards at the gates. They belong to the buildings and never leave them. */
export class Watch {
  private sentries: Sentry[] = [];
  private time = 0;

  constructor(private base: number) {}

  /** `free` says whether somebody can stand there. */
  people(posts: Iterable<{ b: Building; joins: Joins }>, y: (b: Building) => number, ground: (x: number, z: number) => number, foes: readonly { x: number; z: number }[], alarm: boolean, dt: number, free: (x: number, z: number) => boolean): Unit[] {
    this.time += dt;
    const out: Unit[] = [];
    const gates = new Set<number>();
    for (const { b, joins } of posts) {
      if (b.progress < 1) continue;
      const [x, z] = [b.x + 0.5, b.z + 0.5];
      const away = Math.atan2(joins.out[0], joins.out[1]);
      const id = this.base + (b.id % 100_000) * 4;
      if (b.kind === 'tower' || b.kind === 'woodTower') {
        const { range } = TOWERS[b.kind]!;
        let foe: { x: number; z: number } | undefined;
        let near: number = range;
        for (const f of foes) {
          const d = Math.hypot(f.x - x, f.z - z);
          if (d < near) [near, foe] = [d, f];
        }
        out.push(extra(id, 'archer', x + 0.15, z + 0.13, [], {
          lift: y(b) + LOOKOUT[b.kind] - ground(x + 0.15, z + 0.13), working: !!foe, focus: foe ? { x: foe.x, z: foe.z } : null,
          // They look over the land from one side to the other, and now and then back at the city.
          gaze: away + Math.sin(this.time * 0.21 + b.id) * 1.25 + Math.max(0, Math.sin(this.time * 0.07 + b.id * 2) - 0.8) * 8,
        }));
        continue;
      }
      if (b.kind !== 'gate') continue;
      gates.add(b.id);
      const turned = gateTurn(joins) > 0;
      const outer = (turned ? joins.out[0] : joins.out[1]) < 0 ? -1 : 1;
      const spot = (side: number, at: number) => (turned ? { x: x + outer * at, z: z + side } : { x: x + side, z: z + outer * at });
      const want = alarm ? -1 : 1;
      for (const side of [-1, 1]) {
        let s = this.sentries.find((q) => q.gate === b.id && q.side === side);
        if (!s) {
          s = { gate: b.id, side, at: want, way: [], ...spot(side * 0.55, want * 1.02) };
          this.sentries.push(s);
        }
        if (s.at !== want && !s.way.length) {
          s.way = [spot(side * 0.12, s.at * 0.95), spot(side * 0.12, want * 0.95), spot(side * 0.55, want * 1.02)];
          s.at = want;
        }
        const [next] = s.way;
        if (next) {
          const left = Math.hypot(next.x - s.x, next.z - s.z);
          const go = Math.min(left, PACE * dt);
          if (left < 0.04) s.way.shift();
          else {
            s.x += ((next.x - s.x) / left) * go;
            s.z += ((next.z - s.z) / left) * go;
          }
        }
        if (!free(s.x, s.z)) continue;
        out.push(extra(id + 2 + (side > 0 ? 1 : 0), 'spearman', s.x, s.z, s.way.slice(0, 1), { gaze: away + (s.at < 0 && !s.way.length ? 0 : side * 0.1) + Math.sin(this.time * 0.17 + b.id + side) * 0.35 }));
      }
    }
    if (this.sentries.length > gates.size * 2) this.sentries = this.sentries.filter((s) => gates.has(s.gate));
    return out;
  }
}
