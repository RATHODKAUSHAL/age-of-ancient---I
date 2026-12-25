import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Bodies made of soft shapes that melt into each other, and bones that bend them.
 * Every living thing in the game is drawn with these.
 */
export type V3 = readonly [number, number, number];

export interface Bone {
  parent: number;
  /** Where the joint is when the body stands still. */
  at: V3;
}

/** A tapering limb or lump from a to b. */
export interface Blob {
  bone: number;
  a: V3;
  b?: V3;
  ra: number;
  rb?: number;
  /** Stretch around the middle of the shape. */
  size?: V3;
  color?: string;
  /** For patterned skins: 0 takes the colour of the back, 1 that of the belly. */
  pale?: number;
  limb?: boolean;
}

export interface SculptOptions {
  /** Size of the smallest detail. */
  cell: number;
  /** How far shapes melt into each other. */
  soft: number;
  /** Push the surface outwards, for hair and cloth. */
  relief?: (p: THREE.Vector3, n: THREE.Vector3) => number;
  /** `middle` is the middle of the triangle with `patches`, and otherwise the point itself. */
  uv?: (p: THREE.Vector3, n: THREE.Vector3, pale: number, limb: boolean, middle: THREE.Vector3) => readonly [number, number];
  /** The skin is cut from several pieces of the picture, with clean seams between them. */
  patches?: boolean;
}

interface Solid {
  blob: Blob;
  a: V3;
  axis: V3;
  length2: number;
  ra: number;
  rb: number;
  middle: V3;
  size: V3;
  shrink: number;
  color: THREE.Color;
}

function distance(s: Solid, px: number, py: number, pz: number): number {
  const x = s.middle[0] + (px - s.middle[0]) / s.size[0] - s.a[0];
  const y = s.middle[1] + (py - s.middle[1]) / s.size[1] - s.a[1];
  const z = s.middle[2] + (pz - s.middle[2]) / s.size[2] - s.a[2];
  const t = s.length2 ? Math.min(1, Math.max(0, (x * s.axis[0] + y * s.axis[1] + z * s.axis[2]) / s.length2)) : 0;
  const dx = x - s.axis[0] * t;
  const dy = y - s.axis[1] * t;
  const dz = z - s.axis[2] * t;
  return (Math.sqrt(dx * dx + dy * dy + dz * dz) - (s.ra + (s.rb - s.ra) * t)) * s.shrink;
}

let coarseness = 1;
/** Builds a simpler version of a body, for when it is small on the screen. */
export function simpler<T>(build: () => T): T {
  coarseness = 2.1;
  try {
    return build();
  } finally {
    coarseness = 1;
  }
}

/** Fewer corners on round shapes in the simpler version. */
export const sides = (n: number) => Math.max(4, Math.round(n / coarseness));

