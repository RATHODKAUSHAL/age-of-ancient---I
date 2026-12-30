import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lowSun } from './grade';
import { daylight } from './lamps';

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
  /** Keeps only the part where this is below 0, to cut a sheet of cloth out of a body. */
  within?: (x: number, y: number, z: number) => number;
  /** Darkens hollows and creases, as far as this from the surface. */
  crease?: number;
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
export function simpler<T>(build: () => T, coarse = 2.1): T {
  coarseness = coarse;
  try {
    return build();
  } finally {
    coarseness = 1;
  }
}

const built = new Map<() => THREE.BufferGeometry, Map<number, THREE.BufferGeometry>>();
/** Shapes take long to make, so they are made once. Everybody gets one of their own that shares the points. */
export function once(build: () => THREE.BufferGeometry, coarse = 1): THREE.BufferGeometry {
  let sizes = built.get(build);
  if (!sizes) built.set(build, (sizes = new Map()));
  let shape = sizes.get(coarse);
  if (!shape) sizes.set(coarse, (shape = simpler(build, coarse)));
  const own = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(shape.attributes)) own.setAttribute(name, a);
  own.setIndex(shape.index);
  return own;
}

/** Fewer corners on round shapes in the simpler version. */
export const sides = (n: number) => Math.max(4, Math.round(n / coarseness));

