import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Deed } from './poses';
import { tint } from './textures';

const box = (color: string, w: number, h: number, d: number, x: number, y: number, z: number, turn = 0) => tint(new THREE.BoxGeometry(w, h, d).rotateY(turn).translate(x, y, z), color);
const round = (color: string, r0: number, r1: number, h: number, x: number, y: number, z: number, sides = 12) => tint(new THREE.CylinderGeometry(r1, r0, h, sides).translate(x, y, z), color);
const lathe = (color: string, points: number[][], x: number, y: number, z: number) => tint(new THREE.LatheGeometry(points.map(([r, h]) => new THREE.Vector2(r, h)), 12).translate(x, y, z), color);
const ball = (color: string, r: number, x: number, y: number, z: number, flat = 1) => tint(new THREE.IcosahedronGeometry(r, 1).scale(1, flat, 1).translate(x, y, z), color);

const fish = (color: string, x: number, y: number, z: number, turn: number) => tint(mergeGeometries([
  new THREE.SphereGeometry(0.036, 8, 6).scale(1, 0.6, 3), new THREE.ConeGeometry(0.04, 0.06, 4).scale(1, 1, 0.35).rotateX(Math.PI / 2).translate(0, 0, -0.125),
].map((g) => g.toNonIndexed())).rotateY(turn).translate(x, y, z), color);

/** Four long dice of terracotta and a board scratched into a brick. Two people sit on either side. */
export const dice = () => mergeGeometries([
  box('#a5623c', 0.42, 0.035, 0.3, 0, 0.018, 0), ...[-2, -1, 0, 1, 2].map((i) => box('#5f3520', 0.006, 0.004, 0.26, i * 0.066, 0.037, 0)), ...[-1, 0, 1].map((i) => box('#5f3520', 0.34, 0.004, 0.006, 0, 0.037, i * 0.075)),
  ...[[0.05, 0.03, 0.3], [-0.04, -0.05, 1.1], [0.12, -0.06, 2]].map(([x, z, turn]) => box('#e9dcc4', 0.028, 0.028, 0.028, x, 0.052, z, turn)),
  ...[[-0.13, 0.08], [-0.08, 0.05], [0.14, 0.09]].map(([x, z], i) => tint(new THREE.ConeGeometry(0.014, 0.035, 7).translate(x, 0.055, z), i % 2 ? '#2f5f7c' : '#c8402c')),
]);

