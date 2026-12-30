import * as THREE from 'three';
import type { Window } from './CameraRig';

/** Things that belong to a square piece of the land. They are made when the piece first comes near the view, and the ones left behind longest ago are given up. */
export class Patches<T> {
  private made = new Map<number, T>();
  private wide: number;

  constructor(private size: number, private side: number, private keep: number, private make: (x: number, z: number, side: number) => T, private drop?: (t: T) => void) {
    this.wide = Math.ceil(size / side);
  }

  /** All pieces that touch the view. */
  near(w: Window): T[] {
    const { side, wide, made } = this;
    const at = (v: number) => Math.min(wide - 1, Math.max(0, Math.floor(v / side)));
    const out: T[] = [];
    for (let z = at(w.z - w.r); z <= at(w.z + w.r); z++) {
      for (let x = at(w.x - w.r); x <= at(w.x + w.r); x++) {
        const dx = Math.max(x * side - w.x, 0, w.x - (x + 1) * side);
        const dz = Math.max(z * side - w.z, 0, w.z - (z + 1) * side);
        if (dx * dx + dz * dz > w.r * w.r) continue;
        const key = z * wide + x;
        const t = made.get(key) ?? this.make(x * side, z * side, Math.min(side, this.size - Math.max(x, z) * side));
        // Moved to the end, where the last used ones are.
        made.delete(key);
        made.set(key, t);
        out.push(t);
      }
    }
    for (const [key, t] of made) {
      if (made.size <= Math.max(this.keep, out.length)) break;
      made.delete(key);
      this.drop?.(t);
    }
    return out;
  }

  /** Makes one missing piece just outside the view, so that it is there when the view moves on. Call it every frame. */
  ahead(w: Window, by: number): void {
    const { side, wide, made } = this;
    const at = (v: number) => Math.min(wide - 1, Math.max(0, Math.floor(v / side)));
    const r = w.r + by;
    let next = -1;
    let least = r * r;
    let all = 0;
    for (let z = at(w.z - r); z <= at(w.z + r); z++) {
      for (let x = at(w.x - r); x <= at(w.x + r); x++) {
        all++;
        if (made.has(z * wide + x)) continue;
        const dx = Math.max(x * side - w.x, 0, w.x - (x + 1) * side);
        const dz = Math.max(z * side - w.z, 0, w.z - (z + 1) * side);
        if (dx * dx + dz * dz < least) [next, least] = [z * wide + x, dx * dx + dz * dz];
      }
    }
    // Not more than can be kept, or they would push each other out for ever.
    if (next < 0 || all > this.keep) return;
    const [x, z] = [next % wide, Math.floor(next / wide)];
    made.set(next, this.make(x * side, z * side, Math.min(side, this.size - Math.max(x, z) * side)));
  }

  all(): Iterable<T> {
    return this.made.values();
  }
}

/** Makes room for more copies of a shape. */
export function makeRoom(mesh: THREE.InstancedMesh, count: number): void {
  if (mesh.instanceMatrix.count >= count) return;
  mesh.dispose();
  mesh.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(Math.ceil(count * 1.5) * 16), 16);
}
