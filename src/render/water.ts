import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { type GameMap, Terrain } from '../sim/map';
import { noise } from '../sim/rng';
import type { Graphics } from '../storage';
import { rock, tint } from './textures';
import { lowSun } from './grade';

const SIDE = 256;

/** Noise from 0 to 1 that repeats every `cells` cells. */
function smooth(x: number, y: number, cells: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const at = (a: number, b: number) => noise(((a % cells) + cells) % cells, ((b % cells) + cells) % cells, seed);
  const fx = ease(x - ix);
  const fy = ease(y - iy);
  return (at(ix, iy) * (1 - fx) + at(ix + 1, iy) * fx) * (1 - fy) + (at(ix, iy + 1) * (1 - fx) + at(ix + 1, iy + 1) * fx) * fy;
}

/** The surface of water, tiling: its slope in red and green, its height in blue, and patches for silt in alpha. */
function surface(): THREE.DataTexture {
  const heights = new Float32Array(SIDE * SIDE);
  const at = (x: number, y: number) => heights[((y + SIDE) % SIDE) * SIDE + ((x + SIDE) % SIDE)];
  for (let y = 0; y < SIDE; y++) {
    for (let x = 0; x < SIDE; x++) {
      let h = 0;
      // Wider than long: the ripples lie across the stream. Folded noise gives them sharp crests.
      for (const [cells, share] of [[5, 0.46], [11, 0.3], [23, 0.16], [47, 0.08]]) h += (1 - Math.abs(smooth((x / SIDE) * cells, (y / SIDE) * cells * 2, cells * 2, cells) * 2 - 1)) * share;
      heights[y * SIDE + x] = h;
    }
  }
  const data = new Uint8Array(SIDE * SIDE * 4);
  for (let y = 0; y < SIDE; y++) {
    for (let x = 0; x < SIDE; x++) {
      const silt = smooth((x / SIDE) * 6, (y / SIDE) * 6, 6, 71) * 0.65 + smooth((x / SIDE) * 15, (y / SIDE) * 15, 15, 72) * 0.35;
      data.set([
        128 + Math.max(-127, Math.min(127, (at(x + 1, y) - at(x - 1, y)) * 1100)),
        128 + Math.max(-127, Math.min(127, (at(x, y + 1) - at(x, y - 1)) * 1100)),
        at(x, y) * 255,
        silt * 255,
      ], (y * SIDE + x) * 4);
    }
  }
  const texture = new THREE.DataTexture(data, SIDE, SIDE);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/** How the river and the canals look: clear and greenish over the shallows, dark where it is deep, with silt and foam. */
export class Water {
  readonly river: THREE.MeshPhongMaterial;
  readonly canal: THREE.MeshPhongMaterial;
  private waves = surface();
  private bed: THREE.DataTexture;
  private shared: Record<string, THREE.IUniform>;

  constructor(size: number, heights: Float32Array, private cover: (shader: THREE.WebGLProgramParametersWithUniforms) => void) {
    const n = size + 1;
    this.bed = new THREE.DataTexture(Uint8Array.from(heights, (h) => Math.max(0, Math.min(255, (h + 1) * 127.5))), n, n, THREE.RedFormat);
    this.bed.unpackAlignment = 1;
    this.bed.minFilter = this.bed.magFilter = THREE.LinearFilter;
    this.bed.needsUpdate = true;
    this.shared = { uWaves: { value: this.waves }, uBed: { value: this.bed }, uDots: { value: n }, uDrift: { value: 0 }, uLevel: { value: 0 } };
    this.river = this.material();
    this.canal = this.material();
    this.canal.defines = { FINE: 1, CANAL: 1 };
  }

  private material(): THREE.MeshPhongMaterial {
    const m = new THREE.MeshPhongMaterial({ color: '#ffffff', transparent: true, shininess: 90, specular: '#8a9a92' });
    m.defines = { FINE: 1 };
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.shared, { uGold: lowSun.gold, uSunWay: lowSun.way });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vSpot;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot = (modelMatrix * vec4(position, 1.0)).xz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec2 vSpot;
          uniform sampler2D uWaves;
          uniform sampler2D uBed;
          uniform float uDots;
          uniform float uDrift;
          uniform float uLevel;
          uniform float uGold;
          uniform vec3 uSunWay;
          vec2 slant = vec2(0.0);`)
        .replace('#include <map_fragment>', `
          vec4 wide = texture2D(uWaves, vSpot * 0.075 + vec2(uDrift * 0.011, -uDrift * 0.05));
          slant = (wide.rg - 0.5) * 0.9;
          float crest = wide.b;
          #ifdef CANAL
            float deep = 0.62;
          #else
            float deep = uLevel - (texture2D(uBed, (vSpot + 0.5) / uDots).r * 2.0 - 1.0);
          #endif
          #ifdef FINE
            vec4 small = texture2D(uWaves, vec2(vSpot.x * 0.23 - uDrift * 0.03, vSpot.y * 0.23 - uDrift * 0.13));
            slant += (small.rg - 0.5) * 0.75;
            crest = crest * 0.6 + small.b * 0.4;
            // Banks of sand under the surface, and long streaks of silt that the current draws out.
            float bars = texture2D(uWaves, vSpot * vec2(0.031, 0.014)).a;
            float silt = texture2D(uWaves, vec2(vSpot.x * 0.12, vSpot.y * 0.022 - uDrift * 0.012)).a;
          #else
            float bars = wide.a;
            float silt = 0.5;
          #endif
          float seen = deep - smoothstep(0.42, 0.72, bars) * 0.34 * smoothstep(0.1, 0.6, deep);
          vec3 water = mix(vec3(0.3, 0.38, 0.27), vec3(0.075, 0.19, 0.2), smoothstep(0.04, 0.72, seen));
          water = mix(water, vec3(0.36, 0.38, 0.25), smoothstep(0.5, 0.76, silt) * 0.5);
          // Crests catch the sky, and the hollows between them are dark.
          water *= 0.72 + crest * 0.62;
          water = mix(water, vec3(0.44, 0.56, 0.56), smoothstep(0.6, 0.95, crest) * 0.36);
          water = mix(water, water * vec3(1.05, 0.62, 0.5), uGold * 0.8);
          float cover = mix(0.42, 0.93, smoothstep(0.0, 0.5, seen));
          #if defined(FINE) && !defined(CANAL)
            // Foam where the water laps at the bank.
            float lap = deep + (small.b - 0.5) * 0.12 + sin(uDrift * 0.9 + vSpot.y * 0.8 + vSpot.x * 0.5) * 0.014;
            float foam = smoothstep(0.085, 0.02, lap) * smoothstep(0.35, 0.62, small.b + wide.b * 0.25);
            water = mix(water, vec3(0.86, 0.88, 0.8), foam * 0.75);
            cover = max(cover, foam * 0.8);
          #endif
          diffuseColor.rgb = water;
          diffuseColor.a = cover;`)
        .replace('#include <emissivemap_fragment>', `
          #include <emissivemap_fragment>
          // At sunset the ripples that lean to the sun are gold, and the others show the violet sky.
          float lean = dot(normalize(vec3(-slant.x * 0.7, 0.8, -slant.y * 0.7)), normalize(vec3(uSunWay.x, 0.25, uSunWay.z)));
          vec3 mirrored = mix(vec3(0.05, 0.034, 0.055), vec3(0.52, 0.22, 0.08), smoothstep(-0.1, 0.85, lean));
          totalEmissiveRadiance += uGold * (mirrored * 0.62 + vec3(1.5, 0.78, 0.3) * smoothstep(0.7, 0.92, lean) * smoothstep(0.52, 0.8, crest));`)
        .replace('#include <normal_fragment_maps>', `
          normal = normalize((viewMatrix * vec4(-slant.x, 1.0, -slant.y, 0.0)).xyz);`);
      this.cover(shader);
    };
    return m;
  }

  setGraphics(graphics: Graphics) {
    this.river.defines = graphics === 'low' ? {} : { FINE: 1 };
    this.river.needsUpdate = true;
  }

  flow(dt: number, flood: number) {
    // Long before the numbers get too large for the graphics card, the pattern is back where it began.
    this.shared.uDrift.value = (this.shared.uDrift.value + dt * (1 + flood * 2)) % 100000;
  }

  set level(y: number) {
    this.shared.uLevel.value = y;
  }

  dispose() {
    this.waves.dispose();
    this.bed.dispose();
    this.canal.dispose();
  }
}

/** Lotus leaves in the quiet water by the banks, and stones that break the surface. Both are only to look at. */
export interface RiverPiece {
  pads: THREE.InstancedMesh | null;
  stones: THREE.InstancedMesh | null;
}

/** Makes a square piece of the river at a time. */
export function riverLife(map: GameMap, heightAt: (x: number, z: number) => number, cover: (shader: THREE.WebGLProgramParametersWithUniforms) => void): (x: number, z: number, side: number) => RiverPiece {
  const { size, terrain, land } = map;
  const leaf = (x: number, z: number, r: number, turn: number, color: string) =>
    tint(new THREE.CircleGeometry(r, 11, 0.25, Math.PI * 2 - 0.5).rotateX(-Math.PI / 2).rotateY(turn).translate(x, 0.02, z), color);
  const flower = mergeGeometries([0, 1, 2, 3, 4, 5].map((i) => tint(new THREE.ConeGeometry(0.035, 0.14, 4).rotateX(0.7).translate(0, 0.08, 0.05).rotateY((i * Math.PI) / 3).translate(0.1, 0.02, -0.05), i % 2 ? '#f0a7bd' : '#f7d3dc')));
  const leaves = mergeGeometries([leaf(0, 0, 0.17, 0, '#5d8a3e'), leaf(0.3, 0.12, 0.13, 2, '#73994a'), leaf(-0.12, 0.31, 0.15, 4, '#4f7a38'), leaf(0.2, -0.24, 0.1, 5, '#86a552')]);
  const pads = mergeGeometries([leaves, flower]);
  const boulder = new THREE.IcosahedronGeometry(0.3, 1).scale(1, 0.75, 0.85);
  const leafy = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const stony = new THREE.MeshLambertMaterial({ map: rock(34, 10), color: '#a39c8c', flatShading: true });
  leafy.onBeforeCompile = stony.onBeforeCompile = cover;
  const put = (list: THREE.Matrix4[], x: number, y: number, z: number, s: number, turn: number) =>
    list.push(new THREE.Matrix4().makeRotationY(turn).scale(new THREE.Vector3(s, s, s)).setPosition(x, y, z));
  const make = (geometry: THREE.BufferGeometry, material: THREE.Material, list: THREE.Matrix4[]) => {
    if (!list.length) return null;
    const mesh = new THREE.InstancedMesh(geometry, material, list.length);
    list.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.computeBoundingSphere();
    mesh.receiveShadow = true;
    return mesh;
  };
  return (x0, z0, side) => {
    const spots: { pads: THREE.Matrix4[]; stones: THREE.Matrix4[] } = { pads: [], stones: [] };
    for (let z = Math.max(1, z0); z < Math.min(size - 1, z0 + side); z++) {
      for (let x = Math.max(1, x0); x < Math.min(size - 1, x0 + side); x++) {
        const i = z * size + x;
        if (terrain[i] !== Terrain.Water) continue;
        if (terrain[i - 1] === Terrain.Water && terrain[i + 1] === Terrain.Water && terrain[i - size] === Terrain.Water && terrain[i + size] === Terrain.Water) continue;
        const patch = noise(x / 5, z / 5, 81);
        const px = x + 0.2 + noise(x, z, 82) * 0.6;
        const pz = z + 0.2 + noise(x, z, 83) * 0.6;
        if (land.water === 'river' && patch > 0.6 && noise(x, z, 84) < 0.6) put(spots.pads, px, 0, pz, 0.8 + noise(x, z, 85) * 0.5, noise(x, z, 86) * 6.3);
        else if (noise(x, z, 87) < 0.07) put(spots.stones, px, Math.max(-0.3, heightAt(px, pz) + 0.08), pz, 0.6 + noise(x, z, 88) * 0.8, noise(x, z, 89) * 6.3);
      }
    }
    return { pads: make(pads, leafy, spots.pads), stones: make(boulder, stony, spots.stones) };
  };
}
