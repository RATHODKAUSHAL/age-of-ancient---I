import * as THREE from 'three';
import { type Blob, type Bone, join, onBone, sculpt, sides, type V3 } from './creature';

/**
 * The human body and what people wear, facing +z, 1.1 tall. The right hand is at -x.
 * Bones: 0 hips, 1 chest, 2 head, 3-4 right arm, 5-6 left arm, 7-8 right leg, 9-10 left leg, then those in `B`.
 */
export const B = { hips: 0, chest: 1, head: 2, arm: [3, 5], leg: [7, 9], hand: [11, 12], held: [13, 14], fingers: [15, 16], tips: [17, 18], thumb: [19, 20], foot: [21, 22] } as const;
/** The hollow of the right fist, where the handle of a tool lies. */
export const HAND: V3 = [-0.16, 0.432, 0.01];
const mirror = ([x, y, z]: V3): V3 => [-x, y, z];
const WRIST: V3 = [-0.175, 0.478, 0.008];
const KNUCKLES: V3 = [-0.177, 0.437, 0.008];
const MIDDLE: V3 = [-0.173, 0.416, 0.008];
const THUMB: V3 = [-0.173, 0.458, 0.024];
const ANKLE: V3 = [-0.07, 0.058, -0.008];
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
  { parent: 4, at: WRIST }, { parent: 6, at: mirror(WRIST) },
  { parent: 11, at: HAND }, { parent: 12, at: mirror(HAND) },
  { parent: 11, at: KNUCKLES }, { parent: 12, at: mirror(KNUCKLES) },
  { parent: 15, at: MIDDLE }, { parent: 16, at: mirror(MIDDLE) },
  { parent: 11, at: THUMB }, { parent: 12, at: mirror(THUMB) },
  { parent: 8, at: ANKLE }, { parent: 10, at: mirror(ANKLE) },
];
const both = (make: (side: number, arm: number, leg: number) => Blob[]) => [make(-1, 3, 7), make(1, 5, 9)].flat();
/** The face is painted on the front of the head; the rest of the skin takes a plain part of the picture. */
const faceUv = (p: THREE.Vector3) => [0.5 + p.x * 3.2, (p.y - 0.86) / 0.26] as const;
const bodyUv = (p: THREE.Vector3) => [0.03 + Math.abs(p.x + p.z) * 0.12, Math.min(0.95, Math.max(0.03, p.y * 0.85))] as const;
const wrapUv = (across: number, up: number) => (p: THREE.Vector3) => [(Math.atan2(p.x, p.z) / (Math.PI * 2)) * across, p.y * up] as const;

/** Heads are sculpted large, so that their fine parts come out well, and then brought down to the size they have on a grown body. */
const HEAD = 0.855;
export function likeLife(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const { position } = g.attributes;
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i);
    const t = Math.min(1, Math.max(0, (y - 0.85) / 0.06));
    const k = 1 - (1 - HEAD) * t * t * (3 - 2 * t);
    if (k < 1) position.setXYZ(i, position.getX(i) * k, 0.885 + (y - 0.885) * k, position.getZ(i) * k);
  }
  return g;
}
/** The top of the hair. */
export const CROWN = 1.105;

