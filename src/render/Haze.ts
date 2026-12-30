import * as THREE from 'three';
import type { NodeKind } from '../sim/defs';
import { hourOf } from '../sim/climate';
import { noise } from '../sim/rng';
import type { Building } from '../sim/world';
import type { Window } from './CameraRig';
import { daylight } from './lamps';
import type { Ground } from './scenery';

const MOST = 340;
/** Dust is only seen from close by; smoke from much farther. */
const CLOSE = 46;
/** Where smoke rises, as a part of the width and depth of a building, how high, and how thick it is. */
const CHIMNEYS: Partial<Record<Building['kind'], readonly [number, number, number, number]>> = {
  kiln: [0.26, 0.3, 1.05, 1], coppersmith: [0.16, 0.74, 0.5, 0.65], brickyard: [0.25, 0.3, 0.95, 0.35], center: [0.2, 1.05, 0.35, 0.3],
};

interface Puff {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  size: number;
  grow: number;
  strength: number;
  color: THREE.Color;
  /** Chips fall and stay sharp; smoke drifts with the wind. */
  weight: number;
}
const C = (c: string) => new THREE.Color(c);
const DUST = C('#e8d6b2');
const EARTH = C('#937354');
const SMOKE = [C('#99948c'), C('#b9b4ab'), C('#7a726a')];
const SOOT = C('#4b433d');
const CHIPS: Partial<Record<NodeKind | 'brick', readonly [THREE.Color, THREE.Color]>> = {
  tree: [C('#c79b68'), C('#7a573a')], stone: [C('#a39a8c'), C('#8a8176')], copper: [C('#a39a8c'), C('#4f8577')], gold: [C('#a39a8c'), C('#a88944')], clay: [C('#9c6d4c'), C('#7d5539')], brick: [C('#a7785a'), C('#8d7a66')],
};

/** Dust from feet, hooves and tools, chips from an axe, and smoke from fires. All of it is one draw. */
export class Haze {
  readonly mesh: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private puffs: Puff[] = [];
  private spare: Puff[] = [];
  private places = new Float32Array(MOST * 4);
  private tones = new Float32Array(MOST * 4);
  private waits = new Map<string, number>();
  /** Open fires that smoke. */
  open: readonly { x: number; z: number; size: number }[] = [];
  private window: Window = { x: 0, z: 0, r: 0, zoom: 99 };
  private time = 0;
  /** 0 none, 1 everything. */
  private share = 1;

