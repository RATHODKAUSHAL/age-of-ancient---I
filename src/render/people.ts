import * as THREE from 'three';
import { type Blob, type Bone, join, onBone, sculpt, sides, type V3 } from './creature';

/**
 * The human body and what people wear, facing +z, 1.1 tall. The right hand is at -x.
 * Bones: 0 hips, 1 chest, 2 head, 3-4 right arm, 5-6 left arm, 7-8 right leg, 9-10 left leg,
 * 11 whatever the right hand holds, 12 whatever the left hand holds.
 */
export const HAND: V3 = [-0.178, 0.445, 0.012];
export const SKELETON: Bone[] = [
  { parent: -1, at: [0, 0.53, 0] },
  { parent: 0, at: [0, 0.62, 0] },
  { parent: 1, at: [0, 0.89, 0] },
  { parent: 1, at: [-0.132, 0.825, 0] },
  { parent: 3, at: [-0.165, 0.635, 0] },
  { parent: 1, at: [0.132, 0.825, 0] },
  { parent: 5, at: [0.165, 0.635, 0] },
  { parent: 0, at: [-0.062, 0.5, 0] },
  { parent: 7, at: [-0.068, 0.275, 0] },
  { parent: 0, at: [0.062, 0.5, 0] },
  { parent: 9, at: [0.068, 0.275, 0] },
  { parent: 4, at: HAND },
  { parent: 6, at: [-HAND[0], HAND[1], HAND[2]] },
];
const both = (make: (side: number, arm: number, leg: number) => Blob[]) => [make(-1, 3, 7), make(1, 5, 9)].flat();
/** The face is painted on the front of the head; the rest of the skin takes a plain part of the picture. */
const faceUv = (p: THREE.Vector3) => [0.5 + p.x * 3.2, (p.y - 0.86) / 0.26] as const;
const bodyUv = (p: THREE.Vector3) => [0.03 + Math.abs(p.x + p.z) * 0.12, Math.min(0.95, Math.max(0.03, p.y * 0.85))] as const;
const wrapUv = (across: number, up: number) => (p: THREE.Vector3) => [(Math.atan2(p.x, p.z) / (Math.PI * 2)) * across, p.y * up] as const;

const limbs = (thick: number): Blob[] => both((s, arm, leg) => [
  { bone: 1, a: [s * 0.118, 0.822, 0], ra: 0.044 * thick },
  { bone: arm, a: [s * 0.138, 0.81, 0], b: [s * 0.163, 0.65, 0], ra: 0.039 * thick, rb: 0.03 * thick },
  { bone: arm + 1, a: [s * 0.164, 0.62, 0.002], b: [s * 0.175, 0.485, 0.008], ra: 0.032 * thick, rb: 0.021 },
  { bone: leg, a: [s * 0.062, 0.49, 0], b: [s * 0.067, 0.3, 0.004], ra: 0.062 * thick, rb: 0.043 },
  { bone: leg + 1, a: [s * 0.068, 0.26, -0.006], b: [s * 0.07, 0.19, -0.014], ra: 0.041, rb: 0.038 },
  { bone: leg + 1, a: [s * 0.07, 0.19, -0.012], b: [s * 0.07, 0.055, 0], ra: 0.035, rb: 0.023 },
]);
/** Hands with a thumb and fingers, and feet with toes, in finer detail than the rest. */
const handsAndFeet = () => [
  sculpt(both((s, arm) => [
    { bone: arm + 1, a: [s * 0.175, 0.49, 0.008], b: [s * 0.177, 0.465, 0.01], ra: 0.02, rb: 0.018 },
    { bone: arm + 1, a: [s * 0.177, 0.447, 0.011], ra: 0.024, size: [0.62, 1, 1.05] },
    ...[0, 1, 2, 3].map((i): Blob => ({ bone: arm + 1, a: [s * 0.177, 0.434, -0.008 + i * 0.0125], b: [s * (0.169 - i * 0.001), 0.397 - (i === 1 || i === 2 ? 0.007 : 0), -0.007 + i * 0.0125], ra: 0.0078, rb: 0.0066 })),
    { bone: arm + 1, a: [s * 0.173, 0.456, 0.026], b: [s * 0.166, 0.424, 0.043], ra: 0.0095, rb: 0.0072 },
  ]), { cell: 0.0105, soft: 0.008, uv: bodyUv }),
  sculpt(both((s, _, leg) => [
    { bone: leg + 1, a: [s * 0.07, 0.08, -0.004], b: [s * 0.071, 0.032, -0.012], ra: 0.026, rb: 0.028 },
    { bone: leg + 1, a: [s * 0.071, 0.028, -0.018], b: [s * 0.077, 0.022, 0.055], ra: 0.027, rb: 0.023, size: [1, 0.85, 1] },
    ...[0, 1, 2, 3].map((i): Blob => ({ bone: leg + 1, a: [s * (0.063 + i * 0.0125), 0.014, 0.076 - i * i * 0.0018], ra: i ? 0.0095 : 0.0125 })),
  ]), { cell: 0.0135, soft: 0.012, uv: bodyUv }),
];

