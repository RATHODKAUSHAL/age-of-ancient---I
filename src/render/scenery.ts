import * as THREE from 'three';
import { FLOOD_REACH, type GameMap, Terrain } from '../sim/map';
import { noise } from '../sim/rng';
import type { Building, Rect } from '../sim/world';
import { deckHeight } from './buildingModels';
import { DrawnWindow, type Window } from './CameraRig';
import { photo } from './photoTextures';
import { meadowShapes } from './plants';
import { groundGrain, ripples, rock, tint } from './textures';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const HEIGHT: Record<Terrain, number> = {
  [Terrain.Grass]: 0,
  [Terrain.Dry]: 0,
  [Terrain.Bank]: 0,
  [Terrain.Water]: -0.9,
  [Terrain.Ford]: -0.28,
};
const COLOR: Record<Terrain, THREE.Color> = {
  [Terrain.Grass]: new THREE.Color('#ab9a5c'),
  [Terrain.Dry]: new THREE.Color('#d2ac70'),
  [Terrain.Bank]: new THREE.Color('#b08d5e'),
  [Terrain.Water]: new THREE.Color('#6d6a4c'),
  [Terrain.Ford]: new THREE.Color('#d8c08a'),
};
/** Bare, trampled earth between the grass. */
const EARTH = new THREE.Color('#9b7148');
/** The salt flats around the island of Dholavira. */
const SALT = new THREE.Color('#e9dfc6');
const WATER_LEVEL = -0.16;
const FLOOD_LEVEL = 0.17;
/** Dry land sits slightly above the flood plain, so rising water covers only the plain. */
const TERRACE = 0.42;

export class Ground {
  readonly group = new THREE.Group();
  private heights: Float32Array;
  private water: THREE.Mesh;
  private waves: THREE.Texture;
  /** Finished bridges. */
  decks: Rect[] = [];

