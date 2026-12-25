import { type GameMap, isWalkable, tileAt } from './map';

export interface Point {
  x: number;
  z: number;
}

const DIAGONAL = Math.SQRT2;
/** Clearance kept from obstacles when a path is straightened. */
const CLEARANCE = 0.28;

/** Binary min-heap of tile indices, ordered by an external cost, ties broken by index. */
class Heap {
  private items: number[] = [];
  constructor(private cost: Float64Array) {}
  get size() {
    return this.items.length;
  }
  private less(a: number, b: number) {
    return this.cost[a] < this.cost[b] || (this.cost[a] === this.cost[b] && a < b);
  }
  push(v: number) {
    const a = this.items;
    let i = a.push(v) - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!this.less(v, a[p])) break;
      a[i] = a[p];
      i = p;
    }
    a[i] = v;
  }
  pop(): number {
    const a = this.items;
    const top = a[0];
    const v = a.pop()!;
    if (a.length) {
      let i = 0;
      for (;;) {
        let c = i * 2 + 1;
        if (c >= a.length) break;
        if (c + 1 < a.length && this.less(a[c + 1], a[c])) c++;
        if (!this.less(a[c], v)) break;
        a[i] = a[c];
        i = c;
      }
      a[i] = v;
    }
    return top;
  }
}

/** Working memory, kept between searches because clearing it for a big map costs more than most searches. */
const makeScratch = (tiles: number) => ({
  g: new Float64Array(tiles),
  f: new Float64Array(tiles),
  parent: new Int32Array(tiles),
  /** The search that last reached, or finished with, each tile. */
  seen: new Uint32Array(tiles),
  closed: new Uint32Array(tiles),
  run: 0,
});
let scratch = makeScratch(0);

/**
 * A* over the tile grid, then straightened. Returns the waypoints after `from`, ending exactly
 * at `to`, or null when there is no route.
 */
export function findPath(map: GameMap, from: Point, to: Point): Point[] | null {
  const { size, blocked, region } = map;
  const start = tileAt(map, from.x, from.z);
  const goal = tileAt(map, to.x, to.z);
  if (start < 0 || goal < 0 || blocked[start] || blocked[goal]) return null;
  if (region[start] !== region[goal]) return null;
  if (hasClearLine(map, from, to)) return [{ ...to }];

  if (scratch.g.length !== size * size) scratch = makeScratch(size * size);
  const { g, f, parent, seen, closed } = scratch;
  const run = ++scratch.run;
  const open = new Heap(f);
  const gx = goal % size;
  const gz = (goal - gx) / size;
  const heuristic = (x: number, z: number) => {
    const dx = Math.abs(x - gx);
    const dz = Math.abs(z - gz);
    return dx + dz + (DIAGONAL - 2) * Math.min(dx, dz);
  };

  seen[start] = run;
  parent[start] = -1;
  g[start] = 0;
  f[start] = heuristic(start % size, Math.floor(start / size));
  open.push(start);

  while (open.size) {
    const cur = open.pop();
    if (closed[cur] === run) continue;
    if (cur === goal) break;
    closed[cur] = run;
    const cx = cur % size;
    const cz = (cur - cx) / size;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const nx = cx + dx;
        const nz = cz + dz;
        if (nx < 0 || nz < 0 || nx >= size || nz >= size) continue;
        const n = nz * size + nx;
        if (blocked[n] || closed[n] === run) continue;
        // Never squeeze diagonally between or around obstacle corners.
        if (dx && dz && (blocked[cz * size + nx] || blocked[nz * size + cx])) continue;
        const cost = g[cur] + (dx && dz ? DIAGONAL : 1);
        if (seen[n] === run && cost >= g[n]) continue;
        seen[n] = run;
        g[n] = cost;
        parent[n] = cur;
        // A tile can sit in the heap twice; removing the stale one is handled by `closed`.
        f[n] = cost + heuristic(nx, nz);
        open.push(n);
      }
    }
  }
  if (seen[goal] !== run) return null;

  const points: Point[] = [{ ...to }];
  for (let i = goal; i >= 0; i = parent[i]) {
    points.push({ x: (i % size) + 0.5, z: Math.floor(i / size) + 0.5 });
  }
  points.push({ ...from });
  points.reverse();
  return straighten(map, points);
}

function straighten(map: GameMap, points: Point[]): Point[] {
  const out: Point[] = [];
  let i = 0;
  while (i < points.length - 1) {
    let next = i + 1;
    while (next + 1 < points.length && hasClearLine(map, points[i], points[next + 1])) next++;
    out.push(points[next]);
    i = next;
  }
  return out;
}

/** True when a unit-sized body can walk straight from a to b. */
export function hasClearLine(map: GameMap, a: Point, b: Point): boolean {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const steps = Math.max(1, Math.ceil(Math.sqrt(dx * dx + dz * dz) / 0.15));
  for (let s = 0; s <= steps; s++) {
    const x = a.x + (dx * s) / steps;
    const z = a.z + (dz * s) / steps;
    if (
      !isWalkable(map, x - CLEARANCE, z - CLEARANCE) ||
      !isWalkable(map, x + CLEARANCE, z - CLEARANCE) ||
      !isWalkable(map, x - CLEARANCE, z + CLEARANCE) ||
      !isWalkable(map, x + CLEARANCE, z + CLEARANCE)
    ) {
      return false;
    }
  }
  return true;
}
