import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createRng } from '../sim/rng';
import { air } from './creature';
import { lowSun } from './grade';
import { bark, paint, tint } from './textures';

type V3 = readonly [number, number, number];
const UP = new THREE.Vector3(0, 1, 0);

interface Foliage {
  /** Half the length of a leaf, at least and at most, and how slim it is. */
  leaf: readonly [number, number];
  slim: number;
  /** Leaves on each side of a twig. */
  pairs: number;
  hue: number;
  /** How many leaves are brown and dry. */
  dry: number;
  pointed?: boolean;
}
const FEATHERY: Foliage = { leaf: [4.5, 9], slim: 0.27, pairs: 24, hue: 74, dry: 0.09 };
const LONG: Foliage = { leaf: [8, 15], slim: 0.24, pairs: 13, hue: 80, dry: 0.06, pointed: true };
const ROUND: Foliage = { leaf: [6, 10], slim: 0.56, pairs: 14, hue: 72, dry: 0.12 };
const MIXED: Foliage = { leaf: [5, 13], slim: 0.34, pairs: 15, hue: 68, dry: 0.2, pointed: true };

/** One leaf, lying in the direction `lean`, with its middle rib. */
function drawLeaf(c: CanvasRenderingContext2D, x: number, y: number, lean: number, size: number, slim: number, pointed: boolean) {
  c.save();
  c.translate(x, y);
  c.rotate(lean);
  c.beginPath();
  if (pointed) {
    c.moveTo(0, 0);
    c.quadraticCurveTo(size * 0.7, -size * slim * 2, size * 2, size * 0.12);
    c.quadraticCurveTo(size * 0.8, size * slim * 2, 0, 0);
  } else c.ellipse(size, 0, size, size * slim, 0, 0, Math.PI * 2);
  c.fill();
  if (size > 6) {
    c.strokeStyle = 'rgb(40 42 18 / 0.35)';
    c.lineWidth = 0.9;
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(size * 1.8, pointed ? size * 0.1 : 0);
    c.stroke();
  }
  c.restore();
}

/** Twigs full of leaves on a clear ground. Thousands of these make the crowns of trees and bushes. */
const spray = (seed: number, { leaf, slim, pairs, hue, dry, pointed = false }: Foliage) => paint(256, 256, (c) => {
  const rng = createRng(seed);
  c.clearRect(0, 0, 256, 256);
  c.lineCap = 'round';
  for (let twig = 0; twig < 26; twig++) {
    const angle = (twig / 26) * Math.PI * 2 + rng() * 0.4;
    const length = 58 + rng() * 50;
    const bend = (rng() - 0.5) * 0.9;
    // A twig is either alive or, now and then, half dead.
    const dead = rng() < dry ? 0.7 : dry * 0.6;
    for (let i = 0; i < pairs; i++) {
      const t = (i + 0.5) / pairs;
      const a = angle + bend * t;
      const x = 128 + Math.cos(a) * length * t;
      const y = 128 + Math.sin(a) * length * t;
      for (const side of [-1, 1]) {
        const lean = a + side * (0.75 + rng() * 0.55);
        c.fillStyle = rng() < dead
          ? `hsl(${30 + rng() * 14} ${24 + rng() * 18}% ${46 + rng() * 26}%)`
          : `hsl(${hue - 10 + rng() * 26} ${16 + rng() * 20}% ${26 + rng() ** 0.7 * 66}%)`;
        drawLeaf(c, x, y, lean, leaf[0] + rng() * (leaf[1] - leaf[0]), slim * (0.85 + rng() * 0.3), pointed);
      }
    }
  }
});

