/** The palace, the places of the army, and the yards where food is made to keep. */
import * as THREE from 'three';
import type { Room } from '../sim/courtdefs';
import { noise } from '../sim/rng';
import type { Builder } from './buildingModels';

const RED = '#9c3a26';
const GOLD = '#e0b04a';

/** A red pillar with a golden head and foot. */
export function pillar(b: Builder, x: number, y: number, z: number, h: number, r = 0.075) {
  b.color('#a5402a', new THREE.CylinderGeometry(r, r * 1.2, h - 0.16, 12).translate(x, y + h / 2, z));
  b.color('#e3b04a', new THREE.CylinderGeometry(r * 1.65, r, 0.1, 12).translate(x, y + h - 0.05, z));
  b.color('#e3b04a', new THREE.CylinderGeometry(r * 1.45, r * 1.65, 0.08, 12).translate(x, y + 0.04, z));
}

/** A hall with a flat roof, bands of colour and a row of rounded battlements. */
export function hall(b: Builder, wall: 'plaster' | 'mudbrick' | 'brick', w: number, h: number, d: number, x: number, y: number, z: number) {
  b.box(wall, w, h, d, x, y, z);
  b.colorBox(RED, w + 0.015, 0.09, d + 0.015, x, y + 0.08, z);
  b.colorBox(GOLD, w + 0.012, 0.045, d + 0.012, x, y + h - 0.24, z);
  b.box('plaster', w + 0.18, 0.12, d + 0.18, x, y + h, z);
  b.flatRoof(wall, w + 0.1, d + 0.1, x, y + h + 0.1, z, 0.16);
  const n = Math.max(3, Math.round(w / 0.42));
  for (let i = 0; i < n; i++) for (const s of [-1, 1]) b.box('plaster', 0.2, 0.14, 0.09, x + ((i + 0.5) / n - 0.5) * w, y + h + 0.24, z + s * (d / 2));
}

/**
 * The house of the king: a high platform with broad steps and a throne hall behind a porch.
 * Every room that is finished adds a wing, so the player sees the palace grow.
 */
