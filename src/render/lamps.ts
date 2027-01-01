import * as THREE from 'three';

/** Fires near the view that light what stands around them. More would cost too much on a small computer. */
const MOST = 10;
const lamps = { value: Array.from({ length: MOST }, () => new THREE.Vector4()) };
const count = { value: 0 };
const lists = { own: [] as THREE.Vector4[], guest: [] as THREE.Vector4[] };

/** 1 by day, 0 at night. */
export const daylight = { value: 1 };

/** Every city says where its fires burn; `w` is how bright each is. */
export const setFires = (whose: 'own' | 'guest', fires: THREE.Vector4[]) => {
  lists[whose] = fires;
};
/** Picks the fires that matter from here. */
export function pickLamps(x: number, z: number, night: number) {
  const far = (f: THREE.Vector4) => (f.x - x) ** 2 + (f.z - z) ** 2;
  const near = night > 0.03 ? [...lists.own, ...lists.guest].sort((a, b) => far(a) - far(b)).slice(0, MOST) : [];
  daylight.value = 1 - night;
  near.forEach((f, i) => lamps.value[i].set(f.x, f.y, f.z, f.w * night));
  count.value = near.length;
}

/** Lets a surface be lit by the fires near it. Call it from `onBeforeCompile`. */
export function glow(shader: THREE.WebGLProgramParametersWithUniforms) {
  shader.uniforms.uLamps = lamps;
  shader.uniforms.uLampCount = count as unknown as THREE.IUniform;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vSpot;\nvarying vec3 vFace;')
    .replace('#include <project_vertex>', `#include <project_vertex>
      vec4 spot = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        spot = instanceMatrix * spot;
      #endif
      vSpot = (modelMatrix * spot).xyz;
      vFace = mat3(modelMatrix) * normal;`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
      varying vec3 vSpot;
      varying vec3 vFace;
      uniform vec4 uLamps[${MOST}];
      uniform int uLampCount;`)
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      #ifdef LAMPS
      // By day no lamp burns, and nothing is worked out.
      if (uLampCount > 0) {
        float warm = 0.0;
        for (int i = 0; i < ${MOST}; i++) {
          if (i >= uLampCount) break;
          vec3 way = uLamps[i].xyz - vSpot;
          float d = length(way);
          if (d > 3.4) continue;
          float fade = 1.0 - d / 3.4;
          warm += uLamps[i].w * fade * fade * (0.35 + 0.65 * max(0.0, dot(vFace, way / max(d, 0.05))));
        }
        totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.56, 0.27) * min(warm, 1.1) * 1.05;
      }
      #endif`);
}

export function lamplit<T extends THREE.Material>(material: T): T {
  material.defines = { ...material.defines, LAMPS: 1 };
  material.onBeforeCompile = (shader) => glow(shader);
  material.customProgramCacheKey = () => 'lamplit';
  return material;
}
