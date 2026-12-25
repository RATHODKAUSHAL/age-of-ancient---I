import * as THREE from 'three';
import { FLOOD_REACH, type GameMap, Terrain } from '../sim/map';
import { noise } from '../sim/rng';
import { type Building, isField, type Rect } from '../sim/world';
import { deckHeight } from './buildingModels';
import { DrawnWindow, type Window } from './CameraRig';
import type { Graphics } from '../storage';
import { earths, photo } from './photoTextures';
import { Channels } from './canals';
import { meadowShapes } from './plants';
import { riverLife, Water } from './water';
import { groundGrain, rock, tint } from './textures';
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
/** Ground that many feet have beaten hard. */
const TRODDEN = '#b98a5c';
const WATER_LEVEL = -0.16;
const FLOOD_LEVEL = 0.17;
/** Dry land sits slightly above the flood plain, so rising water covers only the plain. */
const TERRACE = 0.42;

export class Ground {
  readonly group = new THREE.Group();
  private heights: Float32Array;
  private water: THREE.Mesh;
  private look: Water;
  private surface: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>;
  /** The triangles of the ground before anything was dug. */
  private whole: Uint32Array;
  private channels: Channels;
  private bed: THREE.Mesh;
  private ditchWater: THREE.Mesh;
  private dug = -1;
  private afloat: THREE.Object3D;
  private material: THREE.MeshLambertMaterial;
  private soil = photo('ground') ?? groundGrain();
  private earth: THREE.DataTexture | null = null;
  /** How trodden each tile is: around buildings, and wherever people often walk. */
  private worn: THREE.DataTexture;
  private yards: Float32Array;
  private steps: Float32Array;
  private built = '';
  private wait = 0;
  /** Finished bridges. */
  decks: Rect[] = [];