export function palace(b: Builder, w: number, d: number, rooms: readonly Room[]) {
  const has = (r: Room) => rooms.includes(r);
  const y = 0.62;
  b.box('stone', w, 0.62, d, 0, -0.3, 0);
  b.box('brick', w - 0.4, 0.3, d - 0.4, 0, 0.32, 0);
  b.box('paving', w - 0.5, 0.03, d - 0.5, 0, y - 0.01, 0);
  for (let i = 0; i < 4; i++) b.box('paving', 2.4, 0.155 * (4 - i), 0.2, 0, 0, d / 2 - 0.22 + i * 0.17);
  for (const s of [-1, 1]) {
    b.box('stone', 0.22, 0.86, 0.85, s * 1.35, -0.02, d / 2 - 0.05);
    b.color('#b4583a', new THREE.CylinderGeometry(0.17, 0.09, 0.1, 14).translate(s * 1.35, 0.9, d / 2 + 0.1));
    b.color('#ffb04a', new THREE.ConeGeometry(0.06, 0.2, 8).translate(s * 1.35, 1.03, d / 2 + 0.1));
  }
  // The throne hall.
  const [hw, hd, hz] = [w * 0.42, d * 0.4, -d * 0.24];
  hall(b, 'plaster', hw, 1.6, hd, 0, y, hz);
  const front = hz + hd / 2;
  b.opening('z', 0, y, front + 0.01, 0.78, 1.12, true);
  for (const s of [-1, 1]) b.opening('z', s * hw * 0.31, y + 0.5, front + 0.01, 0.46, 0.5);
  for (let i = 0; i < 6; i++) pillar(b, (i - 2.5) * (hw / 5.2), y, front + 0.85, 1.32);
  b.box('planks', hw + 0.2, 0.12, 1.05, 0, y + 1.32, front + 0.45);
  b.awning('#8c2a22', hw + 0.1, 0.6, 0, y + 1.36, front + 1.2, 0.35);
  const roof = y + 1.76;
  if (has('chambers')) {
    // An upper floor with balconies under a steep wooden roof.
    b.box('brick', hw * 0.62, 1, hd * 0.66, -hw * 0.12, roof, hz - 0.1);
    b.colorBox(GOLD, hw * 0.625, 0.06, hd * 0.665, -hw * 0.12, roof + 0.84, hz - 0.1);
    b.gable('roof', 'planks', hw * 0.62, hd * 0.68, -hw * 0.12, roof + 1, hz - 0.1, 0.66, false, 0.24, 0.1);
    const face = hz - 0.1 + hd * 0.33;
    for (const s of [-1, 0, 1]) b.opening('z', -hw * 0.12 + s * 0.68, roof + 0.05, face + 0.01, 0.34, 0.66, true);
    b.box('planks', hw * 0.66, 0.05, 0.36, -hw * 0.12, roof + 0.02, face + 0.18);
    for (let i = 0; i < 9; i++) b.post(-hw * 0.12 + (i - 4) * (hw * 0.078), roof + 0.05, face + 0.34, 0.27, 0.016);
    b.box('planks', hw * 0.66, 0.035, 0.04, -hw * 0.12, roof + 0.32, face + 0.34);
    for (const s of [-1, 1]) b.color('#e8b84c', new THREE.ConeGeometry(0.04, 0.3, 8).translate(-hw * 0.12 + s * (hw * 0.31 + 0.2), roof + 1.84, hz - 0.1));
  }
  if (has('shrine')) {
    const [sx, sz] = [hw * 0.36, hz - 0.15];
    b.box('plaster', 0.86, 0.95, 0.86, sx, roof, sz);
    b.colorBox(RED, 0.88, 0.08, 0.88, sx, roof + 0.78, sz);
    b.color('#2f7f88', new THREE.SphereGeometry(0.45, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2).translate(sx, roof + 0.95, sz));
    b.color('#e8b84c', new THREE.SphereGeometry(0.08, 10, 8).translate(sx, roof + 1.45, sz));
    b.color('#e8b84c', new THREE.ConeGeometry(0.045, 0.34, 8).translate(sx, roof + 1.66, sz));
    b.opening('z', sx, roof, sz + 0.44, 0.3, 0.56, true);
    b.color('#ffb04a', new THREE.SphereGeometry(0.05, 8, 6).translate(sx, roof + 0.2, sz + 0.5));
  }
  const wing = w * 0.36;
  const [left, right] = [-wing, wing];
  const back = -d * 0.31;
  const fore = d * 0.06;
  const near = d * 0.36;
  const [ww, wd] = [w * 0.25, d * 0.3];
  if (has('scribes')) {
    hall(b, 'mudbrick', ww, 1.2, wd, left, y, back);
    b.opening('z', left, y, back + wd / 2 + 0.01, 0.42, 0.8, true);
    b.opening('x', left - ww / 2 - 0.01, y + 0.45, back, 0.42, 0.4);
    // Tablets and seals lie on the roof to dry.
    for (let i = 0; i < 8; i++) b.colorBox(i % 3 ? '#d9cdb4' : '#c08a5c', 0.18, 0.03, 0.13, left + ((i % 4) - 1.5) * 0.36, y + 1.36, back + (i < 4 ? -0.3 : 0.2));
  }
  if (has('treasury')) {
    hall(b, 'brick', ww, 1.3, wd, right, y, back);
    b.opening('z', right, y, back + wd / 2 + 0.01, 0.46, 0.78, true);
    for (const t of [0.2, 0.5]) b.colorBox('#d08a4c', 0.5, 0.05, 0.05, right, y + t, back + wd / 2 + 0.07);
    for (let i = 0; i < 3; i++) b.pot(right - ww * 0.36 + i * 0.26, back + wd / 2 + 0.26, 0.95 - i * 0.12, y);
    b.colorBox('#7a4a2a', 0.4, 0.24, 0.26, right + ww * 0.32, y, back + wd / 2 + 0.24);
    b.colorBox('#e8b84c', 0.42, 0.04, 0.28, right + ww * 0.32, y + 0.17, back + wd / 2 + 0.24);
  }
  /** An open pavilion on pillars. */
  const pavilion = (x: number, z: number, color: string) => {
    b.box('brick', ww, 0.14, wd, x, y, z);
    for (const sx of [-1, 0, 1]) for (const sz of [-1, 1]) pillar(b, x + sx * ww * 0.42, y + 0.14, z + sz * wd * 0.42, 1.05, 0.055);
    b.box('planks', ww + 0.16, 0.09, wd + 0.16, x, y + 1.19, z);
    b.gable('thatch', 'planks', ww, wd, x, y + 1.27, z, 0.46, false, 0.16, 0.11);
    b.colorBox(color, ww * 0.5, 0.02, wd * 0.56, x, y + 0.145, z);
  };
  if (has('lawCourt')) {
    pavilion(left, fore, '#8c2a22');
    // The seat of the judge, and the scales.
    b.box('stone', 0.56, 0.24, 0.34, left, y + 0.14, fore - wd * 0.24);
    b.box('stone', 0.56, 0.62, 0.1, left, y + 0.14, fore - wd * 0.38);
    b.post(left + 0.52, y + 0.14, fore + 0.1, 0.6, 0.018);
    b.box('planks', 0.42, 0.03, 0.03, left + 0.52, y + 0.72, fore + 0.1);
    for (const s of [-1, 1]) b.color('#d08a4c', new THREE.CylinderGeometry(0.08, 0.04, 0.03, 12).translate(left + 0.52 + s * 0.19, y + 0.52, fore + 0.1));
  }
  if (has('envoys')) {
    pavilion(right, fore, '#2f5f9c');
    for (let i = 0; i < 4; i++) b.color(['#c8402c', '#e3b04a', '#2f7f88', '#7a3a5c'][i], new THREE.SphereGeometry(0.15, 12, 8).scale(1.1, 0.45, 0.9).translate(right + (i % 2 ? 0.42 : -0.42), y + 0.21, fore + (i < 2 ? -0.3 : 0.35)));
    b.color('#d98a4a', new THREE.CylinderGeometry(0.2, 0.08, 0.07, 16).translate(right, y + 0.2, fore));
  }
  if (has('workshops')) {
    b.box('mudbrick', ww, 0.8, 0.14, right, y, near - wd * 0.33);
    b.box('mudbrick', 0.14, 0.8, wd * 0.6, right + ww / 2, y, near - wd * 0.05);
    for (const s of [-1, 1]) b.post(right + s * ww * 0.44, y, near + wd * 0.24, 0.86, 0.035);
    b.reeds(ww + 0.06, wd * 0.68, right, y + 0.96, near - wd * 0.04, 0.13);
    b.box('planks', ww * 0.6, 0.05, 0.26, right, y + 0.28, near + 0.04);
    for (const s of [-1, 1]) b.box('mudbrick', 0.1, 0.27, 0.22, right + s * ww * 0.24, y, near + 0.04);
    for (let i = 0; i < 6; i++) b.color(['#c8402c', '#e3b04a', '#2f7f88'][i % 3], new THREE.IcosahedronGeometry(0.045, 0).translate(right + (i - 2.5) * 0.17, y + 0.36, near + 0.04));
    b.pot(right - ww * 0.4, near + wd * 0.34, 0.8, y);
  }
  if (has('garden')) {
    b.box('brick', ww + 0.1, 0.16, wd * 0.8, left, y, near);
    b.box('water', ww * 0.46, 0.02, wd * 0.34, left, y + 0.15, near + 0.04);
    for (const sx of [-1, 1]) {
      b.tub(left + sx * ww * 0.4, near - wd * 0.24, 1.7, y + 0.1);
      b.plant(left + sx * ww * 0.4, near + wd * 0.18, 1.2, sx < 0 ? '#e8583c' : '#f4c23a', y + 0.16);
      b.plant(left + sx * ww * 0.12, near - wd * 0.3, 1.1, '#d65a9a', y + 0.16);
    }
    for (let i = 0; i < 4; i++) b.color('#f4e6ee', new THREE.ConeGeometry(0.05, 0.05, 6).translate(left + (i - 1.5) * 0.2, y + 0.2, near + 0.04 + (i % 2 ? 0.1 : -0.08)));
  }
  // While a wing is missing, its ground is an open court with a low wall and pots.
  for (const [room, x, z] of [['scribes', left, back], ['treasury', right, back], ['lawCourt', left, fore], ['envoys', right, fore], ['workshops', right, near], ['garden', left, near]] as const) {
    if (has(room)) continue;
    b.box('mudbrick', 0.12, 0.34, wd * 0.9, x + Math.sign(x) * (ww / 2 + 0.05), y, z);
    b.pot(x - 0.3 * Math.sign(x), z + 0.1, 0.9, y);
    if (z !== fore) b.tub(x + 0.4 * Math.sign(x), z, 1.1, y);
  }
  for (const s of [-1, 1]) {
    b.banner(s * hw * 0.46, roof, front - 0.1, 1.3, s < 0 ? '#b8322a' : '#c9842a');
    b.banner(s * (w / 2 - 0.3), y, d / 2 - 0.35, 1.7, s < 0 ? '#2f7f88' : '#b8322a');
  }
}

