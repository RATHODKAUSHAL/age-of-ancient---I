import * as THREE from 'three';
import type { GameMap, Peak } from '../sim/map';
import { noise } from '../sim/rng';
import { photo } from './photoTextures';
import type { Ground } from './scenery';
import { rock } from './textures';

/** Points of the mesh per tile. */
const FINE = 2.5;
const CHUNK = 30;
/** The mountain ends just inside the tiles where people can walk. */
const FOOT = 0.92;

/** Rows of small rocky mountains. */
export class Mountains {
  readonly group = new THREE.Group();

  constructor(map: GameMap, ground: Ground) {
    const material = new THREE.MeshLambertMaterial({ map: photo('rock', 1) ?? rock(28, 16), vertexColors: true });
    material.onBeforeCompile = ground.veil.cover;
    const chunks = new Map<string, { index: number[]; ids: Map<number, number>; points: [number, number][]; peaks: Set<Peak> }>();
    const wide = Math.ceil(map.size * FINE) + 1;
    const seen = new Set<number>();
    for (const p of map.peaks) {
      const r = p.r * 1.05;
      const near = map.peaks.filter((q) => Math.hypot(q.x - p.x, q.z - p.z) < p.r + q.r + 2);
      for (let j = Math.max(0, Math.floor((p.z - r) * FINE)); j < Math.min(wide - 1, (p.z + r) * FINE); j++) {
        for (let i = Math.max(0, Math.floor((p.x - r) * FINE)); i < Math.min(wide - 1, (p.x + r) * FINE); i++) {
          const cell = j * wide + i;
          if (seen.has(cell)) continue;
          const corners = [[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]] as const;
          if (corners.every(([a, b]) => rise(near, a / FINE, b / FINE) <= 0)) continue;
          seen.add(cell);
          const key = `${Math.floor(i / FINE / CHUNK)},${Math.floor(j / FINE / CHUNK)}`;
          let chunk = chunks.get(key);
          if (!chunk) chunks.set(key, (chunk = { index: [], ids: new Map(), points: [], peaks: new Set() }));
          for (const q of near) chunk.peaks.add(q);
          const { ids, points, index } = chunk;
          const [a, b, c, d] = corners.map(([x, z]) => {
            const id = z * wide + x;
            if (!ids.has(id)) {
              ids.set(id, points.length);
              points.push([x / FINE, z / FINE]);
            }
            return ids.get(id)!;
          });
          index.push(a, c, b, b, c, d);
        }
      }
    }
    const foot = new THREE.Color('#a8926a');
    const flank = new THREE.Color('#b59a7c');
    const top = new THREE.Color('#ece2d4');
    const color = new THREE.Color();
    for (const { index, points, peaks } of chunks.values()) {
      const near = [...peaks];
      const positions: number[] = [];
      const normals: number[] = [];
      const uvs: number[] = [];
      const colors: number[] = [];
      const normal = new THREE.Vector3();
      for (const [x, z] of points) {
        const h = rise(near, x, z);
        const y = ground.heightAt(x, z) + (h > 0 ? h : -0.12);
        positions.push(x, y, z);
        const e = 0.2;
        normal.set(rise(near, x - e, z) - rise(near, x + e, z), e * 2, rise(near, x, z - e) - rise(near, x, z + e)).normalize();
        normals.push(normal.x, normal.y, normal.z);
        // Steep sides take the picture from the side, so it does not smear.
        uvs.push(x * 0.22 + z * 0.08, z * 0.22 + y * 0.2);
        const share = Math.min(1, h / 4.5);
        color.copy(foot).lerp(flank, Math.min(1, share * 3)).lerp(top, share ** 2);
        color.multiplyScalar((0.75 + normal.y * 0.35) * (0.86 + noise(x * 0.9, z * 0.9, 9) * 0.28));
        colors.push(color.r, color.g, color.b);
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      geometry.setIndex(index);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = mesh.receiveShadow = true;
      this.group.add(mesh);
    }
  }

}

/** Height above the ground. Ridges run down from every top. */
function rise(peaks: readonly Peak[], x: number, z: number): number {
  let best = 0;
  for (const p of peaks) {
    const dx = x - p.x;
    const dz = z - p.z;
    const reach = p.r * FOOT;
    const far = Math.hypot(dx, dz) / reach;
    if (far >= 1) continue;
    const angle = Math.atan2(dz, dx);
    const ridges = Math.abs(Math.sin(angle * 2.5 + p.x)) * 0.6 + Math.abs(Math.sin(angle * 4.5 + p.z * 2)) * 0.4;
    const slope = 1 - far;
    best = Math.max(best, p.h * (slope ** 1.15 * (0.72 + 0.28 * slope) + (ridges - 0.5) * 0.3 * slope * far));
  }
  if (best <= 0) return 0;
  const crags = (noise(x * 1.1, z * 1.1, 21) - 0.5) * 0.9 + (noise(x * 2.7, z * 2.7, 22) - 0.5) * 0.4;
  return Math.max(0, best + crags * Math.min(1, best * 0.7));
}