/** Under a skirt only the ankles are made, so that no knee ever comes through the cloth. */
const limbs = (thick: number, skirted = false): Blob[] => both((s, arm, leg) => [
  { bone: 1, a: [s * 0.118, 0.822, 0], ra: 0.044 * thick },
  { bone: arm, a: [s * 0.138, 0.81, 0], b: [s * 0.163, 0.65, 0], ra: 0.036 * thick, rb: 0.028 * thick },
  { bone: arm, a: [s * 0.146, 0.748, 0.012], b: [s * 0.156, 0.7, 0.012], ra: 0.026 * thick },
  { bone: arm + 1, a: [s * 0.164, 0.622, 0.002], b: [s * 0.175, 0.485, 0.008], ra: 0.03 * thick, rb: 0.0195 },
  ...(skirted ? [] : [
    { bone: leg, a: [s * 0.062, 0.49, 0], b: [s * 0.067, 0.3, 0.004], ra: 0.062 * thick, rb: 0.043 },
    { bone: leg + 1, a: [s * 0.068, 0.26, -0.006], b: [s * 0.07, 0.19, -0.014], ra: 0.041, rb: 0.038 },
  ] satisfies Blob[]),
  { bone: leg + 1, a: [s * 0.07, skirted ? 0.13 : 0.19, -0.012], b: [s * 0.07, 0.055, 0], ra: 0.035, rb: 0.023 },
]);
/** Hands with a thumb and fingers, and feet with toes, in finer detail than the rest. */
const handsAndFeet = () => [
  sculpt([-1, 1].flatMap((s, k): Blob[] => [
    { bone: B.arm[k] + 1, a: [s * 0.175, 0.492, 0.008], b: [s * 0.1755, 0.482, 0.009], ra: 0.02, rb: 0.018 },
    { bone: B.hand[k], a: [s * 0.1765, 0.472, 0.01], b: [s * 0.177, 0.464, 0.01], ra: 0.018 },
    { bone: B.hand[k], a: [s * 0.178, 0.449, 0.011], ra: 0.024, size: [0.6, 1, 1.05] },
    ...[0, 1, 2, 3].flatMap((i): Blob[] => {
      const z = -0.0085 + i * 0.013;
      const long = i === 1 || i === 2 ? 0.007 : 0;
      return [
        { bone: B.fingers[k], a: [s * 0.1775, 0.434, z], b: [s * 0.175, 0.418, z], ra: 0.0082, rb: 0.0078 },
        { bone: B.tips[k], a: [s * 0.174, 0.413, z], b: [s * 0.169, 0.394 - long, z], ra: 0.0076, rb: 0.0066 },
      ];
    }),
    { bone: B.thumb[k], a: [s * 0.172, 0.457, 0.026], b: [s * 0.163, 0.426, 0.04], ra: 0.0098, rb: 0.0074 },
  ]), { cell: 0.0105, soft: 0.006, uv: bodyUv, crease: 0.012 }),
  sculpt([-1, 1].flatMap((s, k): Blob[] => [
    { bone: B.leg[k] + 1, a: [s * 0.07, 0.09, -0.004], b: [s * 0.0705, 0.066, -0.007], ra: 0.025, rb: 0.026 },
    { bone: B.foot[k], a: [s * 0.071, 0.045, -0.01], b: [s * 0.071, 0.03, -0.016], ra: 0.027 },
    { bone: B.foot[k], a: [s * 0.071, 0.028, -0.018], b: [s * 0.077, 0.022, 0.055], ra: 0.027, rb: 0.023, size: [1, 0.85, 1] },
    ...[0, 1, 2, 3].map((i): Blob => ({ bone: B.foot[k], a: [s * (0.063 + i * 0.0125), 0.014, 0.076 - i * i * 0.0018], ra: i ? 0.0095 : 0.0125 })),
  ]), { cell: 0.0135, soft: 0.012, uv: bodyUv }),
];

const head = (woman: boolean): THREE.BufferGeometry => sculpt([
  { bone: 2, a: [0, 1.008, -0.012], ra: 0.076, size: [0.92, 1.05, 1.08] },
  { bone: 2, a: [0, 0.965, 0.012], ra: 0.062, size: [0.9, 1.1, 0.98] },
  { bone: 2, a: [0, 0.918, 0.028], ra: woman ? 0.029 : 0.036, size: [1.05, 0.85, 1] },
  { bone: 2, a: [0, 1.002, 0.067], b: [0, 0.967, 0.083], ra: 0.0075, rb: woman ? 0.0095 : 0.0115 },
  ...[-1, 1].map((s): Blob => ({ bone: 2, a: [s * 0.009, 0.963, 0.075], ra: woman ? 0.0065 : 0.0078 })),
  { bone: 2, a: [0, 0.944, 0.066], ra: 0.0095, size: [1.8, 0.6, 1] },
  { bone: 2, a: [0, 0.933, 0.064], ra: 0.0095, size: [1.6, 0.6, 1] },
  { bone: 2, a: [0, 0.908, 0.056], ra: woman ? 0.014 : 0.018, size: [1.25, 0.85, 0.9] },
  ...[-1, 1].flatMap((s): Blob[] => [
    { bone: 2, a: [s * 0.029, 1.019, 0.06], ra: woman ? 0.011 : 0.0135, size: [1.7, 0.55, 1] },
    { bone: 2, a: [s * 0.041, 0.972, 0.044], ra: 0.0185 },
    ...(woman ? [] : [{ bone: 2, a: [s * 0.045, 0.925, 0.012], ra: 0.02 }] satisfies Blob[]),
    { bone: 2, a: [s * 0.074, 0.98, -0.006], ra: 0.018, size: [0.4, 1.2, 0.8] },
  ]),
  { bone: 1, a: [0, 0.85, -0.012], ra: 0.036 },
  { bone: 2, a: [0, 0.87, -0.01], b: [0, 0.93, -0.004], ra: 0.035, rb: 0.035 },
], { cell: 0.0105, soft: 0.013, uv: faceUv, crease: 0.016 });

