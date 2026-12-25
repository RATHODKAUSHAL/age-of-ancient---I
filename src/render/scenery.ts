import * as THREE from 'three';
import { FLOOD_REACH, type GameMap, Terrain } from '../sim/map';
import { noise } from '../sim/rng';

const HEIGHT: Record<Terrain, number> = {
  [Terrain.Grass]: 0,
  [Terrain.Dry]: 0,
  [Terrain.Bank]: 0,
  [Terrain.Water]: -0.9,
  [Terrain.Ford]: -0.28,
};
const COLOR: Record<Terrain, THREE.Color> = {
  [Terrain.Grass]: new THREE.Color('#9a9650'),
  [Terrain.Dry]: new THREE.Color('#cfac72'),
  [Terrain.Bank]: new THREE.Color('#c4a473'),
  [Terrain.Water]: new THREE.Color('#6d6a4c'),
  [Terrain.Ford]: new THREE.Color('#d8c08a'),
};
const WATER_LEVEL = -0.16;
const FLOOD_LEVEL = 0.17;
/** Dry land sits slightly above the flood plain, so rising water covers only the plain. */
const TERRACE = 0.42;

export class Ground {
  readonly group = new THREE.Group();
  private heights: Float32Array;
  private water: THREE.Mesh;

  constructor(private map: GameMap) {
    const { size, terrain, riverDist } = map;
    const n = size + 1;
    this.heights = new Float32Array(n * n);
    const positions = new Float32Array(n * n * 3);
    const colors = new Float32Array(n * n * 3);
    const color = new THREE.Color();
    for (let z = 0; z < n; z++) {
      for (let x = 0; x < n; x++) {
        let h = 0;
        let count = 0;
        color.setRGB(0, 0, 0);
        for (const [tx, tz] of [[x - 1, z - 1], [x, z - 1], [x - 1, z], [x, z]]) {
          if (tx < 0 || tz < 0 || tx >= size || tz >= size) continue;
          const t = terrain[tz * size + tx] as Terrain;
          const climb = Math.min(1, Math.max(0, (riverDist[tz * size + tx] - FLOOD_REACH) / 2.5));
          h += HEIGHT[t] + TERRACE * climb * climb * (3 - 2 * climb);
          color.add(COLOR[t]);
          count++;
        }
        const i = z * n + x;
        this.heights[i] = h / count;
        color.multiplyScalar((0.88 + noise(x / 2.5, z / 2.5, 5) * 0.22) / count);
        positions.set([x, this.heights[i], z], i * 3);
        colors.set([color.r, color.g, color.b], i * 3);
      }
    }
    const index: number[] = [];
    for (let z = 0; z < size; z++) {
      for (let x = 0; x < size; x++) {
        const i = z * n + x;
        index.push(i, i + n, i + 1, i + 1, i + n, i + n + 1);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    const land = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true }));
    land.receiveShadow = true;

    this.water = new THREE.Mesh(
      new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2),
      new THREE.MeshPhongMaterial({
        color: '#3a87a0',
        transparent: true,
        opacity: 0.74,
        shininess: 60,
        specular: '#446666',
      }),
    );
    this.water.position.set(size / 2, WATER_LEVEL, size / 2);

    const beyond = new THREE.Mesh(
      new THREE.PlaneGeometry(size * 5, size * 5).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#4a4029' }),
    );
    beyond.position.set(size / 2, -1.2, size / 2);
    this.group.add(land, this.cutEdge(), this.water, beyond);
  }

  /** The earth seen from the side where the map ends, so the water below stays hidden. */
  private cutEdge(): THREE.Mesh {
    const { size } = this.map;
    const n = size + 1;
    const positions: number[] = [];
    const wall = (ax: number, az: number, bx: number, bz: number) => {
      const a = this.heights[az * n + ax];
      const b = this.heights[bz * n + bx];
      positions.push(ax, a, az, ax, -1.2, az, bx, b, bz, bx, b, bz, ax, -1.2, az, bx, -1.2, bz);
    };
    for (let i = 0; i < size; i++) {
      wall(i, 0, i + 1, 0);
      wall(i, size, i + 1, size);
      wall(0, i, 0, i + 1);
      wall(size, i, size, i + 1);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: '#7d6038', side: THREE.DoubleSide }));
  }

  get waterLevel(): number {
    return this.water.position.y;
  }

  /** 0 is the normal river, 1 the height of the flood. */
  setFlood(level: number) {
    this.water.position.y = WATER_LEVEL + (FLOOD_LEVEL - WATER_LEVEL) * level;
  }

  /** Where a ray meets the ground, close enough for clicking. */
  pick(ray: THREE.Ray): THREE.Vector3 | null {
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const hit = new THREE.Vector3();
    for (let i = 0; i < 4; i++) {
      if (!ray.intersectPlane(plane, hit)) return null;
      plane.constant = -this.heightAt(hit.x, hit.z);
    }
    return hit;
  }

  heightAt(x: number, z: number): number {
    const { size } = this.map;
    const cx = Math.min(size - 1e-4, Math.max(0, x));
    const cz = Math.min(size - 1e-4, Math.max(0, z));
    const ix = Math.floor(cx);
    const iz = Math.floor(cz);
    const fx = cx - ix;
    const fz = cz - iz;
    const i = iz * (size + 1) + ix;
    const h = this.heights;
    return (
      (h[i] * (1 - fx) + h[i + 1] * fx) * (1 - fz) +
      (h[i + size + 1] * (1 - fx) + h[i + size + 2] * fx) * fz
    );
  }
}

