/** The great works. Each is the largest thing in the city once it stands. */
import * as THREE from 'three';
import type { Builder } from './buildingModels';
import { hall, pillar } from './courtModels';

const RED = '#9c3a26';
const GOLD = '#e0b04a';

/** Broad steps up to a platform, in the middle of the front. */
function steps(b: Builder, wide: number, high: number, x: number, z: number, count = 5) {
  for (let i = 0; i < count; i++) b.box('paving', wide, (high / count) * (count - i), 0.2, x, 0, z + i * 0.17);
  for (const s of [-1, 1]) b.box('stone', 0.2, high + 0.2, 0.17 * count, x + s * (wide / 2 + 0.12), 0, z + 0.34);
}

/** 27 blocks of brick with air shafts between them, under one long roof, and bays where the carts unload. */
export function greatGranary(b: Builder, w: number, d: number) {
  const y = 0.95;
  b.box('stone', w, 0.5, d, 0, -0.3, 0);
  b.box('brick', w - 0.3, 0.75, d - 0.5, 0, 0.2, -0.1);
  steps(b, 1.5, y, -w * 0.3, d / 2 - 0.55);
  const [bw, bd] = [(w - 1.3) / 5, (d - 1.9) / 3];
  for (let i = 0; i < 5; i++) for (let k = 0; k < 3; k++) {
    const [x, z] = [(i - 2) * (bw + 0.12), (k - 1) * (bd + 0.14) - 0.35];
    b.box('brick', bw, 0.72, bd, x, y, z);
    // Slits for the air under the grain.
    if (k === 2) for (const s of [-1, 0, 1]) b.box('dark', 0.1, 0.42, 0.04, x + s * bw * 0.27, y + 0.12, z + bd / 2 + 0.01);
  }
  const [hw, hd, top] = [w - 1, d - 1.6, y + 0.72];
  b.box('planks', hw + 0.1, 0.1, hd + 0.1, 0, top, -0.35);
  b.box('mudbrick', hw - 0.1, 0.9, hd - 0.1, 0, top + 0.1, -0.35);
  b.ribs('mudbrick', 9, hw - 0.4, 0.9, 0, top + 0.1, -0.35 + hd / 2 - 0.05, 0.1);
  b.colorBox(RED, hw - 0.06, 0.07, hd - 0.06, 0, top + 0.82, -0.35);
  for (const s of [-1.5, -0.5, 0.5, 1.5]) b.opening('z', s * (hw / 4.4), top + 0.12, -0.35 + hd / 2, 0.46, 0.66, true);
  b.gable('thatch', 'mudbrick', hw, hd, 0, top + 1, -0.35, 1.05, false, 0.3, 0.16);
  // Three vents ride on the ridge.
  for (const x of [-hw * 0.3, 0, hw * 0.3]) {
    b.box('planks', 0.5, 0.34, 0.5, x, top + 2, -0.35);
    b.gable('thatch', 'planks', 0.5, 0.5, x, top + 2.34, -0.35, 0.24, false, 0.1, 0.07);
  }
  // The loading bay, with sacks, jars and a hoist.
  const bay = w * 0.22;
  b.box('planks', 2.1, 0.08, 0.8, bay, y, d / 2 - 0.55);
  for (const s of [-1, 1]) b.post(bay + s * 0.95, 0, d / 2 - 0.2, 1.9, 0.05);
  b.reeds(2.2, 0.95, bay, 1.95, d / 2 - 0.5, 0.2);
  b.box('planks', 0.07, 0.07, 1.1, bay, 2.2, d / 2 - 0.3);
  b.post(bay, 1.2, d / 2 + 0.12, 1, 0.012);
  for (let i = 0; i < 5; i++) b.color(i % 2 ? '#b89c68' : '#a5895a', new THREE.SphereGeometry(0.19, 10, 8).scale(1, 0.8, 0.85).translate(bay - 0.7 + i * 0.34, y + 0.22 + (i === 2 ? 0.1 : 0), d / 2 - 0.45));
  for (let i = 0; i < 4; i++) b.pot(-w * 0.08 + i * 0.26, d / 2 - 0.02, 1.1 - (i % 2) * 0.2, 0.2);
  for (const s of [-1, 1]) b.banner(s * (w / 2 - 0.3), y, d / 2 - 0.5, 1.7, s < 0 ? '#c9842a' : '#b8322a');
}