/** A tent of hides or cloth on poles. Its door looks to the front. */
function tent(b: Builder, x: number, z: number, w: number, d: number, h: number, color: string, trim: string) {
  const slope = Math.hypot(w / 2, h);
  const angle = Math.atan2(h, w / 2);
  for (const s of [-1, 1]) {
    const g = new THREE.PlaneGeometry(slope, d, 6, 5).rotateX(-Math.PI / 2);
    const { position } = g.attributes;
    for (let i = 0; i < position.count; i++) {
      const u = position.getX(i) / slope + 0.5;
      const v = position.getZ(i) / d + 0.5;
      // Cloth hangs in between the poles.
      position.setY(i, -Math.sin(u * Math.PI) * 0.09 * (0.5 + Math.sin(v * Math.PI) * 0.7));
    }
    g.computeVertexNormals();
    if (s < 0) g.rotateY(Math.PI);
    b.color(color, g.translate((s * slope) / 2, 0, 0).rotateZ(-s * angle).translate(x, h, z));
    const edge = new THREE.PlaneGeometry(slope, 0.12).rotateX(-Math.PI / 2);
    b.color(trim, edge.translate((s * slope) / 2, 0.012, d / 2 - 0.06).rotateZ(-s * angle).translate(x, h, z));
    // A flap folded open.
    const flap = new THREE.BufferGeometry();
    const a = [[0, h, d / 2 - 0.02], [s * (w / 2), 0, d / 2 - 0.02], [s * w * 0.16, 0, d / 2 + 0.06]];
    flap.setAttribute('position', new THREE.Float32BufferAttribute((s > 0 ? a : [a[0], a[2], a[1]]).flat(), 3));
    flap.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
    flap.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0], 2));
    b.color(color, flap.translate(x, 0, z));
    b.color('#c9ad6c', new THREE.CylinderGeometry(0.008, 0.008, 0.8, 4).rotateZ(s * 0.9).translate(x + s * (w / 2 + 0.18), 0.22, z + d * 0.3));
  }
  // Narrow enough to stay under the sagging cloth.
  b.box('dark', w * 0.3, h * 0.46, 0.03, x, 0, z - d * 0.32);
  for (const s of [-1, 1]) b.post(x, 0, z + s * (d / 2), h + 0.16, 0.026);
}

