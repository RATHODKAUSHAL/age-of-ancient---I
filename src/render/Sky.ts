import * as THREE from 'three';
import { hourOf, rainAt, type Season, seasonAt } from '../sim/climate';
import type { CameraRig } from './CameraRig';
import { Dome } from './Dome';
import { lowSun } from './grade';

const DROPS = 1500;
/** Rain falls in a box of this height around the view. */
const FALL = 16;

interface Mood {
  sun: THREE.Color;
  power: number;
  sky: THREE.Color;
  fill: number;
  /** How thick the haze is, and its colour. */
  haze: number;
  air: THREE.Color;
}
const mood = (sun: string, power: number, sky: string, fill: number, haze: number, air: string): Mood =>
  ({ sun: new THREE.Color(sun), power, sky: new THREE.Color(sky), fill, haze, air: new THREE.Color(air) });
const SEASONS: Record<Season, Mood> = {
  autumn: mood('#fff0d4', 2.6, '#dfeaf2', 1.5, 0, '#e8dcc0'),
  winter: mood('#ffe6cf', 2.05, '#d3e2f4', 1.5, 0.35, '#dfe6ee'),
  summer: mood('#fff3cc', 3.1, '#f6ecd2', 1.5, 0.22, '#f0dcae'),
  rains: mood('#f7f0de', 2.2, '#d5e4e8', 1.55, 0.1, '#b9c6c8'),
};
const RAIN = mood('#c9d6de', 0.85, '#b7c8d2', 1.5, 0.5, '#93a3aa');
const DUSK = new THREE.Color('#ff9d52');
/** The other side of a sunset: shade is lit by a violet sky, and the air is full of golden dust. */
const DUSK_SKY = new THREE.Color('#8d84bd');
const DUSK_GROUND = new THREE.Color('#94623c');
const DUSK_AIR = new THREE.Color('#cf8750');
const MOON = new THREE.Color('#c3cdea');
const NIGHT_SKY = new THREE.Color('#8d9ac0');
const NIGHT_AIR = new THREE.Color('#1c2740');
const GROUND_DAY = new THREE.Color('#8a7350');
const GROUND_NIGHT = new THREE.Color('#4a4640');

/** Sun, moon, haze and rain. Everything follows from the clock of the world, so a loaded village has its weather back. */
export class Sky {
  readonly group = new THREE.Group();
  readonly sun = new THREE.DirectionalLight('#fff0d4', 2.6);
  readonly fog = new THREE.Fog('#e8dcc0', 400, 900);
  private dome = new Dome();
  private hemisphere = new THREE.HemisphereLight('#dfeaf2', '#8a7350', 1.5);
  private rain: THREE.LineSegments<THREE.InstancedBufferGeometry | THREE.BufferGeometry, THREE.ShaderMaterial>;
  private now = { ...mood('#fff0d4', 2.6, '#dfeaf2', 1.5, 0, '#e8dcc0') };
  private settled = false;
  private flash = 0;
  private wait = 6;
  private offset = new THREE.Vector3(-46, 66, 12);
  private seen = new THREE.Vector3();
  /** The player may switch these off. */
  dayAndNight = true;
  weather = true;
  /** What the rest of the picture needs to know: 0 to 1. */
  night = 0;
  wet = 0;
  gold = 0;
  /** Where the sun stands, seen from the middle of the screen. */
  readonly side = new THREE.Vector2();
  onThunder: (() => void) | null = null;

  /** Shadows are drawn into a picture this wide. */
  setShadowSize(size: number) {
    const { shadow } = this.sun;
    if (shadow.mapSize.x === size) return;
    shadow.mapSize.set(size, size);
    shadow.map?.dispose();
    shadow.map = null;
  }