  constructor(private map: GameMap) {
    const { size, terrain, riverDist, land } = map;
    const n = size + 1;
    this.heights = new Float32Array(n * n);
    const positions = new Float32Array(n * n * 3);
    const colors = new Float32Array(n * n * 3);
    const uvs = new Float32Array(n * n * 2);
    // How much of each vertex is grass, mud and salt; the rest is dry earth.
    const kinds = new Float32Array(n * n * 3);
    const color = new THREE.Color();
    for (let z = 0; z < n; z++) {
      for (let x = 0; x < n; x++) {
        let h = 0;
        let count = 0;
        color.setRGB(0, 0, 0);
        let green = 0;
        let mud = 0;
        for (const [tx, tz] of [[x - 1, z - 1], [x, z - 1], [x - 1, z], [x, z]]) {
          if (tx < 0 || tz < 0 || tx >= size || tz >= size) continue;
          const t = terrain[tz * size + tx] as Terrain;
          const climb = Math.min(1, Math.max(0, (riverDist[tz * size + tx] - FLOOD_REACH) / 2.5));
          h += HEIGHT[t] + TERRACE * climb * climb * (3 - 2 * climb);
          color.add(COLOR[t]);
          if (t === Terrain.Grass) green++;
          else if (t !== Terrain.Dry) mud++;
          count++;
        }
        const i = z * n + x;
        this.heights[i] = h / count;
        color.multiplyScalar(1 / count);
        const wear = noise(x / 6.5, z / 6.5, 15) * 0.7 + noise(x / 2.2, z / 2.2, 16) * 0.3;
        const bare = Math.min(1, Math.max(0, (wear - 0.5) * 2.6)) * 0.75;
        color.lerp(EARTH, bare);
        kinds.set([(green / count) * (1 - bare), mud / count, bare], i * 3);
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
    geometry.setAttribute('kinds', new THREE.BufferAttribute(kinds, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    this.yards = new Float32Array(size * size);
    this.steps = new Float32Array(size * size);
    this.worn = new THREE.DataTexture(new Uint8Array(size * size), size, size, THREE.RedFormat);
    this.worn.unpackAlignment = 1;
    this.worn.minFilter = this.worn.magFilter = THREE.LinearFilter;
    this.worn.needsUpdate = true;
    this.material = new THREE.MeshLambertMaterial({ vertexColors: true, map: this.soil });
    this.material.onBeforeCompile = (shader) => this.paintEarth(shader);
    this.whole = Uint32Array.from(index);
    const surface = (this.surface = new THREE.Mesh(geometry, this.material));
    surface.receiveShadow = true;
    // Last, so that it is painted only where nothing stands on it.
    surface.renderOrder = 1;

    this.look = new Water(size, this.heights);
    this.look.level = WATER_LEVEL;
    this.water = new THREE.Mesh(new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2), this.look.river);
    this.water.receiveShadow = true;
    this.water.renderOrder = 2;
    this.water.position.set(size / 2, WATER_LEVEL, size / 2);

    const beyond = new THREE.Mesh(
      new THREE.PlaneGeometry(size * 5, size * 5).rotateX(-Math.PI / 2),
      new THREE.MeshLambertMaterial({ color: '#6b5a3a' }),
    );
    beyond.position.set(size / 2, -1.2, size / 2);
    const { afloat, stones } = riverLife(map, (x, z) => this.heightAt(x, z));
    this.afloat = afloat;
    afloat.position.y = WATER_LEVEL;
    this.channels = new Channels(map, (x, z) => this.heightAt(x, z), WATER_LEVEL);
    this.bed = new THREE.Mesh(new THREE.BufferGeometry(), this.material);
    this.bed.receiveShadow = true;
    this.bed.renderOrder = 1;
    this.ditchWater = new THREE.Mesh(new THREE.BufferGeometry(), this.look.canal);
    this.ditchWater.receiveShadow = true;
    this.ditchWater.renderOrder = 2;
    this.bed.visible = this.ditchWater.visible = false;
    this.group.add(surface, this.cutEdge(), this.water, beyond, afloat, stones, this.bed, this.ditchWater);
  }

  /** Opens the ground where canals run. `turn` changes whenever one was dug, filled in, or got water. */
  dig(turn: number) {
    if (turn === this.dug) return;
    this.dug = turn;
    const { canals } = this.map;
    const index = this.surface.geometry.index!;
    (index.array as Uint32Array).set(this.whole);
    const any = !!canals?.includes(1) || !!canals?.includes(2);
    // The two triangles of such a tile shrink to nothing; the bed is drawn instead.
    if (any) canals!.forEach((c, i) => c && (index.array as Uint32Array).fill(0, i * 6, i * 6 + 6));
    index.needsUpdate = true;
    this.bed.visible = this.ditchWater.visible = any;
    if (!any) return;
    const { bed, water } = this.channels.shape(this.surface.geometry);
    this.bed.geometry.dispose();
    this.ditchWater.geometry.dispose();
    this.bed.geometry = bed;
    this.ditchWater.geometry = water;
    this.ditchWater.visible = canals!.includes(2);
  }

  /** Low uses one plain photo. The others blend four kinds of earth, and High lets the light catch every lump. */
  setGraphics(graphics: Graphics) {
    if (graphics !== 'low') this.earth ??= earths();
    const blend = graphics !== 'low' && this.earth;
    this.material.map = blend ? this.earth : this.soil;
    this.material.defines = blend ? { EARTHS: 1, ...(graphics === 'high' ? { LUMPS: 1 } : {}) } : {};
    this.material.needsUpdate = true;
    this.look.setGraphics(graphics);
  }

  private paintEarth(shader: THREE.WebGLProgramParametersWithUniforms) {
    Object.assign(shader.uniforms, { uWorn: { value: this.worn }, uSize: { value: this.map.size }, uTrodden: { value: new THREE.Color(TRODDEN) } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 kinds;\nvarying vec3 vKinds;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvKinds = kinds;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D uWorn;
        uniform float uSize;
        uniform vec3 uTrodden;
        varying vec3 vKinds;
        float lump = 0.0;
        vec4 blended = vec4(0.0);`)
      // The same picture, laid once more and much larger, hides that it repeats.
      .replace('#include <map_fragment>', `
        vec4 near = texture2D(map, vMapUv);
        vec4 wide = texture2D(map, vMapUv.yx * 0.23 + 0.37);
        #ifdef EARTHS
          float worn = texture2D(uWorn, vMapUv * 6.0 / uSize).r;
          vec4 share = vec4(vKinds, max(0.0, 1.0 - vKinds.x - vKinds.y - vKinds.z));
          share.z += worn * 2.2;
          // Where two kinds meet, the higher grains of each win, so the edge is ragged like a real one.
          share *= 0.25 + near;
          share *= share * share;
          share /= share.x + share.y + share.z + share.w + 1e-5;
          blended = share;
          lump = dot(share, near);
          float light = lump * (0.55 + 0.9 * dot(share, wide)) * 2.0;
          vec3 tone = mix(diffuseColor.rgb, uTrodden, share.z * smoothstep(0.1, 0.6, worn));
          // Between the blades of grass the soil shows.
          tone *= mix(vec3(1.0), mix(vec3(0.95, 0.76, 0.62), vec3(0.98, 1.08, 0.86), smoothstep(0.34, 0.6, near.r)), share.x);
          diffuseColor.rgb = tone * light;
        #else
          diffuseColor.rgb *= near.rgb * (0.35 + wide.rgb * 1.15) * 1.95;
        #endif`)
      .replace('#include <normal_fragment_maps>', `
        #ifdef LUMPS
          // How much higher the grains are a little to the east and to the south.
          float east = dot(blended, texture2D(map, vMapUv + vec2(0.006, 0.0))) - lump;
          float south = dot(blended, texture2D(map, vMapUv + vec2(0.0, 0.006))) - lump;
          normal = normalize(normal - (east * viewMatrix[0].xyz + south * viewMatrix[2].xyz) * 1.5);
        #endif`);
  }

  /** Yards and paths: bare earth around buildings and wherever feet keep passing. Looks only, so it is not saved. */
  tread(dt: number, walkers: Iterable<{ x: number; z: number; path: unknown[] }>, buildings: Map<number, Building>) {
    this.wait += dt;
    if (this.wait < 0.5) return;
    this.wait = 0;
    const { size } = this.map;
    const { steps, yards } = this;
    const key = [...buildings.values()].filter((b) => b.progress > 0).map((b) => b.id).join();
    if (key !== this.built) {
      this.built = key;
      yards.fill(0);
      for (const b of buildings.values()) {
        if (!b.progress || b.kind === 'bridge' || b.kind === 'canal' || isField(b.kind)) continue;
        const reach = b.w > 1 ? 2 : 1;
        for (let z = Math.max(0, b.z - reach); z < Math.min(size, b.z + b.d + reach); z++) {
          for (let x = Math.max(0, b.x - reach); x < Math.min(size, b.x + b.w + reach); x++) {
            const away = Math.hypot(Math.max(b.x - x, 0, x - (b.x + b.w - 1)), Math.max(b.z - z, 0, z - (b.z + b.d - 1)));
            yards[z * size + x] = Math.max(yards[z * size + x], b.w > 1 ? 0.62 - away * 0.2 : 0.4 - away * 0.2);
          }
        }
      }
    }
    for (const u of walkers) {
      if (!u.path.length) continue;
      const i = Math.floor(u.z) * size + Math.floor(u.x);
      if (i >= 0 && i < steps.length) steps[i] = Math.min(0.95, steps[i] + 0.05);
    }
    const out = this.worn.image.data as Uint8Array;
    for (let i = 0; i < steps.length; i++) {
      if (steps[i]) steps[i] = Math.max(0, steps[i] - 0.0006);
      out[i] = 255 * Math.min(1, Math.max(yards[i], steps[i]));
    }
    this.worn.needsUpdate = true;
  }

  dispose() {
    this.look.dispose();
    for (const t of [this.soil, this.earth, this.worn]) t?.dispose();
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
    this.look.flow(dt, flood);
  }

  /** 0 is the normal river, 1 the height of the flood. */
  setFlood(level: number) {
    this.look.level = this.afloat.position.y = this.water.position.y = WATER_LEVEL + (FLOOD_LEVEL - WATER_LEVEL) * level;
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
    return ground - this.channels.depthAt(x, z);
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
  /** Low graphics: every third plant only. */
  private thin = false;
  private drawn = new DrawnWindow();

  private size: number;

  constructor(map: GameMap, ground: Ground) {
    this.size = map.size;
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

  setGraphics(graphics: Graphics) {
    this.thin = graphics === 'low';
    this.seen = '-';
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
        if (hidden[i] || (this.thin && i % 3) || !this.drawn.holds(matrices[i * 16 + 12], matrices[i * 16 + 14])) continue;
        out.array.set(matrices.subarray(i * 16, i * 16 + 16), mesh.count++ * 16);
      }
      mesh.visible = mesh.count > 0;
      out.clearUpdateRanges();
      out.addUpdateRange(0, mesh.count * 16);
      out.needsUpdate = true;
    }
  }

  private hideUnder(list: Building[]) {
    const { size } = this;
    const taken = new Uint8Array(size * size);
    for (const b of list) for (let z = b.z; z < b.z + b.d; z++) for (let x = b.x; x < b.x + b.w; x++) taken[z * size + x] = 1;
    for (const { matrices, hidden } of this.kinds) {
      for (let i = 0; i < hidden.length; i++) {
        hidden[i] = taken[Math.floor(matrices[i * 16 + 14]) * size + Math.floor(matrices[i * 16 + 12])];
      }
    }
  }
}