const head = (woman: boolean): THREE.BufferGeometry => sculpt([
  { bone: 2, a: [0, 1.008, -0.012], ra: 0.076, size: [0.92, 1.05, 1.08] },
  { bone: 2, a: [0, 0.965, 0.012], ra: 0.062, size: [0.9, 1.1, 0.98] },
  { bone: 2, a: [0, 0.918, 0.028], ra: woman ? 0.029 : 0.036, size: [1.05, 0.85, 1] },
  { bone: 2, a: [0, 0.998, 0.066], b: [0, 0.966, 0.082], ra: 0.008, rb: woman ? 0.0115 : 0.0145 },
  { bone: 2, a: [0, 0.936, 0.063], ra: 0.013, size: [1.7, 0.75, 1] },
  ...[-1, 1].flatMap((s): Blob[] => [
    { bone: 2, a: [s * 0.03, 1.02, 0.058], ra: 0.014, size: [1.6, 0.7, 1] },
    { bone: 2, a: [s * 0.04, 0.965, 0.045], ra: 0.02 },
    { bone: 2, a: [s * 0.074, 0.98, -0.006], ra: 0.018, size: [0.4, 1.2, 0.8] },
  ]),
  { bone: 1, a: [0, 0.85, -0.012], ra: 0.036 },
  { bone: 2, a: [0, 0.87, -0.01], b: [0, 0.93, -0.004], ra: 0.035, rb: 0.035 },
], { cell: 0.0135, soft: 0.02, uv: faceUv });

export function man(): THREE.BufferGeometry {
  return join([head(false), sculpt([
    { bone: 1, a: [0, 0.77, 0], ra: 0.1, size: [1.2, 0.95, 0.78] },
    ...[-1, 1].map((s): Blob => ({ bone: 1, a: [s * 0.05, 0.775, 0.045], ra: 0.047, size: [1.1, 0.9, 0.7] })),
    { bone: 1, a: [0, 0.68, 0], ra: 0.082, size: [1.1, 1.1, 0.8] },
    { bone: 0, a: [0, 0.6, 0], b: [0, 0.54, 0], ra: 0.082, rb: 0.09, size: [1.1, 1, 0.82] },
    { bone: 1, a: [0, 0.83, -0.01], b: [0, 0.875, -0.012], ra: 0.055, rb: 0.036, size: [1.3, 1, 0.9] },
    ...limbs(1),
  ], { cell: 0.0245, soft: 0.034, uv: bodyUv }), ...handsAndFeet()]);
}

export function woman(): THREE.BufferGeometry {
  return join([head(true), sculpt([
    { bone: 1, a: [0, 0.775, 0], ra: 0.085, size: [1.18, 1, 0.76] },
    { bone: 1, a: [0, 0.68, 0], ra: 0.066, size: [1.1, 1.2, 0.82] },
    { bone: 0, a: [0, 0.6, 0], b: [0, 0.54, 0], ra: 0.072, rb: 0.098, size: [1.15, 1, 0.88] },
    { bone: 1, a: [0, 0.83, -0.01], b: [0, 0.875, -0.012], ra: 0.046, rb: 0.033, size: [1.25, 1, 0.9] },
    ...limbs(0.86),
  ], { cell: 0.0245, soft: 0.034, uv: bodyUv }), ...handsAndFeet()]);
}