/** The leaf of a date palm: a stout rib with two rows of blades that lean towards the tip. It grows from the lower edge up. */
const frond = () => paint(128, 512, (c) => {
  const rng = createRng(97);
  c.clearRect(0, 0, 128, 512);
  c.lineCap = 'round';
  for (let i = 0; i < 44; i++) {
    const t = i / 44;
    const y = 496 - t * 478;
    // Short thorns at the foot, the longest blades below the middle, a slim tip.
    const long = 60 * Math.min(1, 0.2 + t * 3.4) * (1 - Math.max(0, t - 0.55) ** 1.4 * 1.7);
    for (const side of [-1, 1]) {
      const rise = 22 + t * 30 + rng() * 12;
      const reach = side * long * (0.86 + rng() * 0.16);
      const wide = 2.3 + rng() * 1.1;
      c.fillStyle = rng() < 0.07 ? `hsl(40 34% ${50 + rng() * 14}%)` : `hsl(${70 + rng() * 20} ${18 + rng() * 14}% ${30 + rng() * 60}%)`;
      c.beginPath();
      c.moveTo(64, y + wide);
      c.quadraticCurveTo(64 + reach * 0.55, y - rise * 0.25 + wide, 64 + reach, y - rise);
      c.quadraticCurveTo(64 + reach * 0.45, y - rise * 0.45 - wide, 64, y - wide);
      c.fill();
    }
  }
  const rib = c.createLinearGradient(0, 512, 0, 0);
  rib.addColorStop(0, '#d8c493');
  rib.addColorStop(1, '#c3c98c');
  c.strokeStyle = rib;
  c.lineWidth = 5;
  c.beginPath();
  c.moveTo(64, 512);
  c.lineTo(64, 24);
  c.stroke();
});

/** Dry leaves and bits of twig that have blown together on the ground. */
const fallen = () => paint(128, 128, (c) => {
  const rng = createRng(83);
  c.clearRect(0, 0, 128, 128);
  for (let i = 0; i < 46; i++) {
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(rng()) * 50;
    c.fillStyle = `hsl(${24 + rng() * 26} ${22 + rng() * 22}% ${28 + rng() * 34}%)`;
    drawLeaf(c, 64 + Math.cos(a) * r, 64 + Math.sin(a) * r, rng() * 7, 4 + rng() * 4, 0.3 + rng() * 0.25, rng() > 0.4);
  }
});

/** From the ground, leaves closer to the camera than this are left out, so that a crown never hides the king. */
export const lens = { value: 0 };

