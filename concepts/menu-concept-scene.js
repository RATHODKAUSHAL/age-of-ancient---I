// The city behind the main menu, built from the game's own photographed surfaces. bake.mjs opens this page and stores what it draws.
import * as THREE from 'three';
import { Water } from 'three/addons/objects/Water.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const W = Number(new URLSearchParams(location.search).get('w') ?? 1920);
const H = W * 9 / 16;
let seed = 77;
const rnd = (a = 0, b = 1) => {
  seed = (seed * 16807) % 2147483647;
  return a + (seed / 2147483647) * (b - a);
};
const pick = (list) => list[Math.floor(rnd(0, list.length))];
const loader = new THREE.TextureLoader();
const load = async (name, color = true) => {
  const t = await loader.loadAsync(`/textures/${name}.webp`);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  return t;
};
const T = {};
for (const n of ['mud', 'mudbrick', 'brick', 'plaster', 'stonewall', 'planks', 'thatch', 'rock']) T[n] = await load(n);
for (const n of ['mud', 'mudbrick', 'brick', 'plaster', 'stonewall', 'planks', 'thatch']) T[`${n}-bump`] = await load(`${n}-bump`, false);

const mats = new Map();
const mat = (name, tint = '#ffffff', extra = {}) => {
  const key = name + tint + JSON.stringify(extra);
  if (!mats.has(key)) mats.set(key, new THREE.MeshStandardMaterial({ map: T[name], normalMap: T[`${name}-bump`] ?? null, normalScale: new THREE.Vector2(0.9, 0.9), color: tint, roughness: 0.95, ...extra }));
  return mats.get(key);
};
const DARK = new THREE.MeshStandardMaterial({ color: '#150c08', roughness: 1 });
const LEAF = new THREE.MeshStandardMaterial({ color: '#4d5a2a', roughness: 0.8, side: THREE.DoubleSide });
const DRY = new THREE.MeshStandardMaterial({ color: '#8a7442', roughness: 0.9, side: THREE.DoubleSide });
const FLAME = new THREE.MeshBasicMaterial({ color: '#ffc26a' });
const moves = new Set([LEAF, DRY]);

const scene = new THREE.Scene();
const add = (geometry, material, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  scene.add(m);
  return m;
};
/** A box whose picture keeps its size, `per` world units to one repeat. Edges are worn a little out of true. */
function box(w, h, d, material, x, y, z, per = 4, worn = 0.05) {
  const g = new THREE.BoxGeometry(w, h, d, Math.ceil(w), Math.ceil(h), Math.ceil(d));
  const p = g.attributes.position;
  const uv = g.attributes.uv;
  const nor = g.attributes.normal;
  const off = rnd(0, 5);
  for (let i = 0; i < p.count; i++) {
    const [a, b, c] = [p.getX(i), p.getY(i), p.getZ(i)];
    if (Math.abs(nor.getX(i)) > 0.5) uv.setXY(i, c / per + off, b / per);
    else if (Math.abs(nor.getY(i)) > 0.5) uv.setXY(i, a / per + off, c / per);
    else uv.setXY(i, a / per + off, b / per);
    const s = (n) => Math.sin(n * 12.9898 + (x + a) * 3.1 + (y + b) * 2.3 + (z + c) * 1.7) * worn;
    p.setXYZ(i, a + s(1), b + s(2) * 0.6, c + s(3));
  }
  g.computeVertexNormals();
  return add(g, material, x, y + h / 2, z);
}

const ground = (x, z) => (z > 4 ? -0.6 : z > -1 ? (4 - z) * 0.32 : z > -6 ? 1.6 + (-1 - z) * 0.075 : Math.min(1.975 + (-6 - z) * 0.2, 9)) + Math.sin(x * 0.7 + z) * 0.08;
const lamps = [];
const smoke = [];
const lamp = (x, y, z, size = 1) => {
  add(new THREE.SphereGeometry(0.1 * size, 8, 6).scale(0.8, 1.5, 0.8), FLAME, x, y, z).castShadow = false;
  lamps.push([x, y, z, size]);
};

function opening(x, y, z, w, h, lit) {
  add(new THREE.BoxGeometry(w, h, 0.3), lit ? new THREE.MeshBasicMaterial({ color: '#ff7a1c' }) : DARK, x, y + h / 2, z - 0.1).castShadow = false;
  add(new THREE.BoxGeometry(w + 0.35, 0.16, 0.3), mat('planks', '#8d6a4a'), x, y + h + 0.06, z + 0.06);
  if (lit) lamps.push([x, y + h / 2, z + 0.5, 0.8]);
}
const PLASTERS = [['mudbrick', '#f2d9bd'], ['mudbrick', '#d8b592'], ['mud', '#e8c6a0'], ['plaster', '#e9d2b4'], ['plaster', '#cfa67e'], ['brick', '#c9a284'], ['mudbrick', '#c79a75']];
const CLOTHS = ['#a23b22', '#1f6a6b', '#c98a2b', '#6d2b2b', '#d8c6a0'];