/** Under a long robe there are no legs, only ankles. */
export const robedMan = () => man(true);
export function man(robed = false): THREE.BufferGeometry {
  return join([head(false), sculpt([
    { bone: 1, a: [0, 0.77, -0.004], ra: robed ? 0.085 : 0.1, size: [1.2, 0.95, 0.74] },
    ...(robed ? [] : [-1, 1]).flatMap((s): Blob[] => [
      { bone: 1, a: [s * 0.048, 0.782, 0.05], ra: 0.043, size: [1.15, 0.78, 0.6] },
      { bone: 1, a: [s * 0.055, 0.8, -0.05], ra: 0.045, size: [1, 1.1, 0.6] },
      { bone: 1, a: [s * 0.022, 0.69, 0.052], b: [s * 0.022, 0.64, 0.054], ra: 0.021, size: [1, 1, 0.6] },
      { bone: 1, a: [s * 0.03, 0.846, 0.034], b: [s * 0.1, 0.852, 0.014], ra: 0.012 },
    ]),
    { bone: 1, a: [0, 0.68, 0], ra: 0.08, size: [1.08, 1.1, 0.78] },
    { bone: 0, a: [0, 0.6, 0], b: [0, 0.54, 0], ra: 0.082, rb: 0.09, size: [1.1, 1, 0.82] },
    { bone: 1, a: [0, 0.83, -0.01], b: [0, 0.875, -0.012], ra: robed ? 0.045 : 0.055, rb: 0.036, size: [1.3, 1, 0.9] },
    ...limbs(robed ? 0.8 : 1, robed),
  ], { cell: 0.02, soft: 0.02, uv: bodyUv, crease: 0.03 }), ...handsAndFeet()]);
}

export function woman(): THREE.BufferGeometry {
  return join([head(true), sculpt([
    { bone: 1, a: [0, 0.775, 0], ra: 0.085, size: [1.18, 1, 0.76] },
    { bone: 1, a: [0, 0.68, 0], ra: 0.066, size: [1.1, 1.2, 0.82] },
    { bone: 0, a: [0, 0.6, 0], b: [0, 0.54, 0], ra: 0.072, rb: 0.098, size: [1.15, 1, 0.88] },
    { bone: 1, a: [0, 0.83, -0.01], b: [0, 0.875, -0.012], ra: 0.046, rb: 0.033, size: [1.25, 1, 0.9] },
    ...limbs(0.86, true),
  ], { cell: 0.0225, soft: 0.03, uv: bodyUv, crease: 0.03 }), ...handsAndFeet()]);
}

/** Dust of the streets on the lower edge of a garment. */
function dusty(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const { position, color } = g.attributes;
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
    const much = Math.min(1, Math.max(0, (0.3 - y) / 0.24)) * (0.6 + 0.4 * Math.sin(x * 60 + z * 47)) * 0.5;
    color.setXYZ(i, color.getX(i) * (1 - much * 0.42), color.getY(i) * (1 - much * 0.56), color.getZ(i) * (1 - much * 0.72));
  }
  return g;
}

/** Deep uneven folds around the body, from 0 in the hollow to 1 on the crest. */
const foldAt = (a: number, many: number) => {
  const s = Math.sin(a * many + 1.7 * Math.sin(a * 3 + 0.6) + 0.8 * Math.sin(a * 5 + 2.1));
  return (1 - Math.abs(s) ** 0.8) * 0.65 + (Math.sin(a * 5 + 0.9 * Math.sin(a * 2)) * 0.5 + 0.5) * 0.35;
};
/** Cloth that hangs from the waist to the ground in folds. It follows whichever leg steps forward. */
function fall(outline: readonly (readonly [number, number])[], many: number, deep: number): THREE.BufferGeometry {
  const lathe = new THREE.LatheGeometry(outline.map(([r, y]) => new THREE.Vector2(r, y)).reverse(), sides(84));
  const { position } = lathe.attributes;
  const [top, bottom] = [outline[0][1], outline[outline.length - 1][1]];
  const shade = new Float32Array(position.count);
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
    const wide = Math.min(1, (top - y) / (top - bottom));
    const f = foldAt(Math.atan2(x, z) + wide * 0.16, many);
    const wave = 1 + (f - 0.55) * deep * (0.25 + 0.75 * wide);
    position.setXYZ(i, x * wave * 1.08, y - (y < bottom + 0.012 ? (1 - f) * 0.012 : 0), z * wave * (0.9 + wide * 0.1));
    shade[i] = 0.42 + 0.58 * Math.min(1, f * 1.5);
  }
  // A lathe has a seam; its two edges must shade alike.
  lathe.computeVertexNormals();
  const { normal } = lathe.attributes;
  const rows = outline.length;
  const last = position.count - rows;
  for (let i = 0; i < rows; i++) {
    const n = new THREE.Vector3().fromBufferAttribute(normal, i).add(new THREE.Vector3().fromBufferAttribute(normal, last + i)).normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
    normal.setXYZ(last + i, n.x, n.y, n.z);
  }
  const g = onBone(lathe, 0, '#ffffff', (p) => {
    const share = Math.min(0.62, Math.max(0, (0.54 - p.y) * 1.5)) * Math.min(1, Math.abs(p.x) * 16);
    return [0, p.x < 0 ? 7 : 9, share];
  });
  const { color } = g.attributes;
  for (let i = 0; i < position.count; i++) color.setXYZ(i, shade[i] ** 0.85, shade[i], shade[i] ** 1.15);
  return dusty(g);
}

