import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createRng } from '../sim/rng';
import { bark, paint } from './textures';

type V3 = readonly [number, number, number];
const UP = new THREE.Vector3(0, 1, 0);

/** Twigs full of tiny leaves on a clear ground. Thousands of these make the crowns of trees and bushes. */
const spray = (seed: number) => paint(256, 256, (c) => {
  const rng = createRng(seed);
  c.clearRect(0, 0, 256, 256);
  c.lineCap = 'round';
  for (let twig = 0; twig < 26; twig++) {
    const angle = (twig / 26) * Math.PI * 2 + rng() * 0.4;
    const length = 62 + rng() * 56;
    const bend = (rng() - 0.5) * 0.9;
    for (let i = 0; i < 24; i++) {
      const t = (i + 0.5) / 24;
      const a = angle + bend * t;
      const x = 128 + Math.cos(a) * length * t;
      const y = 128 + Math.sin(a) * length * t;
      for (const side of [-1, 1]) {
        const lean = a + side * (0.9 + rng() * 0.4);
        const size = 5 + rng() * 5;
        c.fillStyle = `hsl(${72 + rng() * 26} ${22 + rng() * 20}% ${54 + rng() * 34}%)`;
        c.beginPath();
        c.ellipse(x + Math.cos(lean) * size, y + Math.sin(lean) * size, size, 2.1 + rng() * 1.3, lean, 0, Math.PI * 2);
        c.fill();
      }
    }
  }
});

/** Leaves are flat cards. They are lit by the side of the crown they are on, not by the way each card happens to face. */
function foliage(map: THREE.Texture): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({ map, vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;');
  };
  material.customProgramCacheKey = () => 'foliage';
  return material;
}

/** Collects leaf cards. */
class Leaves {
  private position: number[] = [];
  private normal: number[] = [];
  private uv: number[] = [];
  private color: number[] = [];
  private a = new THREE.Color();
  private b = new THREE.Color();

  constructor(
    private rng: () => number,
    private dark: string,
    private light: string,
  ) {}

  /** A card at a place, `flat` 1 lying and 0 standing. `middle` is the heart of the crown. */
  card(at: V3, size: number, flat: number, middle: V3, shade: number) {
    const { rng } = this;
    const turn = rng() * Math.PI * 2;
    const tilt = (1 - flat) * (0.9 + rng() * 0.6) + (rng() - 0.5) * 0.7;
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(Math.cos(turn), 0, Math.sin(turn)), tilt);
    const spin = new THREE.Quaternion().setFromAxisAngle(UP, rng() * Math.PI * 2);
    const p = new THREE.Vector3();
    const n = new THREE.Vector3();
    this.a.set(this.dark).lerp(this.b.set(this.light), Math.min(1, Math.max(0, shade + (rng() - 0.5) * 0.35)));
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
    for (const [u, v] of corners) {
      p.set(u * size, 0, v * size).applyQuaternion(spin).applyQuaternion(q);
      p.x += at[0];
      p.y += at[1];
      p.z += at[2];
      n.set(p.x - middle[0], (p.y - middle[1]) * 1.6 + 0.35, p.z - middle[2]).normalize();
      this.position.push(p.x, p.y, p.z);
      this.normal.push(n.x, n.y, n.z);
      this.uv.push((u + 1) / 2, (v + 1) / 2);
      this.color.push(this.a.r, this.a.g, this.a.b);
    }
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 3));
    return g;
  }
}

/** A tapering, crooked limb through a few points. */
function limb(points: V3[], from: number, to: number, sides: number, steps: number): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const g = new THREE.TubeGeometry(curve, steps, 1, sides);
  const { position, uv } = g.attributes;
  const p = new THREE.Vector3();
  const middle = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    const t = Math.floor(i / (sides + 1)) / steps;
    curve.getPointAt(t, middle);
    p.fromBufferAttribute(position, i).sub(middle).multiplyScalar(from + (to - from) * t).add(middle);
    position.setXYZ(i, p.x, p.y, p.z);
    uv.setXY(i, uv.getY(i) * 2, t * curve.getLength() * 1.6);
  }
  return g.toNonIndexed();
}

