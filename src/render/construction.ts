import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { type BuildingKind, isLine } from '../sim/defs';
import { noise } from '../sim/rng';
import type { Building } from '../sim/world';
import { Builder, heightOf, type Materials } from './buildingModels';

/** Shares of the work: first the wooden frame, then the base, then the building itself. */
const FRAME = 0.25;
const BASE = 0.42;
/** From here on the frame is taken down. */
const STRIKE = 0.93;
const BASE_TOP = 0.2;

/** Long, low things grow from one end to the other, without a frame around them. */
const grows = (kind: BuildingKind) => (kind === 'bridge' || kind === 'dock' || kind === 'road' || kind === 'drain' ? 'along' : 'up');
export const hasFrame = (kind: BuildingKind) => grows(kind) === 'up' && !isLine(kind);

/** Many small things in one mesh, of which only some are shown. */
class Pieces {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
  private ends: number[];

  /** All sites of one size look alike, so the shape is made once, under the name `key`. */
  private static made = new Map<string, { shape: THREE.BufferGeometry; ends: number[] }>();

  constructor(key: string, make: () => THREE.BufferGeometry[], material: THREE.Material) {
    let known = Pieces.made.get(key);
    if (!known) {
      const list = make();
      const ends = [0];
      for (const g of list) ends.push(ends.at(-1)! + g.attributes.position.count);
      Pieces.made.set(key, known = { shape: mergeGeometries(list), ends });
    }
    this.ends = known.ends;
    // Its own geometry, because each site shows a different share of the same points.
    const own = new THREE.BufferGeometry();
    for (const [name, points] of Object.entries(known.shape.attributes)) own.setAttribute(name, points);
    this.mesh = new THREE.Mesh(own, material);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
  }

  /** The share that is there, first pieces first. */
  show(share: number) {
    const n = Math.round(Math.min(1, Math.max(0, share)) * (this.ends.length - 1));
    this.mesh.visible = n > 0;
    this.mesh.geometry.setDrawRange(0, this.ends[n]);
  }
}

/** Poles all around, rails tied to them, boards to stand on and ladders. */
function frame(w: number, d: number, height: number): THREE.BufferGeometry[] {
  const b = new Builder();
  const x = w / 2 + 0.16;
  const z = d / 2 + 0.16;
  const top = Math.max(1, height + 0.2);
  const levels = Math.max(1, Math.round(top / 0.95));
  const nx = Math.max(1, Math.round((x * 2) / 1.25));
  const nz = Math.max(1, Math.round((z * 2) / 1.25));
  const spots: [number, number][] = [];
  for (let i = 0; i <= nx; i++) spots.push([-x + (i * x * 2) / nx, z]);
  for (let i = 1; i <= nz; i++) spots.push([x, z - (i * z * 2) / nz]);
  for (let i = 1; i <= nx; i++) spots.push([x - (i * x * 2) / nx, -z]);
  for (let i = 1; i < nz; i++) spots.push([-x, -z + (i * z * 2) / nz]);
  spots.forEach(([px, pz], i) => b.post(px, -0.25, pz, top + 0.3 + noise(i, w, 91) * 0.3, 0.045));
  const rail = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, r = 0.032) => {
    const line = new THREE.Vector3(bx - ax, by - ay, bz - az);
    const long = line.length();
    const g = new THREE.CylinderGeometry(r, r, long + 0.2, 6, 1);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), line.normalize()));
    b.put('planks', g.translate((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2));
  };
  for (let l = 1; l <= levels; l++) {
    const y = (top * l) / levels - 0.08;
    rail(-x, y, z, x, y, z);
    rail(-x, y, -z, -x, y, z);
    rail(x, y, z, x, y, -z);
    rail(x, y, -z, -x, y, -z);
    // Boards on the two sides the player sees.
    if (l < levels || levels === 1) {
      const deep = 0.26;
      for (let i = 0; i < nx; i++) b.box('planks', (x * 2) / nx - 0.04, 0.035, deep, -x + ((i + 0.5) * x * 2) / nx, y + 0.03, z - 0.02);
      for (let i = 0; i < nz; i++) b.box('planks', deep, 0.035, (z * 2) / nz - 0.04, -x + 0.02, y + 0.03, -z + ((i + 0.5) * z * 2) / nz);
    }
  }
  // Slanting braces keep it from swaying.
  rail(-x, 0, z, -x + (x * 2) / nx, top / levels, z, 0.026);
  rail(-x, top / levels, -z + (z * 2) / nz, -x, 0, -z, 0.026);
  // A ladder at the front.
  const lx = x - (x * 2) / nx / 2;
  for (const s of [-0.13, 0.13]) rail(lx + s, 0, z + 0.45, lx + s, top * 0.95, z + 0.06, 0.024);
  const rungs = Math.round(top / 0.24);
  for (let i = 1; i < rungs; i++) {
    const t = i / rungs;
    b.box('planks', 0.3, 0.03, 0.03, lx, top * 0.95 * t, z + 0.45 - 0.39 * t);
  }
  return b.parts.get('planks')!;
}

/** Rows of big stones that carry the building. */
function footing(w: number, d: number): THREE.BufferGeometry[] {
  const b = new Builder();
  const cols = Math.max(2, Math.round(w / 0.52));
  const rows = Math.max(2, Math.round(d / 0.46));
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const n = noise(col, row, 93);
      // From the back to the front, so that each new row is seen.
      b.box('stone', w / cols - 0.035, 0.42 + n * 0.05, d / rows - 0.035, -w / 2 + ((col + 0.5) * w) / cols, BASE_TOP - 0.45, -d / 2 + ((row + 0.5) * d) / rows);
    }
  }
  return b.parts.get('stone')!;
}

