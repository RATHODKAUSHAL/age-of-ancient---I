// The symbols for people, weather, moods, ages and learning, made like the goods. bake.mjs opens this page and stores what it draws.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { add, bakeAll, lump, mat, metal, painted, rnd, scene, T, tube, turned } from '../studio.js';
import { horse } from '/src/render/beasts.ts';
import * as P from '/src/render/people.ts';
import { cloth, face, hair, weave } from '/src/render/textures.ts';

const flat = (points, depth, bevel = 0.04) => new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))), { depth, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3 }).translate(0, 0, -depth / 2);
const rod = (r, length, r2 = r) => new THREE.CylinderGeometry(r, r2, length, 18);
const slab = (w, h, d, r = 0.06) => new RoundedBoxGeometry(w, h, d, 3, r);
const WOOD = () => mat('#a9713f', 'planks', { roughness: 0.75 });
const COPPER = () => metal('#e07a3e', 0.26);
const GOLD = () => metal('#ffc13d', 0.24);
/** Beaten metal for flat blades, which would mirror nothing but the dark. */
const blade = (color) => new THREE.MeshStandardMaterial({ color, metalness: 0.45, roughness: 0.35, side: THREE.DoubleSide, envMapIntensity: 1.6 });
const WATER = () => mat('#1f8fa3', null, { roughness: 0.08 });
const glow = (color, strength = 1.6) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: strength, side: THREE.DoubleSide });
/** A ball of flame drawn out to a tip that bends. */
function flame(height, r, bend, material, at) {
  const g = new THREE.SphereGeometry(r, 28, 24);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = (p.getY(i) / r + 1) / 2;
    const slim = 1 - 0.75 * t ** 2;
    p.setXYZ(i, p.getX(i) * slim + Math.sin(t * 4.5) * bend * t, t * height, p.getZ(i) * slim);
  }
  g.computeVertexNormals();
  add(g, material, at);
}
function brickCourse(x, y, z, count, step, size, turn = 0) {
  for (let i = 0; i < count; i++) add(slab(...size, 0.04), mat(['#a8452a', '#96391f', '#b55334', '#a04a30'][Math.floor(rnd(0, 4))], 'plaster', { roughness: 0.95 }), [x + i * step, y, z], [0, turn, 0]);
}

// --- People: the bodies and clothes of the game itself, bent on the spot. ---
const turnPart = (bones, angles) => {
  const all = [];
  bones.forEach(({ parent, at }, i) => {
    const m = new THREE.Matrix4().makeTranslation(...at).multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...(angles[i] ?? [0, 0, 0])))).multiply(new THREE.Matrix4().makeTranslation(-at[0], -at[1], -at[2]));
    all.push(parent >= 0 ? m.premultiply(all[parent]) : m);
  });
  return all;
};
function bent(geometry, matrices) {
  const g = geometry.clone();
  const { position: p, aBones: b } = g.attributes;
  const v = new THREE.Vector3();
  const w = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    w.copy(v).applyMatrix4(matrices[b.getY(i)]);
    v.applyMatrix4(matrices[b.getX(i)]).lerp(w, b.getZ(i));
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}
const skin = (map, color = '#ffffff', more = {}) => new THREE.MeshStandardMaterial({ map, color, vertexColors: true, roughness: 0.75, side: THREE.DoubleSide, ...more });
/** Puts a person together and returns where the right and the left hand are. */
function person(parts, angles, [x, y, z] = [0, 0, 0]) {
  const matrices = turnPart(P.SKELETON, angles);
  for (const [shape, material] of parts) add(bent(shape(), matrices), material, [x, y, z]);
  const hand = (side, bone) => new THREE.Vector3(side * P.HAND[0], P.HAND[1], P.HAND[2]).applyMatrix4(matrices[bone]).add(new THREE.Vector3(x, y, z)).toArray();
  return { right: hand(1, 4), left: hand(-1, 6) };
}
const soldier = (color, tone, bearded, angles, at) => person([
  [P.man, skin(face('man'), tone)],
  [P.tunic, skin(cloth('plain'), color)],
  [P.armour, skin(null, '#ffffff', { roughness: 0.45, metalness: 0.25 })],
  [P.turban, skin(cloth('plain'), color)],
  ...(bearded ? [[P.beard, skin(hair())]] : []),
], angles, at);
const RAISED = { 3: [0, 0, -0.3], 4: [0, 0, -2.3] };
/** A round shield of hide with copper on it, face to the front. */
function shield(x, y, z, r) {
  const at = [x, y, z];
  add(new THREE.SphereGeometry(r * 2, 48, 12, 0, 7, 0, 0.52).translate(0, -r * 1.735, 0).rotateX(Math.PI / 2), mat('#9c3520', 'plaster', { roughness: 0.6 }), at, [0, 0.15, 0]);
  for (const [k, thick, up] of [[1, 0.09, 0], [0.55, 0.05, 0.19]]) add(new THREE.TorusGeometry(r * k, r * thick, 12, 48).translate(0, 0, r * up), COPPER(), at, [0, 0.15, 0]);
  add(new THREE.SphereGeometry(r * 0.2, 24, 16).translate(0, 0, r * 0.27), GOLD(), at, [0, 0.15, 0]);
}
function sword([x, y, z], lean) {
  const g = new THREE.Group();
  const put = (geometry, material, at) => { const m = add(geometry, material, at); g.add(m); };
  put(rod(0.02, 0.15), mat('#4a2c1a'), [0, 0, 0]);
  put(new THREE.SphereGeometry(0.032, 16, 12), GOLD(), [0, -0.09, 0]);
  put(slab(0.17, 0.035, 0.05, 0.015), GOLD(), [0, 0.085, 0]);
  put(flat([[-0.045, 0], [0.045, 0], [0.055, 0.32], [0, 0.44], [-0.055, 0.32]], 0.008, 0.008), blade('#f2b37c'), [0, 0.1, 0]);
  g.position.set(x, y, z);
  g.rotation.z = lean;
  scene.add(g);
}
const BUST = { at: [-0.03, 0.965, 0], width: 0.74, bust: true };