interface TreePlan {
  seed: number;
  /** Where the trunk splits, how high the crown is and how wide. */
  fork: number;
  height: number;
  spread: number;
  limbs: number;
  /** 1: an umbrella of flat layers, 0: a round crown. */
  flat: number;
  trunk: number;
  dark: string;
  light: string;
}

const TREES: TreePlan[] = [
  // Two acacias, as they stand all over the plains of Sindh and Gujarat, and a rounder tree like a neem.
  { seed: 11, fork: 0.62, height: 1.72, spread: 0.98, limbs: 6, flat: 1, trunk: 0.1, dark: '#49552c', light: '#a3a568' },
  { seed: 29, fork: 0.4, height: 1.45, spread: 1.08, limbs: 7, flat: 1, trunk: 0.09, dark: '#4b5a30', light: '#9aa665' },
  { seed: 47, fork: 0.7, height: 1.95, spread: 0.74, limbs: 6, flat: 0.25, trunk: 0.11, dark: '#3f5528', light: '#8fa552' },
];

function tree(plan: TreePlan): { wood: THREE.BufferGeometry; crown: THREE.BufferGeometry; shade: THREE.BufferGeometry } {
  const rng = createRng(plan.seed);
  const { fork, height, spread, limbs, flat } = plan;
  const wood: THREE.BufferGeometry[] = [];
  const leaves = new Leaves(rng, plan.dark, plan.light);
  const top: V3 = [(rng() - 0.5) * 0.16, fork, (rng() - 0.5) * 0.16];
  wood.push(limb([[0, -0.08, 0], [0.05, fork * 0.35, -0.03], [-0.03, fork * 0.7, 0.03], top], plan.trunk * 1.25, plan.trunk * 0.78, 7, 5));
  const heart: V3 = [0, fork + (height - fork) * (flat ? 0.25 : 0.5), 0];
  // A few plain shapes throw the shadow of the whole crown.
  const shade: THREE.BufferGeometry[] = [new THREE.CylinderGeometry(plan.trunk * 0.8, plan.trunk * 1.2, fork + 0.3, 5, 1, true).translate(0, fork / 2 + 0.1, 0).toNonIndexed()];
  const pad = (at: V3, r: number) => {
    const disc = new THREE.CircleGeometry(r * 1.12, 9).rotateX(-Math.PI / 2);
    const { position } = disc.attributes;
    for (let i = 1; i < position.count - 1; i++) {
      const k = 0.74 + rng() * 0.44;
      position.setXYZ(i, position.getX(i) * k, 0, position.getZ(i) * k);
    }
    shade.push(disc.translate(...at).toNonIndexed());
    const high = (at[1] - fork) / (height - fork);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + rng();
      const d = i ? r * (0.35 + rng() * 0.5) : 0;
      leaves.card([at[0] + Math.cos(a) * d, at[1] + (rng() - 0.35) * 0.13 - d * 0.12, at[2] + Math.sin(a) * d], r * (0.62 + rng() * 0.25), i % 5 === 4 ? 0.2 : 0.4 + flat * 0.55, heart, 0.02 + high * 0.85);
    }
  };
  for (let i = 0; i < limbs; i++) {
    const a = (i / limbs) * Math.PI * 2 + (rng() - 0.5) * 0.6;
    const out = i === 0 ? 0.12 : spread * (0.45 + rng() * 0.25);
    const high = fork + (height - fork) * (0.55 + rng() * 0.3);
    const end: V3 = [top[0] + Math.cos(a) * out, high, top[2] + Math.sin(a) * out];
    const kink = 0.35 + rng() * 0.2;
    const elbow: V3 = [top[0] + Math.cos(a + 0.35) * out * kink * 1.25, fork + (high - fork) * (kink - 0.05), top[2] + Math.sin(a + 0.35) * out * kink * 1.25];
    wood.push(limb([top, elbow, end], plan.trunk * 0.52, plan.trunk * 0.2, 5, 4));
    for (let k = 0; k < 2; k++) {
      const b = a + (k ? 0.55 : -0.55) + (rng() - 0.5) * 0.5;
      const far = out + spread * (0.22 + rng() * 0.28);
      const y = flat > 0.5 ? high + (height - high) * (0.5 + rng() * 0.6) - far * 0.12 : fork + (height - fork) * (0.25 + rng() * 0.75);
      const tip: V3 = [top[0] + Math.cos(b) * far, y, top[2] + Math.sin(b) * far];
      wood.push(limb([end, [(end[0] + tip[0]) / 2, (end[1] + tip[1]) / 2 + 0.05, (end[2] + tip[2]) / 2], tip], plan.trunk * 0.2, plan.trunk * 0.08, 3, 2));
      pad(tip, spread * (0.3 + rng() * 0.08));
    }
    pad([end[0], end[1] + 0.1, end[2]], spread * 0.34);
  }
  pad([top[0], height, top[2]], spread * 0.36);
  return { wood: mergeGeometries(wood), crown: leaves.build(), shade: mergeGeometries(shade) };
}

