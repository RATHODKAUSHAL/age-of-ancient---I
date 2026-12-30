import { SCENE_FILES } from './sceneFiles';

/** Where the river begins, from the bottom of the picture. bake.mjs prints this and the hearths. */
const WATER = 0.2538;

const VERTEX = 'attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }';
const FRAGMENT = `
precision highp float;
uniform vec2 size, pointer;
uniform float time;
uniform sampler2D city, mask, boat;
const float WATER = ${WATER};
const vec2 SUN = vec2(0.385, 0.497);

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float cloud(vec2 p) { return noise(p) * 0.5 + noise(p * 2.1 + 7.0) * 0.27 + noise(p * 4.3 + 3.0) * 0.15 + noise(p * 9.1) * 0.08; }

vec3 sky(vec2 q) {
  float h = clamp((q.y - 0.36) / 0.64, 0.0, 1.0);
  vec3 c = mix(vec3(0.98, 0.62, 0.30), vec3(0.80, 0.36, 0.25), smoothstep(0.0, 0.26, h));
  c = mix(c, vec3(0.36, 0.25, 0.34), smoothstep(0.18, 0.55, h));
  c = mix(c, vec3(0.07, 0.12, 0.20), smoothstep(0.45, 1.0, h));
  vec2 d = (q - SUN) * vec2(1.78, 1.0);
  float r = length(d);
  c += vec3(1.0, 0.55, 0.22) * (0.55 * exp(-r * 4.2) + 0.5 * exp(-r * 13.0));
  c = mix(c, vec3(1.0, 0.92, 0.70), smoothstep(0.041, 0.036, r));
  // Long evening clouds, bright where they face the sun.
  vec2 k = vec2(q.x * 3.0 - time * 0.009, q.y * 11.0);
  float n = cloud(k);
  float cover = smoothstep(0.47, 0.76, n) * smoothstep(0.40, 0.55, q.y);
  float edge = clamp((n - cloud(k + vec2(0.12, 0.35))) * 3.2 + 0.5, 0.0, 1.0);
  c = mix(c, mix(vec3(0.27, 0.17, 0.23), vec3(1.0, 0.58, 0.33), edge * (1.05 - h * 0.7)), cover * 0.82);
  // The first stars.
  vec2 s = floor(q * vec2(210.0, 118.0));
  float star = step(0.9965, hash(s)) * smoothstep(0.5, 0.95, h) * (1.0 - cover);
  return c + star * (0.35 + 0.3 * sin(time * 1.7 + hash(s + 3.0) * 40.0)) * smoothstep(0.5, 0.1, length(fract(q * vec2(210.0, 118.0)) - 0.5));
}

float hearth(vec2 q, vec2 at, float seed) {
  float up = (q.y - at.y) / 0.24;
  if (up < 0.0 || up > 1.0) return 0.0;
  float bend = up * up * 0.05 + (noise(vec2(up * 4.0 - time * 0.22, seed)) - 0.5) * 0.05 * up;
  float wide = 0.003 + up * 0.021;
  float x = (q.x - at.x - bend) / wide;
  return exp(-x * x) * (1.0 - up) * smoothstep(0.0, 0.06, up) * (0.35 + 0.65 * noise(vec2(q.x * 90.0, q.y * 34.0 - time * 0.9 + seed)));
}

vec3 land(vec2 q) {
  vec3 behind = sky(q + pointer * vec2(0.006, 0.003));
  float soft = texture2D(mask, q).g;
  float gust = 0.55 + 0.45 * sin(time * 0.31 + q.x * 5.0);
  vec2 s = q + vec2(sin(time * 1.25 + q.x * 34.0 + q.y * 12.0) * 0.0011, sin(time * 1.7 + q.x * 60.0) * 0.0006) * gust * step(0.2, soft);
  vec4 c = texture2D(city, s);
  vec3 lit = texture2D(mask, q).rrr;
  // The picture's colour is already multiplied by its cover.
  vec3 o = behind * (1.0 - c.a) + c.rgb;
  float flicker = 0.78 + 0.22 * noise(vec2(time * 5.0, floor(q.x * 26.0) * 7.0)) + 0.10 * sin(time * 11.0 + floor(q.x * 26.0));
  o += vec3(1.0, 0.47, 0.13) * lit * flicker * 0.62;
  float puff = hearth(q, vec2(0.6022, 0.44), 1.0) + hearth(q, vec2(0.7453, 0.665), 5.0) + hearth(q, vec2(0.8461, 0.534), 9.0);
  o = mix(o, vec3(0.66, 0.50, 0.45), clamp(puff * 0.5, 0.0, 0.5));
  // Warm haze over the low ground.
  float mist = smoothstep(0.17, 0.0, abs(q.y - 0.37)) * noise(vec2(q.x * 4.0 - time * 0.03, q.y * 9.0));
  return mix(o, vec3(1.0, 0.62, 0.38), mist * 0.20);
}

vec4 ship(vec2 q, float line) {
  vec2 at = vec2(1.22 - fract(time / 150.0 + 0.30) * 1.5, line + sin(time * 0.8) * 0.0012);
  float lean = sin(time * 0.6) * 0.012;
  vec2 u = (q - at) / vec2(0.118, 0.168);
  u.x += u.y * lean;
  u += vec2(0.5, 0.125);
  if (u.x < 0.0 || u.x > 1.0 || u.y < 0.0 || u.y > 1.0) return vec4(0.0);
  return texture2D(boat, vec2(1.0 - u.x, u.y));
}

void main() {
  // The picture covers the window and stands on its lower edge.
  float shape = size.x / size.y;
  vec2 q = gl_FragCoord.xy / size;
  float narrow = clamp((1.5 - shape) / 1.0, 0.0, 1.0);
  if (shape < 16.0 / 9.0) q.x = mix(0.5, 0.68, narrow) + (q.x - 0.5) * shape * 9.0 / 16.0;
  else q.y *= 16.0 / 9.0 / shape;
  q = (q - vec2(0.5, 0.3)) * 0.985 + vec2(0.5, 0.3) + pointer * vec2(-0.004, 0.0);

  vec3 c;
  const float LINE = 0.125;
  if (q.y > WATER) c = land(q);
  else {
    float deep = (WATER - q.y) / WATER;
    // Ripples lie closer together further away.
    float far = 1.0 / (deep + 0.06);
    vec2 w = vec2(q.x * 9.0 * (0.35 + far * 0.16), far * 5.2);
    float a = noise(w * vec2(1.0, 2.2) + vec2(time * 0.35, time * 0.9)) - 0.5;
    float b = noise(w * vec2(2.7, 5.1) + vec2(-time * 0.5, time * 1.3)) - 0.5;
    float wave = a + b * 0.6;
    vec2 m = vec2(q.x + wave * 0.018 * (0.15 + deep), WATER + (WATER - q.y) * 1.25 + (0.002 + wave * 0.05 * deep));
    c = land(m) * mix(vec3(0.80, 0.74, 0.72), vec3(0.42, 0.50, 0.56), deep);
    c = mix(c, vec3(0.035, 0.10, 0.12), 0.12 + 0.46 * deep * (0.7 + a));
    float path = exp(-pow((q.x - SUN.x) / (0.035 + deep * 0.10), 2.0));
    c += vec3(1.0, 0.62, 0.30) * path * smoothstep(0.12, 0.62, wave) * 1.1;
    c += vec3(1.0, 0.70, 0.45) * smoothstep(0.50, 0.75, wave) * 0.22;
    c *= smoothstep(0.0, 0.02, deep) * 0.45 + 0.55;
    vec4 r = ship(vec2(q.x + wave * 0.012, 2.0 * LINE - q.y + wave * 0.012), LINE);
    if (q.y < LINE) c = mix(c, r.rgb * 0.45, r.a * 0.62 * smoothstep(0.0, LINE, q.y));
  }
  vec4 s = ship(q, LINE);
  if (q.y > LINE - 0.004) c = c * (1.0 - s.a) + s.rgb;
  // Darker corners and a little grain, like an old plate.
  vec2 v = gl_FragCoord.xy / size - 0.5;
  c *= 1.0 - dot(v, v) * 0.75;
  c += (hash(gl_FragCoord.xy + fract(time) * 60.0) - 0.5) * 0.022;
  gl_FragColor = vec4(c, 1.0);
}`;