/** Fine pleats running down the cloth. */
const pleats = (count: number, depth: number) => (p: THREE.Vector3) => Math.sin(Math.atan2(p.x, p.z) * count) * depth;

/** Unstitched cotton, wrapped around the hips and drawn between the legs. */
export const dhoti = () => sculpt([
  { bone: 0, a: [0, 0.6, 0], b: [0, 0.55, 0], ra: 0.09, rb: 0.105, size: [1.12, 1, 0.88] },
  ...both((s, _, leg) => [
    { bone: leg, a: [s * 0.06, 0.5, 0], b: [s * 0.074, 0.32, 0], ra: 0.088, rb: 0.08 },
    { bone: leg + 1, a: [s * 0.075, 0.29, -0.004], b: [s * 0.077, 0.2, -0.008], ra: 0.076, rb: 0.062 },
  ]),
  { bone: 0, a: [0, 0.56, 0.085], b: [0.01, 0.3, 0.1], ra: 0.028, rb: 0.038, size: [1.1, 1, 0.55] },
], { cell: 0.0255, soft: 0.04, relief: pleats(22, 0.0055), uv: wrapUv(2, 2.2) });

/** A long skirt. Its hem follows whichever leg steps forward. */
export function skirt(): THREE.BufferGeometry {
  const outline = [[0.079, 0.615], [0.104, 0.55], [0.122, 0.46], [0.142, 0.34], [0.165, 0.2], [0.192, 0.055], [0.186, 0.05]];
  const lathe = new THREE.LatheGeometry(outline.map(([r, y]) => new THREE.Vector2(r, y)).reverse(), sides(48));
  const { position } = lathe.attributes;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const wide = (0.62 - y) / 0.57;
    const wave = 1 + Math.sin(Math.atan2(x, z) * 13) * 0.075 * wide;
    position.setXYZ(i, x * wave * 1.08, y, z * wave * (0.9 + wide * 0.1));
  }
  lathe.computeVertexNormals();
  return onBone(lathe, 0, '#ffffff', (p) => {
    const share = Math.min(0.62, Math.max(0, (0.54 - p.y) * 1.5)) * Math.min(1, Math.abs(p.x) * 16);
    return [0, p.x < 0 ? 7 : 9, share];
  });
}

export const blouse = () => sculpt([
  { bone: 1, a: [0, 0.78, 0], ra: 0.099, size: [1.18, 0.95, 0.8] },
  ...[-1, 1].map((s): Blob => ({ bone: 1, a: [s * 0.043, 0.768, 0.05], ra: 0.044, size: [1, 1, 0.9] })),
  { bone: 1, a: [0, 0.715, 0], ra: 0.074, size: [1.12, 0.8, 0.84] },
  ...both((s, arm) => [
    { bone: 1, a: [s * 0.106, 0.822, 0], ra: 0.047 },
    { bone: arm, a: [s * 0.134, 0.812, 0], b: [s * 0.151, 0.74, 0], ra: 0.047, rb: 0.041 },
  ]),
], { cell: 0.0245, soft: 0.028, uv: wrapUv(1.5, 2) });

/** A wrap over the left shoulder that leaves the right arm free, as on the "Priest-King". */
export const shawl = () => sculpt([
  { bone: 1, a: [0.1, 0.862, 0.004], ra: 0.05, size: [1.1, 0.7, 1.35] },
  { bone: 1, a: [0.1, 0.85, 0.05], b: [-0.02, 0.72, 0.088], ra: 0.045, rb: 0.05, size: [1, 1, 0.7] },
  { bone: 1, a: [-0.02, 0.72, 0.085], b: [-0.105, 0.64, 0.035], ra: 0.05, rb: 0.036, size: [1, 1, 0.8] },
  { bone: 1, a: [0.1, 0.85, -0.05], b: [0.01, 0.72, -0.082], ra: 0.046, rb: 0.055, size: [1, 1, 0.7] },
  { bone: 1, a: [0.01, 0.72, -0.08], b: [-0.105, 0.64, -0.02], ra: 0.055, rb: 0.036, size: [1, 1, 0.8] },
  { bone: 0, a: [0.08, 0.72, -0.092], b: [0.07, 0.5, -0.115], ra: 0.045, rb: 0.05, size: [1.2, 1, 0.45] },
], { cell: 0.0235, soft: 0.03, relief: (p) => Math.sin((p.x + p.y) * 90) * 0.003, uv: (p) => [(p.x + p.z) * 3, p.y * 3] });

