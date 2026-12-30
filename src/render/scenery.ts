import * as THREE from 'three';
import type { Fog } from '../sim/fog';
import { FLOOD_REACH, type GameMap, Terrain } from '../sim/map';
import { noise } from '../sim/rng';
import { type Building, isField, type Rect } from '../sim/world';
import { deckHeight } from './buildingModels';
import { DrawnWindow, type Window } from './CameraRig';
import type { Graphics } from '../storage';
import { earths, photo } from './photoTextures';
import { Channels } from './canals';
import { meadowShapes } from './plants';
import { Patches, makeRoom } from './patches';
import { Veil } from './veil';
import { riverLife, type RiverPiece, Water } from './water';
import { groundGrain, rock } from './textures';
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

/** The ground is drawn in squares of this many tiles. */
const PIECE = 36;
/** Paths are remembered for the whole map, but painted only this far around the view. */
const PAINTED = 256;

interface Piece {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>;
  x: number;
  z: number;
  side: number;
  dug: number;
}

const TONE = new THREE.Color();

function fillGroup(group: THREE.Group, list: THREE.Object3D[]) {
  if (group.children.length === list.length && list.every((o, i) => group.children[i] === o)) return;
  group.clear();
  if (list.length) group.add(...list);
}

export class Ground {
  readonly group = new THREE.Group();
  private heights: Float32Array;
  private water: THREE.Mesh;
  private look: Water;
  private surface = new THREE.Group();
  private pieces: Patches<Piece>;
  private channels: Channels;
  private bed: THREE.Mesh;
  private ditchWater: THREE.Mesh;
  private dug = -1;
  private life: Patches<RiverPiece>;
  private afloat = new THREE.Group();
  private stones = new THREE.Group();
  private material: THREE.MeshLambertMaterial;
  private soil = photo('ground') ?? groundGrain();
  private earth: THREE.DataTexture | null = null;
  readonly veil: Veil;
  /** How trodden each tile near the view is: around buildings, on the tracks between cities, and wherever people often walk. */
  private worn: THREE.DataTexture;
  private wornFrom = { value: new THREE.Vector2(-9999, -9999) };
  private tracks: Uint8Array;
  private yards: Float32Array;
  private steps: Float32Array;
  private built = '';
  private wait = 9;
  /** Finished bridges. */
  decks: Rect[] = [];

  constructor(private map: GameMap, fog: Fog) {
    const { size, terrain, riverDist } = map;
    const n = size + 1;
    this.heights = new Float32Array(n * n);
    for (let z = 0; z < n; z++) {
      for (let x = 0; x < n; x++) {
        let h = 0;
        let count = 0;
        for (let k = 0; k < 4; k++) {
          const tx = x - (k & 1);
          const tz = z - (k >> 1);
          if (tx < 0 || tz < 0 || tx >= size || tz >= size) continue;
          const i = tz * size + tx;
          const climb = Math.min(1, Math.max(0, (riverDist[i] - FLOOD_REACH) / 2.5));
          h += HEIGHT[terrain[i] as Terrain] + TERRACE * climb * climb * (3 - 2 * climb);
          count++;
        }
        this.heights[z * n + x] = h / count;
      }
    }
    this.veil = new Veil(fog);
    this.yards = new Float32Array(size * size);
    this.steps = new Float32Array(size * size);
    this.tracks = this.beaten();
    this.worn = new THREE.DataTexture(new Uint8Array(PAINTED * PAINTED), PAINTED, PAINTED, THREE.RedFormat);
    this.worn.unpackAlignment = 1;
    this.worn.minFilter = this.worn.magFilter = THREE.LinearFilter;
    this.worn.needsUpdate = true;
    this.material = new THREE.MeshLambertMaterial({ vertexColors: true, map: this.soil });
    this.material.onBeforeCompile = (shader) => {
      this.paintEarth(shader);
      this.veil.cover(shader);
    };
    this.pieces = new Patches(size, PIECE, 110, (x, z, side) => this.cutPiece(x, z, side), ({ mesh }) => mesh.geometry.dispose());

    this.look = new Water(size, this.heights, this.veil.cover);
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
    const river = riverLife(map, (x, z) => this.heightAt(x, z), this.veil.cover);
    this.life = new Patches(size, PIECE, 110, river, ({ pads, stones }) => {
      pads?.dispose();
      stones?.dispose();
    });
    this.afloat.position.y = WATER_LEVEL;
    this.channels = new Channels(map, (x, z) => this.heightAt(x, z), WATER_LEVEL);
    this.bed = new THREE.Mesh(new THREE.BufferGeometry(), this.material);
    this.bed.receiveShadow = true;
    this.bed.renderOrder = 1;
    this.ditchWater = new THREE.Mesh(new THREE.BufferGeometry(), this.look.canal);
    this.ditchWater.receiveShadow = true;
    this.ditchWater.renderOrder = 2;
    this.bed.visible = this.ditchWater.visible = false;
    this.group.add(this.surface, this.cutEdge(), this.water, beyond, this.afloat, this.stones, this.bed, this.ditchWater);
  }

