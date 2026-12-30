// The city behind the main menu, built from the game's own photographed surfaces. bake.mjs opens this page and stores what it draws.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const W = 1920;
const H = 1080;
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

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.append(renderer.domElement);

const sun = new THREE.DirectionalLight('#ffc48c', 4.6);
sun.position.set(-60, 27, 34);
sun.castShadow = true;
sun.shadow.mapSize.setScalar(4096);
Object.assign(sun.shadow.camera, { left: -48, right: 48, top: 40, bottom: -30, far: 220 });
sun.shadow.normalBias = 0.05;
sun.target.position.set(8, 4, -16);
const sky = new THREE.HemisphereLight('#a9acd8', '#8a6a52', 1.9);
const glows = new THREE.Group();

function view(name) {
  if (name === 'boat') {
    renderer.setSize(640, 512);
    const c = new THREE.OrthographicCamera(-4.2, 4.2, 5.72, -1, 0.1, 100);
    c.position.set(0, 0, 30);
    return c;
  }
  renderer.setSize(W, H);
  const c = new THREE.PerspectiveCamera(35, W / H, 0.5, 400);
  c.position.set(0, 3.2, 52);
  c.updateProjectionMatrix();
  // The lens is shifted, not tilted, so walls stay upright. This puts the horizon at 36% of the height.
  c.projectionMatrix.elements[9] = 0.28;
  c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
  return c;
}

function build(name) {
  scene.add(sun, sun.target, sky, glows);
  if (name === 'boat') return boat();
  scene.fog = new THREE.Fog('#b06f58', 58, 250);
  terrain();
  citadel();
  wall();
  for (const [z, x0] of [[-9, -8], [-14.5, -11], [-20, -9], [-44, -14], [-52, -10]]) {
    for (let x = x0; x < 44;) {
      const w = rnd(3.2, 6);
      const near = z > -21 && x > 3 && x < 31;
      const h = near ? rnd(2.4, z < -14 ? 3.6 : 3.2) : rnd(2.7, 6.2);
      house(x + w / 2, z + rnd(-0.8, 0.8), w, rnd(3.4, 4.6), h);
      if (rnd() < 0.2) palm(x + w + 0.7, z + 2.4, rnd(6, 9));
      x += w + rnd(0.1, 1.5);
    }
  }
  for (const [x, z, h] of [[-26, -6, 10], [-22.5, -9, 8], [-17.5, -3, 9], [-14.8, -7, 7.5], [-10.4, -1.6, 8.6], [11.6, -2, 7], [26.8, -1.6, 9.6], [24.7, -2.4, 7.4], [-30, -16, 9], [-20, -20, 9]]) palm(x, z, h);
  for (const [a, b, n] of [[-34, -13, 900], [-11, -1, 260], [11, 17, 200], [21, 36, 700]]) reeds(a, b, n);
  // Boats at the landing.
  for (const [x, s] of [[13.4, 0.55], [18.4, 0.62]]) {
    const before = scene.children.length;
    boat();
    const group = new THREE.Group();
    group.add(...scene.children.slice(before));
    group.scale.setScalar(s);
    group.position.set(x, 0.22, 4.4);
    group.rotation.y = 0.2;
    scene.add(group);
    lamps.pop();
  }
}

/** A picture as text, for bake.mjs. */
const shoot = (quality) => renderer.domElement.toDataURL('image/webp', quality);

window.bake = (name) => {
  scene.clear();
  scene.fog = null;
  lamps.length = smoke.length = 0;
  seed = 77;
  sun.intensity = 4.6;
  sky.intensity = 1.9;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  build(name);
  const camera = view(name);
  renderer.setClearColor(0, 0);
  renderer.toneMappingExposure = 0.92;
  renderer.render(scene, camera);
  const picture = shoot(0.86);
  const project = ([x, y, z]) => {
    const v = new THREE.Vector3(x, y, z).project(camera);
    return [+(v.x / 2 + 0.5).toFixed(4), +(v.y / 2 + 0.5).toFixed(4)];
  };
  if (name === 'boat') return { picture };

  // The second picture: red is lamp light, green is what sways in the wind.
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setClearColor('#000', 1);
  scene.fog = null;
  sun.intensity = sky.intensity = 0;
  const black = new THREE.MeshBasicMaterial({ color: '#000' });
  const red = new THREE.MeshBasicMaterial({ color: '#f00' });
  const green = new THREE.MeshBasicMaterial({ color: '#0f0', side: THREE.DoubleSide });
  scene.traverse((o) => {
    if (o.isMesh) o.material = moves.has(o.material) ? green : o.material.isMeshBasicMaterial ? red : black;
  });
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgb(190 0 0)');
  grad.addColorStop(0.25, 'rgb(80 0 0)');
  grad.addColorStop(0.6, 'rgb(18 0 0)');
  grad.addColorStop(1, 'rgb(0 0 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const glow = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false });
  for (const [x, y, z, s] of lamps) {
    const sprite = new THREE.Sprite(glow);
    sprite.position.set(x, y, z + 0.4);
    sprite.scale.setScalar(3 * s);
    scene.add(sprite);
  }
  renderer.setSize(W / 2, H / 2);
  renderer.render(scene, camera);
  return { picture, mask: shoot(0.8), smoke: smoke.map(project), water: project([0, 0, 4.2]) };
};
window.ready = true;