/** A long robe of wool or cotton with wide sleeves, down to the ankles. */
export const robe = () => join([
  sculpt([
    { bone: 1, a: [0, 0.775, 0], ra: 0.109, size: [1.18, 0.95, 0.82] },
    { bone: 1, a: [0, 0.68, 0.002], ra: 0.096, size: [1.12, 1.1, 0.88] },
    { bone: 0, a: [0, 0.61, 0], ra: 0.098, size: [1.12, 0.8, 0.9] },
    { bone: 1, a: [0, 0.848, -0.008], ra: 0.052, size: [1.5, 0.6, 1.1] },
    ...both((s, arm) => [
      { bone: 1, a: [s * 0.106, 0.825, 0], ra: 0.052 },
      { bone: arm, a: [s * 0.137, 0.81, 0], b: [s * 0.16, 0.66, 0], ra: 0.047, rb: 0.044 },
      { bone: arm + 1, a: [s * 0.164, 0.63, 0.002], b: [s * 0.174, 0.555, -0.002], ra: 0.044, rb: 0.052 },
    ]),
  ], { cell: 0.021, soft: 0.022, crease: 0.04, relief: (p) => (p.y < 0.8 ? foldAt(Math.atan2(p.x, p.z) * 1.3 + p.y * 5, 7) - 0.5 : 0) * 0.009, uv: wrapUv(2, 2.2) }),
  fall([[0.09, 0.635], [0.106, 0.58], [0.117, 0.5], [0.127, 0.4], [0.138, 0.28], [0.15, 0.16], [0.157, 0.085], [0.15, 0.078]], 10, 0.3),
]);

/** A strip of cloth wound round the waist, with a loose end. */
export const sash = () => join([
  sculpt([
    ...Array.from({ length: 14 }, (_, i): Blob => {
      const a = (i / 14) * Math.PI * 2;
      return { bone: 0, a: [Math.sin(a) * 0.104, 0.604 + Math.sin(a * 2) * 0.003, Math.cos(a) * 0.086], ra: 0.0225, size: [1, 1.25, 1] };
    }),
    { bone: 0, a: [0.052, 0.606, 0.088], ra: 0.021 },
    { bone: 0, a: [0.055, 0.585, 0.106], b: [0.066, 0.455, 0.132], ra: 0.017, rb: 0.024, size: [1.15, 1, 0.4] },
    { bone: 0, a: [0.04, 0.585, 0.108], b: [0.03, 0.5, 0.128], ra: 0.014, rb: 0.019, size: [1.1, 1, 0.4] },
  ], { cell: 0.0145, soft: 0.014, crease: 0.02, relief: (p) => (p.y > 0.575 ? Math.sin((p.y + p.x * 0.12) * 330) * 0.0028 : Math.sin(p.x * 260) * 0.002), uv: (p) => [(p.x + p.z) * 3, p.y * 3] }),
]);

/** Unstitched cotton, wrapped around the hips and drawn between the legs. */
export const dhoti = () => dusty(sculpt([
  { bone: 0, a: [0, 0.605, 0], b: [0, 0.55, 0], ra: 0.097, rb: 0.107, size: [1.14, 0.8, 0.92] },
  ...both((s, _, leg) => [
    { bone: leg, a: [s * 0.06, 0.5, 0], b: [s * 0.072, 0.275, 0.008], ra: 0.088, rb: 0.08 },
    { bone: leg + 1, a: [s * 0.074, 0.275, 0], b: [s * 0.077, 0.2, -0.008], ra: 0.076, rb: 0.062 },
  ]),
  { bone: 0, a: [0, 0.56, 0.085], b: [0.01, 0.3, 0.1], ra: 0.028, rb: 0.038, size: [1.1, 1, 0.55] },
], { cell: 0.021, soft: 0.034, crease: 0.04, relief: (p) => (foldAt(Math.atan2(p.x, p.z) + p.y, 11) - 0.5) * 0.013 * Math.min(1, Math.max(0, (0.6 - p.y) * 14)), uv: wrapUv(2, 2.2) }));

/** A long skirt to the ankles. */
export const skirt = () => fall([[0.074, 0.628], [0.092, 0.59], [0.108, 0.53], [0.119, 0.45], [0.131, 0.34], [0.146, 0.2], [0.162, 0.058], [0.156, 0.052]], 12, 0.32);