/** A light veil over the hair, falling down the back. */
export const veil = () => join([
  sculpt([
    { bone: 2, a: [0, 1.018, -0.035], ra: 0.086, size: [1.02, 1.02, 1] },
    { bone: 2, a: [0, 0.94, -0.062], ra: 0.066, size: [1.3, 1.2, 0.8] },
  ], { cell: 0.02, soft: 0.03, uv: (p) => [p.x * 3, p.y * 3] }),
  sculpt([
    { bone: 1, a: [0, 0.87, -0.075], b: [0, 0.6, -0.12], ra: 0.075, rb: 0.085, size: [1.45, 1, 0.38] },
    { bone: 0, a: [0, 0.58, -0.125], b: [0, 0.46, -0.145], ra: 0.08, rb: 0.075, size: [1.4, 1, 0.35] },
    ...[-1, 1].map((s): Blob => ({ bone: 1, a: [s * 0.095, 0.85, -0.02], ra: 0.046, size: [1, 0.7, 1.3] })),
  ], { cell: 0.0245, soft: 0.035, relief: (p) => Math.sin(p.x * 95) * 0.004, uv: (p) => [p.x * 3, p.y * 3] }),
]);

const wavy = (depth: number, density: number) => (p: THREE.Vector3) => (Math.sin(p.x * density + Math.sin(p.y * density * 0.4)) * 0.5 + 0.5) * depth;
const hairUv = (p: THREE.Vector3) => [p.x * 6 + p.z * 3, p.y * 4] as const;

export const shortHair = () => sculpt([
  { bone: 2, a: [0, 1.032, -0.022], ra: 0.081, size: [0.95, 0.88, 1.03] },
  { bone: 2, a: [0, 0.975, -0.05], ra: 0.056, size: [1.25, 1.2, 0.85] },
  { bone: 2, a: [0, 0.95, -0.088], ra: 0.031, size: [1.25, 1, 0.9] },
], { cell: 0.0165, soft: 0.02, relief: wavy(0.005, 260), uv: hairUv });

export const longHair = () => sculpt([
  { bone: 2, a: [0, 1.03, -0.02], ra: 0.083, size: [0.95, 0.9, 1.04] },
  { bone: 2, a: [0, 0.97, -0.052], ra: 0.057, size: [1.3, 1.3, 0.85] },
  { bone: 2, a: [0.0, 1.035, -0.115], ra: 0.043 },
  { bone: 2, a: [0, 0.96, -0.1], b: [0.02, 0.83, -0.108], ra: 0.03, rb: 0.026 },
  { bone: 1, a: [0.02, 0.8, -0.108], b: [0.03, 0.66, -0.1], ra: 0.024, rb: 0.014 },
], { cell: 0.0165, soft: 0.02, relief: wavy(0.005, 230), uv: hairUv });

export const beard = () => sculpt([
  { bone: 2, a: [0, 0.905, 0.038], ra: 0.036, size: [1.15, 1.05, 0.9] },
  ...[-1, 1].map((s): Blob => ({ bone: 2, a: [s * 0.03, 0.918, 0.04], b: [s * 0.062, 0.968, 0.008], ra: 0.025, rb: 0.012 })),
  { bone: 2, a: [-0.021, 0.951, 0.074], b: [0.021, 0.951, 0.074], ra: 0.007 },
], { cell: 0.0125, soft: 0.014, relief: wavy(0.004, 300), uv: hairUv });

const ring = (r: number, thick: number, y: number, bone: number, color: string, x = 0, z = 0, flat = 1) =>
  onBone(new THREE.TorusGeometry(r, thick, sides(5), sides(16)).rotateX(Math.PI / 2).scale(1, 1, flat).translate(x, y, z), bone, color);