function house(x, z, w, d, h, detail = 1, y = ground(x, z)) {
  const [name, tint] = pick(PLASTERS);
  const m = mat(name, tint);
  box(w, h + 1, d, m, x, y - 1, z, 3.6);
  const front = z + d / 2;
  const top = y + h;
  // A parapet around a flat roof of trodden earth.
  for (const [pw, pd, px, pz] of [[w + 0.12, 0.28, 0, d / 2 - 0.1], [w + 0.12, 0.28, 0, -d / 2 + 0.1], [0.28, d, -w / 2 + 0.1, 0], [0.28, d, w / 2 - 0.1, 0]]) box(pw, 0.55, pd, m, x + px, top - 0.05, z + pz, 3.6);
  for (let i = -w / 2 + 0.4; i < w / 2 - 0.2; i += 0.62) {
    const beam = add(new THREE.CylinderGeometry(0.085, 0.1, 0.7, 7).rotateX(Math.PI / 2), mat('planks', '#7a5638'), x + i, top - 0.35, front + 0.15);
    beam.rotation.y = rnd(-0.1, 0.1);
  }
  const floors = Math.max(1, Math.round(h / 2.7));
  for (let f = 0; f < floors; f++) {
    for (let i = -w / 2 + 0.9; i < w / 2 - 0.6; i += rnd(1.2, 1.9)) {
      if (rnd() < 0.3) continue;
      if (f === 0 && rnd() < 0.4) opening(x + i, y, front, 0.85, 1.7, rnd() < 0.3);
      else opening(x + i, y + f * 2.6 + 1.25, front, 0.5, 0.65, rnd() < 0.24);
    }
  }
  if (rnd() < 0.42 * detail) {
    // A shade of cloth on poles.
    const cw = Math.min(w * 0.6, 2.6);
    const g = new THREE.PlaneGeometry(cw, 1.7, 12, 8);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, -Math.sin((p.getX(i) / cw + 0.5) * Math.PI) * 0.24 - Math.cos(p.getY(i) * 1.6) * 0.12);
    g.rotateX(-Math.PI / 2 + 0.28);
    g.computeVertexNormals();
    add(g, mat('plaster', pick(CLOTHS), { side: THREE.DoubleSide, normalMap: null }), x, top + 1.7, z);
    for (const s of [-1, 1]) for (const b of [-0.8, 0.8]) add(new THREE.CylinderGeometry(0.04, 0.05, 1.9), mat('planks', '#6f5034'), x + s * cw * 0.48, top + 0.8, z + b);
  } else if (rnd() < 0.35) box(w * 0.45, 1.9, d * 0.5, m, x + rnd(-0.2, 0.2) * w, top - 0.1, z - d * 0.15, 3.6);
  if (rnd() < 0.4 * detail) {
    const l = add(new THREE.BoxGeometry(0.08, h * 1.12, 0.08), mat('planks', '#8b6844'), x + w * 0.3, y + h * 0.52, front + 0.42);
    const r = l.clone();
    r.position.x += 0.45;
    scene.add(r);
    l.rotation.x = r.rotation.x = -0.13;
    for (let i = 0.4; i < h; i += 0.42) add(new THREE.BoxGeometry(0.45, 0.06, 0.06), mat('planks', '#8b6844'), x + w * 0.3 + 0.22, y + i, front + 0.66 - i * 0.13);
  }
  for (let i = 0; i < 3 * detail; i++) if (rnd() < 0.5) pot(x + rnd(-0.45, 0.45) * w, y + 0.02, front + rnd(0.4, 1), rnd(0.6, 1.1));
  if (rnd() < 0.18) smoke.push([x, top + 0.6, z]);
}

const potShape = new THREE.LatheGeometry([[0, 0], [0.2, 0.02], [0.36, 0.25], [0.36, 0.42], [0.2, 0.62], [0.17, 0.7], [0.24, 0.78]].map(([a, b]) => new THREE.Vector2(a, b)), 16);
const pot = (x, y, z, s) => add(potShape, mat('mud', pick(['#b5532f', '#9a4526', '#c77a4a']), { side: THREE.DoubleSide }), x, y, z).scale.setScalar(s);