export const blouse = () => sculpt([
  { bone: 1, a: [0, 0.78, 0], ra: 0.099, size: [1.18, 0.95, 0.8] },
  ...[-1, 1].map((s): Blob => ({ bone: 1, a: [s * 0.043, 0.768, 0.05], ra: 0.044, size: [1, 1, 0.9] })),
  { bone: 1, a: [0, 0.715, 0], ra: 0.076, size: [1.12, 1, 0.84] },
  { bone: 0, a: [0, 0.632, 0], ra: 0.08, size: [1.14, 0.6, 0.86] },
  ...both((s, arm) => [
    { bone: 1, a: [s * 0.106, 0.822, 0], ra: 0.047 },
    { bone: arm, a: [s * 0.134, 0.812, 0], b: [s * 0.156, 0.695, 0], ra: 0.045, rb: 0.041 },
  ]),
], { cell: 0.021, soft: 0.024, crease: 0.035, relief: (p) => (foldAt(Math.atan2(p.x, p.z) + p.y * 6, 6) - 0.5) * 0.006, uv: wrapUv(1.5, 2) });

/** How far a point is from the middle of a band that runs from the left shoulder to the right hip. */
const across = (x: number, y: number) => x * 0.816 - y * 0.578 + 0.44;
/** A sheet of cloth over the left shoulder that leaves the right arm free, as on the "Priest-King". `slim` fits a woman. */
const wrapOver = (slim: number, tail: number) => join([
  sculpt([
    { bone: 1, a: [0, 0.775, 0], ra: 0.119 * slim, size: [1.18, 0.96, 0.84] },
    { bone: 1, a: [0, 0.68, 0.002], ra: 0.107 * slim, size: [1.12, 1.1, 0.9] },
    { bone: 0, a: [0, 0.61, 0], ra: 0.11 * slim, size: [1.12, 0.8, 0.92] },
    { bone: 1, a: [0.05, 0.853, -0.006], ra: 0.056, size: [1.4, 0.6, 1.1] },
    { bone: 1, a: [0.108, 0.826, 0], ra: 0.058 },
    { bone: 5, a: [0.138, 0.81, 0], b: [0.152, 0.73, 0], ra: 0.057, rb: 0.056 },
  ], {
    cell: 0.0185, soft: 0.022, crease: 0.03,
    within: (x, y) => { const t = across(x, y); return Math.max(-0.052 - t, t - 0.105 - (y < 0.79 ? (y - 0.79) * 0.35 : 0), 0.585 - y); },
    relief: (p) => (Math.sin(across(p.x, p.y) * 175 + Math.sin(p.y * 21) * 0.9) * 0.6 + Math.sin(across(p.x, p.y) * 88 + 1) * 0.4) * 0.0062,
    uv: (p) => [across(p.x, p.y) * 5, (p.x + p.y) * 3],
  }),
  // The end hangs down the back.
  sculpt([
    { bone: 1, a: [0.082, 0.84, -0.07], b: [0.082, 0.66, -0.108], ra: 0.05, rb: 0.056, size: [1.15, 1, 0.34] },
    { bone: 0, a: [0.082, 0.64, -0.112], b: [0.078, tail, -0.15], ra: 0.057, rb: 0.062, size: [1.15, 1, 0.3] },
  ], { cell: 0.0185, soft: 0.02, relief: (p) => Math.sin(p.x * 150 + Math.sin(p.y * 14)) * 0.0065, uv: (p) => [p.x * 5, p.y * 3] }),
]);
export const shawl = () => wrapOver(1, 0.47);
/** The free end of a woman's long cloth. */
export const pallu = () => wrapOver(0.9, 0.36);

/** A light veil over the hair, falling down the back. */
export const veil = () => join([
  sculpt([
    { bone: 2, a: [0, 1.032, -0.03], ra: 0.096, size: [0.98, 0.94, 1.02] },
    { bone: 2, a: [0, 1.03, -0.112], ra: 0.056 },
    { bone: 2, a: [0, 0.95, -0.07], ra: 0.077, size: [1.3, 1.25, 0.86] },
  ], { cell: 0.0165, soft: 0.022, crease: 0.03, relief: (p) => Math.sin(p.z * 120 + p.y * 40) * 0.0035, uv: (p) => [p.x * 3, p.y * 3] }),
  sculpt([
    { bone: 1, a: [0, 0.87, -0.075], b: [0, 0.6, -0.12], ra: 0.075, rb: 0.085, size: [1.45, 1, 0.38] },
    { bone: 0, a: [0, 0.58, -0.125], b: [0, 0.46, -0.145], ra: 0.08, rb: 0.075, size: [1.4, 1, 0.35] },
    ...[-1, 1].map((s): Blob => ({ bone: 1, a: [s * 0.095, 0.85, -0.02], ra: 0.046, size: [1, 0.7, 1.3] })),
  ], { cell: 0.0195, soft: 0.03, relief: (p) => Math.sin(p.x * 130 + Math.sin(p.y * 12)) * 0.007, uv: (p) => [p.x * 3, p.y * 3] }),
]);