  constructor(private map: GameMap) {
    const { size, terrain, riverDist, land } = map;
    const n = size + 1;
    this.heights = new Float32Array(n * n);
    const positions = new Float32Array(n * n * 3);
    const colors = new Float32Array(n * n * 3);
    const uvs = new Float32Array(n * n * 2);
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
        color.multiplyScalar(1 / count);
        const wear = noise(x / 6.5, z / 6.5, 15) * 0.7 + noise(x / 2.2, z / 2.2, 16) * 0.3;
        color.lerp(EARTH, Math.min(1, Math.max(0, (wear - 0.5) * 2.6)) * 0.75);
        if (land.water === 'streams') color.lerp(SALT, Math.min(1, Math.max(0, (riverDist[Math.min(size - 1, z) * size + Math.min(size - 1, x)] - 18) / 22)) * 0.8);
        color.multiplyScalar(0.9 + noise(x / 2.5, z / 2.5, 5) * 0.2);
        uvs.set([x / 6, z / 6], i * 2);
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
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    const soil = photo('ground');
    const material = new THREE.MeshLambertMaterial({ vertexColors: true, map: soil ?? groundGrain() });
    if (soil) {
      // The same photo, laid once more and much larger, hides that it repeats.
      material.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
          vec3 near = texture2D(map, vMapUv).rgb;
          vec3 wide = texture2D(map, vMapUv.yx * 0.23 + 0.37).rgb;
          diffuseColor.rgb *= near * (0.35 + wide * 1.15) * 1.95;`);
      };
    }
    const surface = new THREE.Mesh(geometry, material);
    surface.receiveShadow = true;
    // Last, so that it is painted only where nothing stands on it.
    surface.renderOrder = 1;

    this.waves = ripples();
    this.waves.repeat.set(size / 7, size / 7);
    this.water = new THREE.Mesh(
      new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2),
      new THREE.MeshPhongMaterial({
        color: '#4a9db5',
        map: this.waves,
        transparent: true,
        opacity: 0.8,
        shininess: 60,
        specular: '#446666',
      }),
    );
    this.water.position.set(size / 2, WATER_LEVEL, size / 2);

    const beyond = new THREE.Mesh(
      new THREE.PlaneGeometry(size * 5, size * 5).rotateX(-Math.PI / 2),
      new THREE.MeshLambertMaterial({ color: '#6b5a3a' }),
    );
    beyond.position.set(size / 2, -1.2, size / 2);
    this.group.add(surface, this.cutEdge(), this.water, beyond);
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
    geometry.computeVertexNormals();
    return new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ color: '#a47e4a', side: THREE.DoubleSide }));
  }

  get waterLevel(): number {
    return this.water.position.y;
  }

  /** The river runs from north to south; it hurries when in flood. */
  flow(dt: number, flood: number) {
    this.waves.offset.y = (this.waves.offset.y + dt * (0.035 + flood * 0.09)) % 1;
    this.waves.offset.x = Math.sin(this.waves.offset.y * Math.PI * 2) * 0.03;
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

  /** Where feet stand: on a bridge if there is one, or else on the ground. */
  footingAt(x: number, z: number): number {
    const ground = this.heightAt(x, z);
    for (const b of this.decks) {
      if (x > b.x - 1 && x < b.x + b.w + 1 && z > b.z - 0.1 && z < b.z + b.d + 0.1) return Math.max(ground, deckHeight(b, x));
    }
    return ground;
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

/** Grass, wild flowers and pebbles. They have no effect on the game and vanish under buildings. */
export class Meadow {
  readonly group = new THREE.Group();
  /** Matrices of all plants of a kind, 16 numbers each. */
  private kinds: { mesh: THREE.InstancedMesh; matrices: Float32Array; hidden: Uint8Array }[] = [];
  private seen = '';
  private drawn = new DrawnWindow();

  constructor(map: GameMap, ground: Ground) {
    const blade = (x: number, z: number, h: number, lean: number, color: string) =>
      tint(new THREE.ConeGeometry(0.028, h, 3).rotateZ(lean).translate(x, h / 2, z), color);
    const painted = new THREE.MeshLambertMaterial({ vertexColors: true });
    const blossom = (color: string) => mergeGeometries([
      blade(0, 0, 0.2, 0, '#7d8c3c'), blade(0.06, 0.04, 0.15, -0.3, '#7d8c3c'),
      tint(new THREE.IcosahedronGeometry(0.05, 0).scale(1, 0.6, 1).translate(0, 0.21, 0), color),
      tint(new THREE.IcosahedronGeometry(0.04, 0).scale(1, 0.6, 1).translate(0.09, 0.16, 0.04), color),
    ]);
    const pebbles = mergeGeometries([[0, 0, 0.07], [0.12, 0.05, 0.045], [-0.06, 0.11, 0.035]].map(([x, z, r]) =>
      new THREE.IcosahedronGeometry(r, 0).scale(1, 0.6, 1).translate(x, r * 0.35, z)));
    const { grass, leaf, reeds, short, straw, twigs, shrub, purple } = meadowShapes();
    // How likely a plant is on a tile. Grass grows in thick patches with bare earth between; `patch` is 0 to 1.
    const near = Math.max(0.35, 1 - map.land.dry * 2.5);
    const green = (t: Terrain) => t === Terrain.Grass;
    const dry = (t: Terrain) => t === Terrain.Dry;
    const list: [THREE.BufferGeometry, THREE.Material, number, number, (t: Terrain, patch: number) => number][] = [
      [reeds, grass, 11, 2, (t, p) => (green(t) ? (p > 0.5 ? 0.85 * near : 0.05) : t === Terrain.Bank ? (p > 0.42 ? 0.7 : 0.1) : dry(t) && p > 0.72 ? 0.18 : 0)],
      [short, grass, 21, 1, (t, p) => (green(t) ? 0.4 * near : dry(t) ? 0.06 + (p > 0.6 ? 0.12 : 0) : 0)],
      [straw, grass, 22, 1, (t, p) => (dry(t) ? (p > 0.55 ? 0.3 : 0.06) : green(t) && p < 0.42 ? 0.16 : 0)],
      [twigs, grass, 23, 1, (t) => (dry(t) ? 0.03 : 0.008)],
      [shrub, leaf, 24, 1, (t, p) => (green(t) ? (p > 0.55 ? 0.09 : 0.02) : dry(t) ? 0.012 : 0)],
      [purple, leaf, 25, 1, (t, p) => (green(t) || dry(t) ? (p > 0.6 ? 0.022 : 0.006) : 0)],
      [blossom('#e9573f'), painted, 12, 1, (t) => (green(t) ? 0.02 : 0)],
      [blossom('#f0c844'), painted, 13, 1, (t) => (green(t) ? 0.03 : 0)],
      [pebbles, new THREE.MeshLambertMaterial({ map: rock(34, 10), flatShading: true }), 14, 1, (t) => (t === Terrain.Bank ? 0.3 : dry(t) ? 0.07 : 0)],
    ];
    const { size, terrain } = map;
    const up = new THREE.Vector3(0, 1, 0);
    for (const [geometry, material, seed, perTile, chance] of list) {
      const spots: number[] = [];
      const matrix = new THREE.Matrix4();
      const turn = new THREE.Quaternion();
      for (let i = 0; i < size * size * perTile; i++) {
        const tile = Math.floor(i / perTile);
        const column = tile % size;
        const line = Math.floor(tile / size);
        if (noise(i, 1, seed) >= chance(terrain[tile] as Terrain, noise(column / 4.5, line / 4.5, 19) * 0.75 + noise(column / 1.7, line / 1.7, 20) * 0.25)) continue;
        const x = column + noise(i, 2, seed);
        const z = line + noise(i, 3, seed);
        const s = 0.8 + noise(i, 4, seed) * 0.65;
        matrix.makeRotationFromQuaternion(turn.setFromAxisAngle(up, noise(i, 5, seed) * 6.3));
        matrix.scale(new THREE.Vector3(s, s, s)).setPosition(x, ground.heightAt(x, z), z);
        spots.push(...matrix.elements);
      }
      const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, spots.length / 16));
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      this.kinds.push({ mesh, matrices: new Float32Array(spots), hidden: new Uint8Array(spots.length / 16) });
    }
  }

  update(buildings: Map<number, Building>, window: Window) {
    const key = [...buildings.keys()].join();
    const built = key !== this.seen;
    if (!this.drawn.moved(window) && !built) return;
    if (built) this.hideUnder([...buildings.values()]);
    this.seen = key;
    for (const { mesh, matrices, hidden } of this.kinds) {
      mesh.count = 0;
      const out = mesh.instanceMatrix;
      for (let i = 0; i < hidden.length; i++) {
        if (hidden[i] || !this.drawn.holds(matrices[i * 16 + 12], matrices[i * 16 + 14])) continue;
        out.array.set(matrices.subarray(i * 16, i * 16 + 16), mesh.count++ * 16);
      }
      mesh.visible = mesh.count > 0;
      out.clearUpdateRanges();
      out.addUpdateRange(0, mesh.count * 16);
      out.needsUpdate = true;
    }
  }

  private hideUnder(list: Building[]) {
    for (const { matrices, hidden } of this.kinds) {
      for (let i = 0; i < hidden.length; i++) {
        const x = matrices[i * 16 + 12];
        const z = matrices[i * 16 + 14];
        hidden[i] = list.some((b) => x > b.x - 0.1 && x < b.x + b.w + 0.1 && z > b.z - 0.1 && z < b.z + b.d + 0.1) ? 1 : 0;
      }
    }
  }
}