/** Twenty pillars in four rows carry a roof with a raised middle. The elders and scribes sit between them. */
export function pillaredHall(b: Builder, w: number, d: number) {
  const y = 0.7;
  b.box('stone', w, 0.55, d, 0, -0.3, 0);
  b.box('brick', w - 0.3, 0.45, d - 0.3, 0, 0.25, 0);
  b.box('paving', w - 0.4, 0.03, d - 0.4, 0, y - 0.01, 0);
  steps(b, 2.6, y, 0, d / 2 - 0.25, 4);
  const [hw, hd, hz] = [w - 1.1, d - 1.5, -0.15];
  for (let i = 0; i < 5; i++) for (let k = 0; k < 4; k++) pillar(b, (i - 2) * (hw / 4.35), y, hz + (k - 1.5) * (hd / 3.3), 1.75, 0.1);
  // A wall closes the back.
  b.box('plaster', hw + 0.1, 1.75, 0.2, 0, y, hz - hd / 2 - 0.06);
  for (const s of [-1, 0, 1]) b.hanging(s * hw * 0.3, y + 1.6, hz - hd / 2 + 0.06, 0.6, 1, s ? '#8c2a22' : '#2f5f7c', true);
  b.box('planks', hw + 0.3, 0.16, hd + 0.3, 0, y + 1.75, hz);
  b.colorBox(RED, hw + 0.33, 0.06, hd + 0.33, 0, y + 1.79, hz);
  b.flatRoof('plaster', hw + 0.3, hd + 0.3, 0, y + 1.9, hz, 0.2);
  // The raised middle lets in the light.
  const up = y + 1.95;
  for (const sx of [-1, 0, 1]) for (const sz of [-1, 1]) pillar(b, sx * hw * 0.24, up, hz + sz * hd * 0.19, 0.62, 0.06);
  b.box('planks', hw * 0.58, 0.08, hd * 0.5, 0, up + 0.62, hz);
  b.gable('roof', 'planks', hw * 0.58, hd * 0.5, 0, up + 0.7, hz, 0.66, false, 0.24, 0.1);
  for (const s of [-1, 1]) b.color(GOLD, new THREE.ConeGeometry(0.06, 0.4, 8).translate(s * (hw * 0.29 + 0.2), up + 1.62, hz));
  // Mats in two rows, and tablets before them.
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) {
    b.colorBox(i % 2 ? '#8a4030' : '#6f6a4a', 0.5, 0.02, 0.34, (i - 1.5) * (hw / 4.35), y + 0.02, hz + s * 0.42);
    b.colorBox('#d9cdb4', 0.15, 0.03, 0.11, (i - 1.5) * (hw / 4.35), y + 0.05, hz + s * 0.42 + 0.22);
  }
  for (const s of [-1, 1]) {
    b.color('#b4583a', new THREE.CylinderGeometry(0.2, 0.1, 0.12, 14).translate(s * 1.75, y + 0.42, d / 2 - 0.35));
    b.box('stone', 0.24, 0.38, 0.24, s * 1.75, y, d / 2 - 0.35);
    b.color('#ffb04a', new THREE.ConeGeometry(0.07, 0.24, 8).translate(s * 1.75, y + 0.58, d / 2 - 0.35));
    b.banner(s * (w / 2 - 0.25), y, d / 2 - 0.35, 2, s < 0 ? '#2f7f88' : '#b8322a');
    b.tub(s * (w / 2 - 0.45), 0.2, 1.3, y);
  }
}

