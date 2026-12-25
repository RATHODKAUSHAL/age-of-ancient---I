import * as THREE from 'three';

/**
 * Makes a wall look lived with: mud splashed up from the ground, rain streaks from the roof,
 * and a slightly different shade for every house. Needs a material with a map.
 */
export function weather(material: THREE.MeshLambertMaterial, soil = '#8a6240'): THREE.MeshLambertMaterial {
  material.defines = { ...material.defines, STREAKS: 1 };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSoil = { value: new THREE.Color(soil) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        varying float vFoot;
        varying float vWall;
        varying vec3 vShade;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vFoot = position.y;
        vWall = 1.0 - abs(normal.y);
        vec2 home = modelMatrix[3].xz;
        #ifdef USE_INSTANCING
          home += instanceMatrix[3].xz;
        #endif
        float one = fract(sin(dot(home, vec2(12.9898, 78.233))) * 43758.5453);
        float two = fract(one * 57.31);
        vShade = (0.92 + one * 0.14) * vec3(1.0 + two * 0.04, 1.0, 1.02 - two * 0.09);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec3 uSoil;
        varying float vFoot;
        varying float vWall;
        varying vec3 vShade;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float grain = dot(diffuseColor.rgb, vec3(0.4));
        diffuseColor.rgb *= vShade;
        #ifdef STREAKS
          float streak = texture2D(map, vec2(vMapUv.x * 0.9 + 0.31, vMapUv.y * 0.06)).g;
          diffuseColor.rgb *= 1.0 - vWall * 0.38 * smoothstep(0.55, 0.12, streak);
        #endif
        float mud = (1.0 - smoothstep(0.04, 0.24 + grain * 0.55, vFoot)) * step(0.5, vWall);
        diffuseColor.rgb = mix(diffuseColor.rgb, uSoil * (0.5 + grain), mud * 0.62);`);
  };
  return material;
}