/** Turns soft shapes into one smooth skin, with the bones that move each point of it. */
export function sculpt(blobs: readonly Blob[], { cell: finest, soft, relief, uv, patches, within, crease }: SculptOptions): THREE.BufferGeometry {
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

  if (within) for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    const j = at(x, y, z);
    field[j] = Math.max(field[j], within(from[0] + x * cell, from[1] + y * cell, from[2] + z * cell));
  }

  // One point in every small cube that the surface passes through, joined to its neighbours.
  const points: number[] = [];
  const index: number[] = [];
  const point = new Int32Array(field.length).fill(-1);
  // Farther from the surface than this, there is nothing to find.
  const close = cell * 2.3;
  const steps = [1, nx, nx * ny];
  for (let z = 0; z < nz - 1; z++) {
    for (let y = 0; y < ny - 1; y++) {
      for (let x = 0; x < nx - 1; x++) {
        const o = at(x, y, z);
        if (field[o] > close || field[o] < -close) continue;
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
        if (field[o] > close || field[o] < -close) continue;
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
  const d = new Float32Array(solids.length);
  for (let i = 0; i < total; i++) {
    p.fromBufferAttribute(position, i);
    n.fromBufferAttribute(geometry.attributes.normal, i);
    let nearest = Infinity;
    for (let k = 0; k < solids.length; k++) nearest = Math.min(nearest, (d[k] = distance(solids[k], p.x, p.y, p.z)));
    pull.clear();
    let sum = 0;
    let pale = 0;
    let limb = 0;
    solids.forEach((s, k) => {
      // Too far away to have any say here.
      if (d[k] - nearest > soft * 4 + cell * 3) return;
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
    let dark = 1;
    if (crease) {
      let open = crease;
      for (let k = 0; k < solids.length; k++) {
        // What is not near this point cannot be near the one beside it.
        if (d[k] < crease * 2) open = Math.min(open, distance(solids[k], p.x + n.x * crease, p.y + n.y * crease, p.z + n.z * crease));
      }
      dark = 0.5 + 0.5 * Math.max(0, open / crease);
    }
    // Shade in a crease is warm, never grey.
    for (let k = 0; k < 3; k++) colors[i * 3 + k] *= dark ** [0.85, 1.1, 1.25][k] / sum;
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

/** How a surface behaves beyond bending: skin shows one of several faces, and blinks; cloth hangs and swings. */
export type Nature = 'skin' | 'cloth' | 'fabric' | 'hair' | 'hide';
/** The wind, shared with the flags. */
export const air = { value: 0 };

const HEAD = /* glsl */ `
#ifdef LIVELY
varying vec4 vOwn;
uniform float uAir;
#endif
attribute vec3 aBones;
attribute float aRow;
uniform highp sampler2D uPose;
mat4 boneAt(float bone) {
  ivec2 at = ivec2(int(bone + 0.5) * 3, int(aRow + 0.5));
  return transpose(mat4(texelFetch(uPose, at, 0), texelFetch(uPose, at + ivec2(1, 0), 0), texelFetch(uPose, at + ivec2(2, 0), 0), vec4(0.0, 0.0, 0.0, 1.0)));
}
void main() {
  #ifdef LIVELY
  vOwn = texelFetch(uPose, ivec2(textureSize(uPose, 0).x - 1, int(aRow + 0.5)), 0);
  #endif
  mat4 bend = boneAt(aBones.x) * (1.0 - aBones.z) + boneAt(aBones.y) * aBones.z;`;

/** The lower a garment hangs, the more it swings and trails behind. Below the hips only, and down the back. */
const CLOTH = /* glsl */ `
  float hang = smoothstep(0.6, 0.08, position.y) + 0.6 * smoothstep(-0.05, -0.12, position.z) * smoothstep(0.95, 0.5, position.y);
  float gust = uAir * 2.2 + vOwn.z;
  vec3 hung = position + vec3(
    sin(gust + position.y * 7.0 + position.z * 9.0) * 0.011,
    0.0,
    sin(gust * 0.8 + position.x * 11.0 + position.y * 5.0) * 0.012 - vOwn.w * (0.034 + 0.012 * sin(vOwn.z * 3.0 + uAir * 5.0))) * hang;`;
/** Smooth noise in space, for patches on a hide. */
const HIDE_HEAD = /* glsl */ `
  #include <common>
  varying vec4 vOwn;
  varying vec3 vRest;
  varying float vCoat;
  float among(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float s = dot(i, vec3(12.9898, 78.233, 37.719));
    vec4 n = fract(sin(vec4(s, s + 12.9898, s + 78.233, s + 91.2228)) * 43758.5453);
    vec4 m = fract(sin(vec4(s, s + 12.9898, s + 78.233, s + 91.2228) + 37.719) * 43758.5453);
    vec4 z = mix(n, m, f.z);
    vec2 y = mix(z.xy, z.zw, f.y);
    return mix(y.x, y.y, f.x);
  }`;
/** They lie on the body as it was built, so they move with it. `vOwn`: how much of it is white, how dark the shoulders are, where the pattern starts. */
const HIDE = /* glsl */ `
  #include <map_fragment>
  {
    vec3 at = vRest * vec3(5.0, 4.0, 4.4) + vOwn.z * vec3(3.1, 1.7, 2.3);
    float blot = among(at) * 0.72 + among(at * 2.7) * 0.28;
    float edge = vOwn.x > 0.01 ? smoothstep(-0.02, 0.02, blot - (1.0 - vOwn.x)) : 0.0;
    vec3 tone = mix(diffuseColor.rgb, diffuse * vec3(0.62, 0.57, 0.49) * (0.7 + 0.3 * diffuseColor.g), edge * vCoat);
    // Darker over the hump, the neck and the knees; paler on the belly.
    float dark = max(smoothstep(0.6, 0.95, vRest.y) * smoothstep(0.42, 0.18, abs(vRest.z - 0.28)), smoothstep(0.42, 0.24, vRest.y) * 0.8);
    tone *= 1.0 - vOwn.y * dark * vCoat;
    tone *= 1.0 + 0.16 * vCoat * smoothstep(0.62, 0.52, vRest.y) * smoothstep(0.4, 0.5, vRest.y);
    // Dust and dried mud on the legs, and a grubby rump.
    float dirt = smoothstep(0.34, 0.06, vRest.y + (blot - 0.5) * 0.3) * 0.6 + smoothstep(0.55, 0.8, blot) * smoothstep(-0.3, -0.5, vRest.z) * 0.35;
    diffuseColor.rgb = mix(tone, diffuse * vec3(0.27, 0.18, 0.11), dirt * vCoat);
  }`;
const SKIN = /* glsl */ `
  #include <map_fragment>
  // Eyelids: the skin of the forehead over the painted eyes.
  if (vOwn.y > 0.5) {
    vec2 inFace = fract(vMapUv * 2.0);
    vec2 eye = vec2(abs(inFace.x - 0.5) - 0.092, inFace.y - 0.523) / vec2(0.044, 0.026);
    if (dot(eye, eye) < 1.0) diffuseColor.rgb = diffuse * vec3(0.86, 0.76, 0.7) * (eye.y < -0.55 ? 0.4 : 1.0);
  }`;

/** The evening sun draws a warm line around whoever stands against it. */
const RIM = /* glsl */ `
  {
    vec3 eye = normalize(vViewPosition);
    vec3 sun = normalize((viewMatrix * vec4(uSunWay, 0.0)).xyz);
    float edge = pow(1.0 - clamp(dot(normal, eye), 0.0, 1.0), 2.6);
    float faces = smoothstep(-0.25, 0.7, dot(normal, sun));
    totalEmissiveRadiance += (diffuseColor.rgb * 0.8 + 0.05) * uSunTone * edge * faces * (0.05 + 0.17 * uGold);
    #if defined(SHEEN)
      float shine = pow(max(dot(normal, normalize(sun + eye)), 0.0), SHEEN);
      totalEmissiveRadiance += uSunTone * shine * (diffuseColor.rgb * 0.16 + 0.012);
    #endif
  }`;
/** Noise in space with its slope in yzw, so that folds can bend the light without a picture of them. */
const FABRIC_HEAD = /* glsl */ `
  #include <common>
  varying vec3 vRest;
  float knot(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
  vec4 among(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    vec3 du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
    float a = knot(i);
    float b = knot(i + vec3(1.0, 0.0, 0.0));
    float c = knot(i + vec3(0.0, 1.0, 0.0));
    float d = knot(i + vec3(1.0, 1.0, 0.0));
    float e = knot(i + vec3(0.0, 0.0, 1.0));
    float g = knot(i + vec3(1.0, 0.0, 1.0));
    float h = knot(i + vec3(0.0, 1.0, 1.0));
    float j = knot(i + 1.0);
    float k1 = b - a, k2 = c - a, k3 = e - a, k4 = a - b - c + d, k5 = a - c - e + h, k6 = a - b - e + g, k7 = -a + b + c - d + e - g - h + j;
    return vec4(a + k1 * u.x + k2 * u.y + k3 * u.z + k4 * u.x * u.y + k5 * u.y * u.z + k6 * u.z * u.x + k7 * u.x * u.y * u.z,
      du * vec3(k1 + k4 * u.y + k6 * u.z + k7 * u.y * u.z, k2 + k5 * u.z + k4 * u.x + k7 * u.z * u.x, k3 + k6 * u.x + k5 * u.y + k7 * u.x * u.y));
  }
  vec3 foldSlope = vec3(0.0);
  float foldShow = 0.0;`;
/** Folds hang down, a little askew; the cloth is paler where it is worn and darker where it lies in a fold. */
const FABRIC = /* glsl */ `
  #include <color_fragment>
  {
    vec3 wide = fwidth(vRest);
    foldShow = 1.0 - smoothstep(0.012, 0.036, max(wide.x, max(wide.y, wide.z)));
    vec3 stretch = vec3(31.0, 5.5, 31.0);
    vec3 at = vRest * stretch + vec3(vRest.y * 9.0, 0.0, vRest.y * -6.0);
    vec4 big = among(at);
    vec4 fine = foldShow > 0.0 ? among(at * vec3(2.3, 2.9, 2.3) + 7.0) : vec4(0.5, 0.0, 0.0, 0.0);
    vec3 g = big.yzw + fine.yzw * 0.34 * vec3(2.3, 2.9, 2.3);
    foldSlope = vec3(g.x * 31.0, g.x * 9.0 + g.y * 5.5 - g.z * 6.0, g.z * 31.0) * 0.0066 * foldShow;
    float fold = big.x * 0.72 + fine.x * 0.28;
    float worn = clamp(0.5 + 0.28 * (sin(vRest.x * 23.0 + vRest.y * 9.0) + sin(vRest.z * 19.0 - vRest.y * 14.0 + 1.3)), 0.0, 1.0);
    diffuseColor.rgb *= mix(1.0, 0.58 + 0.78 * smoothstep(0.12, 0.8, fold), 0.35 + 0.5 * foldShow);
    // Sun and washing fade it, dust and sweat darken it.
    float grey = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(grey) * vec3(1.12, 1.02, 0.86), smoothstep(0.55, 0.85, worn) * 0.3);
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.78, 0.68, 0.56), smoothstep(0.5, 0.2, worn) * 0.6);
  }`;
const FABRIC_BEND = /* glsl */ `
  #include <normal_fragment_maps>
  if (foldShow > 0.0) {
    vec3 px = dFdx(-vViewPosition);
    vec3 py = dFdy(-vViewPosition);
    vec3 r1 = cross(py, normal);
    vec3 r2 = cross(normal, px);
    float area = dot(px, r1) * faceDirection;
    vec3 lean = sign(area) * (dot(foldSlope, dFdx(vRest)) * r1 + dot(foldSlope, dFdy(vRest)) * r2);
    normal = normalize(abs(area) * normal - lean);
  }`;

/** Joint angles of one body. Three numbers per bone: turn around x, then y, then z. */
export type Pose = Float32Array;

interface Crowd {
  mass: THREE.InstancedMesh;
  rows: THREE.InstancedBufferAttribute;
  /** How many of them are seen in this shape. */
  plain: number;
}

/** A skeleton shared by many bodies. Poses go to the graphics card as a small picture, one row per body. */
export class Rig {
  readonly angles: Pose;
  /** Moves the whole body, before the bones bend. */
  readonly root = new THREE.Vector3();
  /** Four numbers of its own for each body: which face, eyes shut, a moment in time, how fast it walks. */
  readonly own = [0, 0, 0, 0];
  rows = 0;
  /** With a `crowd`: whether the next body is close enough to be drawn in full. Draw the others first. */
  fine = true;
  private data: Float32Array;
  private texture: THREE.DataTexture;
  private uniform: { value: THREE.Texture };
  private matrices: THREE.Matrix4[];
  private local = new THREE.Matrix4();
  private turn = new THREE.Euler();
  private parts: { mesh: THREE.InstancedMesh; rows: THREE.InstancedBufferAttribute; near: THREE.BufferGeometry; far: THREE.BufferGeometry; crowd?: Crowd }[] = [];

  constructor(
    private bones: readonly Bone[],
    readonly capacity: number,
  ) {
    this.angles = new Float32Array(bones.length * 3);
    this.data = new Float32Array((bones.length * 12 + 4) * capacity);
    this.texture = new THREE.DataTexture(this.data, bones.length * 3 + 1, capacity, THREE.RGBAFormat, THREE.FloatType);
    this.uniform = { value: this.texture };
    this.matrices = bones.map(() => new THREE.Matrix4());
  }

  private patch(material: THREE.Material, nature?: Nature): THREE.Material {
    if (nature && nature !== 'fabric') material.defines = { ...material.defines, LIVELY: 1 };
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uPose = this.uniform;
      shader.uniforms.uAir = air;
      shader.uniforms.uDay = daylight;
      shader.uniforms.uGold = lowSun.gold;
      shader.uniforms.uSunWay = lowSun.way;
      shader.uniforms.uSunTone = lowSun.tone;
      shader.vertexShader = shader.vertexShader
        .replace('void main() {', HEAD)
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = mat3(bend) * normal;')
                .replace('#include <begin_vertex>', `${nature === 'cloth' || nature === 'hair' ? CLOTH : 'vec3 hung = position;'}
          vec3 transformed = (bend * vec4(hung, 1.0)).xyz;`);
      if (nature === 'hide' && shader.fragmentShader.includes('#include <map_fragment>')) {
        shader.vertexShader = shader.vertexShader
          .replace('void main() {', 'varying vec3 vRest;\nvarying float vCoat;\nvoid main() {')
          // Only the white parts of the model take the colour of the coat; horns and hooves keep their own.
          .replace('#include <color_vertex>', `
            vRest = position;
            vCoat = smoothstep(0.6, 0.97, min(color.r, min(color.g, color.b)));
            vColor.rgb = color;
            #ifdef USE_INSTANCING_COLOR
              vColor.rgb *= mix(vec3(1.0), instanceColor.rgb, vCoat);
            #endif`);
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', HIDE_HEAD)
          .replace('#include <map_fragment>', '')
          // After the colour of the coat, so that patches can hide it.
          .replace('#include <color_fragment>', `#include <color_fragment>\n${HIDE.replace('#include <map_fragment>', '#ifdef USE_MAP\n  diffuseColor.rgb *= texture2D(map, vMapUv).rgb;\n#endif')}`);
      }
      if (nature === 'skin' && shader.fragmentShader.includes('#include <map_fragment>')) {
        shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
          vMapUv = (clamp(vMapUv, 0.01, 0.99) + vec2(mod(vOwn.x, 2.0), floor(vOwn.x * 0.5))) * 0.5;`);
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying vec4 vOwn;\nuniform float uDay;')
          .replace('#include <map_fragment>', SKIN)
          .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
            // Light goes a little way into skin and comes out red.
            totalEmissiveRadiance += diffuseColor.rgb * vec3(0.16, 0.055, 0.035) * uDay;`);
      }
      if ((nature === 'cloth' || nature === 'fabric') && shader.fragmentShader.includes('#include <color_fragment>')) {
        shader.vertexShader = shader.vertexShader
          .replace('void main() {', 'varying vec3 vRest;\nvoid main() {')
          .replace('#include <uv_vertex>', '#include <uv_vertex>\nvRest = position;');
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', FABRIC_HEAD)
          .replace('#include <color_fragment>', FABRIC)
          .replace('#include <normal_fragment_maps>', FABRIC_BEND);
      }
      if (nature && nature !== 'hide' && shader.fragmentShader.includes('#include <emissivemap_fragment>')) {
        const sheen = { skin: '#define SHEEN 18.0', hair: '#define SHEEN 26.0', cloth: '', fabric: '' }[nature];
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', `${sheen}\nuniform float uGold;\nuniform vec3 uSunWay;\nuniform vec3 uSunTone;\n#include <common>`)
          .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${RIM}`);
      }
    };
    material.customProgramCacheKey = () => `creature ${nature ?? ''}`;
    return material;
  }

  /** A skin, garment or tool that follows the bones. */
  part(geometry: THREE.BufferGeometry, material: THREE.Material, shadow = true, far = geometry, nature?: Nature): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geometry, this.patch(material, nature), this.capacity);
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

  /**
   * Like `part`, but each body is drawn in full or in little detail, whichever it needs, and shadows always from the simple shape.
   * Put both meshes in the scene. `shapes` are the finest, one for a view from above, and the simplest.
   */
  crowd(shapes: readonly [THREE.BufferGeometry, THREE.BufferGeometry, THREE.BufferGeometry], material: THREE.Material, shadow: boolean, nature?: Nature): THREE.InstancedMesh {
    const [finest, middle, plain] = shapes;
    const mesh = this.part(finest, material, false, middle, nature);
    const mass = new THREE.InstancedMesh(plain, material, this.capacity);
    const rows = new THREE.InstancedBufferAttribute(new Float32Array(this.capacity), 1).setUsage(THREE.DynamicDrawUsage);
    plain.setAttribute('aRow', rows);
    mass.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mass.frustumCulled = false;
    mass.castShadow = shadow;
    mass.receiveShadow = true;
    if (shadow) mass.customDepthMaterial = this.patch(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: material.side }));
    const crowd: Crowd = { mass, rows, plain: 0 };
    // Everybody has a shadow, but those who are drawn in full must not be drawn twice.
    let all = 0;
    mass.onBeforeRender = () => {
      all = mass.count;
      mass.count = crowd.plain;
    };
    mass.onAfterRender = () => {
      mass.count = all;
    };
    this.parts[this.parts.length - 1].crowd = crowd;
    this.crowds.set(mesh, crowd);
    return mesh;
  }
  private crowds = new Map<THREE.InstancedMesh, Crowd>();
  /** The mesh of the simple shapes that belongs to a part. */
  massOf(mesh: THREE.InstancedMesh): THREE.InstancedMesh {
    return this.crowds.get(mesh)!.mass;
  }

  /** `distant`: the camera is so far away that the simpler shapes will do. */
  begin(distant = false) {
    this.rows = 0;
    for (const { mesh, near, far, crowd } of this.parts) {
      mesh.geometry = distant ? far : near;
      mesh.count = 0;
      if (crowd) crowd.mass.count = crowd.plain = 0;
    }
  }

  get full(): boolean {
    return this.rows >= this.capacity;
  }

  /** Where a bone is with the present angles, and all those it hangs from. */
  frame(i: number): THREE.Matrix4 {
    const { parent } = this.bones[i];
    if (parent >= 0) this.frame(parent);
    return this.bend(i);
  }

  private bend(i: number): THREE.Matrix4 {
    const { parent, at } = this.bones[i];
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
    return m;
  }

  /** Stores the pose in `angles` and returns its row, to be used with `show`. */
  pose(): number {
    const row = this.rows++;
    const width = this.bones.length * 12 + 4;
    this.data.set(this.own, (row + 1) * width - 4);
    for (let i = 0; i < this.bones.length; i++) {
      const e = this.bend(i).elements;
      const o = row * width + i * 12;
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) this.data[o + r * 4 + c] = e[c * 4 + r];
    }
    return row;
  }

  show(mesh: THREE.InstancedMesh, row: number, matrix: THREE.Matrix4, color?: THREE.Color) {
    const crowd = this.crowds.get(mesh);
    if (crowd) {
      const { mass, rows } = crowd;
      if (!this.fine || mass.castShadow) {
        rows.array[mass.count] = row;
        if (color) mass.setColorAt(mass.count, color);
        mass.setMatrixAt(mass.count++, matrix);
      }
      if (!this.fine) {
        crowd.plain = mass.count;
        return;
      }
    }
    const part = mesh.geometry.attributes.aRow as THREE.InstancedBufferAttribute;
    part.array[mesh.count] = row;
    if (color) mesh.setColorAt(mesh.count, color);
    mesh.setMatrixAt(mesh.count++, matrix);
  }

  end() {
    if (this.rows) {
      this.texture.needsUpdate = true;
    }
    const meshes = this.parts.flatMap(({ mesh, rows, crowd }) => (crowd ? [{ mesh, rows }, { mesh: crowd.mass, rows: crowd.rows }] : [{ mesh, rows }]));
    for (const { mesh, rows } of meshes) {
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
    for (const { mesh, near, far, crowd } of this.parts) {
      crowd?.mass.geometry.dispose();
      crowd?.mass.customDepthMaterial?.dispose();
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