/** Leaves are flat cards. They are lit by the side of the crown they are on, not by the way each card happens to face. */
function foliage(map: THREE.Texture): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({ map, vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide });
  // Soft edges where the screen is drawn with several samples a point.
  material.alphaToCoverage = true;
  material.onBeforeCompile = (shader) => {
    // Crowns stir in the wind, each tree in its own time, and more at the top than at the foot.
    shader.uniforms.uAir = air;
    shader.uniforms.uLens = lens;
    shader.uniforms.uGold = lowSun.gold;
    shader.uniforms.uSunWay = lowSun.way;
    shader.uniforms.uSunTone = lowSun.tone;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uAir;\nvarying vec3 vOwn;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vOwn = vec3(1.0);
        #ifdef USE_INSTANCING
          // No two trees are quite the same green.
          float own = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);
          vOwn = mix(vec3(0.84, 0.95, 0.86), vec3(1.24, 1.07, 0.84), own) * (0.9 + 0.2 * fract(own * 37.3));
          float gust = uAir * 1.3 + instanceMatrix[3].x * 0.35 + instanceMatrix[3].z * 0.2;
          transformed.xz += vec2(sin(gust + position.y * 1.5), cos(gust * 0.8 + position.x * 2.0)) * 0.016 * position.y
            + sin(uAir * 3.1 + position.zx * 9.0 + instanceMatrix[3].x) * 0.006;
        #endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uLens;
        uniform float uGold;
        uniform vec3 uSunWay;
        uniform vec3 uSunTone;
        varying vec3 vOwn;`)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vOwn;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          // Thin leaves glow when the sun stands behind them. Those deep in the crown get none of it.
          vec3 sun = normalize((viewMatrix * vec4(uSunWay, 0.0)).xyz);
          float behind = smoothstep(-0.75, 0.95, -dot(normalize(vViewPosition), sun));
          float outside = smoothstep(0.02, 0.34, vColor.g);
          float faces = smoothstep(-0.35, 0.8, dot(normal, sun));
          totalEmissiveRadiance += diffuseColor.rgb * vec3(1.1, 0.95, 0.4) * uSunTone * outside * (behind * (0.05 + 0.15 * uGold) + faces * 0.2 * uGold);
        }`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        // Thinner and thinner towards the camera, instead of a hard edge.
        if (uLens > 0.0 && length(vViewPosition) < uLens * (0.8 + 0.35 * fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453))) discard;`)
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;');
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
  private c = new THREE.Vector3();

  constructor(
    private rng: () => number,
    private dark: string,
    private light: string,
  ) {}

  /** A card at a place, `flat` 1 lying and 0 standing. `middle` is the heart of the crown. */
  card(at: V3, size: number, flat: number, middle: V3, shade: number, clump?: V3) {
    const { rng } = this;
    const turn = rng() * Math.PI * 2;
    const tilt = (1 - flat) * (0.9 + rng() * 0.6) + (rng() - 0.5) * 0.7;
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(Math.cos(turn), 0, Math.sin(turn)), tilt);
    const spin = new THREE.Quaternion().setFromAxisAngle(UP, rng() * Math.PI * 2);
    const p = new THREE.Vector3();
    const n = new THREE.Vector3();
    const own = (rng() - 0.5) * 0.22;
    const tone = (at: number) => this.a.set(this.dark).lerp(this.b.set(this.light), Math.min(1, Math.max(0, at + own)));
    tone(shade);
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
    for (const [u, v] of corners) {
      p.set(u * size, 0, v * size).applyQuaternion(spin).applyQuaternion(q);
      p.x += at[0];
      p.y += at[1];
      p.z += at[2];
      n.set(p.x - middle[0], (p.y - middle[1]) * 1.6 + 0.35, p.z - middle[2]).normalize();
      if (clump) {
        // Every tuft is a small round body of its own: light on top, dark where the next one covers it.
        this.c.set(p.x - clump[0], p.y - clump[1], p.z - clump[2]);
        tone(shade + this.c.y * 2.6);
        n.multiplyScalar(0.62).add(this.c.normalize()).normalize();
      }
      this.position.push(p.x, p.y, p.z);
      this.normal.push(n.x, n.y, n.z);
      this.uv.push((u + 1) / 2, (v + 1) / 2);
      this.color.push(this.a.r, this.a.g, this.a.b);
    }
  }

  /** A palm leaf that rises from `at`, arches over and hangs. `rise` is how steeply it starts, `fall` how much it bends down. */
  frond(at: V3, turn: number, long: number, wide: number, rise: number, fall: number, shade: number) {
    const STEPS = 5;
    const [dx, dz] = [Math.cos(turn), Math.sin(turn)];
    const own = (this.rng() - 0.5) * 0.2;
    const bend = (this.rng() - 0.5) * 0.5;
    const line: { x: number; y: number; z: number; w: number }[] = [];
    let [out, up, angle] = [0, 0, rise];
    for (let i = 0; i <= STEPS; i++) {
      const t = i / STEPS;
      const side = bend * t * t * long * 0.4;
      line.push({ x: at[0] + dx * out - dz * side, y: at[1] + up, z: at[2] + dz * out + dx * side, w: wide * (0.55 + 0.45 * Math.sin(Math.min(1, t * 1.3 + 0.15) * Math.PI)) });
      out += (Math.cos(angle) * long) / STEPS;
      up += (Math.sin(angle) * long) / STEPS;
      angle -= fall / STEPS;
    }
    const put = (i: number, side: number) => {
      const p = line[i];
      const t = i / STEPS;
      // The two rows of blades hang down from the rib like a roof.
      this.position.push(p.x - dz * side * p.w, p.y - Math.abs(side) * p.w * 0.55, p.z + dx * side * p.w);
      const n = this.c.set(dx * (0.2 + t * 0.5) - dz * side * 0.7, 0.9 - t * 0.25, dz * (0.2 + t * 0.5) + dx * side * 0.7).normalize();
      this.normal.push(n.x, n.y, n.z);
      this.uv.push(0.5 + side * 0.5, t);
      this.a.set(this.dark).lerp(this.b.set(this.light), Math.min(1, Math.max(0, shade + t * 0.55 + own)));
      this.color.push(this.a.r, this.a.g, this.a.b);
    };
    for (let i = 0; i < STEPS; i++) for (const s of [-1, 1]) for (const [k, side] of [[0, 0], [0, s], [1, s], [0, 0], [1, s], [1, 0]]) put(i + k, side);
  }
  /** Everything after this is painted in these colours. */
  dye(dark: string, light: string) {
    this.dark = dark;
    this.light = light;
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
  { seed: 11, fork: 0.62, height: 1.72, spread: 0.98, limbs: 6, flat: 1, trunk: 0.1, dark: '#1b2110', light: '#bdb670' },
  { seed: 29, fork: 0.4, height: 1.45, spread: 1.08, limbs: 7, flat: 1, trunk: 0.09, dark: '#1c2411', light: '#b1b268' },
  { seed: 47, fork: 0.7, height: 1.95, spread: 0.74, limbs: 6, flat: 0.25, trunk: 0.11, dark: '#17220e', light: '#a0aa5a' },
];

function tree(plan: TreePlan): { wood: THREE.BufferGeometry; crown: THREE.BufferGeometry; shade: THREE.BufferGeometry } {
  const rng = createRng(plan.seed);
  const { fork, height, spread, limbs, flat } = plan;
  const wood: THREE.BufferGeometry[] = [];
  const leaves = new Leaves(rng, plan.dark, plan.light);
  const top: V3 = [(rng() - 0.5) * 0.16, fork, (rng() - 0.5) * 0.16];
  wood.push(limb([[0, -0.08, 0], [0.05, fork * 0.35, -0.03], [-0.03, fork * 0.7, 0.03], top], plan.trunk * 1.25, plan.trunk * 0.78, 7, 4));
  // Roots grip the ground.
  for (let i = 0; i < 4; i++) {
    const a = i * 1.57 + rng() * 0.6;
    const far = plan.trunk * (2.1 + rng() * 1.1);
    wood.push(limb([[Math.cos(a) * plan.trunk * 0.5, 0.17, Math.sin(a) * plan.trunk * 0.5], [Math.cos(a) * plan.trunk * 1.25, 0.05, Math.sin(a) * plan.trunk * 1.25], [Math.cos(a + 0.2) * far, -0.05, Math.sin(a + 0.2) * far]], plan.trunk * 0.5, plan.trunk * 0.2, 3, 2));
  }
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
    // The heart of the tuft lies low, so that most of it catches the light.
    const clump: V3 = [at[0], at[1] - r * 0.35, at[2]];
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4 + rng() * 0.7;
      const d = Math.sqrt(i / 6.6) * r * 0.8;
      const dome = r * (flat ? 0.42 : 0.6) * (1 - (d / r) ** 2);
      leaves.card([at[0] + Math.cos(a) * d, at[1] + dome - r * 0.2 + (rng() - 0.5) * 0.05, at[2] + Math.sin(a) * d], r * (0.46 + rng() * 0.2), i > 4 ? 0.45 : 0.62 + flat * 0.2, heart, Math.max(0, high) * 0.26, clump);
    }
  };
  for (let i = 0; i < limbs; i++) {
    const a = (i / limbs) * Math.PI * 2 + (rng() - 0.5) * 0.6;
    const out = i === 0 ? 0.12 : spread * (0.45 + rng() * 0.25);
    const high = fork + (height - fork) * (0.55 + rng() * 0.3);
    const end: V3 = [top[0] + Math.cos(a) * out, high, top[2] + Math.sin(a) * out];
    const kink = 0.35 + rng() * 0.2;
    const elbow: V3 = [top[0] + Math.cos(a + 0.35) * out * kink * 1.25, fork + (high - fork) * (kink - 0.05), top[2] + Math.sin(a + 0.35) * out * kink * 1.25];
    wood.push(limb([top, elbow, end], plan.trunk * 0.52, plan.trunk * 0.2, 4, 3));
    for (let k = 0; k < 2; k++) {
      const b = a + (k ? 0.55 : -0.55) + (rng() - 0.5) * 0.5;
      const far = out + spread * (0.22 + rng() * 0.28);
      const y = flat > 0.5 ? high + (height - high) * (0.5 + rng() * 0.6) - far * 0.12 : fork + (height - fork) * (0.25 + rng() * 0.75);
      const tip: V3 = [top[0] + Math.cos(b) * far, y, top[2] + Math.sin(b) * far];
      wood.push(limb([end, [(end[0] + tip[0]) / 2, (end[1] + tip[1]) / 2 + 0.05, (end[2] + tip[2]) / 2], tip], plan.trunk * 0.2, plan.trunk * 0.08, 3, 1));
      pad(tip, spread * (0.29 + rng() * 0.1));
    }
    pad([end[0], end[1] + 0.1, end[2]], spread * 0.34);
  }
  pad([top[0], height, top[2]], spread * 0.36);
  return { wood: mergeGeometries(wood), crown: leaves.build(), shade: mergeGeometries(shade) };
}

/** A date palm, as they grow along every river of this land: a slim ringed trunk that leans, a crown of arching leaves, and dates under it. */
function palm(seed: number, height: number, lean: number): { wood: THREE.BufferGeometry; crown: THREE.BufferGeometry; shade: THREE.BufferGeometry } {
  const rng = createRng(seed);
  const points: V3[] = [[0, -0.08, 0], [lean * 0.12, height * 0.3, 0.02], [lean * 0.42, height * 0.66, 0.03], [lean, height, 0]];
  const SIDES = 6;
  const RINGS = 15;
  const trunk = limb(points, 0.085, 0.052, SIDES, RINGS);
  // The feet of old leaves stand out in rings, and the trunk swells at the ground.
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const { position } = trunk.attributes;
  const p = new THREE.Vector3();
  const middle = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i);
    const t = Math.min(1, Math.max(0, (p.y + 0.08) / (height + 0.08)));
    const ring = Math.round(t * RINGS);
    curve.getPoint(t, middle);
    const k = (ring % 2 ? 1.17 : 0.88) + Math.max(0, 0.12 - t) * 4 + Math.max(0, t - 0.86) * 2.4;
    position.setXYZ(i, middle.x + (p.x - middle.x) * k, p.y + (ring % 2 ? 0.018 : -0.012), middle.z + (p.z - middle.z) * k);
  }
  trunk.computeVertexNormals();
  const top: V3 = [lean, height + 0.02, 0];
  const crown = new Leaves(rng, '#1d2610', '#b9b567');
  const LEAVES = 21;
  for (let i = 0; i < LEAVES; i++) {
    // The youngest stand upright in the middle; the old ones hang.
    const age = i / (LEAVES - 1);
    crown.frond(top, i * 2.4 + rng() * 0.3, 0.98 + rng() * 0.2 - Math.abs(age - 0.5) * 0.2, 0.15 + rng() * 0.03, 1.25 - age * 1.35, 1.5 + rng() * 0.5, 0.42 - age * 0.3);
  }
  crown.dye('#3a2817', '#8f7146');
  for (let i = 0; i < 7; i++) crown.frond([top[0], top[1] - 0.05, top[2]], i * 0.9 + rng() * 0.4, 0.45 + rng() * 0.16, 0.09, -0.75 - rng() * 0.3, 0.7, 0.1);
  crown.dye('#6b2f12', '#c87a2c');
  for (let i = 0; i < 4; i++) crown.frond([top[0], top[1] - 0.02, top[2]], i * 1.6 + 0.4, 0.4, 0.075, 0.1, 2.2, 0.3);
  const shade: THREE.BufferGeometry[] = [trunk.clone()];
  for (const name of Object.keys(shade[0].attributes)) if (name !== 'position' && name !== 'normal' && name !== 'uv') shade[0].deleteAttribute(name);
  for (let i = 0; i < 11; i++) {
    const a = i * ((Math.PI * 2) / 11);
    shade.push(new THREE.PlaneGeometry(0.72, 0.13).rotateX(-Math.PI / 2).translate(0.4, 0, 0).rotateZ(i % 2 ? 0.25 : -0.3).rotateY(a).translate(top[0], top[1] + 0.05, top[2]).toNonIndexed());
  }
  return { wood: trunk, crown: crown.build(), shade: mergeGeometries(shade) };
}
/** The first few varieties of tree are leafy ones, the others palms. */
export const LEAFY_TREES = TREES.length;

export interface PlantShape {
  geometry: THREE.BufferGeometry;
  material: THREE.MeshLambertMaterial;
  leafy?: boolean;
  /** `none` throws no shadow. `only` is never seen itself. */
  shadow?: 'none' | 'only';
}

/** Every kind of tree that grows here. */
export function treeShapes(): PlantShape[][] {
  const skin = new THREE.MeshLambertMaterial({ map: bark(), color: '#c9ae94' });
  const crowns = [foliage(spray(5, FEATHERY)), foliage(spray(6, FEATHERY)), foliage(spray(7, LONG))];
  const dark = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  const shapes = ({ wood, crown, shade }: ReturnType<typeof tree>, bole: THREE.MeshLambertMaterial, leaf: THREE.MeshLambertMaterial): PlantShape[] => [
    { geometry: wood, material: bole, shadow: 'none' }, { geometry: crown, material: leaf, leafy: true, shadow: 'none' }, { geometry: shade, material: dark, leafy: true, shadow: 'only' },
  ];
  const fronds = foliage(frond());
  const bole = new THREE.MeshLambertMaterial({ map: bark(), color: '#ffe6c4' });
  return [
    ...TREES.map((plan, i) => shapes(tree(plan), skin, crowns[i])),
    ...([[61, 1.75, 0.22], [67, 1.45, -0.38]] as const).map(([seed, height, lean]) => shapes(palm(seed, height, lean), bole, fronds)),
  ];
}

/** Jujube: crooked stems, small leaves and red fruit. */
export function bushShapes(): PlantShape[][] {
  const skin = new THREE.MeshLambertMaterial({ map: bark(), color: '#a08468' });
  const leaf = foliage(spray(9, ROUND));
  const fruit = new THREE.MeshLambertMaterial({ color: '#9c3f2a' });
  return [3, 17].map((seed) => {
    const rng = createRng(seed);
    const leaves = new Leaves(rng, '#202a13', '#a2a75e');
    const stems: THREE.BufferGeometry[] = [];
    const berries: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + rng() * 0.5;
      const r = 0.16 + rng() * 0.2;
      const y = 0.3 + rng() * 0.24;
      const tip: V3 = [Math.cos(a) * r, y, Math.sin(a) * r];
      stems.push(limb([[0, -0.03, 0], [tip[0] * 0.4, y * 0.6, tip[2] * 0.4], tip], 0.022, 0.008, 4, 3));
      for (let k = 0; k < 6; k++) leaves.card([tip[0] + (rng() - 0.5) * 0.26, y - k * 0.045 + (rng() - 0.5) * 0.1, tip[2] + (rng() - 0.5) * 0.26], 0.12 + rng() * 0.05, 0.5, [0, 0.1, 0], y * 0.7, [tip[0], y - 0.12, tip[2]]);
      for (let k = 0; k < 3; k++) {
        const b = a + (rng() - 0.5) * 1.1;
        berries.push(new THREE.IcosahedronGeometry(0.026 + rng() * 0.012, 0).translate(Math.cos(b) * (r + 0.13), y - 0.1 + rng() * 0.17, Math.sin(b) * (r + 0.13)));
      }
    }
    return [{ geometry: mergeGeometries(stems), material: skin }, { geometry: leaves.build(), material: leaf }, { geometry: mergeGeometries(berries), material: fruit }];
  });
}

/** Collects flat leaves and petals, each coloured from its foot to its tip. */
class Herbs {
  private position: number[] = [];
  private color: number[] = [];
  private a = new THREE.Color();
  private b = new THREE.Color();

  private put(p: V3, t: number, bright: number) {
    this.position.push(...p);
    const { r, g, b } = this.a;
    this.color.push((r + (this.b.r - r) * t) * bright, (g + (this.b.g - g) * t) * bright, (b + (this.b.b - b) * t) * bright);
  }
  /** A leaf that rises from `at`, bends over in the middle and ends in a point. */
  leaf(at: V3, turn: number, long: number, wide: number, rise: number, foot: string, tip: string, bright = 1) {
    this.a.set(foot);
    this.b.set(tip);
    const [dx, dz] = [Math.cos(turn), Math.sin(turn)];
    const p = (r: number, y: number, side: number): V3 => [at[0] + dx * r - dz * side, at[1] + y, at[2] + dz * r + dx * side];
    const [l, r] = [p(long * 0.5, rise, -wide), p(long * 0.5, rise, wide)];
    for (const [q, t] of [[p(0, 0, 0), 0], [r, 0.5], [l, 0.5], [l, 0.5], [r, 0.5], [p(long, rise * 0.72, 0), 1]] as const) this.put(q, t, bright);
  }
  /** An open flower: five petals around a darker heart. */
  flower(at: V3, r: number, petal: string, heart: string, turn = 0) {
    for (let i = 0; i < 5; i++) {
      const a = turn + (i / 5) * Math.PI * 2;
      this.leaf(at, a, r, r * 0.36, r * 0.25, heart, petal, 0.85 + (i % 3) * 0.1);
    }
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.position.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((this.position.length / 3) * 2), 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 3));
    return g;
  }
}

/** A flowering herb about as wide as it is high. `size` is that measure. */
export function herb(seed: number, size: number, petal: string, heart = '#6b4420', blooms = 4): THREE.BufferGeometry {
  const rng = createRng(seed);
  const h = new Herbs();
  for (let i = 0; i < 17; i++) {
    const turn = i * 2.4 + rng() * 0.6;
    const high = (i / 17) * 0.45 * size;
    h.leaf([Math.cos(turn) * 0.05 * size, high, Math.sin(turn) * 0.05 * size], turn, size * (0.62 - (i / 17) * 0.26) * (0.8 + rng() * 0.4), size * (0.06 + rng() * 0.05), size * (0.1 + rng() * 0.18), i % 7 === 3 ? '#6d5a36' : '#4c5a30', i % 7 === 3 ? '#a08a54' : '#7f8a50', 0.8 + rng() * 0.35);
  }
  for (let i = 0; i < blooms; i++) {
    const turn = i * 1.9 + rng();
    const out = (i ? 0.3 : 0.05) * size;
    const top: V3 = [Math.cos(turn) * out, size * (0.6 + rng() * 0.2), Math.sin(turn) * out];
    // The stalk, a very slim leaf that ends in the flower.
    h.leaf([top[0] * 0.4, 0.1 * size, top[2] * 0.4], turn, out * 0.7, 0.012 * size, top[1] - 0.1 * size, '#55603a', '#7f8a50');
    h.flower(top, size * (0.13 + rng() * 0.05), petal, heart, rng() * 2);
  }
  return h.build();
}

/** Loose leaves all around a small crown, for trees in tubs. */
export function leafBall(seed: number, r: number): THREE.BufferGeometry {
  const rng = createRng(seed);
  const h = new Herbs();
  for (let i = 0; i < 58; i++) {
    const turn = i * 2.4;
    const high = 1 - ((i + 0.5) / 58) * 1.6;
    const flat = Math.sqrt(Math.max(0, 1 - high * high)) * 0.72;
    h.leaf([Math.cos(turn) * r * flat, high * r * 0.72, Math.sin(turn) * r * flat], turn + rng() - 0.5, r * (0.5 + rng() * 0.4), r * 0.13, r * (0.22 * high + rng() * 0.12), '#465430', i % 9 === 4 ? '#a28a50' : '#7d8a4e', 0.62 + (high + 1) * 0.26 + rng() * 0.12);
  }
  return h.build();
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
  const leaf = foliage(spray(21, MIXED));
  const rng = createRng(77);
  const shrub = (dark: string, light: string, bloom?: string) => {
    const leaves = new Leaves(rng, dark, light);
    // A low dome: wide at the foot, and closed on top.
    for (const [count, r, y, size] of [[11, 0.24, 0.09, 0.17], [8, 0.16, 0.2, 0.17], [4, 0.06, 0.29, 0.16]]) {
      for (let i = 0; i < count; i++) {
        const a = ((i + rng() * 0.6) / count) * Math.PI * 2;
        leaves.card([Math.cos(a) * r, y + (rng() - 0.5) * 0.05, Math.sin(a) * r], size * (0.85 + rng() * 0.3), 0.35, [0, 0, 0], 0.1 + y * 2.4);
      }
    }
    const parts = [leaves.build()];
    if (bloom) {
      const flowers = new Leaves(rng, bloom, '#a690ae');
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 + 0.3;
        const r = i % 3 ? 0.24 : 0.09;
        flowers.card([Math.cos(a) * r, 0.4 - r * 0.7 + rng() * 0.06, Math.sin(a) * r], 0.075 + rng() * 0.035, 0.5, [0, 0, 0], 0.2 + rng() * 0.6);
      }
      parts.push(flowers.build());
    }
    return mergeGeometries(parts);
  };
  const litter = new THREE.PlaneGeometry(0.75, 0.75).rotateX(-Math.PI / 2).translate(0, 0.03, 0).toNonIndexed();
  tint(litter, '#ffffff');
  return {
    grass, leaf, litter, blown: foliage(fallen()),
    poppy: herb(5, 0.3, '#a8523c', '#3a2018', 3), marigold: herb(8, 0.26, '#c79a48', '#7a4a20', 4),
    reeds: tuft(31, 11, 0.42, 0.017, 0.26, '#4a5a2c', '#979a63'),
    short: tuft(37, 9, 0.22, 0.014, 0.17, '#66703a', '#aca56a'),
    straw: tuft(41, 10, 0.3, 0.01, 0.24, '#a98a50', '#d8c28e'),
    twigs: tuft(43, 9, 0.3, 0.007, 0.26, '#4b382a', '#7d644e'),
    shrub: shrub('#2b351b', '#98a066'),
    purple: shrub('#2f3626', '#949a74', '#7a5c88'),
  };
}
