import * as THREE from 'three';

/** The low sun, shared by everything that shows it: water, cloth, skin and the sky. */
export const lowSun = {
  /** 0 by day and at night, 1 while the sun stands on the horizon. */
  gold: { value: 0 },
  /** The way to the sun, in the space of the world. */
  way: { value: new THREE.Vector3(0, 1, 0) },
  /** Its colour, with how strong it shines. */
  tone: { value: new THREE.Color('#ffffff') },
};

/**
 * The look of the whole picture: soft bright parts, deeper shade that leans to blue, light that leans to gold, and greens as dry as the land.
 * It is part of every material, so it costs next to nothing and works on every graphics level.
 */
const LOOK = /* glsl */ `
vec3 CustomToneMapping( vec3 color ) {
  color = max(color * toneMappingExposure, 0.0);
  float light = dot(color, vec3(0.2126, 0.7152, 0.0722));
  // Grass and leaves here are never as green as paint.
  float green = max(0.0, color.g - max(color.r, color.b));
  color += vec3(0.4, -0.18, -0.02) * green;
  color.r += 0.5 * max(0.0, min(color.g, color.b) - color.r);
  color = mix(vec3(light), color, 0.96);
  // More depth between light and shade.
  color *= 1.09 * (light + 0.07) / (light + 0.092);
  float shade = clamp(1.0 - light * 3.8, 0.0, 1.0);
  shade *= shade;
  color *= mix(vec3(1.035, 1.0, 0.94), vec3(0.95, 0.98, 1.08), shade);
  // The brightest parts roll off softly instead of being cut.
  vec3 over = max(color - 0.62, 0.0);
  return min(color, 0.62) + 0.38 * over / (over + 0.38);
}`;
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment
  .replace('vec3 CustomToneMapping( vec3 color ) { return color; }', LOOK);

const corner = /* glsl */ `
  varying vec2 vAt;
  void main() {
    vAt = position.xy * 0.5 + 0.5;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }`;
const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, more: Partial<THREE.ShaderMaterialParameters> = {}) =>
  new THREE.ShaderMaterial({ vertexShader: corner, fragmentShader, uniforms, depthTest: false, depthWrite: false, fog: false, ...more });

/**
 * Light that spills over from bright places, a warm wash from the side of the evening sun, and darker corners.
 * It copies the finished picture, works on a small version of it, and lays the result on top.
 */
export class Glow {
  private picture: THREE.FramebufferTexture | null = null;
  private small: THREE.WebGLRenderTarget[] = [];
  private camera = new THREE.Camera();
  private sheet: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private size = new THREE.Vector2();
  private bright = pass(/* glsl */ `
    varying vec2 vAt;
    uniform sampler2D uFrom;
    uniform vec2 uStep;
    uniform float uFloor;
    void main() {
      vec3 c = (texture2D(uFrom, vAt + uStep).rgb + texture2D(uFrom, vAt - uStep).rgb + texture2D(uFrom, vAt + vec2(uStep.x, -uStep.y)).rgb + texture2D(uFrom, vAt + vec2(-uStep.x, uStep.y)).rgb) * 0.25;
      c *= c;
      float light = max(c.r, max(c.g, c.b));
      gl_FragColor = vec4(c * smoothstep(uFloor, uFloor + 0.45, light), 1.0);
    }`, { uFrom: { value: null }, uStep: { value: new THREE.Vector2() }, uFloor: { value: 0.4 } });
  private blur = pass(/* glsl */ `
    varying vec2 vAt;
    uniform sampler2D uFrom;
    uniform vec2 uStep;
    void main() {
      vec3 c = texture2D(uFrom, vAt).rgb * 0.227;
      c += (texture2D(uFrom, vAt + uStep * 1.385).rgb + texture2D(uFrom, vAt - uStep * 1.385).rgb) * 0.316;
      c += (texture2D(uFrom, vAt + uStep * 3.231).rgb + texture2D(uFrom, vAt - uStep * 3.231).rgb) * 0.0703;
      gl_FragColor = vec4(c, 1.0);
    }`, { uFrom: { value: null }, uStep: { value: new THREE.Vector2() } });
  private lay = pass(/* glsl */ `
    varying vec2 vAt;
    uniform sampler2D uNear;
    uniform sampler2D uWide;
    uniform float uPower;
    uniform float uGold;
    uniform float uNight;
    uniform vec2 uSide;
    void main() {
      vec3 spill = (texture2D(uNear, vAt).rgb * 0.4 + texture2D(uWide, vAt).rgb * 0.85) * uPower;
      vec2 from = vAt - 0.5;
      // The air glows on the side where the sun stands.
      float side = dot(from, uSide) + 0.42;
      spill += vec3(1.0, 0.5, 0.18) * uGold * smoothstep(0.1, 1.1, side) * 0.34;
      float edge = smoothstep(0.1, 0.72, dot(from, from)) * (0.34 + 0.12 * uNight);
      // One part in 255 of grain hides the steps in wide soft light.
      spill += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
      gl_FragColor = vec4(max(spill, 0.0), edge);
    }`, { uNear: { value: null }, uWide: { value: null }, uPower: { value: 0.4 }, uGold: { value: 0 }, uNight: { value: 0 }, uSide: { value: new THREE.Vector2() } }, {
    transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  });