/** Tents along the back, and trodden ground in front where the soldiers stand in rows. */
export function camp(b: Builder, w: number, d: number) {
  b.box('mud', w, 0.36, d, 0, -0.33, 0);
  const back = -d / 2 + 1.15;
  const colors = ['#d9c9a0', '#cdb686', '#d6c296', '#c9ad7c'];
  for (let i = 0; i < 4; i++) tent(b, [-3.95, -2.05, 2.05, 3.95][i] * (w / 9.7), back, 1.6, 1.9, 1.15, colors[i], i % 2 ? '#8c2a22' : '#2f5f66');
  // The tent of the commander stands in the middle, larger and red.
  tent(b, 0, back + 0.05, 2.1, 2.2, 1.6, '#a83a2a', '#e0b04a');
  b.banner(0.02, 1.7, back + 1.1, 0.8, '#e0a02e');
  // Racks with spears and shields between the tents.
  for (const s of [-1, 1]) {
    const x = s * 1.02 * (w / 9.7);
    b.box('planks', 0.5, 0.05, 0.06, x, 0.72, back + 1.2);
    for (const t of [-1, 1]) b.post(x + t * 0.23, 0, back + 1.2, 0.76, 0.028);
    for (let i = 0; i < 4; i++) b.spear(x - 0.17 + i * 0.115, 0.02, back + 1.33, 0.12, 1.1);
    b.shield(x, 0.42, back + 1.24, s < 0 ? '#b8322a' : '#2f7f88', 'z', 0.15);
    b.pot(s * 2.98 * (w / 9.7), back + 0.98, 0.95);
    b.pot(s * 3.16 * (w / 9.7), back + 1.1, 0.7);
    // Posts with flags at the way in.
    b.banner(s * (w / 2 - 0.12), 0, d / 2 - 0.12, 1.9, s < 0 ? '#b8322a' : '#c9842a');
    b.post(s * (w / 2 - 0.12), 0, -d * 0.02, 1, 0.05);
  }
  // A pit for the fire with seats of logs.
  const [fx, fz] = CAMPFIRE;
  for (let i = 0; i < 9; i++) b.put('stone', new THREE.IcosahedronGeometry(0.075, 0).translate(fx + Math.sin(i * 0.698) * 0.27, 0.05, fz + Math.cos(i * 0.698) * 0.27));
  for (let i = 0; i < 4; i++) b.color('#4a3020', new THREE.CylinderGeometry(0.035, 0.035, 0.42, 6).rotateX(1.25).rotateY(i * 1.57 + 0.4).translate(fx, 0.09, fz));
  for (const s of [-1, 1]) b.put('log', new THREE.CylinderGeometry(0.09, 0.1, 0.9, 9).rotateX(Math.PI / 2).translate(fx + s * 0.72, 0.08, fz));
}
/** Where the fire of a camp burns, from its middle. */
export const CAMPFIRE = [-3.1, -0.3] as const;