/** Pictures drawn per second. Enough for water, and light work for a small graphics chip. */
const RATE = 30;

async function picture(url: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

/** Brings the city to life on `canvas`. Calls `onReady` with the first picture. Returns how to stop. */
export function playScene(canvas: HTMLCanvasElement, onReady: () => void): () => void {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, powerPreference: 'low-power' });
  if (!gl) return () => {};
  let handle = 0;
  let stopped = false;
  const pointer = { x: 0, y: 0, toX: 0, toY: 0 };
  const onMove = (e: PointerEvent) => {
    pointer.toX = (e.clientX / innerWidth) * 2 - 1;
    pointer.toY = 1 - (e.clientY / innerHeight) * 2;
  };

  const start = async () => {
    const [city, mask, boat] = await Promise.all([picture(SCENE_FILES.city), picture(SCENE_FILES.mask), picture(SCENE_FILES.boat)]);
    if (stopped) return;
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(shader) ?? 'The scene could not be drawn');
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const p = gl.getAttribLocation(program, 'p');
    gl.enableVertexAttribArray(p);
    gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    [city, mask, boat].forEach((image, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.uniform1i(gl.getUniformLocation(program, ['city', 'mask', 'boat'][i]), i);
    });
    const at = Object.fromEntries(['size', 'pointer', 'time'].map((n) => [n, gl.getUniformLocation(program, n)]));

    let drawn = -Infinity;
    let shown = false;
    const draw = (now: number) => {
      handle = requestAnimationFrame(draw);
      if (now - drawn < 1000 / RATE - 4) return;
      drawn = now;
      const [w, h] = [Math.max(1, canvas.clientWidth), Math.max(1, canvas.clientHeight)];
      // Never finer than 1600 across: the eye does not miss it, and big screens stay smooth.
      const scale = Math.min(1, 1600 / w);
      if (canvas.width !== Math.round(w * scale) || canvas.height !== Math.round(h * scale)) {
        canvas.width = Math.round(w * scale);
        canvas.height = Math.round(h * scale);
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
      pointer.x += (pointer.toX - pointer.x) * 0.06;
      pointer.y += (pointer.toY - pointer.y) * 0.06;
      gl.uniform2f(at.size, canvas.width, canvas.height);
      gl.uniform2f(at.pointer, pointer.x, pointer.y);
      gl.uniform1f(at.time, still ? 20 : (now / 1000) % 3000);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (!shown) {
        shown = true;
        onReady();
      }
      if (still) cancelAnimationFrame(handle);
    };
    handle = requestAnimationFrame(draw);
  };
  if (!still) addEventListener('pointermove', onMove);
  start().catch((e) => console.warn('The moving scene is off, the still picture stays', e));
  return () => {
    stopped = true;
    cancelAnimationFrame(handle);
    removeEventListener('pointermove', onMove);
  };
}
