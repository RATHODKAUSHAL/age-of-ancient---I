import { SCENE_FILES } from './sceneFiles';

const VERTEX = 'attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }';
const FRAGMENT = `
precision highp float;
uniform vec2 size, pointer;
uniform float time;
uniform sampler2D art, motion;
const float SHAPE = 1672.0 / 941.0;
// From the lower left corner of the picture.
const vec2 SUN = vec2(0.4785, 0.577);

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float stroke(vec2 p, vec2 a, vec2 b, float wide) {
  vec2 d = b - a;
  return smoothstep(wide, wide * 0.35, length(p - a - d * clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0)));
}
/** A flock on its way across the evening sky. */
float birds(vec2 q) {
  float o = 0.0;
  for (int i = 0; i < 11; i++) {
    float n = float(i), k = abs(n - 4.0);
    vec2 at = vec2(1.15 - fract(time / 95.0 + 0.42) * 1.0 + k * 0.017 + hash(vec2(n, 3.0)) * 0.012, 0.79 - n * 0.008 + k * 0.006 + sin(time * 0.31 + n) * 0.005);
    vec2 u = (q - at) * vec2(SHAPE, 1.0) / (0.0058 + 0.0028 * hash(vec2(n, 9.0)));
    if (dot(u, u) > 4.0) continue;
    // They beat their wings for a while, and then glide.
    float beat = sin(time * 6.5 + n * 1.7) * smoothstep(-0.3, 0.4, sin(time * 0.6 + n * 2.1)) * 0.55 + 0.18;
    u.x = abs(u.x);
    o = max(o, max(stroke(u, vec2(0.0), vec2(0.55, beat * 0.8 + 0.1), 0.2), stroke(u, vec2(0.55, beat * 0.8 + 0.1), vec2(1.25, beat * 0.7 - 0.12), 0.15)));
  }
  return o;
}

void main() {
  // The picture covers the window. In a narrow one the palace and the boat stay in sight.
  vec2 v = gl_FragCoord.xy / size;
  float shape = size.x / size.y;
  vec2 q = v;
  if (shape < SHAPE) q.x = (v.x - 0.66) * shape / SHAPE + 0.66;
  else q.y = (v.y - 0.4) * SHAPE / shape + 0.4;
  // A slow breath of the camera.
  q = (q - vec2(0.55, 0.5)) * (0.972 - 0.008 * sin(time * 0.09)) + vec2(0.55, 0.5);

  float near = texture2D(motion, q).b;
  vec2 far = q + (pointer * vec2(0.0055, 0.0035) + vec2(sin(time * 0.13) * 0.0018, 0.0)) * (near - 0.3);
  vec3 m = texture2D(motion, far).rgb;
  vec2 s = far;

  // Leaves and banners in gusts of wind.
  float gust = 0.45 + 0.55 * noise(vec2(time * 0.35 - far.x * 2.0, 3.0));
  s += vec2(sin(time * 1.3 + far.y * 21.0 + far.x * 9.0), 0.45 * sin(time * 1.7 + far.x * 26.0)) * 0.0021 * gust * m.g;

  // Ripples run towards the shore and lie closer together further away.
  float deep = clamp((0.42 - far.y) / 0.42, 0.02, 1.0);
  vec2 w = vec2(far.x * 34.0 / (0.35 + deep), 9.0 / (deep + 0.09));
  float wave = noise(w + vec2(time * 0.5, time * 1.1)) + 0.6 * noise(w * 2.3 + vec2(-time * 0.7, time * 1.6)) - 0.8;
  s += vec2(wave * 0.0042, wave * 0.0030) * (0.3 + deep) * m.r;

  vec3 c = texture2D(art, s).rgb;

  // Clouds drift. Two copies take turns, so that neither moves far.
  float sky = 1.0 - smoothstep(0.004, 0.10, m.b);
  if (sky > 0.0) {
    float t = time * 0.035;
    float a = fract(t), b = fract(t + 0.5);
    vec2 way = vec2(-0.020, 0.0015);
    vec3 drift = mix(texture2D(art, far + way * (a - 0.5)).rgb, texture2D(art, far + way * (b - 0.5)).rgb, abs(a * 2.0 - 1.0));
    c = mix(c, drift, sky * smoothstep(0.05, 0.12, length((far - SUN) * vec2(SHAPE, 1.0))));
  }
  c = mix(c, vec3(0.16, 0.09, 0.09), birds(far) * sky * 0.85);

  // Sparks of the sun on the water, below the sun.
  float path = exp(-pow((far.x - SUN.x + 0.004) / (0.018 + deep * 0.05), 2.0));
  float spark = smoothstep(0.78, 0.98, noise(vec2(far.x * 170.0, 26.0 / (deep + 0.07)) + vec2(time * 0.8, time * 2.3)));
  c += vec3(1.0, 0.62, 0.26) * spark * m.r * (path * 0.75 + 0.07);

  // The sun breathes, and its rays turn slowly.
  vec2 d = (far - SUN) * vec2(SHAPE, 1.0);
  float r = length(d);
  float turn = atan(d.y, d.x);
  float rays = noise(vec2(turn * 5.0 + time * 0.05, time * 0.08)) * noise(vec2(turn * 11.0 - time * 0.04, 4.0));
  c += vec3(1.0, 0.56, 0.22) * (exp(-r * 9.0) * (0.13 + 0.04 * sin(time * 0.5)) + rays * exp(-r * 2.9) * 0.30) * (1.0 - near * 0.5);

  // Warm haze over the far town and the river.
  float haze = smoothstep(0.16, 0.0, abs(far.y - 0.42)) * noise(vec2(far.x * 5.0 - time * 0.04, far.y * 12.0 + time * 0.02));
  c = mix(c, vec3(1.0, 0.64, 0.36), haze * 0.13 * (1.0 - near));

  vec2 e = v - 0.5;
  c *= 1.0 - dot(e, e) * 0.35;
  c += (hash(gl_FragCoord.xy + fract(time) * 60.0) - 0.5) * 0.014;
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

/** Brings the harbour to life on `canvas`. Calls `onReady` with the first picture. Returns how to stop. */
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
    const pictures = await Promise.all([picture(SCENE_FILES.art), picture(SCENE_FILES.motion)]);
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
    pictures.forEach((image, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.uniform1i(gl.getUniformLocation(program, ['art', 'motion'][i]), i);
    });
    const at = Object.fromEntries(['size', 'pointer', 'time'].map((n) => [n, gl.getUniformLocation(program, n)]));

    let drawn = -Infinity;
    let shown = false;
    const draw = (now: number) => {
      handle = requestAnimationFrame(draw);
      if (now - drawn < 1000 / RATE - 4) return;
      drawn = now;
      const [w, h] = [Math.max(1, canvas.clientWidth), Math.max(1, canvas.clientHeight)];
      // Hardly finer than the picture itself, so that big screens stay smooth.
      const scale = Math.min(1, 1920 / w);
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