/** What stands in front of somebody who works sitting down. They face +z; the work is about a third of a tile ahead. */
export const PROPS: Partial<Record<Deed, () => THREE.BufferGeometry>> = {
  // The turning disc is apart: see WHEEL.
  throw: () => mergeGeometries([
    round('#4f3524', 0.07, 0.06, 0.13, 0, 0.06, 0.36),
    lathe('#a5583a', [[0.001, 0], [0.09, 0.01], [0.12, 0.07], [0.1, 0.13]], 0.36, 0, 0.3), round('#5d7f86', 0.095, 0.095, 0.01, 0.36, 0.11, 0.3),
    ball('#8a5a3c', 0.1, -0.36, 0.05, 0.34, 0.7), ball('#94643f', 0.07, -0.42, 0.04, 0.2, 0.7),
    lathe('#b4583a', [[0.04, 0], [0.09, 0.05], [0.1, 0.12], [0.05, 0.18], [0.07, 0.21]], 0.42, 0, 0.62), lathe('#b4583a', [[0.04, 0], [0.09, 0.05], [0.1, 0.12], [0.05, 0.18], [0.07, 0.21]], 0.2, 0, 0.7),
  ]),
  weave: () => mergeGeometries([
    ...[0.24, 0.95].map((z) => tint(new THREE.CylinderGeometry(0.02, 0.02, 0.74, 6).rotateZ(Math.PI / 2).translate(0, 0.16, z), '#7b5532')),
    ...[-0.33, 0.33].flatMap((x) => [0.24, 0.95].map((z) => round('#6b4a30', 0.02, 0.018, 0.24, x, 0.1, z, 6))),
    ...Array.from({ length: 17 }, (_, i) => box('#efe6d2', 0.008, 0.006, 0.7, -0.28 + i * 0.035, 0.175, 0.6)),
    box('#b8432f', 0.6, 0.008, 0.16, 0, 0.18, 0.32), box('#e3b04a', 0.6, 0.009, 0.02, 0, 0.181, 0.36), box('#2f5f7c', 0.6, 0.009, 0.025, 0, 0.181, 0.29),
    tint(new THREE.CylinderGeometry(0.014, 0.014, 0.7, 6).rotateZ(Math.PI / 2).translate(0, 0.2, 0.46), '#a57c50'),
    ball('#efe6d2', 0.06, 0.45, 0.05, 0.3), ball('#b8432f', 0.055, 0.5, 0.05, 0.42), ball('#e3b04a', 0.05, 0.42, 0.045, 0.45),
  ]),
  drill: () => mergeGeometries([
    box('#6b4a30', 0.32, 0.1, 0.16, 0, 0.05, 0.38), box('#8a6540', 0.34, 0.03, 0.18, 0, 0.11, 0.38),
    tint(new THREE.CylinderGeometry(0.008, 0.004, 0.19, 5).translate(0, 0.225, 0.36), '#5a3d24'),
    ...Array.from({ length: 12 }, (_, i) => ball(['#c8402c', '#d9542b', '#a8341f'][i % 3], 0.02, 0.32 + Math.cos(i * 2.4) * 0.018 * Math.sqrt(i), 0.05 + (i < 4 ? 0.02 : 0), 0.36 + Math.sin(i * 2.4) * 0.018 * Math.sqrt(i))),
    round('#b98d52', 0.07, 0.1, 0.05, 0.32, 0.025, 0.36), ball('#8a4a34', 0.05, -0.34, 0.03, 0.4, 0.7), ball('#a85a3a', 0.045, -0.28, 0.03, 0.5, 0.7),
  ]),
  saw: () => mergeGeometries([
    round('#6b4a30', 0.13, 0.13, 0.16, 0, 0.08, 0.38, 10), round('#c9a070', 0.125, 0.125, 0.01, 0, 0.165, 0.38, 10),
    tint(new THREE.ConeGeometry(0.055, 0.16, 8).rotateX(Math.PI / 2).translate(0.02, 0.2, 0.4), '#f4ead8'),
    ...[0, 1, 2, 3].map((i) => tint(new THREE.TorusGeometry(0.036, 0.009, 5, 12).rotateX(Math.PI / 2).translate(0.33, 0.015 + i * 0.016, 0.34), '#fbf3df')),
    ball('#e9dcc4', 0.05, -0.33, 0.035, 0.4), ball('#d9cbb0', 0.045, -0.26, 0.03, 0.5),
  ]),
  forge: () => mergeGeometries([
    round('#5f5750', 0.13, 0.1, 0.18, 0, 0.09, 0.37, 7), tint(new THREE.SphereGeometry(0.1, 12, 5, 0, Math.PI * 2, 0, 1.3).scale(1, 0.55, 1).translate(0, 0.18, 0.37), '#d08a4c'),
    round('#7a5638', 0.13, 0.16, 0.09, 0.42, 0.045, 0.42), ...[0, 1, 2, 3, 4].map((i) => ball(i % 2 ? '#e8642a' : '#2f2521', 0.04, 0.42 + Math.cos(i * 1.4) * 0.06, 0.1, 0.42 + Math.sin(i * 1.4) * 0.06)),
    lathe('#c9773f', [[0.001, 0], [0.08, 0.01], [0.11, 0.08], [0.09, 0.14], [0.1, 0.16]], -0.38, 0, 0.42),
  ]),
  carve: () => mergeGeometries([
    box('#6b4a30', 0.3, 0.14, 0.2, 0, 0.07, 0.36), box('#8a6540', 0.32, 0.03, 0.22, 0, 0.15, 0.36), box('#d9cdb4', 0.08, 0.03, 0.08, 0.02, 0.18, 0.35),
    ...[[0.3, 0.32], [0.36, 0.4], [0.29, 0.45]].map(([x, z], i) => box('#d9cdb4', 0.055, 0.025, 0.055, x, 0.014, z, i)), box('#b9ad94', 0.13, 0.08, 0.1, -0.32, 0.04, 0.38, 0.4),
  ]),
  mould: () => mergeGeometries([
    ...[-1, 1].flatMap((s) => [box('#7b5532', 0.34, 0.07, 0.025, 0, 0.04, 0.37 + s * 0.085), box('#7b5532', 0.025, 0.07, 0.17, s * 0.16, 0.04, 0.37)]), box('#9c6238', 0.3, 0.05, 0.15, 0, 0.035, 0.37),
    ball('#8a4d30', 0.16, 0.42, 0.06, 0.34, 0.6), ...[0, 1, 2, 3, 4, 5].map((i) => box(i % 2 ? '#b06a42' : '#a5623c', 0.27, 0.07, 0.14, -0.38 + (i % 2) * 0.02, 0.035 + Math.floor(i / 3) * 0.075, 0.28 + (i % 3) * 0.165)),
  ]),
  milk: () => mergeGeometries([
    lathe('#c8653c', [[0.05, 0], [0.12, 0.04], [0.15, 0.13], [0.12, 0.22], [0.1, 0.25], [0.12, 0.28]], 0, 0, 0.36), round('#fffaf0', 0.1, 0.1, 0.01, 0, 0.255, 0.36),
    lathe('#b4583a', [[0.05, 0], [0.1, 0.05], [0.12, 0.13], [0.07, 0.2], [0.09, 0.23]], 0.36, 0, 0.4),
  ]),
  gut: () => mergeGeometries([
    box('#8a6540', 0.34, 0.05, 0.2, 0, 0.09, 0.4), box('#5f432c', 0.05, 0.08, 0.16, -0.12, 0.03, 0.4), box('#5f432c', 0.05, 0.08, 0.16, 0.12, 0.03, 0.4),
    fish('#93a9ab', 0.03, 0.135, 0.4, 1.4), round('#b98d52', 0.1, 0.14, 0.09, 0.4, 0.045, 0.38), ...[0, 1, 2, 3].map((i) => fish(i % 2 ? '#b9c6c4' : '#8fa6a8', 0.4, 0.1 + i * 0.012, 0.32 + i * 0.045, 0.3 * i)),
    round('#c89a58', 0.09, 0.12, 0.06, -0.38, 0.03, 0.36), ball('#fbf7ee', 0.09, -0.38, 0.06, 0.36, 0.5),
  ]),
  churn: () => mergeGeometries([
    lathe('#b4583a', [[0.07, 0], [0.15, 0.05], [0.18, 0.15], [0.14, 0.25], [0.1, 0.29], [0.12, 0.32]], 0, 0, 0.42), round('#fffaf0', 0.1, 0.1, 0.01, 0, 0.29, 0.42),
    tint(new THREE.CylinderGeometry(0.013, 0.013, 0.62, 6).translate(0, 0.46, 0.42), '#7b5532'), tint(new THREE.TorusGeometry(0.022, 0.007, 5, 10).rotateX(Math.PI / 2).translate(0, 0.43, 0.42), '#efe6d0'),
    round('#6b4a30', 0.022, 0.018, 0.75, 0.24, 0.37, 0.55, 6), box('#6b4a30', 0.28, 0.025, 0.025, 0.12, 0.68, 0.5, 0.5),
    lathe('#c8653c', [[0.04, 0], [0.09, 0.04], [0.1, 0.1], [0.06, 0.16], [0.08, 0.18]], -0.36, 0, 0.4), round('#e8c25a', 0.055, 0.055, 0.01, -0.36, 0.165, 0.4),
  ]),
  grind: () => mergeGeometries([
    tint(new THREE.SphereGeometry(0.2, 12, 6).scale(0.75, 0.42, 1.25).translate(0, 0.06, 0.34), '#a39a8c'), tint(new THREE.SphereGeometry(0.15, 10, 4).scale(0.7, 0.12, 1.2).translate(0, 0.14, 0.34), '#e6d3a4'),
    round('#b98d52', 0.1, 0.14, 0.07, 0.36, 0.035, 0.38), round('#e2c98c', 0.12, 0.12, 0.012, 0.36, 0.07, 0.38), ball('#d9c08c', 0.11, -0.36, 0.08, 0.36, 0.9),
  ]),
};

/** The potter's wheel with a half-made pot on it. It turns around its own middle. */
export const wheel = () => mergeGeometries([
  round('#7a5638', 0.17, 0.17, 0.035, 0, 0, 0, 18), round('#8a4d30', 0.05, 0.06, 0.03, 0, 0.03, 0),
  lathe('#a5623c', [[0.04, 0.04], [0.075, 0.08], [0.085, 0.14], [0.06, 0.2], [0.05, 0.23], [0.065, 0.25]], 0, 0, 0),
  box('#5a3d24', 0.05, 0.012, 0.012, 0.13, 0.02, 0),
]);
