import * as THREE from 'three';
import { createRng } from '../sim/rng';
import { glow, lamplit } from './lamps';

let decay: THREE.Texture | null = null;
/** Red: cracks. Green: where the plaster is loose. Blue: how unevenly soot settles. */
function wear(): THREE.Texture {
  const side = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = side;
  const c = canvas.getContext('2d')!;
  const rng = createRng(61);
  const image = c.createImageData(side, side);
  /** Smooth noise that meets itself at the edges. */
  const field = (cells: number) => {
    const grid = Float32Array.from({ length: cells * cells }, () => rng());
    return (x: number, y: number) => {
      const [u, v] = [(x / side) * cells, (y / side) * cells];
      const [i, j] = [Math.floor(u), Math.floor(v)];
      const [a, b] = [u - i, v - j].map((t) => t * t * (3 - 2 * t));
      const g = (p: number, q: number) => grid[((j + q) % cells) * cells + ((i + p) % cells)];
      return (g(0, 0) * (1 - a) + g(1, 0) * a) * (1 - b) + (g(0, 1) * (1 - a) + g(1, 1) * a) * b;
    };
  };
  const [big, middle, small, soot] = [field(5), field(13), field(46), field(17)];
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const loose = big(x, y) * 0.62 + middle(x, y) * 0.26 + small(x, y) * 0.12;
      image.data.set([0, Math.max(0, Math.min(1, (loose - 0.24) * 1.15)) * 255, (soot(x, y) * 0.6 + small(x, y) * 0.4) * 255, 255], (y * side + x) * 4);
    }
  }
  c.putImageData(image, 0, 0);
  c.globalCompositeOperation = 'lighter';
  c.lineCap = 'round';
  // Each crack wanders and sends out a thinner one.
  const crack = (x: number, y: number, angle: number, length: number, width: number) => {
    for (let i = 0; i < length; i++) {
      const [px, py] = [x, y];
      angle += (rng() - 0.5) * 1.15;
      x += Math.cos(angle) * 9;
      y += Math.sin(angle) * 9;
      c.strokeStyle = 'rgb(225 0 0)';
      c.lineWidth = Math.max(0.6, width * (1 - i / length));
      for (const dx of [-side, 0, side]) for (const dy of [-side, 0, side]) {
        c.beginPath();
        c.moveTo(px + dx, py + dy);
        c.lineTo(x + dx, y + dy);
        c.stroke();
      }
      if (width > 1.2 && rng() < 0.16) crack(x, y, angle + (rng() < 0.5 ? 1 : -1) * (0.7 + rng() * 0.5), length * 0.4, width * 0.6);
    }
  };
  for (let i = 0; i < 15; i++) crack(rng() * side, rng() * side, rng() * Math.PI * 2, 9 + rng() * 15, 1.4 + rng() * 1.5);
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  // Broad stains need no sharper look-up, and this one is on every wall.
  t.anisotropy = 1;
  return t;
}

/**
 * Makes a wall look lived with: mud splashed up from the ground, rain streaks from the roof,
 * and a slightly different shade for every house. Needs a material with a map.
 * `cracked`: how much drying has split it. `bare`: how much plaster has come off the bricks.
 */