/** Turns soft shapes into one smooth skin, with the bones that move each point of it. */
export function sculpt(blobs: readonly Blob[], { cell: finest, soft, relief, uv, patches }: SculptOptions): THREE.BufferGeometry {
  const cell = finest * coarseness;
  const solids: Solid[] = blobs.map((blob) => {
    const b = blob.b ?? blob.a;
    const size = blob.size ?? [1, 1, 1];
    const axis: V3 = [b[0] - blob.a[0], b[1] - blob.a[1], b[2] - blob.a[2]];
    return {
      blob, a: blob.a, axis, size, ra: blob.ra, rb: blob.rb ?? blob.ra,
      length2: axis[0] ** 2 + axis[1] ** 2 + axis[2] ** 2,
      middle: [(blob.a[0] + b[0]) / 2, (blob.a[1] + b[1]) / 2, (blob.a[2] + b[2]) / 2],
      shrink: Math.min(...size), color: new THREE.Color(blob.color ?? '#ffffff'),
    };
  });
  const reach = solids.map((s) => [0, 1, 2].map((k) => {
    const half = (Math.abs(s.axis[k]) / 2 + Math.max(s.ra, s.rb)) * s.size[k] + soft + cell * 2;
    return [s.middle[k] - half, s.middle[k] + half];
  }));
  const from = [0, 1, 2].map((k) => Math.min(...reach.map((r) => r[k][0])) - cell);
  const count = [0, 1, 2].map((k) => Math.ceil((Math.max(...reach.map((r) => r[k][1])) - from[k]) / cell) + 2);
  const [nx, ny, nz] = count;
  const field = new Float32Array(nx * ny * nz).fill(1);
  const at = (x: number, y: number, z: number) => (z * ny + y) * nx + x;
  solids.forEach((s, i) => {
    const lo = [0, 1, 2].map((k) => Math.max(0, Math.floor((reach[i][k][0] - from[k]) / cell)));
    const hi = [0, 1, 2].map((k) => Math.min(count[k] - 1, Math.ceil((reach[i][k][1] - from[k]) / cell)));
    for (let z = lo[2]; z <= hi[2]; z++) {
      for (let y = lo[1]; y <= hi[1]; y++) {
        for (let x = lo[0]; x <= hi[0]; x++) {
          const d = distance(s, from[0] + x * cell, from[1] + y * cell, from[2] + z * cell);
          const j = at(x, y, z);
          const h = Math.max(0, soft - Math.abs(field[j] - d)) / soft;
          field[j] = Math.min(field[j], d) - h * h * soft * 0.25;
        }
      }
    }
  });

  // One point in every small cube that the surface passes through, joined to its neighbours.
  const points: number[] = [];
  const index: number[] = [];
  const point = new Int32Array(field.length).fill(-1);
  const steps = [1, nx, nx * ny];
  for (let z = 0; z < nz - 1; z++) {
    for (let y = 0; y < ny - 1; y++) {
      for (let x = 0; x < nx - 1; x++) {
        const o = at(x, y, z);
        let n = 0;
        let sx = 0;
        let sy = 0;
        let sz = 0;
        const edge = (i: number, j: number, ax: number, ay: number, az: number, k: number) => {
          const a = field[i];
          const b = field[j];
          if (a < 0 === b < 0) return;
          const t = a / (a - b);
          sx += ax + (k === 0 ? t : 0);
          sy += ay + (k === 1 ? t : 0);
          sz += az + (k === 2 ? t : 0);
          n++;
        };
        for (let c = 0; c < 4; c++) {
          const p = c & 1;
          const q = c >> 1;
          edge(o + p * nx + q * nx * ny, o + 1 + p * nx + q * nx * ny, 0, p, q, 0);
          edge(o + p + q * nx * ny, o + p + nx + q * nx * ny, p, 0, q, 1);
          edge(o + p + q * nx, o + p + q * nx + nx * ny, p, q, 0, 2);
        }
        if (!n) continue;
        point[o] = points.length / 3;
        points.push(from[0] + (x + sx / n) * cell, from[1] + (y + sy / n) * cell, from[2] + (z + sz / n) * cell);
      }
    }
  }
  for (let z = 1; z < nz - 1; z++) {
    for (let y = 1; y < ny - 1; y++) {
      for (let x = 1; x < nx - 1; x++) {
        const o = at(x, y, z);
        for (let k = 0; k < 3; k++) {
          const inside = field[o] < 0;
          if (inside === field[o + steps[k]] < 0) continue;
          const u = steps[(k + 1) % 3];
          const v = steps[(k + 2) % 3];
          const quad = [point[o], point[o - u], point[o - u - v], point[o - v]];
          if (!inside) quad.reverse();
          index.push(quad[0], quad[1], quad[2], quad[0], quad[2], quad[3]);
        }
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const position = geometry.attributes.position;
  const total = position.count;
  const colors = new Float32Array(total * 3);
  const bones = new Float32Array(total * 3);
  const uvs = new Float32Array(total * 2);
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const pull = new Map<number, number>();
  const kinds = new Float32Array(total * 2);
  for (let i = 0; i < total; i++) {
    p.fromBufferAttribute(position, i);
    n.fromBufferAttribute(geometry.attributes.normal, i);
    const d = solids.map((s) => distance(s, p.x, p.y, p.z));
    const nearest = Math.min(...d);
    pull.clear();
    let sum = 0;
    let pale = 0;
    let limb = 0;
    solids.forEach((s, k) => {
      const w = Math.exp((nearest - d[k]) / (soft * 0.45));
      pull.set(s.blob.bone, (pull.get(s.blob.bone) ?? 0) + w);
      const c = Math.exp((nearest - d[k]) / (cell * 0.5));
      sum += c;
      pale += c * (s.blob.pale ?? 0);
      limb += s.blob.limb ? c : 0;
      colors[i * 3] += s.color.r * c;
      colors[i * 3 + 1] += s.color.g * c;
      colors[i * 3 + 2] += s.color.b * c;
    });
    for (let k = 0; k < 3; k++) colors[i * 3 + k] /= sum;
    const [first, second] = [...pull].sort((a, b) => b[1] - a[1]);
    bones.set([first[0], second?.[0] ?? first[0], second ? second[1] / (first[1] + second[1]) : 0], i * 3);
    if (uv) uvs.set(uv(p, n, pale / sum, limb / sum > 0.5, p), i * 2);
    kinds.set([pale / sum, limb / sum], i * 2);
    if (relief) {
      p.addScaledVector(n, relief(p, n));
      position.setXYZ(i, p.x, p.y, p.z);
    }
  }
  if (relief) geometry.computeVertexNormals();
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setAttribute('aBones', new THREE.BufferAttribute(bones, 3));
  if (!patches || !uv) return geometry;
  const flat = geometry.toNonIndexed();
  const middle = new THREE.Vector3();
  for (let i = 0; i < index.length; i += 3) {
    const corners = [index[i], index[i + 1], index[i + 2]];
    middle.set(0, 0, 0);
    for (const c of corners) middle.add(p.fromBufferAttribute(position, c));
    middle.divideScalar(3);
    const onLimb = corners.reduce((sum, c) => sum + kinds[c * 2 + 1], 0) > 1.5;
    corners.forEach((c, k) => flat.attributes.uv.setXY(i + k, ...uv(
      p.fromBufferAttribute(position, c), n.fromBufferAttribute(geometry.attributes.normal, c), kinds[c * 2], onLimb, middle)));
  }
  return flat;
}

/** Fix an ordinary shape to one bone, or let `bend` share its points between bones. */
export function onBone(geometry: THREE.BufferGeometry, bone: number, color?: string, bend?: (p: THREE.Vector3) => readonly [number, number, number]): THREE.BufferGeometry {
  const { count } = geometry.attributes.position;
  const bones = new Float32Array(count * 3);
  const p = new THREE.Vector3();
  for (let i = 0; i < count; i++) bones.set(bend ? bend(p.fromBufferAttribute(geometry.attributes.position, i)) : [bone, bone, 0], i * 3);
  geometry.setAttribute('aBones', new THREE.BufferAttribute(bones, 3));
  if (color || !geometry.attributes.color) {
    const { r, g, b } = new THREE.Color(color ?? '#ffffff');
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) colors.set([r, g, b], i * 3);
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  return geometry;
}

/** Shared points are worked out once, which matters in a crowd. */
export const join = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts.map((g) => {
  if (!g.index) g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i));
  return g;
}));

