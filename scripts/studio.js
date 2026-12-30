// The table, the lamps and the camera for the small pictures of goods and symbols.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

let seed = 9;
export const rnd = (a = 0, b = 1) => {
  seed = (seed * 16807) % 2147483647;
  return a + (seed / 2147483647) * (b - a);
};
const loader = new THREE.TextureLoader();
export const T = {};
for (const n of ['mud', 'plaster', 'planks', 'rock', 'thatch', 'mudbrick']) {
  const t = await loader.loadAsync(`/textures/${n}.webp`);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  T[n] = t;
}
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setSize(512, 512);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
export const scene = new THREE.Scene();
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.03).texture;
scene.environmentIntensity = 0.55;

export const mat = (color, map = null, more = {}) => new THREE.MeshStandardMaterial({ color, map: map && T[map], roughness: 0.8, side: THREE.DoubleSide, ...more });
export const metal = (color, roughness = 0.28) => new THREE.MeshStandardMaterial({ color, metalness: 1, roughness, side: THREE.DoubleSide, envMapIntensity: 2.4 });
export const add = (geometry, material, [x, y, z] = [0, 0, 0], [a, b, c] = [0, 0, 0]) => {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.rotation.set(a, b, c);
  m.castShadow = m.receiveShadow = true;
  scene.add(m);
  return m;
};
const wave = (x, y, z) => Math.sin(x * 2.1 + y * 1.3) * 0.5 + Math.sin(y * 3.1 - z * 2.2 + 1) * 0.3 + Math.sin(z * 4.3 + x * 3.7) * 0.2;
/** A lump: a ball pushed in and out. */
export function lump(r, rough, fine = 40, off = rnd(0, 20)) {
  const g = new THREE.SphereGeometry(r, fine, Math.round(fine * 0.7));
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(p, i);
    const n = v.clone().normalize();
    v.addScaledVector(n, wave(n.x * 2 + off, n.y * 2, n.z * 2 + off) * rough * r);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}
/** Broken stone: flat faces. */
export function rock(r) {
  const g = new THREE.IcosahedronGeometry(r, 1);
  const p = g.attributes.position;
  const off = rnd(0, 30);
  for (let i = 0; i < p.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(p, i);
    v.multiplyScalar(1 + wave(v.x * 1.7 / r + off, v.y * 1.7 / r, v.z * 1.7 / r) * 0.26);
    p.setXYZ(i, v.x, v.y * 0.85, v.z);
  }
  g.computeVertexNormals();
  return g;
}
export const turned = (points, parts = 48) => new THREE.LatheGeometry(new THREE.SplineCurve(points.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(60), parts);
export function painted(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
export const tube = (points, r, material) => add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), 40, r, 10), material);

const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 60);

/**
 * Draws the named pictures, or all, and returns them by name. A maker may return `at` and `width` to choose the part that shows,
 * and `bust` to round off the lower edge.
 */
export function bakeAll(makers, names = Object.keys(makers), SIZE = 112) {
  const out = {};
  for (const name of names) {
    scene.clear();
    scene.rotation.set(0, 0, 0);
    seed = 9;
    const view = makers[name]() ?? {};
    scene.updateMatrixWorld(true);
    // Fill the picture, whatever the shape.
    const box = new THREE.Box3().setFromObject(scene, true);
    const middle = view.at ? new THREE.Vector3(...view.at) : box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    camera.position.copy(middle).add(new THREE.Vector3(0, 0.36, 1).multiplyScalar(((view.width ?? Math.max(size.x, size.y + size.z * 0.3) * 1.07) / 2) / Math.tan(THREE.MathUtils.degToRad(12))));
    camera.lookAt(middle);
    const lights = new THREE.Group();
    const key = new THREE.DirectionalLight('#ffe6c4', 3.6);
    key.position.set(-4, 6, 6);
    key.castShadow = true;
    key.shadow.mapSize.setScalar(1024);
    Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4 });
    key.shadow.normalBias = 0.03;
    const rim = new THREE.DirectionalLight('#ffd9a8', 3.4);
    rim.position.set(5, 4, -5);
    lights.add(key, rim);
    scene.add(lights);
    renderer.render(scene, camera);
    const c = document.createElement('canvas');
    c.width = c.height = SIZE;
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    let picture = renderer.domElement;
    if (view.bust) {
      picture = document.createElement('canvas');
      picture.width = picture.height = 512;
      const b = picture.getContext('2d');
      b.roundRect(0, -300, 512, 812, 236);
      b.clip();
      b.drawImage(renderer.domElement, 0, 0);
    }
    // A thin dark edge, so that pale and dark things stand out on clay and on stone alike.
    g.shadowColor = 'rgb(18 8 3 / 0.9)';
    g.shadowBlur = 3;
    g.drawImage(picture, 2, 2, SIZE - 4, SIZE - 4);
    out[name] = c.toDataURL('image/webp', 0.9);
  }
  return out;
}