/** The head band with a round jewel, and the band on the right arm, are those of the "Priest-King". */
export const manJewels = () => join([
  ring(0.079, 0.0065, 1.036, 2, '#f1dba6', 0, -0.008, 1.08),
  onBone(new THREE.CylinderGeometry(0.0165, 0.0165, 0.012, sides(12)).rotateX(Math.PI / 2).translate(0, 1.036, 0.079), 2, '#e0a63a'),
  ring(0.038, 0.0065, 0.745, 3, '#e0a63a', -0.149),
  onBone(new THREE.CylinderGeometry(0.012, 0.012, 0.01, sides(10)).rotateZ(Math.PI / 2).translate(-0.19, 0.745, 0), 3, '#e0a63a'),
]);

/** Beads, ear rings, a forehead ornament, and bangles all up the left arm like those of the "Dancing Girl". */
export const womanJewels = () => join([
  onBone(new THREE.TorusGeometry(0.058, 0.007, sides(5), sides(16)).rotateX(Math.PI / 2 + 0.5).translate(0, 0.838, 0.024), 1, '#d9542b'),
  onBone(new THREE.TorusGeometry(0.082, 0.006, sides(5), sides(16)).rotateX(Math.PI / 2 + 0.72).translate(0, 0.815, 0.036), 1, '#e6b64a'),
  onBone(new THREE.SphereGeometry(0.014, sides(8), sides(6)).translate(0, 0.762, 0.097), 1, '#2f8f95'),
  ...[-1, 1].map((s) => onBone(new THREE.TorusGeometry(0.013, 0.004, sides(5), sides(12)).rotateY(Math.PI / 2).translate(s * 0.08, 0.95, 0), 2, '#e6b64a')),
  onBone(new THREE.SphereGeometry(0.0075, sides(8), sides(6)).translate(0, 1.028, 0.069), 2, '#c22f26'),
  ...[0.6, 0.578, 0.556, 0.534, 0.512].map((y) => ring(0.0315 - (0.6 - y) * 0.08, 0.0065, y, 6, '#fbf3df', 0.167 + (0.6 - y) * 0.09, 0.005)),
  ...[0.735, 0.712].map((y) => ring(0.036, 0.006, y, 5, '#fbf3df', 0.151)),
  ...[0.52, 0.5].map((y) => ring(0.028, 0.006, y, 4, '#e0a63a', -0.174, 0.006)),
  ...[-1, 1].map((s) => ring(0.028, 0.007, 0.075, s < 0 ? 8 : 10, '#d8d3c8', s * 0.07)),
]);

/** Soldiers and raiders: a short tunic to the middle of the thigh. */
export const tunic = () => sculpt([
  { bone: 1, a: [0, 0.77, 0], ra: 0.109, size: [1.2, 0.96, 0.82] },
  { bone: 1, a: [0, 0.68, 0], ra: 0.093, size: [1.12, 1.1, 0.86] },
  { bone: 0, a: [0, 0.6, 0], b: [0, 0.53, 0], ra: 0.092, rb: 0.108, size: [1.12, 1, 0.9] },
  ...both((s, arm, leg) => [
    { bone: 1, a: [s * 0.102, 0.822, 0], ra: 0.05 },
    { bone: arm, a: [s * 0.137, 0.813, 0], b: [s * 0.158, 0.71, 0], ra: 0.05, rb: 0.044 },
    { bone: leg, a: [s * 0.055, 0.49, 0], b: [s * 0.066, 0.37, 0.002], ra: 0.09, rb: 0.092 },
  ]),
], { cell: 0.0255, soft: 0.04, relief: (p) => (p.y < 0.52 ? pleats(16, 0.005)(p) : 0), uv: wrapUv(2, 2) });