function palm(x, z, h, y = ground(x, z)) {
  const lean = rnd(-0.16, 0.16);
  const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, -0.3, 0), new THREE.Vector3(lean * h * 0.2, h * 0.5, 0), new THREE.Vector3(lean * h, h, rnd(-0.5, 0.5)));
  const trunk = new THREE.TubeGeometry(curve, 26, 0.19, 9);
  const p = trunk.attributes.position;
  const n = trunk.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const k = 0.07 * ((Math.floor(i / 10) % 2) - 0.6) + 0.12 * Math.max(0, 1 - p.getY(i));
    p.setXYZ(i, p.getX(i) + n.getX(i) * k, p.getY(i), p.getZ(i) + n.getZ(i) * k);
  }
  add(trunk, mat('thatch', '#8a6a4a'), x, y, z);
  const top = curve.getPoint(1);
  const parts = { green: [], dry: [] };
  for (let f = 0; f < 30; f++) {
    const hang = f > 23;
    const turn = f * 2.399;
    const up = hang ? rnd(-1.1, -0.7) : rnd(-0.1, 1.15);
    const length = rnd(2, 2.7) * (h / 8) ** 0.4 * (hang ? 0.75 : 1);
    const pos = [];
    const at = (t) => [Math.cos(turn) * length * t * Math.cos(up * (1 - t * 0.6)), length * (Math.sin(up) * t - 0.62 * t * t), Math.sin(turn) * length * t * Math.cos(up * (1 - t * 0.6))];
    for (let i = 2; i < 34; i++) {
      const t = i / 34;
      const a = at(t);
      const b = at(t + 0.022);
      const reach = 0.62 * Math.sin(Math.min(1, t * 1.25 + 0.12) * Math.PI * 0.92) + 0.06;
      for (const s of [-1, 1]) {
        const out = [-Math.sin(turn) * s * reach + Math.cos(turn) * reach * 0.55, -reach * rnd(0.35, 0.75), Math.cos(turn) * s * reach + Math.sin(turn) * reach * 0.55];
        pos.push(...a, ...b, a[0] + out[0], a[1] + out[1], a[2] + out[2]);
      }
      const c = at(t + 0.03);
      pos.push(a[0], a[1] - 0.025, a[2], a[0], a[1] + 0.025, a[2], ...c);
    }
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    parts[hang ? 'dry' : 'green'].push(g);
  }
  add(mergeGeometries(parts.green), LEAF, x + top.x, y + top.y, z + top.z);
  add(mergeGeometries(parts.dry), DRY, x + top.x, y + top.y, z + top.z);
}

function reeds(x0, x1, count, z0 = 3.6, tall = 1.9) {
  const pos = [];
  for (let i = 0; i < count; i++) {
    const x = rnd(x0, x1);
    const z = z0 + rnd(-0.9, 0.5);
    const h = rnd(0.45, 1) * tall;
    const [lx, w] = [rnd(-0.35, 0.45), 0.035];
    pos.push(x - w, 0, z, x + w, 0, z, x + lx * 0.4 + w * 0.7, h * 0.6, z, x - w, 0, z, x + lx * 0.4 + w * 0.7, h * 0.6, z, x + lx * 0.4 - w * 0.7, h * 0.6, z, x + lx * 0.4 - w * 0.7, h * 0.6, z, x + lx * 0.4 + w * 0.7, h * 0.6, z, x + lx, h, z);
  }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  add(g, rnd() < 0.5 ? LEAF : DRY);
}

function terrain() {
  const g = new THREE.PlaneGeometry(260, 130, 260, 130).rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  const uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const [x, z] = [p.getX(i), p.getZ(i) - 55];
    p.setXYZ(i, x, ground(x, z), z);
    uv.setXY(i, x / 7, z / 7);
  }
  g.computeVertexNormals();
  add(g, mat('mudbrick', '#a8835c'));
  // Hills far away.
  for (const [z, h, tint, k] of [[-150, 30, '#6d6070', 0.03], [-112, 17, '#70503f', 0.045]]) {
    const r = new THREE.PlaneGeometry(420, 50, 200, 24);
    const q = r.attributes.position;
    for (let i = 0; i < q.count; i++) {
      const x = q.getX(i);
      const t = q.getY(i) / 50 + 0.5;
      const ridge = h * (0.45 + 0.3 * Math.sin(x * k + z) + 0.17 * Math.sin(x * k * 2.7 + 1) + 0.05 * Math.sin(x * k * 6.1) + 0.015 * Math.sin(x * k * 15));
      q.setXYZ(i, x, t * ridge, -t * 26 + Math.sin(x * 0.4 + t * 9) * 2);
    }
    r.computeVertexNormals();
    add(r, mat('rock', tint), 0, 3, z);
  }
}