/** Sand to fight on, straw men, targets for archers and a beam to climb over. */
export function drillYard(b: Builder, w: number, d: number) {
  b.box('mud', w, 0.36, d, 0, -0.335, 0);
  // The ground is marked off with stones, not walled in.
  const n = 26;
  for (let i = 0; i < n; i++) {
    const t = (i / n) * 4;
    const side = Math.floor(t);
    const u = (t - side - 0.5) * 2;
    const [x, z] = side === 0 ? [u, -1] : side === 1 ? [1, u] : side === 2 ? [-u, 1] : [-1, -u];
    b.put('stone', new THREE.IcosahedronGeometry(0.07 + noise(i, 2, 811) * 0.045, 0).translate(x * (w / 2 - 0.06), 0.03, z * (d / 2 - 0.06)));
  }
  for (const [i, x] of [-2.9, -1.4].entries()) {
    const z = -d / 2 + 0.45;
    for (const s of [-1, 1]) b.post(x + s * 0.2, 0, z - 0.1, 1.05, 0.03);
    for (const [r, color, out] of [[0.38, '#d9bd78', 0], [0.27, i ? '#2f5f9c' : '#b8322a', 0.05], [0.16, '#f4e6c4', 0.062], [0.07, '#b8322a', 0.074]] as const) b.color(color, new THREE.CylinderGeometry(r, r, 0.1, 22).rotateX(Math.PI / 2 - 0.12).translate(x, 0.72, z + out));
    for (let k = 0; k < 3; k++) b.color('#6b4a30', new THREE.CylinderGeometry(0.008, 0.008, 0.34, 4).rotateX(Math.PI / 2).translate(x + (noise(k, i, 812) - 0.5) * 0.34, 0.72 + (noise(k, i, 813) - 0.5) * 0.34, z + 0.22));
  }
  for (const x of [0.4, 1.7, 3]) {
    const z = -d / 2 + 0.5;
    b.post(x, 0, z, 1.05, 0.05);
    b.box('planks', 0.66, 0.06, 0.06, x, 0.78, z);
    b.put('thatch', new THREE.CylinderGeometry(0.15, 0.18, 0.5, 12).translate(x, 0.66, z));
    b.color('#d9bd78', new THREE.SphereGeometry(0.12, 12, 8).translate(x, 1.12, z));
    b.shield(x - 0.3, 0.72, z + 0.06, x > 1 && x < 2 ? '#2f7f88' : '#b8322a', 'z', 0.15);
  }
  for (const s of [-1, 1]) b.banner(s * (w / 2 - 0.15), 0, -d / 2 + 0.15, 1.6, s < 0 ? '#c9842a' : '#b8322a');
  // A rack of wooden weapons.
  for (const s of [-1, 1]) b.post(-w / 2 + 0.25, 0, s * 0.45, 0.72, 0.03);
  b.put('planks', new THREE.BoxGeometry(0.06, 0.05, 1).translate(-w / 2 + 0.25, 0.66, 0));
  for (let i = 0; i < 5; i++) b.color('#a57c50', new THREE.CylinderGeometry(0.018, 0.018, 0.95, 5).rotateZ(-0.16).translate(-w / 2 + 0.36, 0.47, (i - 2) * 0.18));
}