  constructor(private ground: Ground) {
    const shape = new THREE.PlaneGeometry(2, 2);
    shape.setAttribute('aPlace', new THREE.InstancedBufferAttribute(this.places, 4).setUsage(THREE.DynamicDrawUsage));
    shape.setAttribute('aTone', new THREE.InstancedBufferAttribute(this.tones, 4).setUsage(THREE.DynamicDrawUsage));
    this.mesh = new THREE.InstancedMesh(shape, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uDay: daylight },
      vertexShader: /* glsl */ `
        attribute vec4 aPlace;
        attribute vec4 aTone;
        varying vec2 vAt;
        varying vec4 vTone;
        varying float vSeed;
        void main() {
          vAt = position.xy;
          vTone = aTone;
          vSeed = fract(float(gl_InstanceID) * 0.37);
          vec4 seen = viewMatrix * vec4(aPlace.xyz, 1.0);
          seen.xy += position.xy * aPlace.w;
          // A little towards the camera, so that the ground does not cut it off in a straight line.
          seen.z += aPlace.w * 0.6;
          gl_Position = projectionMatrix * seen;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uDay;
        varying vec2 vAt;
        varying vec4 vTone;
        varying float vSeed;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        float grain(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
        }
        void main() {
          float far = dot(vAt, vAt);
          if (far > 1.0) discard;
          // A negative strength marks a chip: small, hard and without a cloud around it.
          float a = vTone.a;
          if (a < 0.0) { if (far > 0.6) discard; a = -a; }
          else {
            float cloud = grain(vAt * 1.7 + vSeed * 31.0) * 0.65 + grain(vAt * 4.0 + vSeed * 17.0) * 0.35;
            a *= (1.0 - far) * (1.0 - far * 0.5) * smoothstep(0.1, 0.62, cloud + 0.25 * (1.0 - far));
          }
          gl_FragColor = vec4(vTone.rgb * mix(vec3(0.16, 0.19, 0.28), vec3(1.0), uDay), a);
          #include <colorspace_fragment>
        }`,
    }), MOST);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.renderOrder = 4;
  }

  set graphics(level: string) {
    this.share = level === 'low' ? 0 : level === 'medium' ? 0.6 : 1;
  }

  private seen(x: number, z: number, close = true): boolean {
    const { window } = this;
    return this.share > 0 && (!close || window.zoom < CLOSE) && Math.hypot(x - window.x, z - window.z) < window.r;
  }

  private puff(x: number, y: number, z: number, color: THREE.Color, size: number, grow: number, life: number, strength: number, speed: readonly [number, number, number], weight = 0) {
    if (this.puffs.length >= MOST * (0.4 + this.share * 0.6)) return;
    const p = this.spare.pop() ?? ({} as Puff);
    Object.assign(p, { x, y, z, vx: speed[0], vy: speed[1], vz: speed[2], age: 0, life: life * (0.8 + Math.random() * 0.4), size, grow, strength, color, weight });
    this.puffs.push(p);
  }

  /** True once every so often for each source. */
  private due(key: string, dt: number, every: number): boolean {
    const left = (this.waits.get(key) ?? Math.random() * every) - dt;
    this.waits.set(key, left > 0 ? left : every * (0.7 + Math.random() * 0.6));
    return left <= 0;
  }

  /** What a tool throws up where it lands. */
  strike(x: number, z: number, what: keyof typeof CHIPS | 'soil', high = 0.1) {
    if (!this.seen(x, z)) return;
    const y = this.ground.heightAt(x, z) + high;
    const chips = what === 'soil' ? null : CHIPS[what];
    if (chips) {
      for (let i = 0; i < 4 * this.share; i++) {
        const a = Math.random() * 6.3;
        const out = 0.5 + Math.random() * 0.9;
        this.puff(x, y, z, chips[i % 2], 0.02 + Math.random() * 0.024, 0, 0.6, -1, [Math.cos(a) * out, 0.9 + Math.random() * 1.1, Math.sin(a) * out], 5.5);
      }
    }
    if (what !== 'tree') for (let i = 0; i < 2; i++) this.puff(x + (Math.random() - 0.5) * 0.2, y, z + (Math.random() - 0.5) * 0.2, DUST, 0.14, 0.35, 0.9, 0.62, [(Math.random() - 0.5) * 0.4, 0.28, (Math.random() - 0.5) * 0.4]);
  }

  /** A tree has come down. */
  crash(x: number, z: number) {
    if (!this.seen(x, z, false)) return;
    for (let i = 0; i < 14 * this.share; i++) {
      const a = Math.random() * 6.3;
      const r = Math.random() * 1.1;
      this.puff(x + Math.cos(a) * r, this.ground.heightAt(x, z) + 0.1, z + Math.sin(a) * r, i % 3 ? DUST : EARTH, 0.22, 0.5, 1.5, 0.42, [Math.cos(a) * 0.5, 0.25, Math.sin(a) * 0.5]);
    }
  }

  /** `walkers` kick up dust where the ground is dry; `wet` is 1 in heavy rain. */
  update(towns: readonly Map<number, Building>[], walkers: Iterable<{ x: number; z: number; id: string; heavy: boolean }>, seconds: number, dt: number, wet: number, wind: number, window: Window) {
    this.window = window;
    this.time += dt;
    if (dt && this.share) {
      if (wet < 0.25 && window.zoom < CLOSE) {
        for (const w of walkers) {
          if (!this.seen(w.x, w.z) || !this.due(w.id, dt, w.heavy ? 0.24 : 0.42)) continue;
          this.puff(w.x + (Math.random() - 0.5) * 0.16, this.ground.heightAt(w.x, w.z) + 0.05, w.z + (Math.random() - 0.5) * 0.16, DUST, w.heavy ? 0.16 : 0.1, w.heavy ? 0.3 : 0.2, 1.2, w.heavy ? 0.66 : 0.52, [0, 0.12, 0]);
        }
      }
      const hour = hourOf(seconds);
      // Bread is baked in the morning and supper cooked at dusk.
      const cooking = Math.max(1 - Math.abs(hour - 0.3) / 0.07, 1 - Math.abs(hour - 0.76) / 0.1, 0);
      for (const f of this.open) {
        if (!this.seen(f.x, f.z, false) || !this.due(`f${f.x.toFixed(1)}.${f.z.toFixed(1)}`, dt, 0.4 / this.share)) continue;
        this.puff(f.x + (Math.random() - 0.5) * 0.2, this.ground.heightAt(f.x, f.z) + f.size, f.z, SMOKE[Math.floor(Math.random() * 3)], 0.14, 0.26, 3.4, 0.42, [0, 0.65, 0]);
      }
      for (const town of towns) for (const b of town.values()) {
        // A burning house sends up a black cloud that is seen from everywhere.
        if (b.fire && this.seen(b.x + b.w / 2, b.z + b.d / 2, false) && this.due(`x${b.id}`, dt, 0.19 / (0.4 + b.fire) / this.share)) {
          this.puff(b.x + b.w * (0.2 + Math.random() * 0.6), this.ground.heightAt(b.x + b.w / 2, b.z + b.d / 2) + 1.4 + b.fire, b.z + b.d * (0.2 + Math.random() * 0.6), SOOT, 0.26 + b.fire * 0.2, 0.36, 4.6, 0.46, [0, 1.05 + Math.random() * 0.4, 0]);
        }
        if (b.progress < 1 || !this.seen(b.x + b.w / 2, b.z + b.d / 2, false)) continue;
        let [at, thick] = [CHIMNEYS[b.kind], CHIMNEYS[b.kind]?.[3] ?? 0];
        if (b.kind === 'house') {
          if (noise(b.id, 7, 451) > 0.6 || cooking <= 0) continue;
          at = [0.3 + noise(b.id, 8, 451) * 0.4, 0.35, [1.35, 1.45, 2.2, 2.45][b.level - 1], 0.4];
          thick = 0.55 * cooking;
        }
        if (!at || !this.due(`b${b.id}.${b.kind}${b.x}`, dt, (0.3 + 0.12 / Math.max(0.2, thick)) / this.share)) continue;
        const [x, z] = [b.x + b.w * at[0], b.z + b.d * at[1]];
        this.puff(x + (Math.random() - 0.5) * 0.08, this.ground.heightAt(b.x + b.w / 2, b.z + b.d / 2) + at[2], z, SMOKE[(b.id + Math.floor(Math.random() * 2)) % 3], 0.1 + thick * 0.05, 0.2 + thick * 0.08, 4.2, 0.34 + 0.42 * thick, [0, 0.55 + Math.random() * 0.15, 0]);
      }
      if (this.waits.size > 900) this.waits.clear();
    }
    let n = 0;
    const gust = 0.16 + wind * 0.25 + Math.sin(this.time * 0.4) * 0.07;
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.puffs[i] = this.puffs.at(-1)!;
        this.puffs.pop();
        this.spare.push(p);
        continue;
      }
      if (p.weight) p.vy -= p.weight * dt;
      else {
        const drag = 1 - Math.min(1, dt * 0.7);
        p.vx = p.vx * drag + gust * dt;
        p.vz = p.vz * drag - gust * 0.45 * dt;
        p.vy *= 1 - Math.min(1, dt * 0.22);
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
    }
    for (const p of this.puffs) {
      if (n >= MOST) break;
      const t = p.age / p.life;
      this.places.set([p.x, p.y, p.z, p.size + p.grow * p.age], n * 4);
      // In quickly, out slowly.
      this.tones.set([p.color.r, p.color.g, p.color.b, p.strength < 0 ? p.strength : p.strength * Math.min(1, t * 7) * (1 - t)], n * 4);
      n++;
    }
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    for (const name of ['aPlace', 'aTone']) {
      const a = this.mesh.geometry.attributes[name] as THREE.InstancedBufferAttribute;
      a.clearUpdateRanges();
      a.addUpdateRange(0, n * 4);
      a.needsUpdate = n > 0;
    }
  }
}