function citadel() {
  const [cx, cz] = [17, -30];
  // The platform leans inwards, in steps of baked brick.
  for (let i = 0; i < 9; i++) box(26 - i * 0.34, 1.02, 17 - i * 0.34, mat('brick', i % 3 ? '#e8cdb4' : '#cfab8e'), cx, 4.6 + i, cz, 3.4, 0.03);
  const y = 13.6;
  box(25, 0.4, 16, mat('plaster', '#d9b892'), cx, y, cz, 5);
  house(cx - 8.2, cz + 2, 6, 7, 5, 0.4, y);
  house(cx + 8.4, cz + 2, 6.4, 7, 4, 0.4, y);
  house(cx, cz - 1, 9, 8, 6.4, 0, y);
  // The pillared hall on top.
  for (let i = 0; i < 7; i++) box(0.5, 2.6, 0.5, mat('plaster', '#e6c8a0'), cx - 3 + i, y + 6.6, cz + 2, 2, 0.012);
  box(7.4, 2.6, 4, DARK, cx, y + 6.6, cz - 0.6, 4);
  box(8, 0.5, 6.6, mat('planks', '#9b704a'), cx, y + 9.2, cz, 3);
  box(8.4, 0.3, 7, mat('mud', '#d9b088'), cx, y + 9.7, cz, 3);
  for (let i = 0; i < 22; i++) box(4.4, 0.44, 0.55, mat('brick', '#e3bb98'), cx, y - 0.4 - i * 0.41, cz + 8.3 + i * 0.4, 3, 0.015);
  for (const s of [-1, 1]) {
    lamp(cx + s * 2.8, y + 1.2, cz + 8.4, 2.6);
    box(0.7, 1, 0.7, mat('stonewall', '#d8c0a0'), cx + s * 2.8, y, cz + 8.4, 2);
  }
  smoke.push([cx + 5, y + 5, cz + 2]);
}

function wall() {
  for (let x = -9; x < 48; x += 6.4) {
    if (x > 2 && x < 8) continue;
    box(6.6, 3.1, 1.5, mat('mudbrick', '#dcb48c'), x, 0.9, -4.4, 3.4);
    box(6.6, 0.8, 1.7, mat('stonewall', '#c8ac8c'), x, 0.7, -4.4, 3);
    box(6.6, 0.3, 1.8, mat('mud', '#d6ab80'), x, 4, -4.4, 3);
  }
  for (const x of [-12.4, -5.8, 2.6, 8.4, 15, 21.4, 28, 34.5]) {
    box(2.5, 4.4, 2.7, mat('mudbrick', '#e3bd96'), x, 0.8, -4, 3.4);
    for (let i = -1; i <= 1; i++) box(0.55, 0.55, 2.8, mat('mudbrick', '#d3aa82'), x + i * 0.95, 5.2, -4, 3);
  }
  box(4.2, 0.6, 1.6, mat('planks', '#7f5a3a'), 5.5, 4.2, -4.2, 3);
  lamp(4.1, 3.2, -2.5, 2.2);
  lamp(6.95, 3.2, -2.5, 2.2);
  // Steps down to the river.
  for (let i = 0; i < 9; i++) box(7.4 + i * 0.25, 0.4, 0.8, mat('brick', '#d6ab8a'), 5.5, 1.3 - i * 0.2, -1.6 + i * 0.66, 3, 0.02);
  for (let i = 0; i < 26; i++) pot(rnd(-8, 32), 0.9, rnd(-2.4, -0.2), rnd(0.7, 1.4));
  for (let i = 0; i < 16; i++) box(rnd(0.5, 0.9), rnd(0.4, 0.7), rnd(0.5, 0.8), mat(pick(['planks', 'thatch']), '#a98258'), rnd(9, 27), 0.9, rnd(-2.4, -0.6), 1.4);
}