  /** Colour, and how much is grass, mud and bare earth, at a corner between four tiles. The rest is dry earth. */
  private paint = (x: number, z: number): number[] => {
    const { size, terrain, riverDist, land } = this.map;
    let green = 0;
    let mud = 0;
    let count = 0;
    TONE.setRGB(0, 0, 0);
    for (let k = 0; k < 4; k++) {
      const tx = x - (k & 1);
      const tz = z - (k >> 1);
      if (tx < 0 || tz < 0 || tx >= size || tz >= size) continue;
      const t = terrain[tz * size + tx] as Terrain;
      TONE.add(COLOR[t]);
      if (t === Terrain.Grass) green++;
      else if (t !== Terrain.Dry) mud++;
      count++;
    }
    TONE.multiplyScalar(1 / count);
    const wear = noise(x / 6.5, z / 6.5, 15) * 0.7 + noise(x / 2.2, z / 2.2, 16) * 0.3;
    const bare = Math.min(1, Math.max(0, (wear - 0.5) * 2.6)) * 0.75;
    TONE.lerp(EARTH, bare);
    if (land.water === 'streams') TONE.lerp(SALT, Math.min(1, Math.max(0, (riverDist[Math.min(size - 1, z) * size + Math.min(size - 1, x)] - 18) / 22)) * 0.8);
    TONE.multiplyScalar(0.9 + noise(x / 2.5, z / 2.5, 5) * 0.2);
    return [TONE.r, TONE.g, TONE.b, (green / count) * (1 - bare), mud / count, bare];
  };