  constructor(private seed: number) {
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.normalBias = 0.04;
    this.rain = new THREE.LineSegments(this.drops(), new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uTime: { value: 0 }, uAmount: { value: 0 }, uMiddle: { value: new THREE.Vector3() }, uSize: { value: 40 }, uColor: { value: new THREE.Color('#dcecf4') } },
      vertexShader: /* glsl */ `
        attribute vec3 aSeed;
        attribute float aEnd;
        uniform float uTime;
        uniform float uAmount;
        uniform vec3 uMiddle;
        uniform float uSize;
        varying float vShow;
        void main() {
          // Drops belong to the land, not to the view, so they do not slide along when the player looks around.
          vec2 at = (fract(aSeed.xz - uMiddle.xz / uSize) - 0.5) * uSize + uMiddle.xz;
          float y = fract(aSeed.y - uTime * (1.25 + aSeed.x * 0.35)) * ${FALL.toFixed(1)};
          vec3 p = vec3(at.x + y * 0.13, y, at.y - y * 0.05);
          p += vec3(0.13, 1.0, -0.05) * aEnd * 0.75;
          vShow = step(fract(aSeed.x * 91.7 + aSeed.z * 17.3), uAmount);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        varying float vShow;
        void main() {
          if (vShow < 0.5) discard;
          gl_FragColor = vec4(uColor, 0.34);
        }`,
    }));
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    this.rain.renderOrder = 3;
    this.group.add(this.hemisphere, this.sun, this.sun.target, this.rain, this.dome.mesh);
  }

  private drops(): THREE.BufferGeometry {
    const seeds = new Float32Array(DROPS * 6);
    const ends = new Float32Array(DROPS * 2);
    for (let i = 0; i < DROPS; i++) {
      const s = [Math.random(), Math.random(), Math.random()];
      seeds.set([...s, ...s], i * 6);
      ends[i * 2 + 1] = 1;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(DROPS * 6), 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));
    g.setAttribute('aEnd', new THREE.BufferAttribute(ends, 1));
    return g;
  }

  update(seconds: number, dt: number, moving: number, rig: CameraRig) {
    const { now } = this;
    const share = this.settled ? 1 - Math.exp(-dt * 0.7) : 1;
    this.settled = true;
    this.wet += ((this.weather ? rainAt(seconds, this.seed) : 0) - this.wet) * share;
    const wanted = SEASONS[this.weather ? seasonAt(seconds) : 'autumn'];
    const cloud = Math.min(1, this.wet * 1.6);
    const mix = (key: 'power' | 'fill' | 'haze') => {
      now[key] += (wanted[key] + (RAIN[key] - wanted[key]) * cloud - now[key]) * share;
    };
    mix('power');
    mix('fill');
    mix('haze');
    for (const key of ['sun', 'sky', 'air'] as const) now[key].lerp(wanted[key].clone().lerp(RAIN[key], cloud), share);

    const hour = this.dayAndNight ? hourOf(seconds) : 0.42;
    // 1 at noon, 0 at sunrise and sunset, below 0 at night.
    const height = Math.sin((hour - 0.25) * Math.PI * 2);
    const day = THREE.MathUtils.smoothstep(height, -0.12, 0.22);
    // The sun itself still shines while the lamps are already lit.
    const shine = THREE.MathUtils.smoothstep(height, -0.17, 0.08);
    const moon = 1 - THREE.MathUtils.smoothstep(height, -0.34, -0.17);
    const low = Math.max(0, 1 - Math.abs(height) / 0.42) * (1 - cloud);
    const gold = (1 - THREE.MathUtils.smoothstep(height, 0.1, 0.72)) * THREE.MathUtils.smoothstep(height, -0.2, 0) * (1 - cloud * 0.85);
    this.gold = gold;
    this.night = 1 - day;
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 2.4);
    if (this.wet > 0.75 && moving) {
      this.wait -= dt;
      if (this.wait <= 0) {
        this.wait = 9 + Math.random() * 14;
        this.flash = 0.8;
        this.onThunder?.();
      }
    }

    // One lamp is sun by day and moon by night. It changes places while it is dark in between.
    if (shine > 0) this.sun.color.copy(now.sun).lerp(DUSK, gold * (hour < 0.5 ? 0.66 : 0.88));
    else this.sun.color.copy(MOON);
    this.sun.intensity = shine > 0 ? THREE.MathUtils.lerp(now.power * 0.86, 3.6, gold * (1 - cloud)) * shine : moon * (0.95 - cloud * 0.6);
    this.hemisphere.color.copy(now.sky).lerp(NIGHT_SKY, this.night).lerp(DUSK_SKY, gold * 0.8);
    this.hemisphere.groundColor.copy(GROUND_DAY).lerp(GROUND_NIGHT, this.night).lerp(DUSK_GROUND, gold * 0.7);
    this.hemisphere.intensity = (now.fill * 0.88 + (0.95 - now.fill * 0.88) * this.night) * (1 - gold * 0.12) + this.flash * 1.3;

    // The sun moves over the side that faces the player, so walls in view are never quite in the dark.
    const across = shine > 0 ? THREE.MathUtils.clamp((hour - 0.25) / 0.5, 0, 1) : 0.62;
    // In the evening it goes down on the far left, and draws long shadows across the picture.
    const angle = THREE.MathUtils.lerp(1.4, -1.0, across);
    const lift = shine > 0 ? 14 + Math.max(0, height) ** 0.85 * 54 : 62;
    this.offset.set(-Math.cos(angle) * 48, lift, Math.sin(angle) * 48).multiplyScalar(1.45);
    lowSun.gold.value = gold;
    lowSun.way.value.copy(this.offset).normalize();
    lowSun.tone.value.copy(this.sun.color).multiplyScalar(this.sun.intensity);
    this.seen.copy(this.offset).setY(0).normalize().transformDirection(rig.camera.matrixWorldInverse);
    this.side.set(this.seen.x, rig.eye ? 0.25 : this.seen.y).normalize();

    // The camera is far away, so the haze lies between the near and the far end of what it sees.
    const { zoomed, reach } = rig;
    this.fog.color.copy(now.air).lerp(NIGHT_AIR, this.night).lerp(DUSK_AIR, gold * 0.82);
    const haze = Math.max(now.haze, this.weather && this.dayAndNight && seasonAt(seconds) === 'winter' ? low * 0.6 : 0, gold * 0.32);
    this.fog.near = zoomed - reach * 0.7;
    this.fog.far = zoomed + reach * (0.9 + (1 - haze) * 9);
    this.dome.mesh.visible = !!rig.eye;
    if (rig.eye) {
      // Things end at a certain distance, and the haze hides that they do.
      this.fog.far = rig.eye.far * 0.96;
      this.fog.near = rig.eye.far * (0.42 - 0.3 * Math.min(1, haze + this.wet * 0.5));
      const { uniforms: sky } = this.dome.mesh.material;
      this.dome.mesh.position.copy(rig.camera.position);
      sky.uAir.value.copy(this.fog.color);
      sky.uLight.value.copy(this.sun.color).multiplyScalar(shine > 0 ? 0.35 + shine * 0.65 : 0.7);
      sky.uSun.value.copy(this.offset).setY(shine > 0 ? 7 + Math.max(0, height) * 64 : 40).normalize();
      sky.uNight.value = this.night;
      sky.uGold.value = gold;
      sky.uWet.value = this.wet;
      sky.uTime.value = (sky.uTime.value + moving) % 10000;
    }

    this.rain.visible = this.wet > 0.02;
    const { uniforms } = this.rain.material;
    uniforms.uTime.value = (uniforms.uTime.value + moving) % 1000;
    uniforms.uAmount.value = this.wet;
    uniforms.uMiddle.value.copy(rig.target);
    uniforms.uSize.value = rig.eye ? 26 : Math.min(110, reach * 3.4 + 6);
    uniforms.uColor.value.set('#dcecf4').multiplyScalar(1 - this.night * 0.5);
    this.follow(rig);
  }

  /** Keep shadows sharp by covering only the area around the view. */
  private follow(rig: CameraRig) {
    const reach = rig.reach * Math.max(1, rig.camera.aspect * 0.75) + 6;
    const shadow = this.sun.shadow.camera;
    if (Math.abs(shadow.right - reach) > 0.5) {
      shadow.left = shadow.bottom = -reach;
      shadow.right = shadow.top = reach;
      shadow.far = 190;
      shadow.updateProjectionMatrix();
    }
    this.sun.target.position.set(Math.round(rig.focus.x), 0, Math.round(rig.focus.z));
    this.sun.position.copy(this.sun.target.position).add(this.offset);
  }

  dispose() {
    this.dome.dispose();
    this.sun.dispose();
  }
}