export interface PlantShape {
  geometry: THREE.BufferGeometry;
  material: THREE.MeshLambertMaterial;
  leafy?: boolean;
  /** `none` throws no shadow. `only` is never seen itself. */
  shadow?: 'none' | 'only';
}

/** Every kind of tree that grows here. */
export function treeShapes(): PlantShape[][] {
  const skin = new THREE.MeshLambertMaterial({ map: bark(), color: '#b9a08a' });
  const crown = foliage(spray(5));
  const dark = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  return TREES.map((plan) => {
    const { wood, crown: leaves, shade } = tree(plan);
    return [{ geometry: wood, material: skin, shadow: 'none' }, { geometry: leaves, material: crown, leafy: true, shadow: 'none' }, { geometry: shade, material: dark, leafy: true, shadow: 'only' }];
  });
}

/** Jujube: crooked stems, small leaves and red fruit. */
export function bushShapes(): PlantShape[][] {
  const skin = new THREE.MeshLambertMaterial({ map: bark(), color: '#a08468' });
  const leaf = foliage(spray(9));
  const fruit = new THREE.MeshLambertMaterial({ color: '#c8402c' });
  return [3, 17].map((seed) => {
    const rng = createRng(seed);
    const leaves = new Leaves(rng, '#4a5f2b', '#a6b45c');
    const stems: THREE.BufferGeometry[] = [];
    const berries: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + rng() * 0.5;
      const r = 0.16 + rng() * 0.2;
      const y = 0.3 + rng() * 0.24;
      const tip: V3 = [Math.cos(a) * r, y, Math.sin(a) * r];
      stems.push(limb([[0, -0.03, 0], [tip[0] * 0.4, y * 0.6, tip[2] * 0.4], tip], 0.022, 0.008, 4, 3));
      for (let k = 0; k < 4; k++) leaves.card([tip[0] + (rng() - 0.5) * 0.2, y - k * 0.06 + (rng() - 0.5) * 0.08, tip[2] + (rng() - 0.5) * 0.2], 0.17 + rng() * 0.07, 0.5, [0, 0.1, 0], 0.15 + y);
      for (let k = 0; k < 3; k++) {
        const b = a + (rng() - 0.5) * 1.1;
        berries.push(new THREE.IcosahedronGeometry(0.036 + rng() * 0.012, 0).translate(Math.cos(b) * (r + 0.13), y - 0.1 + rng() * 0.17, Math.sin(b) * (r + 0.13)));
      }
    }
    return [{ geometry: mergeGeometries(stems), material: skin }, { geometry: leaves.build(), material: leaf }, { geometry: mergeGeometries(berries), material: fruit }];
  });
}