/** A leather coat with copper plates, a belt, wrist guards and sandals. */
export function armour(): THREE.BufferGeometry {
  const vest = sculpt([
    { bone: 1, a: [0, 0.785, 0], ra: 0.118, size: [1.17, 0.88, 0.86], color: '#6b4128' },
    { bone: 1, a: [0, 0.68, 0], ra: 0.099, size: [1.12, 0.95, 0.87], color: '#6b4128' },
    ...[-1, 1].map((s): Blob => ({ bone: 1, a: [s * 0.122, 0.862, 0], ra: 0.056, size: [1.15, 0.55, 1.1], color: '#7d4c2d' })),
  ], { cell: 0.0255, soft: 0.022 });
  const plates = [0.8, 0.752, 0.704].flatMap((y, row) => [-2, -1, 0, 1, 2].map((i) => {
    const angle = i * 0.36 + (row % 2) * 0.1;
    return onBone(new THREE.BoxGeometry(0.036, 0.042, 0.007).translate(0, 0, 0.099 - row * 0.002).rotateY(angle).scale(1.2, 1, 0.98).translate(0, y, 0.002), 1, row % 2 ? '#c9803f' : '#d9964e');
  }));
  return join([
    vest, ...plates,
    ring(0.108, 0.014, 0.6, 0, '#3f2616', 0, 0, 0.84),
    onBone(new THREE.CylinderGeometry(0.022, 0.022, 0.014, sides(12)).rotateX(Math.PI / 2).translate(0, 0.6, 0.1), 0, '#e0a63a'),
    ...[-1, 1].flatMap((s) => [
      onBone(new THREE.CylinderGeometry(0.036, 0.028, 0.075, sides(10), 1, true).translate(s * 0.172, 0.545, 0.005), s < 0 ? 4 : 6, '#5a3520'),
      onBone(new THREE.CylinderGeometry(0.043, 0.033, 0.13, sides(10), 1, true).translate(s * 0.07, 0.165, -0.008), s < 0 ? 8 : 10, '#5a3520'),
      onBone(new THREE.BoxGeometry(0.058, 0.014, 0.135).translate(s * 0.074, 0.006, 0.025), s < 0 ? 8 : 10, '#3f2616'),
    ]),
  ]);
}

/** Folds of cloth wound around the head. */
export const turban = () => sculpt([
  { bone: 2, a: [0, 1.05, -0.014], ra: 0.082, size: [1, 0.62, 1.05] },
  ...Array.from({ length: 10 }, (_, i): Blob => {
    const a = (i / 10) * Math.PI * 2;
    return { bone: 2, a: [Math.cos(a) * 0.062, 1.042 + Math.sin(a) * 0.004 + (Math.sin(a) < 0 ? 0 : 0.008), Math.sin(a) * 0.068 - 0.012], ra: 0.031 };
  }),
  { bone: 2, a: [0.03, 1.02, -0.09], b: [0.035, 0.9, -0.1], ra: 0.02, rb: 0.026, size: [1.2, 1, 0.5] },
], { cell: 0.018, soft: 0.02, relief: (p) => Math.sin((p.y + p.x * 0.35) * 240) * 0.004, uv: (p) => [p.x * 3, p.y * 6] });

export const hood = () => sculpt([
  { bone: 2, a: [0, 1.028, -0.03], ra: 0.09 },
  { bone: 2, a: [0, 0.96, -0.052], ra: 0.075, size: [1.15, 1.1, 0.85] },
  ...[-1, 1].map((s): Blob => ({ bone: 2, a: [s * 0.062, 0.93, 0.0], ra: 0.032 })),
  { bone: 1, a: [0, 0.862, -0.02], ra: 0.07, size: [1.7, 0.6, 1.2] },
  { bone: 2, a: [0, 0.925, 0.05], ra: 0.036, size: [1.25, 0.8, 0.8] },
], { cell: 0.02, soft: 0.022, uv: (p) => [p.x * 3, p.y * 3] });

/** A round shield of hide on wood, held on the left arm. */
export function shield(): THREE.BufferGeometry {
  const at = (g: THREE.BufferGeometry, color: string) => onBone(g.rotateZ(-Math.PI / 2).translate(0.222, 0.54, 0.03), 6, color);
  return join([
    at(new THREE.SphereGeometry(0.42, sides(24), sides(5), 0, Math.PI * 2, 0, 0.42).translate(0, -0.4, 0).scale(1, 1, 1), '#a8462e'),
    at(new THREE.TorusGeometry(0.17, 0.011, sides(5), sides(16)).rotateX(Math.PI / 2).translate(0, -0.016, 0), '#d9964e'),
    at(new THREE.TorusGeometry(0.095, 0.007, sides(5), sides(16)).rotateX(Math.PI / 2).translate(0, 0.012, 0), '#f1dba6'),
    at(new THREE.SphereGeometry(0.032, sides(10), sides(8)).translate(0, 0.02, 0), '#d9964e'),
  ]);
}
