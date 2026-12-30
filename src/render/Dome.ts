import * as THREE from 'three';

/** The sky as somebody on the ground sees it: haze at the horizon, drifting clouds, the sun or moon, and stars. */
export class Dome {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

  constructor() {
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false,
      uniforms: { uAir: { value: new THREE.Color() }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uLight: { value: new THREE.Color() }, uNight: { value: 0 }, uGold: { value: 0 }, uWet: { value: 0 }, uTime: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec3 vWay;
        void main() {
          vWay = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          // Behind everything else.
          gl_Position.z = gl_Position.w * 0.99999;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vWay;
        uniform vec3 uAir;
        uniform vec3 uSun;
        uniform vec3 uLight;
        uniform float uNight;
        uniform float uGold;
        uniform float uWet;
        uniform float uTime;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        float grain(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
        }
        void main() {
          vec3 way = normalize(vWay);
          float up = max(way.y, 0.0);
          vec3 high = mix(mix(vec3(0.115, 0.27, 0.55), vec3(0.25, 0.32, 0.37), uWet), vec3(0.006, 0.011, 0.035), uNight);
          float toward = dot(normalize(way.xz + 1e-4), normalize(uSun.xz + 1e-4)) * 0.5 + 0.5;
          high = mix(high, vec3(0.13, 0.115, 0.27), uGold * 0.85);
          vec3 sky = mix(uAir, high, 1.0 - exp(-up * mix(4.2, 2.6, uGold)));
          // Gold where the sun goes down, rose on the other side.
          vec3 ember = mix(vec3(0.46, 0.2, 0.17), vec3(0.92, 0.36, 0.09), toward * toward);
          sky = mix(sky, ember, uGold * exp(-up * 3.4) * (0.35 + 0.6 * toward));
          float near = max(dot(way, uSun), 0.0);
          vec3 lamp = uLight * (1.0 - uWet * 0.85);
          sky += lamp * (pow(near, 6.0) * 0.12 * (1.0 - uNight) + pow(near, 60.0) * 0.16) * (1.0 - uGold * 0.7);
          sky += lamp * uGold * vec3(0.5, 0.32, 0.2) * (pow(near, 14.0) * 0.3 + pow(near, 220.0) * 1.2);
          sky += lamp * smoothstep(0.9993, 0.9996, near) * mix(2.4, 0.9, uNight);
          if (uNight > 0.3 && up > 0.03) {
            vec2 at = way.xz / (up + 0.35) * 70.0;
            float star = hash(floor(at));
            vec2 in1 = fract(at) - 0.5;
            sky += vec3(0.8, 0.86, 1.0) * step(0.988, star) * smoothstep(0.16, 0.02, length(in1)) * (uNight - 0.3) * (1.0 - uWet) * smoothstep(0.03, 0.25, up);
          }
          if (up > 0.015) {
            vec2 at = way.xz / (up + 0.12) * 1.5 + uTime * vec2(0.006, -0.003);
            float c = grain(at) * 0.52 + grain(at * 2.3 + 4.0) * 0.27 + grain(at * 5.1) * 0.14 + grain(at * 11.0) * 0.07;
            float thick = smoothstep(mix(0.54, 0.28, uWet), mix(0.82, 0.62, uWet), c) * smoothstep(0.015, 0.16, up);
            vec3 white = mix(uAir * 0.55 + uLight * 0.4, uAir * 0.75, uWet) * mix(1.0, 0.35, uNight * (1.0 - uGold));
            // Lit from below at sunset.
            white = mix(white, mix(vec3(0.42, 0.2, 0.2), vec3(0.86, 0.36, 0.13), toward), uGold * 0.85);
            sky = mix(sky, white * (1.1 - c * 0.35), thick * 0.82);
          }
          gl_FragColor = vec4(sky, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 1.5;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