/** Thick walls, a forge under a chimney, and finished weapons along the front. */
export function armoury(b: Builder, w: number, d: number) {
  b.box('stone', w, 0.42, d, 0, -0.3, 0);
  const [hw, hd, x, z] = [w * 0.62, d * 0.62, w * 0.18, -d * 0.18];
  b.box('stone', hw, 1.35, hd, x, 0.12, z);
  b.colorBox('#8c3d2c', hw + 0.015, 0.09, hd + 0.015, x, 0.2, z);
  b.box('planks', hw + 0.24, 0.1, hd + 0.24, x, 1.47, z);
  b.gable('roof', 'planks', hw, hd, x, 1.56, z, 0.56, false, 0.24, 0.09);
  const front = z + hd / 2;
  b.opening('z', x - hw * 0.25, 0.12, front + 0.01, 0.5, 0.86, true);
  for (let i = 0; i < 3; i++) b.shield(x + hw * (0.08 + i * 0.16), 0.98, front + 0.03, ['#b8322a', '#2f7f88', '#e0a02e'][i], 'z', 0.15);
  for (const t of [0.6, -0.6]) b.sword(x + hw * 0.24, 0.5, front + 0.05 + (t > 0 ? 0 : 0.02), t);
  // The forge under its own roof on the left.
  const fx = -w * 0.33;
  b.soot(fx, 0.6, -d * 0.2, 1.2);
  b.box('brick', 0.62, 0.46, 0.56, fx, 0.12, -d * 0.2);
  b.color('#ff7a22', new THREE.CylinderGeometry(0.19, 0.19, 0.03, 16).translate(fx, 0.59, -d * 0.2));
  b.box('brick', 0.36, 1.75, 0.3, fx, 0.12, -d * 0.42);
  for (const sx of [-1, 1]) b.post(fx + sx * 0.5, 0.12, d * 0.12, 1.06, 0.04);
  b.reeds(w * 0.36, d * 0.52, fx, 1.2, -d * 0.08, 0.14);
  b.box('stone', 0.28, 0.32, 0.24, fx + 0.1, 0.12, d * 0.2);
  b.color('#d98a4a', new THREE.BoxGeometry(0.4, 0.03, 0.07).translate(fx + 0.1, 0.46, d * 0.2));
  b.box('planks', 1.05, 0.05, 0.06, w * 0.2, 0.78, d * 0.42);
  for (const s of [-1, 1]) b.post(w * 0.2 + s * 0.5, 0.12, d * 0.42, 0.72, 0.03);
  for (let i = 0; i < 6; i++) b.spear(w * 0.2 - 0.42 + i * 0.165, 0.12, d * 0.42 + 0.14, 0.12, 1.1);
  b.pot(fx - 0.34, d * 0.36, 1, 0.12);
}