/** Heaps that shrink as they are used. The last pieces go first. */
function logs(x: number, z: number): THREE.BufferGeometry[] {
  const b = new Builder();
  for (const [row, y] of [[4, 0.07], [3, 0.19], [2, 0.31]]) for (let i = 0; i < row; i++) b.put('planks', new THREE.CylinderGeometry(0.065, 0.07, 1.05 + noise(i, row, 94) * 0.15, 7).rotateZ(Math.PI / 2).translate(x, y, z + (i - (row - 1) / 2) * 0.14));
  return b.parts.get('planks')!;
}
function bricks(x: number, z: number): THREE.BufferGeometry[] {
  const b = new Builder();
  for (let y = 0; y < 4; y++) for (let i = 0; i < 3; i++) for (let k = 0; k < 2; k++) b.box('mudbrick', 0.24, 0.095, 0.17, x + (i - 1) * 0.255 + (y % 2) * 0.03, y * 0.1, z + (k - 0.5) * 0.185);
  return b.parts.get('mudbrick')!;
}

/** Leaves out whatever is not built yet. The top edge is ragged, one brick higher here and there. */
function unfinished<T extends THREE.Material>(material: T, uniforms: Record<string, THREE.IUniform>): T {
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPlace;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvPlace = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPlace;\nuniform vec4 uGrow;\nuniform float uBuilt;')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        float course = floor(fract(sin(dot(floor(vec2(vPlace.x + vPlace.z, vPlace.x - vPlace.z) * 1.9), vec2(12.9898, 78.233))) * 43758.5453) * 3.0) * 0.11;
        if (dot(vPlace, uGrow.xyz) + course * uGrow.w > uBuilt) discard;`);
  };
  material.customProgramCacheKey = () => `site ${key}`;
  return material;
}

/** A building in the making: a wooden frame, then a base of stones, then the walls course by course. */
export class Site {
  readonly group = new THREE.Group();
  private uniforms = { uBuilt: { value: 0 }, uGrow: { value: new THREE.Vector4(0, 1, 0, 1) } };
  private own: THREE.Material[] = [];
  private frame?: Pieces;
  private base?: Pieces;
  private heaps: Pieces[] = [];
  private from = 0;
  private to = 1;

  /** Without a `model` it is only the frame around a house that is being improved. `side` is the direction it grows in when it is long. */
  constructor(private b: Building, private model: THREE.Group | null, y: number, materials: Materials, side = 1) {
    const { kind, w, d } = b;
    if (hasFrame(kind)) {
      const height = heightOf(b);
      this.frame = new Pieces(`frame ${w} ${d} ${height}`, () => frame(w, d, height), materials.planks);
      this.group.add(this.frame.mesh);
      if (model) {
        this.base = new Pieces(`footing ${w} ${d}`, () => footing(w, d), materials.stone);
        this.group.add(this.base.mesh);
      }
      if (w > 1 && d > 1) {
        this.heaps = [new Pieces(`logs ${w} ${d}`, () => logs(-w / 2 + 0.75, d / 2 + 0.62), materials.planks), new Pieces(`bricks ${w} ${d}`, () => bricks(-w / 2 + 1.85, d / 2 + 0.58), materials.mudbrick)];
        for (const h of this.heaps) this.group.add(h.mesh);
      }
    }
    if (!model) return;
    if (grows(kind) === 'along') {
      this.uniforms.uGrow.value.set(side, 0, 0, 0);
      const middle = (b.x + w / 2) * side;
      const half = w / 2 + (kind === 'bridge' ? 1.6 : 0.6);
      [this.from, this.to] = [middle - half, middle + half];
    } else {
      const box = new THREE.Box3().setFromObject(model);
      [this.from, this.to] = [y + (hasFrame(kind) ? BASE_TOP * 0.5 : -0.1), y + box.max.y - model.position.y + 0.35];
    }
    const depth = unfinished(new THREE.MeshDepthMaterial(), this.uniforms);
    const copies = new Map<THREE.Material, THREE.Material>();
    this.own.push(depth);
    model.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const plain = o.material as THREE.Material;
      let copy = copies.get(plain);
      if (!copy) {
        copy = plain.clone();
        // Cloning leaves these out.
        copy.onBeforeCompile = plain.onBeforeCompile;
        copy.defines = { ...plain.defines };
        copy.side = THREE.DoubleSide;
        unfinished(copy, this.uniforms);
        copies.set(plain, copy);
        this.own.push(copy);
      }
      o.material = copy;
      o.customDepthMaterial = depth;
    });
  }

  update(progress: number) {
    const { model, b } = this;
    const strike = 1 - (progress - STRIKE) / (1 - STRIKE);
    this.frame?.show(Math.min(progress / (model ? FRAME : 0.3), strike));
    for (const h of this.heaps) h.show(1.02 - progress * 1.05);
    if (!model) return;
    const start = this.base ? BASE : 0;
    this.base?.show((progress - FRAME) / (BASE - FRAME));
    // Under the finished floor the stones are hidden.
    if (this.base) this.base.mesh.position.y = progress > BASE ? -0.17 : 0;
    const share = (progress - start) / ((this.base ? STRIKE + 0.03 : 1) - start);
    model.visible = share > 0;
    this.uniforms.uBuilt.value = this.from + (this.to - this.from) * Math.min(1, share);
    // Someone walking on the site of a street sees it lie flat.
    model.position.y = b.kind === 'road' || b.kind === 'drain' ? 0.002 : 0;
  }

  /** The pictures on the surfaces belong to the finished buildings. */
  dispose() {
    for (const m of this.own) m.dispose();
  }
}
