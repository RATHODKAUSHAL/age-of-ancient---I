import * as THREE from 'three';
import { type GameMap, Terrain } from '../sim/map';
import { noise } from '../sim/rng';

const DEPTH = 0.42;
/** How far the water stands below the banks. */
const BELOW = 0.17;
/** Squares along each side of a tile. */
const N = 9;
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
const MUD = new THREE.Color('#6e4f33');
const DRY = new THREE.Color('#a9835a');

/** The shape of the canals dug into the ground. */
export class Channels {
  constructor(private map: GameMap, private groundAt: (x: number, z: number) => number, private riverLevel: number) {}

  private joined(x: number, z: number): { dx: number; dz: number; river: boolean }[] {
    const { size, terrain, canals } = this.map;
    return SIDES.flatMap(([dx, dz]) => {
      const nx = x + dx;
      const nz = z + dz;
      if (nx < 0 || nz < 0 || nx >= size || nz >= size) return [];
      const i = nz * size + nx;
      const river = terrain[i] === Terrain.Water || terrain[i] === Terrain.Ford;
      return river || canals![i] ? [{ dx, dz, river }] : [];
    });
  }

  /** From 0 on the bank to 1 on the bed. `fx` and `fz` are places within the tile. */
  private cut(x: number, z: number, fx: number, fz: number, joined = this.joined(x, z)): number {
    const px = fx - 0.5;
    const pz = fz - 0.5;
    let away = Math.hypot(px, pz);
    let open = 1;
    for (const { dx, dz, river } of joined) {
      const along = Math.min(0.5, Math.max(0, px * dx + pz * dz));
      away = Math.min(away, Math.hypot(px - dx * along, pz - dz * along));
      // The bed rises to the bed of the river at its mouth, so there is no gap.
      if (river) open = Math.min(open, Math.max(0, 0.5 - (px * dx + pz * dz)) / 0.3);
    }
    const t = Math.min(1, Math.max(0, (0.47 - away) / 0.23));
    return t * t * (3 - 2 * t) * open;
  }

  /** Damp earth thrown up along both sides. */
  private spoil(fx: number, fz: number, joined: { dx: number; dz: number }[]): number {
    let away = Math.hypot(fx - 0.5, fz - 0.5);
    for (const { dx, dz } of joined) {
      const along = Math.min(0.5, Math.max(0, (fx - 0.5) * dx + (fz - 0.5) * dz));
      away = Math.min(away, Math.hypot(fx - 0.5 - dx * along, fz - 0.5 - dz * along));
    }
    return Math.min(1, Math.max(0, (0.5 - away) / 0.1));
  }

  /** How much lower the ground is here because of a canal. */
  depthAt(x: number, z: number): number {
    const { size, canals } = this.map;
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    if (ix < 0 || iz < 0 || ix >= size || iz >= size || !canals?.[iz * size + ix]) return 0;
    return this.cut(ix, iz, x - ix, z - iz) * DEPTH;
  }

  /** The carved ground of all canals, and the water in those that have it. `from` is the ground they are cut into. */
  shape(from: THREE.BufferGeometry): { bed: THREE.BufferGeometry; water: THREE.BufferGeometry } {
    const { size, canals } = this.map;
    const position: number[] = [];
    const color: number[] = [];
    const kinds: number[] = [];
    const uv: number[] = [];
    const normal: number[] = [];
    const index: number[] = [];
    const wet: number[] = [];
    const sheet: number[] = [];
    const n = size + 1;
    const tone = new THREE.Color();
    const up = new THREE.Vector3();
    const { color: tones, kinds: sorts } = from.attributes;
    canals!.forEach((state, tile) => {
      if (!state) return;
      const x = tile % size;
      const z = Math.floor(tile / size);
      const joined = this.joined(x, z);
      const heightAt = (fx: number, fz: number) => this.groundAt(x + fx, z + fz) - this.cut(x, z, fx, fz, joined) * DEPTH;
      const first = position.length / 3;
      const corners = [z * n + x, z * n + x + 1, (z + 1) * n + x, (z + 1) * n + x + 1];
      for (let row = 0; row <= N; row++) {
        for (let col = 0; col <= N; col++) {
          const fx = col / N;
          const fz = row / N;
          const shares = [(1 - fx) * (1 - fz), fx * (1 - fz), (1 - fx) * fz, fx * fz];
          const mix = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, k: number) => corners.reduce((sum, c, i) => sum + a.getComponent(c, k) * shares[i], 0);
          const deep = this.cut(x, z, fx, fz, joined);
          // The rim reaches a little under the ground around it, or thin gaps would show between them.
          const under = (k: number) => (k === 0 ? -0.02 : k === N ? 0.02 : 0);
          position.push(x + fx + under(col), heightAt(fx, fz) - (under(col) || under(row) ? 0.004 : 0), z + fz + under(row));
          uv.push((x + fx) / 6, (z + fz) / 6);
          tone.setRGB(mix(tones, 0), mix(tones, 1), mix(tones, 2)).lerp(state === 2 ? MUD : DRY, Math.min(1, deep * 1.6 + this.spoil(fx, fz, joined) * 0.75));
          const shade = 0.88 + noise((x + fx) * 3, (z + fz) * 3, 97) * 0.24;
          color.push(tone.r * shade, tone.g * shade, tone.b * shade);
          kinds.push(mix(sorts, 0) * (1 - deep), mix(sorts, 1) * (1 - deep) + deep, mix(sorts, 2) * (1 - deep));
          // Edges use the ground as it is there, so neighbours meet without a seam.
          const e = 0.06;
          const slope = (ax: number, az: number, bx: number, bz: number) => (heightAt(bx, bz) - heightAt(ax, az)) / (bx - ax + bz - az);
          up.set(-slope(Math.max(0, fx - e), fz, Math.min(1, fx + e), fz), 1, -slope(fx, Math.max(0, fz - e), fx, Math.min(1, fz + e))).normalize();
          normal.push(up.x, up.y, up.z);
          if (row === N || col === N) continue;
          const i = first + row * (N + 1) + col;
          index.push(i, i + N + 1, i + 1, i + 1, i + N + 1, i + N + 2);
        }
      }
      if (state !== 2) return;
      const start = wet.length / 3;
      for (const [fx, fz] of [[0, 0], [1, 0], [0, 1], [1, 1]]) wet.push(x + fx, Math.max(this.riverLevel + 0.004, this.groundAt(x + fx, z + fz) - BELOW), z + fz);
      sheet.push(start, start + 2, start + 1, start + 1, start + 2, start + 3);
    });
    const bed = new THREE.BufferGeometry();
    for (const [name, list, items] of [['position', position, 3], ['color', color, 3], ['uv', uv, 2], ['kinds', kinds, 3], ['normal', normal, 3]] as const) bed.setAttribute(name, new THREE.Float32BufferAttribute(list, items));
    bed.setIndex(index);
    const water = new THREE.BufferGeometry();
    water.setAttribute('position', new THREE.Float32BufferAttribute(wet, 3));
    water.setAttribute('normal', new THREE.Float32BufferAttribute(wet.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    water.setIndex(sheet);
    return { bed, water };
  }
}