const HEAD = /* glsl */ `
attribute vec3 aBones;
attribute float aRow;
uniform highp sampler2D uPose;
mat4 boneAt(float bone) {
  ivec2 at = ivec2(int(bone + 0.5) * 3, int(aRow + 0.5));
  return transpose(mat4(texelFetch(uPose, at, 0), texelFetch(uPose, at + ivec2(1, 0), 0), texelFetch(uPose, at + ivec2(2, 0), 0), vec4(0.0, 0.0, 0.0, 1.0)));
}
void main() {
  mat4 bend = boneAt(aBones.x) * (1.0 - aBones.z) + boneAt(aBones.y) * aBones.z;`;

/** Joint angles of one body. Three numbers per bone: turn around x, then y, then z. */
export type Pose = Float32Array;

/** A skeleton shared by many bodies. Poses go to the graphics card as a small picture, one row per body. */
export class Rig {
  readonly angles: Pose;
  /** Moves the whole body, before the bones bend. */
  readonly root = new THREE.Vector3();
  rows = 0;
  private data: Float32Array;
  private texture: THREE.DataTexture;
  private uniform: { value: THREE.Texture };
  private matrices: THREE.Matrix4[];
  private local = new THREE.Matrix4();
  private turn = new THREE.Euler();
  private parts: { mesh: THREE.InstancedMesh; rows: THREE.InstancedBufferAttribute; near: THREE.BufferGeometry; far: THREE.BufferGeometry }[] = [];