/** A tuft of arching blades, darker at the foot. Lit from above, so that a meadow looks soft. */
function tuft(seed: number, count: number, height: number, width: number, spread: number, foot: string, tip: string): THREE.BufferGeometry {
  const rng = createRng(seed);
  const position: number[] = [];
  const color: number[] = [];
  const low = new THREE.Color(foot);
  const high = new THREE.Color(tip);
  const mixed = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + rng() * 0.9;
    const h = height * (0.65 + rng() * 0.5);
    const out = spread * (0.5 + rng() * 0.7);
    const [dx, dz] = [Math.cos(a), Math.sin(a)];
    const at = (r: number, y: number, side: number): V3 => [dx * r - dz * side * width, y, dz * r + dx * side * width];
    const base = [at(0.02, 0, -1), at(0.02, 0, 1)];
    const knee = [at(out * 0.45, h * 0.7, -0.8), at(out * 0.45, h * 0.7, 0.8)];
    const end = at(out, h * (0.8 + rng() * 0.2), 0);
    const bright = 0.75 + rng() * 0.45;
    const put = (p: V3, t: number) => {
      position.push(...p);
      mixed.copy(low).lerp(high, t).multiplyScalar(bright);
      color.push(mixed.r, mixed.g, mixed.b);
    };
    for (const [p, t] of [[base[0], 0], [base[1], 0], [knee[1], 0.65], [base[0], 0], [knee[1], 0.65], [knee[0], 0.65], [knee[0], 0.65], [knee[1], 0.65], [end, 1]] as const) put(p, t);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(position.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return g;
}

/** Grass and shrubs that only decorate the land. */
export function meadowShapes() {
  const grass = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  // Light should fall on both sides of a blade alike.
  grass.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;');
  };
  grass.customProgramCacheKey = () => 'grass';
  const leaf = foliage(spray(21));
  const rng = createRng(77);
  const shrub = (dark: string, light: string, bloom?: string) => {
    const leaves = new Leaves(rng, dark, light);
    // A low dome: wide at the foot, and closed on top.
    for (const [count, r, y, size] of [[8, 0.24, 0.09, 0.16], [6, 0.17, 0.2, 0.15], [3, 0.06, 0.29, 0.14]]) {
      for (let i = 0; i < count; i++) {
        const a = ((i + rng() * 0.6) / count) * Math.PI * 2;
        leaves.card([Math.cos(a) * r, y + (rng() - 0.5) * 0.05, Math.sin(a) * r], size * (0.85 + rng() * 0.3), 0.35, [0, 0, 0], 0.1 + y * 2.4);
      }
    }
    const parts = [leaves.build()];
    if (bloom) {
      const flowers = new Leaves(rng, bloom, '#c9a8dc');
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 + 0.3;
        const r = i % 3 ? 0.24 : 0.09;
        flowers.card([Math.cos(a) * r, 0.4 - r * 0.7 + rng() * 0.06, Math.sin(a) * r], 0.075 + rng() * 0.035, 0.5, [0, 0, 0], 0.2 + rng() * 0.6);
      }
      parts.push(flowers.build());
    }
    return mergeGeometries(parts);
  };
  return {
    grass, leaf,
    reeds: tuft(31, 11, 0.42, 0.017, 0.26, '#4a5a2c', '#a3ad62'),
    short: tuft(37, 9, 0.22, 0.014, 0.17, '#66703a', '#b9b56e'),
    straw: tuft(41, 10, 0.3, 0.01, 0.24, '#a98a50', '#e6cf96'),
    twigs: tuft(43, 9, 0.3, 0.007, 0.26, '#4b382a', '#7d644e'),
    shrub: shrub('#55683a', '#93a062'),
    purple: shrub('#565f48', '#8b9170', '#7a5298'),
  };
}
