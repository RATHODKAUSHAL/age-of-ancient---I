import * as THREE from 'three';
import { type Fog, PATCH, PATCHES } from '../sim/fog';
import { noise } from '../sim/rng';

/** Tiles from side to side that an overlay paints at once. */
export const MARKED = 192;
/** Seconds until land that was just seen has fully appeared. */
const APPEARS = 1.4;

/** Covers land that nobody has seen, as if it had not been painted yet. */
export class Veil {
  private data = new Uint8Array(PATCHES * PATCHES * 2);
  private texture = new THREE.DataTexture(this.data, PATCHES, PATCHES, THREE.RGFormat);
  private shown = new Float32Array(PATCHES * PATCHES);
  private uniforms = { uVeil: { value: this.texture }, uVeilLight: { value: 1 }, uVeilHaze: { value: 0 } };
  /** Colours to lay over the ground, from an Overlay. Set them before the first picture is drawn. */
  marks: Record<string, THREE.IUniform> = { uMark: { value: null }, uMarkFrom: { value: new THREE.Vector2() }, uMarkOn: { value: 0 } };
  private busy = true;
  private turn = -1;

  constructor(private fog: Fog) {
    this.texture.minFilter = this.texture.magFilter = THREE.LinearFilter;
    this.texture.unpackAlignment = 1;
    for (let z = 0; z < PATCHES; z++) {
      for (let x = 0; x < PATCHES; x++) {
        const i = z * PATCHES + x;
        this.shown[i] = fog.seen[i];
        this.data[i * 2 + 1] = 255 * (noise(x / 5, z / 5, 61) * 0.6 + noise(x / 1.9, z / 1.9, 62) * 0.4);
      }
    }
  }

  /** Seen from the ground? */
  set low(on: boolean) {
    this.uniforms.uVeilHaze.value = on ? 1 : 0;
  }

  update(dt: number, night: number) {
    this.uniforms.uVeilLight.value = 1 - night * 0.62;
    if (this.turn !== this.fog.turn) {
      this.turn = this.fog.turn;
      this.busy = true;
    }
    if (!this.busy) return;
    this.busy = false;
    const { seen } = this.fog;
    for (let i = 0; i < seen.length; i++) {
      if (this.shown[i] < seen[i]) {
        this.shown[i] = Math.min(1, this.shown[i] + dt / APPEARS);
        this.busy = true;
      }
      this.data[i * 2] = this.shown[i] * 255;
    }
    this.texture.needsUpdate = true;
  }

  /** Adds the veil to a material. Call it from `onBeforeCompile`, after all other changes. */
  cover = (shader: THREE.WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, this.uniforms, this.marks);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vVeil;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvVeil = (modelMatrix * vec4(transformed, 1.0)).xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vVeil;\nuniform sampler2D uVeil;\nuniform float uVeilLight;\nuniform float uVeilHaze;\nuniform sampler2D uMark;\nuniform vec2 uMarkFrom;\nuniform float uMarkOn;')
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        if (uMarkOn > 0.5) {
          vec2 at = (vVeil - uMarkFrom) / ${MARKED.toFixed(1)};
          if (at.x > 0.0 && at.y > 0.0 && at.x < 1.0 && at.y < 1.0) {
            vec4 mark = texture2D(uMark, at);
            // The ground itself fades, so that the colours speak.
            gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(dot(gl_FragColor.rgb, vec3(0.3, 0.59, 0.11)) * 0.9), 0.55);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, mark.rgb * mix(0.85, 1.0, uVeilLight), mark.a);
          }
        }
        vec2 veil = texture2D(uVeil, vVeil / ${(PATCH * PATCHES).toFixed(1)}).rg;
        float hidden = 1.0 - smoothstep(0.25, 0.8, veil.r + (veil.g - 0.5) * 0.35 * veil.r * (1.0 - veil.r) * 4.0);
        // Bare parchment, with a darker rim where the known land ends.
        vec3 blank = mix(vec3(0.34, 0.255, 0.165), vec3(0.47, 0.365, 0.24), veil.g) * (1.0 - 0.45 * smoothstep(0.0, 0.5, veil.r)) * uVeilLight;
        #ifdef USE_FOG
          // From the ground, unknown land lies in the haze like everything else that is far away.
          if (uVeilHaze > 0.5) blank = mix(blank, fogColor, smoothstep(fogNear, fogFar, vFogDepth));
        #endif
        gl_FragColor = mix(gl_FragColor, vec4(blank, 1.0), hidden);`);
  };

  dispose() {
    this.texture.dispose();
  }
}