/** A long basin of baked brick with ships in it, a wharf, and a warehouse on a high base, as at Lothal. */
export function greatDock(b: Builder, w: number, d: number) {
  const wall = 0.32;
  const [bw, bd, bx, bz] = [w * 0.62, d * 0.86, w * 0.19 - 0.05, 0];
  b.box('paving', w, 0.34, d, 0, -0.3, 0);
  for (const s of [-1, 1]) {
    b.box('brick', bw, 0.6, wall, bx, -0.1, bz + s * (bd / 2 - wall / 2));
    b.box('brick', wall, 0.6, bd - wall * 2, bx + s * (bw / 2 - wall / 2), -0.1, bz);
    b.box('stone', bw + 0.1, 0.07, wall + 0.1, bx, 0.5, bz + s * (bd / 2 - wall / 2));
  }
  b.box('water', bw - wall * 2, 0.03, bd - wall * 2, bx, 0.22, bz);
  // The gate through which the tide comes in.
  b.box('dark', 0.9, 0.3, wall + 0.04, bx + bw * 0.25, 0.22, bz + bd / 2 - wall / 2);
  for (const s of [-1, 1]) b.post(bx + bw * 0.25 + s * 0.52, 0.1, bz + bd / 2 - wall / 2, 1.25, 0.07);
  b.box('planks', 1.2, 0.09, 0.12, bx + bw * 0.25, 1.3, bz + bd / 2 - wall / 2);
  // Two ships lie here.
  for (const [x, z, sail] of [[bx - bw * 0.16, -bd * 0.17, '#d8c49a'], [bx + bw * 0.14, bd * 0.13, '#a8452f']] as const) {
    const hull = new THREE.SphereGeometry(0.5, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(1.9, 0.62, 0.66).translate(x, 0.52, z);
    b.color('#6b4527', hull);
    b.color('#8a5d36', new THREE.CylinderGeometry(0.5, 0.5, 0.05, 18).scale(1.86, 1, 0.64).translate(x, 0.5, z));
    for (const s of [-1, 1]) b.color('#5a3820', new THREE.BoxGeometry(0.1, 0.5, 0.1).rotateZ(-s * 0.5).translate(x + s * 0.98, 0.66, z));
    b.post(x, 0.5, z, 1.55, 0.03);
    b.color('#7b5532', new THREE.CylinderGeometry(0.02, 0.02, 1.15, 6).rotateX(Math.PI / 2).translate(x + 0.03, 1.9, z));
    b.drape(sail, 1.05, 0.82, x + 0.05, 1.88, z, 'x');
    b.pot(x - 0.4, z + 0.05, 0.7, 0.52);
    b.pot(x - 0.62, z - 0.05, 0.6, 0.52);
  }
  // The wharf between the water and the warehouse.
  const wx = bx - bw / 2 - 0.42;
  b.box('planks', 0.75, 0.1, bd, wx, 0.42, 0);
  for (let i = 0; i < 5; i++) b.post(bx - bw / 2 - 0.08, -0.1, (i - 2) * (bd / 4.4), 0.85, 0.045);
  for (let i = 0; i < 5; i++) b.pot(wx + (i % 2 ? 0.16 : -0.12), -bd * 0.38 + i * 0.3, 0.95, 0.52);
  for (let i = 0; i < 4; i++) b.color(i % 2 ? '#b89c68' : '#a5895a', new THREE.SphereGeometry(0.17, 10, 8).scale(1, 0.8, 0.85).translate(wx, 0.66, bd * 0.12 + i * 0.28));
  // The warehouse stands safe from the flood.
  const [hw, hd, hx] = [w * 0.25, d * 0.72, -w / 2 + w * 0.145];
  b.box('mudbrick', hw + 0.3, 0.85, hd + 0.4, hx, 0, -d * 0.06);
  hall(b, 'brick', hw, 1.15, hd, hx, 0.85, -d * 0.06);
  for (const s of [-1, 0, 1]) b.opening('x', hx + hw / 2 + 0.01, 0.85, -d * 0.06 + s * hd * 0.3, 0.5, 0.72, true);
  for (let i = 0; i < 5; i++) b.box('paving', hw * 0.5, 0.17 * (5 - i), 0.18, hx, 0, -d * 0.06 + hd / 2 + 0.28 + i * 0.16);
  b.opening('z', hx, 0.85, -d * 0.06 + hd / 2 + 0.01, 0.5, 0.78, true);
  b.banner(hx - hw / 2 + 0.1, 2.2, -d * 0.3, 1.2, '#2f7f88');
  b.banner(w / 2 - 0.15, 0, d / 2 - 0.2, 1.9, '#c9842a');
}

/** What the years have left of a building: broken walls, a few pillars, and sand over everything. */
export function ruin(b: Builder, kind: 'kiln' | 'tomb' | 'store' | 'shrine') {
  const wall = (x: number, z: number, long: number, turned: boolean, seed: number) => {
    // Every piece broke off at another height.
    const n = Math.max(2, Math.round(long / 0.42));
    for (let i = 0; i < n; i++) {
      const h = 0.22 + (((i * 7 + seed * 5) % 6) / 6) * 0.95;
      const at = -long / 2 + (i + 0.5) * (long / n);
      b.box(h > 0.8 ? 'mudbrick' : 'brick', turned ? 0.3 : long / n, h, turned ? long / n : 0.3, x + (turned ? 0 : at), -0.05, z + (turned ? at : 0));
    }
  };
  b.box('paving', 3.3, 0.1, 2.9, 0, -0.06, 0);
  wall(0, -1.45, 3.4, false, 1);
  wall(-1.65, 0, 2.6, true, 2);
  wall(1.65, -0.4, 1.8, true, 3);
  wall(-1, 1.45, 1.2, false, 4);
  for (let i = 0; i < 9; i++) b.box('brick', 0.3, 0.13, 0.16, Math.sin(i * 2.4) * 1.9, 0, Math.cos(i * 3.1) * 1.9, i * 0.7);
  if (kind === 'kiln') {
    b.color('#8a5638', new THREE.CylinderGeometry(0.55, 0.8, 0.8, 18, 1, true).translate(0, 0.35, -0.2));
    for (let i = 0; i < 4; i++) b.pot(-0.9 + i * 0.3, 0.75, 0.9 - (i % 2) * 0.25);
  } else if (kind === 'tomb') {
    b.color('#a8916a', new THREE.SphereGeometry(1.1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.55, 0.85).translate(0, 0, -0.1));
    b.box('stone', 0.75, 0.62, 0.2, 0, 0, 0.9);
    b.box('dark', 0.42, 0.44, 0.06, 0, 0, 1);
  } else if (kind === 'store') {
    for (const [x, z, s] of [[-0.9, -0.7, 2.2], [-0.2, -0.8, 2.4], [0.6, -0.7, 2.1], [0.9, 0.2, 1.7]]) b.pot(x, z, s);
  } else {
    for (const [x, h] of [[-0.9, 1.7], [0.9, 1.1]]) pillar(b, x, 0, -0.5, h, 0.11);
    b.box('stone', 0.8, 0.5, 0.5, 0, 0, -0.6);
    b.color(GOLD, new THREE.SphereGeometry(0.1, 12, 8).translate(0, 0.6, -0.6));
  }
}