export function weather(material: THREE.MeshLambertMaterial, soil = '#8a6240', [cracked, bare]: readonly [number, number] = [0, 0]): THREE.MeshLambertMaterial {
  material.defines = { ...material.defines, STREAKS: 1, LAMPS: 1 };
  material.customProgramCacheKey = () => 'weather';
  material.onBeforeCompile = (shader) => {
    glow(shader);
    shader.uniforms.uDecay = { value: (decay ??= wear()) };
    shader.uniforms.uWorn = { value: new THREE.Vector3(cracked, bare, 1 / (material.map?.repeat.x || 1)) };
    shader.uniforms.uSoil = { value: new THREE.Color(soil) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        varying float vFoot;
        varying float vWall;
        varying vec3 vShade;
        /** Only on joined pieces of a wall: how high the ground is there, and a mark that they share one shade. */
        attribute vec2 aPlace;
        /** How much smoke has settled here. */
        attribute float aSoot;
        varying float vSoot;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vFoot = position.y - aPlace.x;
        vSoot = aSoot;
        vWall = 1.0 - abs(normal.y);
        vec2 home = modelMatrix[3].xz;
        #ifdef USE_INSTANCING
          home += instanceMatrix[3].xz;
        #endif
        float one = fract(sin(dot(home, vec2(12.9898, 78.233))) * 43758.5453);
        float two = fract(one * 57.31);
        vShade = mix((0.92 + one * 0.14) * vec3(1.0 + two * 0.04, 1.0, 1.02 - two * 0.09), vec3(0.98), aPlace.y);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec3 uSoil;
        uniform sampler2D uDecay;
        uniform vec3 uWorn;
        varying float vSoot;
        varying float vFoot;
        varying float vWall;
        varying vec3 vShade;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float grain = dot(diffuseColor.rgb, vec3(0.4));
        diffuseColor.rgb *= vShade;
        #ifdef STREAKS
          if (uWorn.x > 0.0) {
            // In steps of land, not of the picture, and different for every house.
            vec2 there = vMapUv * uWorn.z;
            vec3 old = texture2D(uDecay, there * 0.42 + vShade.zy * 9.0).rgb;
            float off = 0.0;
            if (uWorn.y > 0.0 && vWall > 0.5) {
              off = smoothstep(0.5, 0.56, old.g) * uWorn.y;
              // Where the coat has come off, the courses of mud brick show.
              float row = vFoot * 10.5;
              vec2 joint = abs(fract(vec2(there.x * 4.6 + 0.5 * floor(row), row)) - 0.5);
              float gap = max(smoothstep(0.43, 0.48, joint.x), smoothstep(0.36, 0.44, joint.y));
              vec3 clay = vec3(0.4, 0.25, 0.155) * (0.6 + grain * 0.75) * (1.0 - gap * 0.45);
              diffuseColor.rgb = mix(diffuseColor.rgb, clay, off);
              diffuseColor.rgb *= 1.0 - 0.4 * smoothstep(0.44, 0.5, old.g) * (1.0 - smoothstep(0.5, 0.56, old.g)) * uWorn.y;
            }
            diffuseColor.rgb *= 1.0 - 0.62 * old.r * uWorn.x * (1.0 - off);
            float black = clamp(vSoot * (0.75 + old.b * 0.9), 0.0, 1.0);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.035, 0.026, 0.02), black * black * 0.8);
            // Sun and rain have changed the colour in broad patches.
            diffuseColor.rgb *= mix(vec3(0.86, 0.83, 0.8), vec3(1.2, 1.17, 1.1), smoothstep(0.2, 0.75, old.b * 0.5 + old.g * 0.5));
          }
        #endif
        float mud = (1.0 - smoothstep(0.04, 0.24 + grain * 0.55, vFoot)) * step(0.5, vWall);
        diffuseColor.rgb = mix(diffuseColor.rgb, uSoil * (0.5 + grain), mud * 0.62);
        // Little light gets down to where the wall meets the ground.
        diffuseColor.rgb *= 1.0 - 0.42 * vWall * pow(1.0 - clamp(vFoot / 0.5, 0.0, 1.0), 2.0);`);
  };
  return material;
}

/** Roofs of straw and boards: bleached on one spot, grey and dark with old rain on the next. */
export function sunworn(material: THREE.MeshLambertMaterial, deep = 1): THREE.MeshLambertMaterial {
  lamplit(material);
  material.onBeforeCompile = (shader) => {
    glow(shader);
    shader.uniforms.uDecay = { value: (decay ??= wear()) };
    shader.uniforms.uDeep = { value: deep };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uDecay;\nuniform float uDeep;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float grain = dot(diffuseColor.rgb, vec3(0.4));
        diffuseColor.rgb *= 0.62 + grain * 0.95;
        #ifdef LAMPS
          vec3 old = texture2D(uDecay, vSpot.xz * 0.21 + vSpot.y * 0.13).rgb;
          float wet = smoothstep(0.62, 0.22, old.g * 0.6 + old.b * 0.4) * uDeep;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(grain) * vec3(0.62, 0.53, 0.42), wet * 0.62);
        #endif`);
  };
  material.customProgramCacheKey = () => 'sunworn';
  return material;
}