const wavy = (depth: number, density: number) => (p: THREE.Vector3) => (Math.sin(p.x * density + Math.sin(p.y * density * 0.4)) * 0.5 + 0.5) * depth;
const hairUv = (p: THREE.Vector3) => [p.x * 6 + p.z * 3, p.y * 4] as const;

export const shortHair = () => sculpt([
  { bone: 2, a: [0, 1.032, -0.022], ra: 0.081, size: [0.95, 0.88, 1.03] },
  { bone: 2, a: [0, 0.975, -0.05], ra: 0.056, size: [1.25, 1.2, 0.85] },
  { bone: 2, a: [0, 0.95, -0.088], ra: 0.031, size: [1.25, 1, 0.9] },
], { cell: 0.0125, soft: 0.016, crease: 0.02, relief: wavy(0.0055, 230), uv: hairUv });

export const longHair = () => sculpt([
  { bone: 2, a: [0, 1.03, -0.02], ra: 0.083, size: [0.95, 0.9, 1.04] },
  { bone: 2, a: [0, 0.97, -0.052], ra: 0.057, size: [1.3, 1.3, 0.85] },
  { bone: 2, a: [0.0, 1.035, -0.115], ra: 0.043 },
  { bone: 2, a: [0, 0.96, -0.1], b: [0.02, 0.83, -0.108], ra: 0.03, rb: 0.026 },
  { bone: 1, a: [0.02, 0.8, -0.108], b: [0.03, 0.66, -0.1], ra: 0.024, rb: 0.014 },
], { cell: 0.0135, soft: 0.016, crease: 0.02, relief: wavy(0.0055, 215), uv: hairUv });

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
  onBone(new THREE.TorusGeometry(0.064, 0.0065, sides(6), sides(20)).rotateX(Math.PI / 2 + 0.42).translate(0, 0.852, 0.022), 1, '#a8482c'),
  onBone(new THREE.TorusGeometry(0.086, 0.0055, sides(6), sides(20)).rotateX(Math.PI / 2 + 0.72).translate(0, 0.824, 0.044), 1, '#d0a045'),
  onBone(new THREE.SphereGeometry(0.014, sides(8), sides(6)).translate(0, 0.766, 0.108), 1, '#3b8086'),
  ...[-1, 1].map((s) => onBone(new THREE.TorusGeometry(0.013, 0.004, sides(5), sides(12)).rotateY(Math.PI / 2).translate(s * 0.08, 0.95, 0), 2, '#e6b64a')),
  onBone(new THREE.SphereGeometry(0.0075, sides(8), sides(6)).translate(0, 1.028, 0.069), 2, '#c22f26'),
  ...[0.6, 0.578, 0.556, 0.534, 0.512].map((y) => ring(0.0315 - (0.6 - y) * 0.08, 0.0065, y, 6, '#e6dbc2', 0.167 + (0.6 - y) * 0.09, 0.005)),
  ...[0.735, 0.712].map((y) => ring(0.036, 0.006, y, 5, '#e6dbc2', 0.151)),
  ...[0.52, 0.5].map((y) => ring(0.028, 0.006, y, 4, '#e0a63a', -0.174, 0.006)),
  ...[-1, 1].map((s) => ring(0.028, 0.007, 0.075, s < 0 ? 8 : 10, '#d8d3c8', s * 0.07)),
]);

/** Soldiers and raiders: a short tunic to the middle of the thigh. */
export const tunic = () => sculpt([
  { bone: 1, a: [0, 0.77, 0], ra: 0.114, size: [1.2, 0.96, 0.87] },
  { bone: 1, a: [0, 0.68, 0], ra: 0.093, size: [1.12, 1.1, 0.86] },
  { bone: 0, a: [0, 0.6, 0], b: [0, 0.53, 0], ra: 0.092, rb: 0.108, size: [1.12, 1, 0.9] },
  ...both((s, arm, leg) => [
    { bone: 1, a: [s * 0.104, 0.825, 0], ra: 0.054 },
    { bone: 1, a: [s * 0.055, 0.8, -0.048], ra: 0.054, size: [1, 1.1, 0.7] },
    { bone: arm, a: [s * 0.137, 0.813, 0], b: [s * 0.158, 0.71, 0], ra: 0.05, rb: 0.044 },
    { bone: leg, a: [s * 0.055, 0.49, 0], b: [s * 0.066, 0.37, 0.002], ra: 0.09, rb: 0.092 },
  ]),
], { cell: 0.0215, soft: 0.03, crease: 0.04, relief: (p) => (foldAt(Math.atan2(p.x, p.z) + p.y * 2, p.y < 0.58 ? 11 : 6) - 0.5) * (p.y < 0.58 ? 0.014 : 0.007), uv: wrapUv(2, 2) });