/** A river boat with a square sail, about seven units long, drawn from the side. */
function boat() {
  const g = new THREE.PlaneGeometry(1, 1, 50, 16);
  const p = g.attributes.position;
  const uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const t = p.getX(i) * 2;
    const a = (p.getY(i) + 0.5) * Math.PI;
    const wide = 0.95 * (1 - Math.abs(t) ** 2.6);
    const keel = -0.75 * (1 - t * t * 0.9);
    const rim = 0.12 + 1.15 * Math.abs(t) ** 3.2;
    p.setXYZ(i, t * 3.7, rim + (keel - rim) * Math.sin(a), Math.cos(a) * wide);
    uv.setXY(i, t * 1.5, a * 0.6);
  }
  g.computeVertexNormals();
  add(g, mat('planks', '#a87850', { side: THREE.DoubleSide }));
  add(new THREE.CylinderGeometry(0.06, 0.09, 5.4), mat('planks', '#76543a'), 0.3, 2.4, 0);
  add(new THREE.CylinderGeometry(0.05, 0.05, 3.9).rotateZ(Math.PI / 2), mat('planks', '#76543a'), 0.3, 4.6, 0.12);
  const s = new THREE.PlaneGeometry(3.7, 3.2, 40, 30);
  const q = s.attributes.position;
  for (let i = 0; i < q.count; i++) {
    const [u, v] = [q.getX(i) / 3.7 + 0.5, q.getY(i) / 3.2 + 0.5];
    q.setXYZ(i, q.getX(i) * (1 - 0.12 * (1 - v)) + Math.sin(v * Math.PI) * 0.35, q.getY(i) + Math.sin(u * Math.PI * 9) * 0.03 + (1 - v) * Math.sin(u * Math.PI) * 0.35, Math.sin(v * Math.PI) * 0.7 + Math.sin(u * 40) * 0.025);
  }
  // Two red bands woven into the cloth.
  const tint = new Float32Array(q.count * 3);
  for (let i = 0; i < q.count; i++) {
    const row = Math.floor(i / 41);
    tint.set((row > 6 && row < 11) || (row > 18 && row < 22) ? [0.62, 0.16, 0.09] : [1, 0.86, 0.66], i * 3);
  }
  s.setAttribute('color', new THREE.BufferAttribute(tint, 3));
  s.computeVertexNormals();
  add(s, mat('plaster', '#ffffff', { side: THREE.DoubleSide, vertexColors: true }), 0.3, 3, 0.15);
  const hut = add(new THREE.CylinderGeometry(0.72, 0.72, 1.7, 18, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2), mat('thatch', '#c09a62', { side: THREE.DoubleSide }), -1.55, 0.15, 0);
  hut.scale.y = 1.15;
  const oar = add(new THREE.CylinderGeometry(0.035, 0.05, 3.4), mat('planks', '#6b4c33'), -3.3, 0.35, 0.5);
  oar.rotation.z = -0.75;
  for (const [x, k] of [[1.5, 0.8], [2, 0.65], [1.75, 0.7]]) pot(x, 0, rnd(-0.2, 0.3), k);
  lamp(-2.5, 0.9, 0.5, 1);
}


const T0 = performance.now(); const mark = (t) => console.warn(t, Math.round(performance.now()-T0));
const Q = new URLSearchParams(location.search);
const num = (k, d) => (Q.has(k) ? Number(Q.get(k)) : d);
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(W, H);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = num('exp', 1.0);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.append(renderer.domElement);

mark('textures in');
const camera = new THREE.PerspectiveCamera(num('fov', 34), W / H, 0.5, 900);
camera.position.set(num('cx', -13), num('cy', 3.4), num('cz', 33));
camera.lookAt(num('tx', 2.5), num('ty', 8.2), num('tz', -26));
camera.updateMatrixWorld();

terrain();
citadel();
wall();
for (const [z, x0] of [[-9, -8], [-14.5, -11], [-20, -9], [-44, -14], [-52, -10]]) {
  for (let x = x0; x < 44;) {
    const w = rnd(3.2, 6);
    const near = z > -21 && x > 3 && x < 31;
    house(x + w / 2, z + rnd(-0.8, 0.8), w, rnd(3.4, 4.6), near ? rnd(2.4, 3.6) : rnd(2.7, 6.2));
    if (rnd() < 0.24) palm(x + w + 0.7, z + 2.4, rnd(6, 9));
    x += w + rnd(0.1, 1.5);
  }
}
for (const [x, z, h] of [[-26, -6, 10], [-22.5, -9, 8], [-17.5, -3, 9], [-15.4, -8, 7.5], [11.6, -2, 7], [26.8, -1.6, 9.6], [24.7, -2.4, 7.4], [-30, -16, 9], [-21, -21, 9], [-36, -26, 10], [-27, -34, 9]]) palm(x, z, h);
for (const [a, b, n] of [[-34, -13, 900], [-11, -1, 260], [11, 17, 200], [21, 36, 700]]) reeds(a, b, n);
const floating = (x, z, s, turn) => {
  const before = scene.children.length;
  boat();
  const g = new THREE.Group();
  g.add(...scene.children.slice(before));
  g.scale.setScalar(s);
  g.position.set(x, 0.12, z);
  g.rotation.y = turn;
  scene.add(g);
  const l = lamps.pop();
  const p = new THREE.Vector3(l[0], l[1], l[2]).applyMatrix4(new THREE.Matrix4().compose(g.position, g.quaternion, g.scale));
  lamps.push([p.x, p.y, p.z, 0.8]);
  return g;
};
floating(14.2, 5.2, 0.8, 0.35);
floating(-4.6, 9.2, 0.72, 0.42);
floating(-12, 5.4, 0.55, 0.5);