  constructor(
    private bones: readonly Bone[],
    readonly capacity: number,
  ) {
    this.angles = new Float32Array(bones.length * 3);
    this.data = new Float32Array(bones.length * 12 * capacity);
    this.texture = new THREE.DataTexture(this.data, bones.length * 3, capacity, THREE.RGBAFormat, THREE.FloatType);
    this.uniform = { value: this.texture };
    this.matrices = bones.map(() => new THREE.Matrix4());
  }

  private patch(material: THREE.Material): THREE.Material {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uPose = this.uniform;
      shader.vertexShader = shader.vertexShader
        .replace('void main() {', HEAD)
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = mat3(bend) * normal;')
        .replace('#include <begin_vertex>', 'vec3 transformed = (bend * vec4(position, 1.0)).xyz;');
    };
    material.customProgramCacheKey = () => 'creature';
    return material;
  }

  /** A skin, garment or tool that follows the bones. */
  part(geometry: THREE.BufferGeometry, material: THREE.Material, shadow = true, far = geometry): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geometry, this.patch(material), this.capacity);
    const rows = new THREE.InstancedBufferAttribute(new Float32Array(this.capacity), 1).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('aRow', rows);
    far.setAttribute('aRow', rows);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.castShadow = shadow;
    if (shadow) mesh.customDepthMaterial = this.patch(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: material.side }));
    this.parts.push({ mesh, rows, near: geometry, far });
    return mesh;
  }

  /** `distant`: the camera is so far away that the simpler shapes will do. */
  begin(distant = false) {
    this.rows = 0;
    for (const { mesh, near, far } of this.parts) {
      mesh.geometry = distant ? far : near;
      mesh.count = 0;
    }
  }

  get full(): boolean {
    return this.rows >= this.capacity;
  }

  /** Stores the pose in `angles` and returns its row, to be used with `show`. */
  pose(): number {
    const row = this.rows++;
    const width = this.bones.length * 12;
    this.bones.forEach(({ parent, at }, i) => {
      const m = this.matrices[i];
      const x = this.angles[i * 3];
      const y = this.angles[i * 3 + 1];
      const z = this.angles[i * 3 + 2];
      m.makeRotationFromEuler(this.turn.set(x, y, z));
      const e = m.elements;
      // Turn around the joint, not around the feet.
      m.setPosition(
        at[0] - (e[0] * at[0] + e[4] * at[1] + e[8] * at[2]),
        at[1] - (e[1] * at[0] + e[5] * at[1] + e[9] * at[2]),
        at[2] - (e[2] * at[0] + e[6] * at[1] + e[10] * at[2]),
      );
      if (parent >= 0) m.premultiply(this.matrices[parent]);
      else m.premultiply(this.local.makeTranslation(this.root.x, this.root.y, this.root.z));
      const o = row * width + i * 12;
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) this.data[o + r * 4 + c] = e[c * 4 + r];
    });
    return row;
  }

  show(mesh: THREE.InstancedMesh, row: number, matrix: THREE.Matrix4, color?: THREE.Color) {
    const part = mesh.geometry.attributes.aRow as THREE.InstancedBufferAttribute;
    part.array[mesh.count] = row;
    if (color) mesh.setColorAt(mesh.count, color);
    mesh.setMatrixAt(mesh.count++, matrix);
  }

  end() {
    if (this.rows) {
      this.texture.needsUpdate = true;
    }
    for (const { mesh, rows } of this.parts) {
      mesh.visible = mesh.count > 0;
      if (!mesh.count) continue;
      for (const a of [mesh.instanceMatrix, rows, mesh.instanceColor]) {
        if (!a) continue;
        a.clearUpdateRanges();
        a.addUpdateRange(0, mesh.count * a.itemSize);
        a.needsUpdate = true;
      }
    }
  }

  dispose() {
    this.texture.dispose();
    for (const { mesh, near, far } of this.parts) {
      mesh.customDepthMaterial?.dispose();
      near.dispose();
      far.dispose();
    }
  }
}

/** Turns towards an angle the short way round. */
export function turnTo(from: number, to: number, share: number): number {
  return from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * share;
}
