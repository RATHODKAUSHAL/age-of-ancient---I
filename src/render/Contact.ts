import * as THREE from 'three';
import type { BuildingKind } from '../sim/defs';
import { noise } from '../sim/rng';
import { type Building, isField } from '../sim/world';
import type { Window } from './CameraRig';
import type { Ground } from './scenery';

const MOST = 900;
/** What the ground looks like around some places: a colour, how strong, and how far it reaches. */
const STAINS: Partial<Record<BuildingKind, readonly [string, number, number]>> = {
  well: ['#927253', 0.7, 0.9], reservoir: ['#7d6247', 0.6, 0.8], kiln: ['#8a7664', 0.6, 1.1], coppersmith: ['#7c6c5f', 0.6, 0.9], brickyard: ['#c08a66', 0.5, 0.9],
  cattleShed: ['#b39768', 0.5, 0.9], market: ['#a58462', 0.5, 1], gate: ['#9a7b58', 0.6, 1.3], granary: ['#c2a468', 0.45, 0.8],
  camp: ['#a98861', 0.65, 1.1], drillYard: ['#c9a878', 0.6, 1.1], dryingYard: ['#a99470', 0.5, 0.9], dairy: ['#b39768', 0.5, 0.9], armoury: ['#8f7a64', 0.5, 0.9],
};

/**
 * Soft dark edges where things meet the ground, and the marks that daily life leaves on it.
 * Everything is one draw: flat patches that only ever darken or tint what is below them, so light and night look after themselves.
 */
export class Contact {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private boxes = new Float32Array(MOST * 4);
  private corners = new Float32Array(MOST * 4);
  private looks = new Float32Array(MOST * 4);
  private softs = new Float32Array(MOST * 2);
  private fixed = 0;
  private count = 0;
  private key = '';
  private color = new THREE.Color();
  /** Without them, only buildings have soft edges. */
  people = true;