reeds(-21, -13.6, 260, 24, 3.1);
reeds(-15, -11.6, 60, 25.5, 1.7);
for (const [x, z, h] of [[-13.5, -14, 9.5], [-19, -13, 8.4], [-24, -18, 9.6]]) palm(x, z, h);
/** People: a long robe, shoulders, head; some with a jar or a spear. */
const SKIN = new THREE.MeshStandardMaterial({ color: '#6b3f28', roughness: 0.8 });
function person(x, y, z, turn = rnd(0, 6.28), kind = rnd()) {
  const g = new THREE.Group();
  const put = (geo, m, a, b, c) => { const o = new THREE.Mesh(geo, m); o.position.set(a, b, c); o.castShadow = true; g.add(o); return o; };
  const robe = mat('plaster', pick(['#d9c7a4', '#8f4a34', '#c9a05a', '#3b6663', '#e6dcc6', '#d8cdb4', '#6d4a3c']), { normalMap: null });
  put(new THREE.LatheGeometry([[0.24, 0], [0.2, 0.4], [0.15, 0.85], [0.21, 1.2], [0.17, 1.36], [0.06, 1.42]].map(([a, b]) => new THREE.Vector2(a, b)), 14), robe, 0, 0, 0).scale.z = 0.75;
  put(new THREE.SphereGeometry(0.115, 14, 12).scale(0.92, 1.18, 1), SKIN, 0, 1.55, 0.01);
  put(new THREE.SphereGeometry(0.125, 12, 8, 0, 6.3, 0, 1.7), DARK, 0, 1.58, -0.02);
  for (const s of [-1, 1]) put(new THREE.CapsuleGeometry(0.045, 0.5, 3, 8), SKIN, s * 0.23, 1.0, 0.04).rotation.z = s * 0.16;
  if (kind < 0.14) { const p = put(potShape, mat('mud', '#b5532f', { side: THREE.DoubleSide }), 0, 1.68, 0); p.scale.setScalar(0.5); }
  else if (kind > 0.8) put(new THREE.CylinderGeometry(0.016, 0.02, 2.3), mat('planks', '#6b4c33'), 0.34, 1.15, 0.1);
  g.position.set(x, y, z); g.rotation.y = turn; scene.add(g);
}
for (let i = 0; i < 9; i++) { const k = i; person(rnd(2.6, 8.4), 1.7 - k * 0.2, -1.6 + k * 0.66); }
for (let i = 0; i < 16; i++) { const x = rnd(-9, 26); person(x, ground(x, -1.4), rnd(-2.6, 0)); }
for (const x of [-12.4, -5.8, 2.6, 8.4, 15]) person(x, 5.2, -3.6, 0, 0.9);
for (const x of [15.5, 18.6, 21]) person(x, 14, -21.6, 0, 0.9);

mark('city built');
// Torches throw real light on what is near.
for (const [x, y, z, s] of [...lamps].sort((a, b) => b[3] - a[3]).slice(0, 14)) {
  const l = new THREE.PointLight('#ff8a35', 22 * Math.min(s, 1.7), 11 * Math.max(1, s * 0.7), 1.9);
  l.position.set(x, y + 0.2, z + 0.7);
  scene.add(l);
}

const sunAt = new THREE.Vector3(num('sx', 62), num('sy', 47), -330);
const sun = new THREE.DirectionalLight('#ffb070', num('sun', 6.5));
sun.position.set(-62, 25, num('lz', -8));
sun.castShadow = true;
sun.shadow.mapSize.setScalar(W > 1000 ? 8192 : 4096);
Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 45, bottom: -35, far: 220 });
sun.shadow.normalBias = 0.04;
sun.target.position.set(6, 4, -16);
scene.add(sun, sun.target, new THREE.HemisphereLight('#8f9fd0', '#7a5544', num('sky', 1.5)));
const fill = new THREE.DirectionalLight('#8fa4d8', num('fill', 0.8));
fill.position.set(20, 30, 60);
scene.add(fill);
scene.fog = new THREE.FogExp2('#c4805c', num('fog', 0.0062));

