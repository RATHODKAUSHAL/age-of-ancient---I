import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { tint } from './textures';
import type { Ground } from './scenery';

const MOST = 60;
/** Somewhere a real fire burns, with flames that can be seen by day. */
export interface Blaze {
  x: number;
  z: number;
  /** Height above the ground. */
  y?: number;
  size: number;
  /** How large the pile of wood is, for a fire on open ground. */
  wood?: number;
}

/** Tall flames that lick upwards, for camp fires, feasts and burning houses. Everything is one draw. */
export class BlazeView {
  readonly group = new THREE.Group();
  private mesh: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  /** Wood stacked up under the fires on the ground. */
  private wood: THREE.InstancedMesh;
  private place = new THREE.Matrix4();
  private time = { value: 0 };
  private at = new Float32Array(MOST * 4);

  constructor(private ground: Ground) {
    const shape = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
    shape.setAttribute('aAt', new THREE.InstancedBufferAttribute(this.at, 4).setUsage(THREE.DynamicDrawUsage));
    this.mesh = new THREE.InstancedMesh(shape, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uTime: this.time },
      vertexShader: /* glsl */ `
        attribute vec4 aAt;
        varying vec2 vUv;
        varying float vSeed;
        void main() {
          vUv = uv;
          vSeed = fract(aAt.x * 0.37 + aAt.z * 0.73);
          // Upright, and turned to whoever looks.
          vec3 side = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]));
          vec3 spot = aAt.xyz + side * position.x * aAt.w * 0.95 + vec3(0.0, position.y * aAt.w * 1.45, 0.0);
          vec4 seen = viewMatrix * vec4(spot, 1.0);
          seen.z += 0.15;
          gl_Position = projectionMatrix * seen;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        varying vec2 vUv;
        varying float vSeed;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        float grain(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
        }
        void main() {
          float t = uTime * 1.7 + vSeed * 40.0;
          float x = vUv.x * 2.0 - 1.0;
          float y = vUv.y;
          // The whole fire sways, and tongues tear off at the top.
          x += (grain(vec2(y * 1.4 - t * 0.5, vSeed * 7.0)) - 0.5) * 0.5 * y;
          float wild = grain(vec2(x * 2.6 + vSeed * 9.0, y * 2.0 - t)) * 0.5 + grain(vec2(x * 5.5 - vSeed * 5.0, y * 4.2 - t * 1.6)) * 0.32 + grain(vec2(x * 11.0, y * 8.0 - t * 2.3)) * 0.18;
          float body = (1.0 - abs(x) * (1.12 + y * 0.9)) * (1.0 - y * 0.72) + (wild - 0.52) * (0.35 + 2.1 * y) - 0.16 - y * 0.12;
          body *= smoothstep(-0.02, 0.12, y);
          float a = smoothstep(0.0, 0.2, body) * (1.0 - smoothstep(0.82, 1.0, y));
          if (a < 0.02) discard;
          float heat = clamp(body * 1.55 + (wild - 0.5) * 0.7 - y * 0.25, 0.0, 1.0);
          vec3 tone = mix(vec3(0.62, 0.07, 0.01), vec3(1.0, 0.33, 0.04), smoothstep(0.0, 0.34, heat));
          tone = mix(tone, vec3(1.0, 0.8, 0.3), smoothstep(0.36, 0.95, heat));
          gl_FragColor = vec4(tone, a * 0.92);
          #include <colorspace_fragment>
        }`,
    }), MOST);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.renderOrder = 3;
    this.wood = new THREE.InstancedMesh(mergeGeometries([
      ...Array.from({ length: 7 }, (_, i) => tint(new THREE.CylinderGeometry(0.035, 0.05, 0.62, 7).translate(0, 0.28, 0).rotateX(-0.72).translate(0, 0, 0.3).rotateY(i * 0.9 + 0.2), i % 2 ? '#5a3d26' : '#3a271a')),
      ...Array.from({ length: 10 }, (_, i) => tint(new THREE.IcosahedronGeometry(0.075, 0).scale(1.1, 0.75, 1).translate(Math.sin(i * 0.63) * 0.46, 0.03, Math.cos(i * 0.63) * 0.46), i % 2 ? '#8a8176' : '#6f675e')),
    ]), new THREE.MeshLambertMaterial({ vertexColors: true }), 8);
    this.wood.frustumCulled = false;
    this.wood.castShadow = true;
    this.wood.count = 0;
    this.group.add(this.mesh, this.wood);
  }

  update(fires: readonly Blaze[], dt: number) {
    this.time.value = (this.time.value + dt) % 600;
    const n = Math.min(MOST, fires.length);
    for (let i = 0; i < n; i++) {
      const { x, z, y = 0, size } = fires[i];
      this.at.set([x, this.ground.heightAt(x, z) + y, z, size], i * 4);
    }
    let piles = 0;
    for (const { x, z, size, wood } of fires) if (wood && piles < 8) this.wood.setMatrixAt(piles++, this.place.makeScale(wood * size, wood * size, wood * size).setPosition(x, this.ground.heightAt(x, z), z));
    this.wood.count = piles;
    this.wood.visible = piles > 0;
    this.wood.instanceMatrix.needsUpdate = piles > 0;
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    this.mesh.geometry.attributes.aAt.needsUpdate = n > 0;
  }
}