// --- Moods: small masks of glazed clay, like those found in the houses. ---
function mask(color, mood) {
  const clay = mat(color, 'mud', { roughness: 0.72 });
  const dark = mat('#1a0d07', null, { roughness: 0.9 });
  add(new THREE.SphereGeometry(1.6, 60, 44).scale(1, 1.04, 0.52), clay);
  for (const s of [-1, 1]) {
    add(new THREE.SphereGeometry(0.3, 24, 16).scale(0.55, 1, 0.5), clay, [s * 1.6, 0.05, -0.05]);
    if (mood > 0) add(new THREE.TorusGeometry(0.3, 0.115, 12, 30, Math.PI), dark, [s * 0.6, 0.28, 0.74], [-0.15, s * 0.3, 0]);
    else add(new THREE.SphereGeometry(0.27, 24, 16).scale(mood ? 0.85 : 1.15, mood ? 1.1 : 0.6, 0.4), dark, [s * 0.6, 0.32, 0.74], [-0.15, s * 0.3, 0]);
    // Brows, rolled on.
    const y = mood < 0 ? [0.72, 1.06] : mood > 0 ? [0.98, 0.9] : [0.86, 0.84];
    tube([[s * 1.0, y[0], 0.53], [s * 0.62, (y[0] + y[1]) / 2 + 0.08, 0.72], [s * 0.26, y[1], 0.72]], 0.085, clay);
  }
  add(new THREE.SphereGeometry(0.2, 20, 16).scale(0.8, 1.6, 0.9), clay, [0, 0.02, 0.87]);
  // The head band with a disc, as on the Priest-King.
  add(new THREE.SphereGeometry(1.66, 60, 8, 0, Math.PI * 2, 0.62, 0.2).scale(1, 1.05, 0.56), GOLD());
  add(rod(0.24, 0.16).rotateX(Math.PI / 2), COPPER(), [0, 1.27, 0.6], [-0.7, 0, 0]);
  const lip = mood * 0.42;
  tube([-1, -0.5, 0, 0.5, 1].map((t) => [t * (mood ? 0.72 : 0.5), -0.72 - lip * (1 - t * t) + lip * 0.4, 0.83 - t * t * 0.18 - Math.abs(mood) * 0.05 * (1 - t * t)]), mood > 0 ? 0.13 : 0.1, dark);
}
function sun(r, rays) {
  const face = blade('#ffb52e');
  add(new THREE.SphereGeometry(r, 48, 32).scale(1, 1, 0.42), face);
  add(new THREE.TorusGeometry(r * 1.02, r * 0.1, 14, 60), COPPER());
  for (let i = 0; i < rays; i++) {
    const a = (i / rays) * Math.PI * 2;
    const long = i % 2 ? 0.5 : 0.8;
    add(new THREE.ConeGeometry(r * 0.2, r * long, 4).scale(1, 1, 0.5).translate(0, r * (1.18 + long / 2), 0), i % 2 ? COPPER() : face, [0, 0, 0], [0, 0, a]);
  }
}
const door = (x, y, z, w, h) => {
  add(new THREE.BoxGeometry(w, h, 0.1), mat('#1c100a'), [x, y, z]);
  add(slab(w + 0.25, 0.13, 0.22, 0.03), WOOD(), [x, y + h / 2 + 0.05, z + 0.03]);
};
/** A house of mud brick with a flat roof, a parapet and beam ends. */
function house(x, y, z, w, h, d, color) {
  const wall = mat(color, 'mudbrick', { roughness: 0.95 });
  add(slab(w, h, d), wall, [x, y + h / 2, z]);
  for (const s of [-1, 1]) {
    add(slab(w + 0.1, 0.2, 0.14, 0.04), wall, [x, y + h + 0.06, z + s * (d / 2 - 0.05)]);
    add(slab(0.14, 0.2, d + 0.1, 0.04), wall, [x + s * (w / 2 - 0.05), y + h + 0.06, z]);
  }
  for (let i = -w / 2 + 0.25; i < w / 2 - 0.1; i += 0.38) add(rod(0.06, 0.3).rotateX(Math.PI / 2), WOOD(), [x + i, y + h - 0.17, z + d / 2 + 0.08]);
}