/** A leather coat with copper plates, a belt, wrist guards and sandals. */
export function armour(): THREE.BufferGeometry {
  const vest = sculpt([
    { bone: 1, a: [0, 0.785, 0], ra: 0.118, size: [1.17, 0.88, 0.86], color: '#5a3a26' },
    { bone: 1, a: [0, 0.68, 0], ra: 0.099, size: [1.12, 0.95, 0.87], color: '#5a3a26' },
    ...[-1, 1].map((s): Blob => ({ bone: 1, a: [s * 0.122, 0.862, 0], ra: 0.056, size: [1.15, 0.55, 1.1], color: '#68432b' })),
  ], { cell: 0.0215, soft: 0.018, crease: 0.03 });
  const plates = [0.8, 0.752, 0.704].flatMap((y, row) => [-2, -1, 0, 1, 2].map((i) => {
    const angle = i * 0.36 + (row % 2) * 0.1;
    return onBone(new THREE.BoxGeometry(0.036, 0.042, 0.007).translate(0, 0, 0.099 - row * 0.002).rotateY(angle).scale(1.2, 1, 0.98).translate(0, y, 0.002), 1, row % 2 ? '#9a6638' : '#b07c46');
  }));
  return join([
    vest, ...plates,
    ring(0.108, 0.014, 0.6, 0, '#3f2616', 0, 0, 0.84),
    onBone(new THREE.CylinderGeometry(0.022, 0.022, 0.014, sides(12)).rotateX(Math.PI / 2).translate(0, 0.6, 0.1), 0, '#e0a63a'),
    ...[-1, 1].flatMap((s) => [
      onBone(new THREE.CylinderGeometry(0.036, 0.028, 0.075, sides(10), 1, true).translate(s * 0.172, 0.545, 0.005), s < 0 ? 4 : 6, '#5a3520'),
      onBone(new THREE.CylinderGeometry(0.043, 0.033, 0.13, sides(10), 1, true).translate(s * 0.07, 0.165, -0.008), s < 0 ? 8 : 10, '#5a3520'),
      onBone(new THREE.BoxGeometry(0.058, 0.014, 0.135).translate(s * 0.074, 0.006, 0.025), s < 0 ? 21 : 22, '#3f2616'),
    ]),
  ]);
}

/** Folds of cloth wound around the head, one over the other, with the end tucked in behind. */
export const turban = () => sculpt([
  { bone: 2, a: [0, 1.062, -0.016], ra: 0.085, size: [0.98, 0.72, 1.05] },
  ...Array.from({ length: 22 }, (_, i): Blob => {
    const a = (i / 11) * Math.PI * 2;
    const second = i > 10;
    // Each turn of the cloth leans the other way.
    const lean = Math.sin(a) * (second ? -0.013 : 0.008) + Math.cos(a) * (second ? 0.012 : -0.006);
    const wide = second ? 0.92 : 1;
    return { bone: 2, a: [Math.cos(a) * 0.066 * wide, (second ? 1.076 : 1.042) + lean, Math.sin(a) * 0.073 * wide - 0.013], ra: second ? 0.0255 : 0.0275 };
  }),
  { bone: 2, a: [0.02, 1.03, -0.092], b: [0.028, 0.93, -0.1], ra: 0.02, rb: 0.03, size: [1.3, 1, 0.34] },
], { cell: 0.0135, soft: 0.0095, crease: 0.02, relief: (p, n) => Math.sin((p.y + p.x * 0.4 + p.z * 0.15) * 200) * 0.0042 * (1 - Math.abs(n.y)), uv: (p) => [p.x * 3, p.y * 6] });

/** A cloak of the king, from the shoulders down the back. */
export const cape = () => join([
  sculpt([
    ...[-1, 1].map((s): Blob => ({ bone: 1, a: [s * 0.09, 0.868, -0.012], ra: 0.058, size: [1.15, 0.6, 1.25] })),
    { bone: 1, a: [0, 0.86, -0.06], ra: 0.06, size: [1.7, 0.75, 0.9] },
    { bone: 1, a: [0, 0.84, -0.092], b: [0, 0.62, -0.118], ra: 0.09, rb: 0.105, size: [1.5, 1, 0.26] },
    { bone: 0, a: [0, 0.6, -0.122], b: [0, 0.25, -0.17], ra: 0.105, rb: 0.13, size: [1.55, 1, 0.24] },
  ], { cell: 0.021, soft: 0.03, relief: (p) => Math.sin(p.x * 92 + Math.sin(p.y * 9) * 0.8) * 0.014 * Math.min(1, Math.max(0, (0.9 - p.y) * 2)), uv: (p) => [p.x * 3.2, p.y * 3.2] }),
  // The clasp.
  onBone(new THREE.TorusGeometry(0.066, 0.008, sides(5), sides(18)).rotateX(Math.PI / 2 + 0.5).translate(0, 0.848, 0.022), 1, '#e0a63a'),
  onBone(new THREE.SphereGeometry(0.017, sides(10), sides(8)).translate(0, 0.815, 0.086), 1, '#c22f26'),
]);