  constructor(private ground: Ground) {
    const shape = new THREE.PlaneGeometry(2, 2, 4, 4).rotateX(-Math.PI / 2);
    const attribute = (name: string, array: Float32Array, size: number) => shape.setAttribute(name, new THREE.InstancedBufferAttribute(array, size).setUsage(THREE.DynamicDrawUsage));
    attribute('aBox', this.boxes, 4);
    attribute('aCorners', this.corners, 4);
    attribute('aLook', this.looks, 4);
    attribute('aSoft', this.softs, 2);
    this.mesh = new THREE.InstancedMesh(shape, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      vertexShader: /* glsl */ `
        attribute vec4 aBox;
        attribute vec4 aCorners;
        attribute vec4 aLook;
        attribute vec2 aSoft;
        varying vec2 vAt;
        varying vec2 vHalf;
        varying vec4 vLook;
        varying vec2 vSoft;
        varying vec2 vMap;
        void main() {
          vec2 reach = aBox.zw + aSoft.x;
          vAt = position.xz * reach;
          vHalf = aBox.zw;
          vLook = aLook;
          vSoft = aSoft;
          vMap = aBox.xy + vAt;
          vec2 t = position.xz * 0.5 + 0.5;
          float y = mix(mix(aCorners.x, aCorners.y, t.x), mix(aCorners.z, aCorners.w, t.x), t.y);
          gl_Position = projectionMatrix * viewMatrix * vec4(vMap.x, y + 0.025, vMap.y, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vAt;
        varying vec2 vHalf;
        varying vec4 vLook;
        varying vec2 vSoft;
        varying vec2 vMap;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        float grain(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
        }
        void main() {
          vec2 out2 = max(abs(vAt) - vHalf, 0.0);
          float far = length(out2) / vSoft.x;
          // Stains have ragged edges; shadows are smooth.
          far += vSoft.y * (grain(vMap * 2.3) * 0.65 + grain(vMap * 6.1) * 0.35 - 0.5) * 0.9;
          float a = 1.0 - clamp(far, 0.0, 1.0);
          a = a * a * vLook.a;
          gl_FragColor = vec4(mix(vec3(1.0), vLook.rgb, a), 1.0);
        }`,
    }), MOST);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }

  private add(x: number, z: number, w: number, d: number, soft: number, ragged: number, strength: number) {
    if (this.count >= MOST) return;
    const i = this.count++;
    const [ax, az] = [w + soft, d + soft];
    this.boxes.set([x, z, w, d], i * 4);
    const y = (px: number, pz: number) => this.ground.heightAt(px, pz);
    if (w + d < 0.4) this.corners.fill(y(x, z), i * 4, i * 4 + 4);
    else this.corners.set([y(x - ax, z - az), y(x + ax, z - az), y(x - ax, z + az), y(x + ax, z + az)], i * 4);
    this.looks.set([this.color.r, this.color.g, this.color.b, strength], i * 4);
    this.softs.set([soft, ragged], i * 2);
  }

  update(towns: readonly Map<number, Building>[], people: Iterable<{ x: number; z: number }>, animals: Iterable<{ x: number; z: number }>, window: Window) {
    // Buildings change seldom.
    const key = towns.map((t) => { let sum = 0; for (const b of t.values()) sum = (sum * 31 + b.id * 2 + (b.progress >= 1 ? 1 : 0)) % 1e9; return `${t.size}:${sum}`; }).join() + `${Math.round(window.x / 12)},${Math.round(window.z / 12)},${Math.round(window.r / 12)}`;
    const fresh = key !== this.key;
    if (fresh) {
      this.key = key;
      this.count = 0;
      for (const town of towns) for (const b of town.values()) {
        if (b.progress < 1 || isField(b.kind) || b.kind === 'road' || b.kind === 'drain' || b.kind === 'canal' || b.kind === 'bridge' || b.kind === 'dock') continue;
        const [x, z] = [b.x + b.w / 2, b.z + b.d / 2];
        if (Math.hypot(x - window.x, z - window.z) > window.r + 20 || this.count > MOST - 260) continue;
        const stain = STAINS[b.kind];
        if (stain) {
          this.color.set(stain[0]);
          const shift = noise(b.id, 1, 381) * 0.4 - 0.2;
          this.add(x + shift, z + 0.25, b.w / 2, b.d / 2 + 0.2, stain[2], 1, stain[1]);
        }
        this.color.set('#3b2c22');
        const small = b.w === 1 && b.d === 1;
        const inset = small ? 0.06 : 0.2;
        // Under an open roof the floor is seen, so only a breath of shade lies there.
        this.add(x, z, b.w / 2 - inset, b.d / 2 - inset, small ? 0.42 : 0.6, 0, b.kind === 'cattleShed' || b.kind === 'brickyard' || b.kind === 'dryingYard' || b.kind === 'dairy' ? 0.22 : b.kind === 'camp' || b.kind === 'drillYard' ? 0.06 : small ? 0.6 : 0.62);
      }
      this.fixed = this.count;
    }
    this.count = this.fixed;
    if (this.people) {
      this.color.set('#33261d');
      for (const p of people) if (Math.hypot(p.x - window.x, p.z - window.z) < window.r) this.add(p.x, p.z, 0.06, 0.06, 0.26, 0, 0.75);
      for (const a of animals) if (Math.hypot(a.x - window.x, a.z - window.z) < window.r) this.add(a.x, a.z, 0.1, 0.1, 0.42, 0, 0.55);
    }
    this.mesh.count = this.count;
    for (const [name, size] of [['aBox', 4], ['aCorners', 4], ['aLook', 4], ['aSoft', 2]] as const) {
      const a = this.mesh.geometry.attributes[name] as THREE.InstancedBufferAttribute;
      a.clearUpdateRanges();
      const from = fresh ? 0 : this.fixed;
      if (this.count > from) a.addUpdateRange(from * size, (this.count - from) * size);
      a.needsUpdate = this.count > from;
    }
  }
}