  private cutPiece(x0: number, z0: number, side: number): Piece {
    const n = side + 1;
    const wide = this.map.size + 1;
    const positions = new Float32Array(n * n * 3);
    const normals = new Float32Array(n * n * 3);
    const colors = new Float32Array(n * n * 3);
    const uvs = new Float32Array(n * n * 2);
    const kinds = new Float32Array(n * n * 3);
    const { heights } = this;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const [x, z, k] = [x0 + i, z0 + j, j * n + i];
        const at = z * wide + x;
        positions[k * 3] = x;
        positions[k * 3 + 1] = heights[at];
        positions[k * 3 + 2] = z;
        const east = (heights[x < wide - 1 ? at + 1 : at] - heights[x ? at - 1 : at]) / 2;
        const south = (heights[z < wide - 1 ? at + wide : at] - heights[z ? at - wide : at]) / 2;
        const long = Math.hypot(east, 1, south);
        normals[k * 3] = -east / long;
        normals[k * 3 + 1] = 1 / long;
        normals[k * 3 + 2] = -south / long;
        const p = this.paint(x, z);
        for (let c = 0; c < 3; c++) {
          colors[k * 3 + c] = p[c];
          kinds[k * 3 + c] = p[3 + c];
        }
        uvs[k * 2] = x / 6;
        uvs[k * 2 + 1] = z / 6;
      }
    }
    const geometry = new THREE.BufferGeometry();
    for (const [name, list, items] of [['position', positions, 3], ['normal', normals, 3], ['color', colors, 3], ['uv', uvs, 2], ['kinds', kinds, 3]] as const) geometry.setAttribute(name, new THREE.BufferAttribute(list, items));
    geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(side * side * 6), 1));
    geometry.computeBoundingSphere();
    const mesh = new THREE.Mesh(geometry, this.material);
    mesh.receiveShadow = true;
    // Last, so that it is painted only where nothing stands on it.
    mesh.renderOrder = 1;
    const piece = { mesh, x: x0, z: z0, side, dug: -1 };
    this.open(piece);
    return piece;
  }

  /** The triangles of a piece. The two of a tile with a canal shrink to nothing; the bed is drawn instead. */
  private open(piece: Piece) {
    const { mesh, x, z, side } = piece;
    const { canals, size } = this.map;
    const index = mesh.geometry.index!;
    const list = index.array as Uint16Array;
    const n = side + 1;
    for (let j = 0, k = 0; j < side; j++) {
      for (let i = 0; i < side; i++, k += 6) {
        const a = j * n + i;
        if (canals?.[(z + j) * size + x + i]) list.fill(0, k, k + 6);
        else {
          list[k] = a;
          list[k + 1] = list[k + 4] = a + n;
          list[k + 2] = list[k + 3] = a + 1;
          list[k + 5] = a + n + 1;
        }
      }
    }
    index.needsUpdate = true;
    piece.dug = this.dug;
  }

  /** Opens the ground where canals run. `turn` changes whenever one was dug, filled in, or got water. */
  dig(turn: number) {
    if (turn === this.dug) return;
    this.dug = turn;
    const { canals } = this.map;
    const any = !!canals?.includes(1) || !!canals?.includes(2);
    this.bed.visible = this.ditchWater.visible = any;
    if (!any) return;
    const { bed, water } = this.channels.shape(this.paint);
    this.bed.geometry.dispose();
    this.ditchWater.geometry.dispose();
    this.bed.geometry = bed;
    this.ditchWater.geometry = water;
    this.ditchWater.visible = canals!.includes(2);
  }

  /** Shows the land around the view. */
  show(window: Window) {
    this.pieces.ahead(window, 22);
    this.life.ahead(window, 22);
    const pieces = this.pieces.near(window);
    for (const p of pieces) if (p.dug !== this.dug) this.open(p);
    fillGroup(this.surface, pieces.map((p) => p.mesh));
    const life = this.life.near(window);
    fillGroup(this.afloat, life.flatMap((l) => l.pads ?? []));
    fillGroup(this.stones, life.flatMap((l) => l.stones ?? []));
    if (Math.max(Math.abs(window.x - this.wornFrom.value.x - PAINTED / 2), Math.abs(window.z - this.wornFrom.value.y - PAINTED / 2)) + window.r > PAINTED / 2 - 4) {
      this.wornFrom.value.set(Math.round(window.x - PAINTED / 2), Math.round(window.z - PAINTED / 2));
      this.wait = 9;
    }
  }

  /** The tracks between the cities. */
  private beaten(): Uint8Array {
    const { size, tracks, cities, spawn } = this.map;
    const out = new Uint8Array(size * size);
    for (const { points } of tracks) {
      for (let k = 1; k < points.length; k++) {
        const [p, q] = [points[k - 1], points[k]];
        const steps = Math.ceil(Math.hypot(q.x - p.x, q.z - p.z) * 1.5);
        for (let s = 0; s <= steps; s++) {
          const x = p.x + ((q.x - p.x) * s) / steps;
          const z = p.z + ((q.z - p.z) * s) / steps;
          if (Math.hypot(x - spawn.x, z - spawn.z) < 10 || cities.some((c) => Math.hypot(x - c.x, z - c.z) < 6)) continue;
          for (let dz = -1; dz <= 1; dz++) {
            for (let dx = -1; dx <= 1; dx++) {
              const i = Math.floor(z + dz) * size + Math.floor(x + dx);
              if (i >= 0 && i < out.length) out[i] = Math.max(out[i], (dx || dz ? 34 : 105) + noise(x / 3, z / 3, 41) * 45);
            }
          }
        }
      }
    }
    return out;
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
    Object.assign(shader.uniforms, { uWorn: { value: this.worn }, uWornFrom: this.wornFrom, uTrodden: { value: new THREE.Color(TRODDEN) } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 kinds;\nvarying vec3 vKinds;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvKinds = kinds;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D uWorn;
        uniform vec2 uWornFrom;
        uniform vec3 uTrodden;
        varying vec3 vKinds;
        float lump = 0.0;
        vec4 blended = vec4(0.0);`)
      // The same picture, laid once more and much larger, hides that it repeats.
      .replace('#include <map_fragment>', `
        vec4 near = texture2D(map, vMapUv);
        vec4 wide = texture2D(map, vMapUv.yx * 0.23 + 0.37);
        #ifdef EARTHS
          float worn = texture2D(uWorn, (vMapUv * 6.0 - uWornFrom) / 256.0).r;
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
  /** How bare the ground is here: 1 is dry earth, 0 thick grass. */
  bareAt(x: number, z: number): number {
    const i = Math.floor(z) * this.map.size + Math.floor(x);
    const t = this.map.terrain[i] as Terrain;
    return t === Terrain.Dry ? 1 : t === Terrain.Grass ? Math.min(1, Math.max(this.steps[i], this.yards[i]) * 1.4) : t === Terrain.Bank ? 0.4 : 0;
  }

  tread(dt: number, walkers: Iterable<{ x: number; z: number; path: unknown[] }>, towns: Map<number, Building>[]) {
    this.wait += dt;
    if (this.wait < 0.5) return;
    this.wait = 0;
    const { size } = this.map;
    const { steps, yards } = this;
    const buildings = towns.flatMap((t) => [...t.values()]);
    const key = buildings.filter((b) => b.progress > 0).map((b) => b.id).join();
    if (key !== this.built) {
      this.built = key;
      yards.fill(0);
      for (const b of buildings) {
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
    const { x: x0, y: z0 } = this.wornFrom.value;
    out.fill(0);
    for (let z = Math.max(0, z0); z < Math.min(size, z0 + PAINTED); z++) {
      for (let x = Math.max(0, x0), k = (z - z0) * PAINTED + x - x0; x < Math.min(size, x0 + PAINTED); x++, k++) {
        const i = z * size + x;
        if (steps[i]) steps[i] = Math.max(0, steps[i] - 0.0006);
        const w = yards[i] > steps[i] ? yards[i] : steps[i];
        out[k] = Math.max(this.tracks[i], w > 1 ? 255 : 255 * w);
      }
    }
    this.worn.needsUpdate = true;
  }

  dispose() {
    this.look.dispose();
    this.veil.dispose();
    for (const p of this.pieces.all()) p.mesh.geometry.dispose();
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
    const material = new THREE.MeshLambertMaterial({ color: '#a47e4a', side: THREE.DoubleSide });
    material.onBeforeCompile = this.veil.cover;
    return new THREE.Mesh(geometry, material);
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

/** Grass is sown in squares of this many tiles, small enough that a few new ones do not hold up the picture. */
const BED = 12;

/** Grass, wild flowers and pebbles. They have no effect on the game and vanish under buildings. */
export class Meadow {
  readonly group = new THREE.Group();
  private meshes: THREE.InstancedMesh[] = [];
  /** For each piece of land and each kind of plant, 16 numbers for every plant. */
  private beds: Patches<Float32Array<ArrayBuffer>[]>;
  private taken = new Set<number>();
  private seen = '';
  private turn = -1;
  /** Low graphics: every third plant only. */
  private thin = false;
  private drawn = new DrawnWindow();
  private size: number;

  constructor(map: GameMap, ground: Ground, private fog: Fog) {
    this.size = map.size;
    const pebbles = mergeGeometries([[0, 0, 0.07], [0.12, 0.05, 0.045], [-0.06, 0.11, 0.035]].map(([x, z, r]) =>
      new THREE.IcosahedronGeometry(r, 0).scale(1, 0.6, 1).translate(x, r * 0.35, z)));
    const { grass, leaf, reeds, short, straw, twigs, shrub, purple, poppy, marigold, litter, blown } = meadowShapes();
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
      [poppy, grass, 12, 1, (t) => (green(t) ? 0.02 : 0)],
      [marigold, grass, 13, 1, (t) => (green(t) ? 0.03 : 0)],
      [litter, blown, 26, 1, (t, p) => (green(t) ? (p > 0.5 ? 0.07 : 0.02) : dry(t) ? 0.035 : 0)],
      [pebbles, new THREE.MeshLambertMaterial({ map: rock(34, 10), flatShading: true }), 14, 1, (t) => (t === Terrain.Bank ? 0.3 : dry(t) ? 0.07 : 0)],
    ];
    const { size, terrain } = map;
    for (const [geometry, material] of list) {
      const mesh = new THREE.InstancedMesh(geometry, material, 64);
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      this.meshes.push(mesh);
    }
    const spots: number[] = [];
    this.beds = new Patches(size, BED, 520, (x0, z0, side) => {
      const patches = new Float32Array(side * side);
      for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) patches[j * side + i] = noise((x0 + i) / 4.5, (z0 + j) / 4.5, 19) * 0.75 + noise((x0 + i) / 1.7, (z0 + j) / 1.7, 20) * 0.25;
      return list.map(([, , seed, perTile, chance]) => {
        spots.length = 0;
        for (let j = 0; j < side; j++) {
          for (let i = 0; i < side; i++) {
            const tile = (z0 + j) * size + x0 + i;
            const likely = chance(terrain[tile] as Terrain, patches[j * side + i]);
            for (let k = tile * perTile; likely && k < (tile + 1) * perTile; k++) {
              if (noise(k, 1, seed) >= likely) continue;
              const x = x0 + i + noise(k, 2, seed);
              const z = z0 + j + noise(k, 3, seed);
              const s = 0.8 + noise(k, 4, seed) * 0.65;
              const turn = noise(k, 5, seed) * 6.3;
              const [c, d] = [Math.cos(turn) * s, Math.sin(turn) * s];
              spots.push(c, 0, -d, 0, 0, s, 0, 0, d, 0, c, 0, x, ground.heightAt(x, z), z, 1);
            }
          }
        }
        return new Float32Array(spots);
      });
    });
  }

  setGraphics(graphics: Graphics) {
    this.thin = graphics === 'low';
    this.seen = '-';
  }

  update(towns: Map<number, Building>[], window: Window) {
    this.beds.ahead(window, 26);
    const key = towns.map((t) => [...t.keys()].join()).join('|');
    const built = key !== this.seen;
    if (!this.drawn.moved(window) && !built && this.turn === this.fog.turn) return;
    if (built) {
      this.taken.clear();
      for (const t of towns) for (const b of t.values()) for (let z = b.z; z < b.z + b.d; z++) for (let x = b.x; x < b.x + b.w; x++) this.taken.add(z * this.size + x);
    }
    this.seen = key;
    this.turn = this.fog.turn;
    const beds = this.beds.near(this.drawn.window);
    this.meshes.forEach((mesh, kind) => {
      makeRoom(mesh, beds.reduce((sum, b) => sum + b[kind].length / 16, 0));
      const out = mesh.instanceMatrix;
      mesh.count = 0;
      for (const bed of beds) {
        const list = bed[kind];
        for (let i = 0, n = 0; i < list.length; i += 16, n++) {
          const [x, z] = [list[i + 12], list[i + 14]];
          if ((this.thin && n % 3) || !this.drawn.holds(x, z) || this.taken.has(Math.floor(z) * this.size + Math.floor(x)) || !this.fog.knows(x, z)) continue;
          out.array.set(list.subarray(i, i + 16), mesh.count++ * 16);
        }
      }
      mesh.visible = mesh.count > 0;
      out.clearUpdateRanges();
      out.addUpdateRange(0, mesh.count * 16);
      out.needsUpdate = true;
    });
  }
}