const FBM = `
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<6;i++){s+=a*noise(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.1;a*=.5;}return s;}`;
const dome = new THREE.Mesh(new THREE.SphereGeometry(700, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { sun: { value: sunAt.clone().normalize() } },
  vertexShader: 'varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `varying vec3 d;uniform vec3 sun;${FBM}
  void main(){vec3 n=normalize(d);float h=max(n.y,0.);
  vec3 c=mix(vec3(1.35,.62,.24),vec3(.80,.32,.22),smoothstep(0.,.13,h));c=mix(c,vec3(.27,.20,.34),smoothstep(.08,.30,h));c=mix(c,vec3(.035,.07,.16),smoothstep(.22,.62,h));
  float a=acos(clamp(dot(n,sun),-1.,1.));c+=vec3(1.5,.72,.26)*exp(-a*7.)*1.1+vec3(2.2,1.3,.6)*exp(-a*28.);
  c=mix(c,vec3(9.,6.2,3.4),smoothstep(.030,.026,a));
  vec2 p=n.xz/(n.y+.10);p*=vec2(.95,.6);vec2 w=vec2(fbm(p*.8),fbm(p*.8+5.2));float f=fbm(p*1.1+w*1.5);
  float cov=smoothstep(.50,.80,f)*smoothstep(.015,.12,h);float e=clamp((f-fbm(p*1.1+w*1.5+vec2(.10,.16)))*5.+.45,0.,1.);
  vec3 lit=mix(vec3(1.5,.62,.28),vec3(.95,.42,.40),smoothstep(.05,.35,h));
  c=mix(c,mix(vec3(.17,.11,.19),lit,e*(1.-smoothstep(.2,.7,h)*.6)),cov*.85);
  vec2 g=floor(n.xy*1100.);c+=step(.9988,hash(g))*smoothstep(.28,.5,h)*(1.-cov)*.7;
  gl_FragColor=vec4(c,1.);}` }));
scene.add(dome);

// Mist that lies between the rows of houses and over the river.
const soft = document.createElement('canvas'); soft.width = soft.height = 256;
{ const g = soft.getContext('2d'); const r = g.createRadialGradient(128, 128, 0, 128, 128, 128); r.addColorStop(0, 'rgba(255,255,255,.55)'); r.addColorStop(.5, 'rgba(255,255,255,.17)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 256, 256); }
const softMap = new THREE.CanvasTexture(soft);
const mist = (x, y, z, w, h, o, color = '#f0a070') => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: softMap, color, opacity: o, transparent: true, depthWrite: false, fog: false })); s.position.set(x, y, z); s.scale.set(w, h, 1); scene.add(s); };
for (let i = 0; i < 16; i++) mist(rnd(-45, 45), rnd(3, 6), rnd(-60, -24), rnd(26, 46), rnd(6, 11), 0.34);
for (let i = 0; i < 9; i++) mist(rnd(-35, 30), 0.7, rnd(-1, 9), rnd(16, 30), rnd(1.4, 2.4), 0.22, '#ffbf95');
for (const [x, y, z] of smoke) for (let i = 0; i < 14; i++) mist(x + i * 0.32 + rnd(-0.3, 0.3), y + i * 0.85, z, 1 + i * 0.42, 1.5 + i * 0.42, 0.26 * (1 - i / 15), '#c9a79a');

// Birds on their way home.
for (let i = 0; i < 17; i++) {
  const s = rnd(0.35, 0.6); const f = rnd(-0.25, 0.45);
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, -s, f * s, 0.1, -s * 0.45, f * s * 0.9 + 0.07, 0, 0, 0, 0, s, f * s, 0.1, s * 0.45, f * s * 0.9 + 0.07, 0], 3));
  const b = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#241519', side: THREE.DoubleSide })); const k = i - 8;
  b.position.set(-1.5 + k * 0.95 + rnd(-0.4, 0.4), 23 - Math.abs(k) * 0.42 + rnd(-0.4, 0.4), -34); scene.add(b);
}

// Ripples for the river.
const N = 512; const nc = document.createElement('canvas'); nc.width = nc.height = N;
{ const waves = Array.from({ length: 46 }, () => { const k = Math.floor(rnd(1, 22)); const a = rnd(0, 6.28); return [Math.round(Math.cos(a) * k), Math.round(Math.sin(a) * k), rnd(0, 6.28), 1 / (k + 2.5)]; });
  const g = nc.getContext('2d'); const im = g.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let u = 0, v = 0; for (const [a, b, p, m] of waves) { const c = Math.cos((x * a + y * b) / N * 6.28318 + p) * m; u += c * a; v += c * b; } const i = (y * N + x) * 4; im.data[i] = 128 + u * 9; im.data[i + 1] = 128 + v * 9; im.data[i + 2] = 255; im.data[i + 3] = 255; }
  g.putImageData(im, 0, 0); }
const normals = new THREE.CanvasTexture(nc); normals.wrapS = normals.wrapT = THREE.RepeatWrapping;
const water = new Water(new THREE.PlaneGeometry(700, 160), { textureWidth: W, textureHeight: W, waterNormals: normals, sunDirection: sunAt.clone().normalize(), sunColor: '#ffb47a', waterColor: '#12262c', distortionScale: num('dist', 0.7), fog: true });
water.material.uniforms.size.value = num('ws', 5.5);
water.material.uniforms.time.value = 7;
water.rotation.x = -Math.PI / 2;
water.position.set(0, 0.02, 82);
scene.add(water);

mark('water made'); 
const target = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, target);
composer.addPass(new RenderPass(scene, camera));
const depth = new THREE.DepthTexture(W, H, THREE.FloatType);
const deep = new THREE.WebGLRenderTarget(W, H, { depthTexture: depth });
water.visible = false;
scene.overrideMaterial = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
const hidden = []; scene.traverse((o) => { if (o.isSprite || o === dome) { hidden.push(o); o.visible = false; } });
renderer.setRenderTarget(deep); renderer.clear(); renderer.render(scene, camera); renderer.setRenderTarget(null);
hidden.forEach((o) => { o.visible = true; }); scene.overrideMaterial = null; water.visible = true;
mark('depth');
composer.addPass(new ShaderPass({ uniforms: { tDiffuse: { value: null }, tDepth: { value: depth }, inv: { value: camera.projectionMatrixInverse }, proj: { value: camera.projectionMatrix }, power: { value: num('ao', 1.25) } },
  vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader: `varying vec2 v;uniform sampler2D tDiffuse,tDepth;uniform mat4 inv,proj;uniform float power;${FBM}
  vec3 at(vec2 u){vec4 p=inv*vec4(vec3(u,texture2D(tDepth,u).r)*2.-1.,1.);return p.xyz/p.w;}
  void main(){vec4 c=texture2D(tDiffuse,v);float d=texture2D(tDepth,v).r;if(d>=1.){gl_FragColor=c;return;}
  vec3 p=at(v),n=normalize(cross(dFdx(p),dFdy(p)));float turn=hash(gl_FragCoord.xy)*6.283,o=0.;
  for(int i=0;i<40;i++){float f=(float(i)+.5)/40.,a=turn+float(i)*2.39996,r=sqrt(f)*2.0;vec2 u=v+vec2(cos(a)*proj[0][0],sin(a)*proj[1][1])*r*.5/-p.z;
  vec3 e=at(u)-p;float l=length(e);o+=max(0.,dot(n,e/max(l,.001))-.12)*smoothstep(2.6,.4,l);}
  float k=clamp(1.-o/40.*2.*power,0.,1.);gl_FragColor=vec4(c.rgb*mix(vec3(k),vec3(1.),min(1.,dot(c.rgb,vec3(.33))*.35)),c.a);}` }));
const s2 = sunAt.clone().add(camera.position).project(camera);
composer.addPass(new ShaderPass({ uniforms: { tDiffuse: { value: null }, at: { value: new THREE.Vector2(s2.x / 2 + 0.5, s2.y / 2 + 0.5) }, power: { value: num('rays', 0.55) } },
  vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader: `varying vec2 v;uniform sampler2D tDiffuse;uniform vec2 at;uniform float power;${FBM}
  void main(){vec4 c=texture2D(tDiffuse,v);vec3 r=vec3(0.);vec2 d=(at-v)/70.;vec2 p=v+d*hash(gl_FragCoord.xy*.01);float w=1.;
  for(int i=0;i<70;i++){vec3 s=texture2D(tDiffuse,p).rgb;float l=dot(s,vec3(.3,.6,.1));r+=min(s,vec3(3.))*smoothstep(.75,1.6,l)*w;w*=.975;p+=d;}
  gl_FragColor=vec4(c.rgb+r/70.*power*vec3(1.,.72,.45),1.);}` }));
composer.addPass(new UnrealBloomPass(new THREE.Vector2(W, H), num('bloom', 0.32), 0.75, 0.95));
composer.addPass(new OutputPass());
composer.addPass(new ShaderPass({ uniforms: { tDiffuse: { value: null } }, vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader: `varying vec2 v;uniform sampler2D tDiffuse;${FBM}
  void main(){vec3 c=texture2D(tDiffuse,v).rgb;float l=dot(c,vec3(.3,.59,.11));
  c=mix(c,c*vec3(.82,.98,1.16),(1.-smoothstep(0.,.45,l))*.6);c=mix(c,c*vec3(1.07,1.0,.90),smoothstep(.4,.9,l));
  c=mix(vec3(l),c,.94);c=mix(c,c*c*(3.-2.*c),.35);vec2 q=v-.5;c*=1.-dot(q,q)*.55;c+=(hash(gl_FragCoord.xy)-.5)*.014;gl_FragColor=vec4(c,1.);}` }));
composer.render();
renderer.getContext().finish(); mark('composed'); window.ready = true;