/** Racks of fish and strips of meat, and pans of salt. */
export function dryingYard(b: Builder, w: number, d: number) {
  b.box('mud', w, 0.34, d, 0, -0.3, 0);
  for (let row = 0; row < 3; row++) {
    const z = -d * 0.3 + row * d * 0.28;
    const high = 1.02 - row * 0.12;
    for (const s of [-1, 1]) for (const lean of [-1, 1]) b.color('#7b5532', new THREE.CylinderGeometry(0.024, 0.028, high + 0.14, 6).rotateX(lean * 0.22).translate(s * w * 0.42, high / 2 + 0.03, z - lean * 0.11));
    b.color('#8a6540', new THREE.CylinderGeometry(0.02, 0.02, w * 0.92, 6).rotateZ(Math.PI / 2).translate(0, high + 0.02, z));
    const n = 11;
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n - 0.5) * w * 0.8;
      const own = noise(i, row, 821);
      if (row === 1) b.color(own > 0.5 ? '#8e3b26' : '#a5503a', new THREE.BoxGeometry(0.1, 0.3 + own * 0.08, 0.02).translate(x, high - 0.17, z));
      else {
        const tone = ['#b9b6a2', '#a49a82', '#c8bfa4'][Math.floor(own * 2.99)];
        b.color(tone, new THREE.SphereGeometry(0.08, 8, 6).scale(0.34, 1.75, 0.8).translate(x, high - 0.16, z));
        b.color(tone, new THREE.ConeGeometry(0.06, 0.09, 4).scale(0.3, 1, 1).translate(x, high - 0.33, z));
      }
    }
  }
  // White salt in flat pans, and a basket.
  for (const s of [-1, 1]) {
    b.color('#a8532f', new THREE.CylinderGeometry(0.24, 0.19, 0.08, 18).translate(s * w * 0.18, 0.08, d * 0.42));
    b.color('#f3efe6', new THREE.CylinderGeometry(0.2, 0.2, 0.03, 18).translate(s * w * 0.18, 0.115, d * 0.42));
  }
  b.pot(w * 0.42, d * 0.42, 0.9, 0.04);
  b.pot(-w * 0.42, d * 0.4, 0.75, 0.04);
}

/** What stands in the yard of the dairy: churns, the pot over the fire, and rows of jars with ghee. */
export function dairyYard(b: Builder, w: number, d: number) {
  for (const s of [0, 1]) {
    const x = w * (0.02 + s * 0.2);
    b.pot(x, d * 0.3, 1.45, 0.06);
    b.color('#8a6540', new THREE.CylinderGeometry(0.016, 0.016, 0.62, 6).translate(x, 0.72, d * 0.3));
    b.color('#c9ad6c', new THREE.TorusGeometry(0.03, 0.01, 5, 10).rotateX(Math.PI / 2).translate(x, 0.8, d * 0.3));
  }
  const fx = -w * 0.34;
  b.soot(fx, 0.5, -d * 0.05, 0.9);
  for (let i = 0; i < 3; i++) b.box('mudbrick', 0.12, 0.17, 0.12, fx + Math.sin(i * 2.09) * 0.17, 0.06, d * 0.3 + Math.cos(i * 2.09) * 0.17);
  b.color('#ff8a2e', new THREE.SphereGeometry(0.09, 8, 6).scale(1, 0.6, 1).translate(fx, 0.11, d * 0.3));
  b.pot(fx, d * 0.3, 1.2, 0.2);
  b.color('#f2c14e', new THREE.CircleGeometry(0.07, 12).rotateX(-Math.PI / 2).translate(fx, 0.595, d * 0.3));
  for (let i = 0; i < 6; i++) {
    const [x, z] = [w * 0.36 + (i % 2) * 0.17, d * (0.08 + Math.floor(i / 2) * 0.13)];
    b.pot(x, z, 0.62, 0.06);
    b.color('#f0e4c8', new THREE.SphereGeometry(0.055, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(x, 0.26, z));
  }
}