/** The horned headdress of the figure on the famous seal from Mohenjo-daro, in gold, with a tall plume of leaves between the horns. */
export function crown(): THREE.BufferGeometry {
  const horn = (s: number) => new THREE.CatmullRomCurve3([[0.055, 1.066, 0.03], [0.118, 1.085, 0.022], [0.152, 1.15, 0.012], [0.128, 1.225, 0.004]].map(([x, y, z]) => new THREE.Vector3(x * s, y, z)));
  const rings = sides(16);
  const curve = (s: number) => {
    const g = new THREE.TubeGeometry(horn(s), rings, 0.0165, sides(9));
    const p = g.attributes.position;
    const middle = new THREE.Vector3();
    const per = sides(9) + 1;
    // Thinner and thinner towards the end.
    for (let i = 0; i < p.count; i++) {
      const t = Math.floor(i / per) / rings;
      horn(s).getPointAt(t, middle);
      const k = 1 - t * 0.86;
      p.setXYZ(i, middle.x + (p.getX(i) - middle.x) * k, middle.y + (p.getY(i) - middle.y) * k, middle.z + (p.getZ(i) - middle.z) * k);
    }
    return onBone(g, 2, '#e9b64c');
  };
  return join([
    onBone(new THREE.CylinderGeometry(0.0905, 0.087, 0.04, sides(24), 1, true).scale(0.98, 1, 1.07).translate(0, 1.05, -0.012), 2, '#e3a93c'),
    ring(0.0885, 0.0065, 1.07, 2, '#ffd98a', 0, -0.012, 1.07),
    ring(0.0865, 0.0055, 1.031, 2, '#ffd98a', 0, -0.012, 1.07),
    curve(1), curve(-1),
    ...[-2, -1, 0, 1, 2].map((i) => onBone(new THREE.SphereGeometry(0.03, sides(10), sides(8)).scale(0.42, 1.75 - Math.abs(i) * 0.22, 0.2).translate(0, 0.05, 0).rotateZ(-i * 0.34).translate(0, 1.075, 0.055), 2, i % 2 ? '#d9963a' : '#f0c25a')),
    onBone(new THREE.SphereGeometry(0.0145, sides(12), sides(8)).translate(0, 1.05, 0.084), 2, '#c22f26'),
    ...[-1, 1].map((s) => onBone(new THREE.SphereGeometry(0.0095, sides(10), sides(8)).translate(s * 0.042, 1.05, 0.074), 2, '#2f8f95')),
  ]);
}

/** A narrow band of gold with a red stone, like the ones found at Mohenjo-daro. For the family of the king. */
export const diadem = () => join([
  onBone(new THREE.CylinderGeometry(0.0885, 0.0875, 0.02, sides(24), 1, true).scale(0.98, 1, 1.07).translate(0, 1.03, -0.012), 2, '#e3a93c'),
  onBone(new THREE.SphereGeometry(0.02, sides(12), sides(8)).scale(1, 1, 0.4).translate(0, 1.035, 0.083), 2, '#e9b64c'),
  onBone(new THREE.SphereGeometry(0.0105, sides(10), sides(8)).translate(0, 1.035, 0.092), 2, '#c22f26'),
  ring(0.074, 0.011, 0.845, 1, '#e3a93c', 0, 0.012, 0.95),
]);

/** Feathers in the turban of an old soldier. */
export const plume = () => join([-1, 0, 1].map((i) => onBone(new THREE.SphereGeometry(0.03, sides(8), sides(8)).scale(0.42, 2.2 - Math.abs(i) * 0.4, 0.2).translate(0, 0.06, 0).rotateZ(-i * 0.36).translate(0, 1.075, 0.052), 2)));

/** A cloth over the head and around the neck, against sun and dust. */
export const hood = () => sculpt([
  { bone: 2, a: [0, 1.028, -0.03], ra: 0.09 },
  { bone: 2, a: [0, 0.96, -0.052], ra: 0.075, size: [1.15, 1.1, 0.85] },
  ...[-1, 1].map((s): Blob => ({ bone: 2, a: [s * 0.062, 0.93, 0.0], ra: 0.032 })),
  { bone: 1, a: [0, 0.862, -0.02], ra: 0.07, size: [1.7, 0.6, 1.2] },
  { bone: 2, a: [0, 0.925, 0.05], ra: 0.036, size: [1.25, 0.8, 0.8] },
], { cell: 0.0165, soft: 0.018, crease: 0.025, relief: (p) => Math.sin(p.y * 190 + p.x * 60) * 0.005, uv: (p) => [p.x * 3, p.y * 3] });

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