  constructor() {
    const triangle = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.sheet = new THREE.Mesh(triangle, this.lay);
    this.sheet.frustumCulled = false;
  }

  /** Whether the size of the picture has changed. */
  private fit(renderer: THREE.WebGLRenderer): boolean {
    const { x, y } = renderer.getDrawingBufferSize(this.size);
    if (this.picture?.image.width === x && this.picture.image.height === y) return false;
    this.drop();
    this.picture = new THREE.FramebufferTexture(x, y);
    this.picture.minFilter = this.picture.magFilter = THREE.LinearFilter;
    const target = (part: number) => new THREE.WebGLRenderTarget(Math.max(1, Math.round(x / part)), Math.max(1, Math.round(y / part)), { depthBuffer: false });
    this.small = [target(4), target(4), target(12), target(12)];
    return true;
  }

  private draw(renderer: THREE.WebGLRenderer, material: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null, from?: THREE.Texture, x = 0, y = 0) {
    if (from) {
      material.uniforms.uFrom.value = from;
      material.uniforms.uStep.value.set(x, y);
    }
    this.sheet.material = material;
    renderer.setRenderTarget(to);
    renderer.render(this.sheet, this.camera);
  }

  /** Works out anew where light spills over. */
  private spill(renderer: THREE.WebGLRenderer, night: number, gold: number) {
    const { picture, small: [a, b, c, d] } = this;
    renderer.copyFramebufferToTexture(picture!);
    this.bright.uniforms.uFloor.value = 0.42 - gold * 0.14 - night * 0.22;
    this.draw(renderer, this.bright, a, picture!, 1 / this.size.x, 1 / this.size.y);
    this.draw(renderer, this.blur, b, a.texture, 1 / a.width, 0);
    this.draw(renderer, this.blur, a, b.texture, 0, 1 / a.height);
    this.draw(renderer, this.blur, c, a.texture, 1.4 / c.width, 0);
    this.draw(renderer, this.blur, d, c.texture, 0, 1.4 / c.height);
    this.draw(renderer, this.blur, c, d.texture, 2.4 / c.width, 0);
    this.draw(renderer, this.blur, d, c.texture, 0, 2.4 / c.height);
  }

  /**
   * Call it right after the world has been drawn. `side` is where on the screen the sun would stand.
   * Soft light may lag a frame behind, so `anew` is needed only every other time.
   */
  render(renderer: THREE.WebGLRenderer, side: THREE.Vector2, night: number, gold: number, anew = true) {
    const clears = renderer.autoClear;
    renderer.autoClear = false;
    if (this.fit(renderer) || anew) this.spill(renderer, night, gold);
    const { lay, small: [a, , , d] } = this;
    const u = lay.uniforms;
    u.uNear.value = a.texture;
    u.uWide.value = d.texture;
    u.uPower.value = 0.16 + gold * 0.36 + night * 0.45;
    u.uGold.value = gold;
    u.uNight.value = night;
    u.uSide.value.copy(side);
    this.draw(renderer, lay, null);
    renderer.autoClear = clears;
  }

  private drop() {
    this.picture?.dispose();
    this.picture = null;
    for (const t of this.small) t.dispose();
    this.small = [];
  }

  dispose() {
    this.drop();
    for (const m of [this.bright, this.blur, this.lay]) m.dispose();
    this.sheet.geometry.dispose();
  }
}