const SYMBOLS = {
  villager() {
    scene.rotation.y = -0.3;
    person([
      [P.man, skin(face('man'), '#b27a52')], [P.dhoti, skin(cloth('stripes'), '#fbf6ea')], [P.shawl, skin(cloth('trefoil'), '#c04630')],
      [P.shortHair, skin(hair())], [P.beard, skin(hair())], [P.manJewels, skin(null, '#ffffff', { roughness: 0.3, metalness: 0.4 })],
    ], {});
    return { at: [0, 0.94, 0], width: 0.42, bust: true };
  },
  swordsman() {
    scene.rotation.y = -0.15;
    const { right } = soldier('#c23b2e', '#a56c48', true, RAISED);
    sword(right, 0.12);
    shield(0.13, 0.7, 0.2, 0.17);
    return BUST;
  },
  spearman() {
    scene.rotation.y = -0.15;
    const { right: [x, y, z] } = soldier('#3f86a0', '#96603d', false, RAISED);
    add(rod(0.017, 1), WOOD(), [x + 0.012, y - 0.2, z + 0.01], [0, 0, 0.06]);
    add(flat([[0, -0.1], [0.065, 0], [0, 0.2], [-0.065, 0]], 0.012, 0.012), blade('#f0924e'), [x - 0.02, y + 0.29, z + 0.01], [0, 0, 0.06]);
    shield(0.13, 0.7, 0.2, 0.17);
    return BUST;
  },
  archer() {
    scene.rotation.y = 0.15;
    const { left: [x, y, z] } = soldier('#5f9a4a', '#b27a52', false, { 5: [0, 0, 0.35], 6: [0, 0, 2.1] });
    const bow = [[-0.13, -0.4], [0.0, -0.26], [0.045, 0], [0.0, 0.26], [-0.13, 0.4]].map(([a, b]) => [x + a, y + b, z + 0.02]);
    tube(bow, 0.02, WOOD());
    tube([bow[0], [x - 0.13, y, z + 0.02], bow[4]], 0.006, mat('#f6ecd2'));
    // Arrows over the other shoulder.
    add(rod(0.06, 0.4, 0.045), mat('#6b4128', 'plaster'), [-0.13, 0.86, -0.13], [0, 0, 0.35]);
    for (const [a, b] of [[-0.03, 0], [0.01, 0.05], [0.045, 0.01]]) {
      add(rod(0.006, 0.4), WOOD(), [-0.2 + a, 1.04 + b, -0.13], [0, 0, 0.35]);
      add(flat([[-0.028, -0.06], [0.028, -0.06], [0.028, 0.05], [0, 0.07], [-0.028, 0.05]], 0.006, 0.004), mat(a ? '#f4ead2' : '#c23b2e'), [-0.255 + a, 1.19 + b, -0.13], [0, 0, 0.35]);
    }
    return { ...BUST, at: [0.015, 0.93, 0], width: 0.82 };
  },
  slinger() {
    scene.rotation.y = -0.1;
    const { right: [x, y, z] } = soldier('#b77fc0', '#8c5636', true, { 3: [0, 0, -0.5], 4: [0, 0, -2] });
    const cord = mat('#e3cd9c', 'plaster');
    for (const s of [-0.02, 0.02]) tube([[x, y, z], [x + 0.08 + s, y + 0.24, z], [x + 0.32, y + 0.36 + s, z]], 0.009, cord);
    add(new THREE.SphereGeometry(0.07, 20, 14).scale(1.2, 0.7, 0.8), mat('#7a4a2a', 'plaster'), [x + 0.36, y + 0.345, z], [0, 0, 0.1]);
    add(lump(0.055, 0.1), mat('#c9c5bd', 'rock'), [x + 0.365, y + 0.385, z + 0.01]);
    return { ...BUST, at: [-0.02, 0.96, 0] };
  },
  horseman() {
    scene.rotation.y = -0.75;
    const beast = horse();
    const angles = turnPart(beast.bones, {});
    for (const { geometry, map } of beast.parts) add(bent(geometry, angles), skin(map));
    const { right } = soldier('#e0a02e', '#a56c48', true, { ...RAISED, 7: [-1.2, 0, -0.5], 9: [-1.2, 0, 0.5], 5: [-0.7, 0, 0], 6: [-0.7, 0, 0] }, [0, 0.42, -0.02]);
    sword(right, 0.1);
    return { at: [-0.2, 1.27, 0.2], width: 1.12, bust: true };
  },

  happy() { mask('#ffc53a', 1); },
  calm() { mask('#ecd2a4', 0); },
  worried() { mask('#9cc9d2', -1); },

  sun() { sun(1.2, 16); },
  summer() {
    // A hard sun over ground that has cracked.
    sun(1, 16);
    const earth = mat('#a8683c', 'mud', { roughness: 0.95 });
    for (const [x, z, w, t] of [[-1.25, 0.8, 1, 0.1], [-0.12, 0.95, 1.05, -0.08], [1.1, 0.8, 1.05, 0.12], [-0.7, 0, 1.2, 0], [0.65, 0, 1.2, 0.05]]) add(slab(w, 0.55, 0.75, 0.12), earth, [x, -1.25, z], [0, t, 0]);
  },
  winter() {
    // Snow on the mountains to the north.
    const peak = (x, z, h, r) => {
      const g = new THREE.ConeGeometry(r, h, 40, 30, true);
      const p = g.attributes.position;
      const colors = [];
      for (let i = 0; i < p.count; i++) {
        const [a, b, c] = [p.getX(i), p.getY(i), p.getZ(i)];
        const angle = Math.atan2(c, a);
        const t = b / h + 0.5;
        const k = 1 + Math.sin(angle * 7 + x) * 0.17 * (1 - t) + Math.sin(angle * 13 + b * 3) * 0.06;
        p.setXYZ(i, a * k, b + Math.sin(angle * 5 + a * 3) * 0.05, c * k);
        const snow = t > 0.5 + Math.sin(angle * 9) * 0.13;
        colors.push(...(snow ? [1, 1, 1] : [0.16, 0.25, 0.36]));
      }
      g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      add(g.toNonIndexed(), mat('#ffffff', null, { vertexColors: true, flatShading: true, roughness: 0.9 }), [x, h / 2, z]);
    };
    peak(-0.35, 0, 3, 1.55);
    peak(1.1, 0.35, 2, 1.15);
    peak(-1.5, 0.45, 1.6, 0.95);
  },
  autumn() {
    // A leaf of the pipal, the tree on the seals.
    const g = new THREE.ShapeGeometry(new THREE.Shape(new THREE.SplineCurve([[0, 1.05], [0.75, 1.3], [1.35, 0.75], [1.2, -0.1], [0.55, -0.85], [0.16, -1.3], [0, -2.1], [-0.16, -1.3], [-0.55, -0.85], [-1.2, -0.1], [-1.35, 0.75], [-0.75, 1.3], [0, 1.05]].map((p) => new THREE.Vector2(...p))).getPoints(120)), 1);
    const p = g.attributes.position;
    const uv = [];
    for (let i = 0; i < p.count; i++) uv.push(p.getX(i) / 3.4 + 0.5, p.getY(i) / 3.8 + 0.6);
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const veins = painted(512, (c, s) => {
      const f = c.createRadialGradient(s / 2, s * 0.35, 20, s / 2, s * 0.4, s * 0.5);
      for (const [a, color] of [[0, '#f0b030'], [0.55, '#d9701c'], [1, '#9c2f12']]) f.addColorStop(a, color);
      c.fillStyle = f;
      c.fillRect(0, 0, s, s);
      c.strokeStyle = '#ffdf8a';
      for (let i = 0; i < 7; i++) for (const k of [-1, 1]) {
        c.lineWidth = 5;
        c.beginPath();
        c.moveTo(s / 2, s * (0.2 + i * 0.09));
        c.quadraticCurveTo(s / 2 + k * s * 0.2, s * (0.17 + i * 0.09), s / 2 + k * s * 0.42, s * (0.06 + i * 0.1));
        c.stroke();
      }
    });
    add(g, mat('#ffffff', null, { map: veins, roughness: 0.5 }));
    tube([[0.12, 2.0, 0.1], [0, 1.4, 0.04], [0, 0.4, 0.05], [0, -1, 0.05], [0, -2, 0.02]], 0.055, mat('#ffd36e'));
    scene.rotation.z = -0.4;
  },
  rain() {
    const cloud = mat('#8d9cab', null, { roughness: 1 });
    for (const [x, y, z, r] of [[-1.05, 0.3, 0, 0.72], [-0.3, 0.75, -0.1, 0.92], [0.65, 0.6, 0, 0.8], [1.25, 0.2, 0, 0.6], [0.1, 0.15, 0.25, 0.8]]) add(lump(r, 0.12, 50), cloud, [x, y, z]);
    const drop = mat('#3fb4dc', null, { roughness: 0.08 });
    for (const [x, y] of [[-1.05, -1.0], [-0.35, -1.45], [0.3, -0.95], [0.95, -1.4]]) add(turned([[0.001, 0.42], [0.06, 0.25], [0.21, -0.06], [0.13, -0.24], [0.001, -0.28]], 24), drop, [x, y, 0.2], [0, 0, -0.15]);
  },
  moon() {
    const outline = [];
    for (let a = -1.95; a <= 1.951; a += 0.1) outline.push([-Math.cos(a) * 1.7, Math.sin(a) * 1.7]);
    const [ex, ey] = outline.at(-1);
    const r = Math.hypot(ex + 0.85 - 1.7, ey);
    for (let a = Math.atan2(ey, ex - 0.85); a <= Math.PI * 2 - Math.atan2(ey, ex - 0.85); a += 0.08) outline.push([0.85 + Math.cos(a) * r, Math.sin(a) * r]);
    add(flat(outline, 0.2, 0.13), metal('#e6ecf2', 0.34));
    scene.rotation.z = -0.35;
  },

  age1() {
    // A round hut of mud under thatch.
    add(rod(1.15, 1.3, 1.22), mat('#c08a5a', 'mud', { roughness: 0.95 }), [0, 0, 0]);
    const straw = T.thatch.clone();
    straw.repeat.set(5, 1);
    add(new THREE.ConeGeometry(1.85, 1.65, 48, 1), mat('#e0ae5c', null, { map: straw, roughness: 1 }), [0, 1.35, 0]);
    add(new THREE.ConeGeometry(0.4, 0.5, 24), mat('#8a5a2c', 'thatch'), [0, 2.06, 0]);
    door(0, -0.1, 1.17, 0.6, 1.05);
  },
  age2() {
    house(-0.35, 0, 0, 2.3, 1.7, 1.8, '#e2b184');
    house(0.05, 1.7, -0.25, 1.4, 1.1, 1.2, '#f0cba0');
    house(1.3, 0, 0.2, 1.1, 1.15, 1.3, '#c98e62');
    door(-0.7, 0.55, 0.9, 0.55, 1.1);
    door(0.1, 2.25, 0.36, 0.4, 0.65);
    add(slab(1.1, 0.07, 0.7, 0.03), mat('#b23a22', null, { map: cloth('stripes') }), [0.2, 1.22, 1.2], [0.35, 0, 0]);
    scene.rotation.y = -0.3;
  },
  age3() {
    // A walled mound with houses on it, and a gate between two towers.
    const wall = mat('#c0603c', 'mudbrick', { roughness: 0.95 });
    add(slab(4, 1.15, 2.4), wall, [0, 0.57, 0]);
    for (const x of [-1.95, -0.68, 0.68, 1.95]) {
      const edge = Math.abs(x) > 1;
      add(slab(0.72, edge ? 1.75 : 1.5, 0.72), wall, [x, edge ? 0.87 : 0.75, 1.15]);
      for (const s of [-0.24, 0, 0.24]) add(slab(0.17, 0.2, 0.74, 0.03), wall, [x + s, edge ? 1.8 : 1.55, 1.15]);
    }
    door(0, 0.5, 1.2, 0.6, 0.95);
    house(-1.1, 1.15, -0.3, 1.15, 0.95, 1.1, '#e8bd8e');
    house(1.15, 1.15, -0.3, 1.1, 0.8, 1.1, '#d9a273');
    house(0.05, 1.15, -0.55, 1.2, 1.7, 1, '#f2d3aa');
    door(0.05, 2.1, -0.04, 0.35, 0.6);
    door(-1.1, 1.8, 0.25, 0.3, 0.45);
    door(1.15, 1.7, 0.25, 0.3, 0.4);
  },
  age4() {
    // The Great Bath: water between steps, with pillars around it.
    const wall = mat('#c4683f', 'mudbrick', { roughness: 0.95 });
    add(slab(4.2, 0.5, 3.6), wall, [0, -0.25, 0]);
    for (const [w, d, x, z] of [[4.2, 0.75, 0, -1.42], [4.2, 0.45, 0, 1.57], [0.75, 3.6, -1.72, 0], [0.75, 3.6, 1.72, 0]]) add(slab(w, 0.4, d), wall, [x, 0.18, z]);
    add(new THREE.BoxGeometry(2.75, 0.1, 2.5), WATER(), [0, 0.12, 0.2]);
    for (let i = 0; i < 3; i++) add(slab(1.1, 0.2, 0.3, 0.02), mat('#dc8a58', 'plaster'), [0, 0.3 - i * 0.1, -0.95 + i * 0.27]);
    const pillar = mat('#f0cfa2', 'mudbrick');
    for (const x of [-1.7, -0.57, 0.57, 1.7]) add(slab(0.36, 1.35, 0.36), pillar, [x, 1, -1.5]);
    for (const s of [-1, 1]) for (const z of [-0.5, 0.5]) add(slab(0.36, 1.35, 0.36), pillar, [s * 1.75, 1, z]);
    add(slab(4.2, 0.28, 0.7), wall, [0, 1.8, -1.5]);
    for (const s of [-1, 1]) add(slab(0.65, 0.28, 2.4), wall, [s * 1.75, 1.8, -0.4]);
    add(slab(4, 0.1, 0.12, 0.03), GOLD(), [0, 1.8, -1.12]);
    scene.rotation.x = 0.42;
  },

  furrows() {
    const g = new THREE.PlaneGeometry(3.8, 3.8, 120, 120).rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, Math.max(Math.cos(p.getX(i) * 6.6) * 0.2, Math.cos(p.getZ(i) * 3.3) * 0.2));
    g.computeVertexNormals();
    add(g, mat('#8a4f2c', 'mud', { roughness: 1 }));
    add(slab(3.8, 0.5, 3.8), mat('#6d3b20', 'mud'), [0, -0.4, 0]);
    const green = mat('#7fae2e', null, { roughness: 0.6 });
    for (const x of [-1.43, -0.476, 0.476, 1.43]) for (const z of [-0.95, 0.95]) for (const t of [-0.5, 0, 0.5]) add(new THREE.SphereGeometry(0.42, 12, 10).scale(0.24, 1, 0.12).translate(0, 0.42, 0), green, [x, 0.1, z], [0, t, t * 1.3]);
    scene.rotation.set(0.35, 0.6, 0);
  },
  baskets() {
    const cane = weave();
    cane.wrapS = cane.wrapT = THREE.RepeatWrapping;
    cane.repeat.set(9, 3);
    add(turned([[0.95, -1.3], [1.15, -1.2], [1.45, -0.3], [1.6, 0.5]]), mat('#e2ab62', null, { map: cane, roughness: 0.85 }));
    const rim = mat('#a86a30', 'thatch');
    for (const [r, y, k] of [[1.6, 0.5, 0.15], [1.42, -0.4, 0.07], [1, -1.28, 0.1]]) add(new THREE.TorusGeometry(r, k, 12, 60), rim, [0, y, 0], [Math.PI / 2, 0, 0]);
    add(new THREE.TorusGeometry(1.5, 0.12, 12, 50, Math.PI), rim, [0, 0.5, 0]);
    for (let i = 0; i < 34; i++) {
      const a = i * 2.4;
      const r = 0.235 * Math.sqrt(i);
      add(new THREE.SphereGeometry(0.29, 18, 14), mat(['#c8402c', '#e2a53a', '#d9782e'][i % 3], null, { roughness: 0.35 }), [Math.cos(a) * r, 0.85 - r * r * 0.17, Math.sin(a) * r]);
    }
  },
  moulds() {
    const wood = WOOD();
    for (const s of [-1, 1]) {
      add(slab(3.4, 0.7, 0.2, 0.04), wood, [0, 0, s * 0.75]);
      add(slab(0.2, 0.7, 1.4, 0.04), wood, [s * 1.25, 0, 0]);
    }
    add(slab(2.25, 0.55, 1.25), mat('#94502f', 'mud', { roughness: 0.5 }), [0, 0, 0]);
    const brick = mat('#b5492c', 'plaster', { roughness: 0.95 });
    add(slab(2.2, 0.55, 1.1), brick, [0.35, -0.1, 2.05], [0, 0.16, 0]);
    add(slab(2.2, 0.55, 1.1), brick, [-0.1, 0.45, 2.1], [0, -0.12, 0]);
    scene.rotation.set(0.42, -0.45, 0);
  },
  wheel() {
    add(rod(1.75, 0.3), WOOD(), [0, -0.9, 0]);
    add(new THREE.TorusGeometry(1.75, 0.13, 12, 60), mat('#6b4226', 'planks'), [0, -0.9, 0], [Math.PI / 2, 0, 0]);
    add(rod(0.35, 0.8, 0.55), mat('#8d8a86', 'rock'), [0, -1.4, 0]);
    add(turned([[0.55, -0.75], [0.95, -0.3], [1.02, 0.15], [0.6, 0.7], [0.5, 0.95], [0.78, 1.2]]), mat('#c8683e', 'mud', { roughness: 0.35 }));
    for (const y of [-0.15, 0.2]) add(new THREE.TorusGeometry(1.0, 0.045, 10, 60), mat('#5c2512'), [0, y, 0], [Math.PI / 2, 0, 0]);
  },
  weights() {
    // Cubes of banded chert, each twice as heavy as the next.
    const chert = painted(256, (c, s) => {
      c.fillStyle = '#d9c4a0';
      c.fillRect(0, 0, s, s);
      ['#8a6a48', '#f2e6cc', '#a5825a', '#6d5138', '#e8d6b4', '#9a7448'].forEach((color, i) => {
        c.strokeStyle = color;
        c.lineWidth = 9 + (i % 3) * 7;
        c.beginPath();
        c.moveTo(0, i * 46 + 12);
        c.bezierCurveTo(80, i * 46 - 22, 160, i * 46 + 52, 256, i * 46 + 12);
        c.stroke();
      });
    });
    for (const [size, x, z, t, color] of [[1.75, -0.6, -0.4, 0.35, '#ffffff'], [1.2, 1.15, 0.1, -0.25, '#e0a080'], [0.8, 0.1, 1.15, 0.6, '#c8d0d0'], [0.5, 1.05, 1.35, 0.2, '#ffffff']]) add(slab(size, size, size, 0.07), mat(color, null, { map: chert, roughness: 0.25 }), [x, size / 2, z], [0, t, 0]);
  },
  carts() {
    const wood = WOOD();
    const wheel = (z) => {
      add(rod(1.05, 0.22).rotateX(Math.PI / 2), mat('#b57a45', 'planks'), [0, 0, z]);
      add(new THREE.TorusGeometry(1.05, 0.13, 10, 50), mat('#5e3a20', 'planks'), [0, 0, z]);
      for (const x of [-0.37, 0.37]) add(slab(0.07, 1.9, 0.05, 0.02), mat('#3a2212'), [x, 0, z + 0.12]);
      add(new THREE.SphereGeometry(0.24, 20, 14), COPPER(), [0, 0, z + 0.14]);
    };
    wheel(1);
    wheel(-1);
    add(slab(3, 0.2, 1.6), wood, [0.1, 0.6, 0]);
    add(rod(0.09, 2.3).rotateZ(Math.PI / 2), wood, [-2.1, 0.55, 0]);
    add(rod(0.08, 1.5).rotateX(Math.PI / 2), wood, [-3.1, 0.62, 0]);
    for (const x of [-1.2, -0.35, 0.5, 1.4]) for (const z of [-0.72, 0.72]) add(rod(0.07, 1), wood, [x, 1.1, z]);
    for (const z of [-0.72, 0.72]) add(rod(0.06, 2.9).rotateZ(Math.PI / 2), wood, [0.1, 1.5, z]);
    for (const [x, z] of [[-0.7, 0], [0.25, 0.1], [1, -0.05]]) add(lump(0.55, 0.12), mat('#e6cfa0', 'plaster'), [x, 1.15, z]);
    scene.rotation.y = 0.55;
  },
  wells() {
    for (let row = 0; row < 3; row++) for (let i = 0; i < 14; i++) {
      const a = ((i + (row % 2) / 2) / 14) * Math.PI * 2;
      const wedge = flat([[-0.3, 0.62], [0.3, 0.62], [0.2, 0], [-0.2, 0]], 0.42, 0.03).rotateX(-Math.PI / 2).translate(0, 0, -1.05);
      add(wedge, mat(['#a8452a', '#96391f', '#b9583a'][(i + row) % 3], 'plaster', { roughness: 0.95 }), [0, row * 0.52, 0], [0, a, 0]);
    }
    add(new THREE.CircleGeometry(1.2, 40), WATER(), [0, 0.8, 0], [-Math.PI / 2, 0, 0]);
    scene.rotation.x = 0.4;
  },
  banks() {
    // A wall of brick with the river standing high behind it.
    const g = new THREE.BoxGeometry(3.7, 2.1, 1.7, 60, 1, 24);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setY(i, p.getY(i) + Math.sin(p.getX(i) * 3.6 + p.getZ(i)) * 0.16);
    g.computeVertexNormals();
    add(g, WATER(), [0, 0, -1]);
    for (const x of [-1.25, 0.05, 1.35]) add(lump(0.25, 0.2).scale(2, 0.5, 1), mat('#f4fbfb'), [x - 0.1, 1.2, -0.45]);
    for (let row = 0; row < 4; row++) brickCourse(-1.4 + (row % 2) * 0.23, -0.85 + row * 0.47, 0.75 - row * 0.2, 4, 0.94, [0.9, 0.42, 0.7]);
    scene.rotation.set(0.12, -0.35, 0);
  },
  drill() {
    const wood = WOOD();
    add(rod(0.11, 2.9), wood, [0, 0.35, 0]);
    add(new THREE.ConeGeometry(0.11, 0.4, 16).rotateX(Math.PI), COPPER(), [0, -1.25, 0]);
    add(lump(0.35, 0.08).scale(1.2, 0.7, 1.2), mat('#8d8a86', 'rock'), [0, 1.85, 0]);
    tube([[-1.75, 0.35, 0.4], [-1.2, 0.85, 0.4], [0, 1.02, 0.4], [1.2, 0.85, 0.4], [1.75, 0.35, 0.4]], 0.12, wood);
    tube([[-1.7, 0.38, 0.4], [-0.2, 0.3, 0.2], [0.2, 0.24, 0.16], [1.7, 0.38, 0.4]], 0.04, mat('#f2e2b8'));
    for (const y of [0.18, 0.28, 0.38]) add(new THREE.TorusGeometry(0.14, 0.04, 8, 24), mat('#f2e2b8'), [0, y, 0], [Math.PI / 2, 0, 0]);
    add(new THREE.SphereGeometry(0.5, 30, 20).scale(1.7, 0.72, 0.8), mat('#c8401a', null, { roughness: 0.12 }), [0, -1.6, 0]);
  },
  furnace() {
    const clay = mat('#a85c38', 'mudbrick', { roughness: 0.95 });
    add(turned([[1.55, -1.5], [1.5, -0.8], [1.2, 0.1], [0.78, 0.75], [0.7, 1.05], [0.6, 1.05]]), clay);
    add(new THREE.TorusGeometry(0.7, 0.12, 12, 40), mat('#6d3520', 'mud'), [0, 1.05, 0], [Math.PI / 2, 0, 0]);
    add(new THREE.CircleGeometry(0.62, 30).scale(1, 1.1, 1), glow('#e8400a', 0.7), [0, -0.85, 1.52], [-0.12, 0, 0]);
    add(new THREE.TorusGeometry(0.64, 0.15, 12, 40).scale(1, 1.1, 1), mat('#5c2a18', 'mud'), [0, -0.85, 1.52], [-0.12, 0, 0]);
    flame(0.8, 0.34, 0.08, glow('#ffa31c', 0.8), [0.05, -1.35, 1.6]);
    flame(1.7, 0.85, 0.2, glow('#e8400a', 0.7), [0, 0.85, 0]);
    flame(1.0, 0.5, 0.12, glow('#ffa31c', 0.8), [0.02, 0.95, 0.5]);
  },
  signs() {
    // A tag of clay with signs pressed into it, on its cord.
    const cut = (bump) => painted(512, (c, s) => {
      c.fillStyle = bump ? '#fff' : '#c4744a';
      c.fillRect(0, 0, s, s);
      c.strokeStyle = bump ? '#000' : '#451c0c';
      c.scale(s / 48, s / 48);
      c.lineWidth = 3;
      c.lineCap = c.lineJoin = 'round';
      c.stroke(new Path2D('M8 33L16 17Q21 10 16 8Q9 8 9 13Q9 18 20 33M27 12V34M33 12V34M39 12V34M27 23H39'));
    });
    const front = mat('#ffffff', null, { map: cut(false), roughness: 0.7 });
    front.bumpMap = cut(true);
    front.bumpScale = 9;
    add(slab(3.2, 2.5, 0.7, 0.3), mat('#b5653e', 'plaster'), [0, -0.3, -0.36]);
    add(new THREE.PlaneGeometry(2.8, 2.1), front, [0, -0.35, 0]);
    tube([[1.15, 0.6, 0.02], [1.35, 1.2, 0.2], [0.7, 1.75, 0], [-0.3, 1.45, 0], [-1.3, 1.75, 0]], 0.09, mat('#e8cf98', 'thatch'));
    scene.rotation.set(-0.1, -0.3, 0.06);
  },
  sails() {
    const hull = new THREE.SphereGeometry(1, 50, 24, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
    const p = hull.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      p.setXYZ(i, x * 2, p.getY(i) * 0.75 + x ** 4 * 0.75, p.getZ(i) * 0.65);
    }
    hull.computeVertexNormals();
    add(hull, mat('#b0713a', 'planks'), [0, -0.9, 0]);
    tube([[-2, -0.15, 0], [-1.2, -0.75, 0.52], [0, -0.9, 0.66], [1.2, -0.75, 0.52], [2, -0.15, 0]], 0.08, mat('#6b3d1e'));
    add(rod(0.07, 3.1), WOOD(), [0, 0.6, 0]);
    add(rod(0.06, 2.6).rotateZ(Math.PI / 2), WOOD(), [0, 1.85, 0.05]);
    const sail = new THREE.PlaneGeometry(2.4, 2.1, 30, 20);
    const q = sail.attributes.position;
    for (let i = 0; i < q.count; i++) q.setZ(i, Math.cos(q.getX(i) * 1.2) * Math.cos(q.getY(i) * 1.3) * 0.55);
    sail.computeVertexNormals();
    const bands = painted(256, (c, s) => {
      c.fillStyle = '#f3e4c2';
      c.fillRect(0, 0, s, s);
      c.fillStyle = '#b23a22';
      for (const x of [0.12, 0.44, 0.76]) c.fillRect(s * x, 0, s * 0.13, s);
    });
    add(sail, mat('#ffffff', null, { map: bands, roughness: 0.9 }), [0, 0.8, 0.08]);
    const sea = new THREE.BoxGeometry(4.4, 0.4, 2, 60, 1, 10);
    const w = sea.attributes.position;
    for (let i = 0; i < w.count; i++) if (w.getY(i) > 0) w.setY(i, 0.2 + Math.sin(w.getX(i) * 4 + w.getZ(i) * 2) * 0.1);
    sea.computeVertexNormals();
    add(sea, WATER(), [0, -1.55, 0]);
    scene.rotation.y = -0.3;
  },
  festivals() {
    // A drum painted red, laced from skin to skin.
    add(turned([[1.05, -1.15], [1.32, -0.5], [1.38, 0], [1.32, 0.5], [1.05, 1.15]]), mat('#b52f1c', 'plaster', { roughness: 0.4 }));
    for (const s of [-1, 1]) {
      add(new THREE.CircleGeometry(1.08, 40), mat('#f3dfb8', 'plaster', { roughness: 0.7 }), [0, s * 1.17, 0], [-Math.PI / 2, 0, 0]);
      add(new THREE.TorusGeometry(1.07, 0.13, 12, 50), GOLD(), [0, s * 1.15, 0], [Math.PI / 2, 0, 0]);
    }
    add(new THREE.CircleGeometry(0.42, 30), mat('#3a1e12'), [0, 1.18, 0], [-Math.PI / 2, 0, 0]);
    const cord = mat('#f6e6bf');
    for (let i = 0; i < 24; i++) {
      const at = (k, r) => { const a = (k / 24) * Math.PI * 2; return [Math.cos(a) * r, Math.sin(a) * r]; };
      const [[a, b], [c, d], [e, f]] = [at(i, 1.12), at(i + 0.5, 1.42), at(i + 1, 1.12)];
      const up = i % 2 ? 1 : -1;
      tube([[a, up * 1.1, b], [c, 0, d], [e, -up * 1.1, f]], 0.04, cord);
    }
    for (const s of [-1, 1]) {
      add(rod(0.08, 2), WOOD(), [s * 0.8, 1.75, 0.5], [0.5, 0, s * -0.95]);
      add(new THREE.SphereGeometry(0.2, 18, 14), mat('#e8c37a', 'thatch'), [s * 0.0 + s * 0.0, 1.32, 0.23 + s * 0.12]);
    }
    scene.rotation.x = 0.3;
  },
  tools() {
    const axe = new THREE.Group();
    const chisel = new THREE.Group();
    axe.add(add(rod(0.12, 3.6, 0.15), WOOD()), add(flat([[-0.2, -0.3], [0.2, -0.3], [1.15, -0.65], [1.3, 0], [1.15, 0.65], [0.2, 0.3], [-0.2, 0.3]], 0.12, 0.08), blade('#f0924e'), [0, 1.3, 0]));
    for (const y of [1.1, 1.5]) axe.add(add(new THREE.TorusGeometry(0.19, 0.06, 10, 24), mat('#e8cf98', 'thatch'), [0, y, 0], [Math.PI / 2, 0, 0]));
    chisel.add(add(rod(0.2, 1.5, 0.16), WOOD(), [0, -0.95, 0]), add(flat([[-0.13, -0.3], [0.13, -0.3], [0.2, 1.7], [0.32, 2.05], [-0.32, 2.05], [-0.2, 1.7]], 0.1, 0.05), blade('#f0924e'), [0, 0, 0]));
    axe.rotation.z = -0.7;
    chisel.rotation.z = 0.75;
    chisel.position.z = -0.4;
    scene.add(axe, chisel);
  },
  locked() {
    const bronze = metal('#d99a4a', 0.34);
    add(new RoundedBoxGeometry(2.7, 2.2, 0.9, 4, 0.22), bronze, [0, -0.7, 0]);
    add(new THREE.TorusGeometry(0.85, 0.2, 16, 40, Math.PI), COPPER(), [0, 0.95, 0]);
    for (const s of [-1, 1]) add(rod(0.2, 0.7), COPPER(), [s * 0.85, 0.62, 0]);
    add(new THREE.CircleGeometry(0.36, 30), mat('#160b06'), [0, -0.5, 0.47]);
    add(new THREE.PlaneGeometry(0.3, 0.8), mat('#160b06'), [0, -1, 0.47]);
  },
};
window.bake = (names) => bakeAll(SYMBOLS, names, 144);
window.ready = true;
