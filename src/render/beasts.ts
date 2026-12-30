import * as THREE from 'three';
import { type Blob, type Bone, join, onBone, sculpt, type V3 } from './creature';
import { photo } from './photoTextures';
import { elephantHide, fur, scales } from './textures';

/**
 * The bodies of all four-legged animals, built facing +z.
 * Bones: 0 hips, 1 chest, 2 neck, 3 head, 4 and 5 tail, then three for each leg
 * (front right, front left, hind right, hind left), and for the elephant two in the trunk.
 */
export const LEG = (leg: number) => 6 + leg * 3;
type YZ = readonly [number, number];
type Joint = readonly [x: number, y: number, z: number, r: number];

export interface Beast {
  bones: Bone[];
  parts: { geometry: THREE.BufferGeometry; map: THREE.Texture | null; who?: (id: number) => boolean }[];
  height: number;
  length: number;
  /** Distance covered in one full cycle of all four legs. */
  step: number;
  /** How far the legs swing. */
  reach: number;
  /** How far the neck goes down to graze or eat. */
  graze: number;
  /** Two bones for the ears, after those of the legs. */
  ears?: boolean;
}

interface Plan {
  hips: YZ;
  middle: YZ;
  neck: YZ;
  head: YZ;
  tail: YZ;
  tail2: YZ;
  /** Shoulder, elbow, wrist and paw; then hip, knee, heel and paw. The last number is the thickness. */
  front: readonly [Joint, Joint, Joint, Joint];
  hind: readonly [Joint, Joint, Joint, Joint];
  leg: string;
  foot: string;
  paw: V3;
}

function skeleton(p: Plan): Bone[] {
  const at = ([y, z]: YZ): V3 => [0, y, z];
  const bones: Bone[] = [
    { parent: -1, at: at(p.hips) }, { parent: 0, at: at(p.middle) }, { parent: 1, at: at(p.neck) },
    { parent: 2, at: at(p.head) }, { parent: 0, at: at(p.tail) }, { parent: 4, at: at(p.tail2) },
  ];
  for (let leg = 0; leg < 4; leg++) {
    const side = leg % 2 ? 1 : -1;
    const joints = leg < 2 ? p.front : p.hind;
    for (let i = 0; i < 3; i++) {
      const [x, y, z] = joints[i];
      bones.push({ parent: i ? LEG(leg) + i - 1 : leg < 2 ? 1 : 0, at: [x * side, y, z] });
    }
  }
  return bones;
}

function legs(p: Plan): Blob[] {
  return [0, 1, 2, 3].flatMap((leg) => {
    const side = leg % 2 ? 1 : -1;
    const j = leg < 2 ? p.front : p.hind;
    const v = ([x, y, z]: Joint): V3 => [x * side, y, z];
    const paw = v(j[3]);
    return [
      ...[0, 1, 2].map((i): Blob => ({ bone: LEG(leg) + i, a: v(j[i]), b: v(j[i + 1]), ra: j[i][3], rb: j[i + 1][3], color: p.leg, limb: true, pale: 0.15 })),
      { bone: LEG(leg) + 2, a: [paw[0], j[3][3] * 0.75, paw[2] + j[3][3] * 0.6], ra: j[3][3] * 1.15, size: p.paw, color: p.foot, limb: true, pale: 0.8 },
    ];
  });
}

const both = (make: (side: number) => Blob[]) => [-1, 1].flatMap(make);
const ball = (color: string, r: number, x: number, y: number, z: number, bone = 3, size: V3 = [1, 1, 1]) =>
  onBone(new THREE.SphereGeometry(r, 8, 6).scale(...size).translate(x, y, z), bone, color);
const eyes = (color: string, r: number, x: number, y: number, z: number) => [-1, 1].flatMap((s) => [
  ball('#120b08', r * 1.25, s * x, y, z), ball(color, r, s * (x + r * 0.45), y, z + r * 0.45), ball('#050302', r * 0.55, s * (x + r * 0.85), y, z + r * 1.0),
]);
/** A horn, tusk or claw: a tapering tube through a few points. */
const horn = (points: V3[], r: number, color: string, bone = 3) => {
  const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), 8, r, 6);
  const { position } = tube.attributes;
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const p = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    const t = Math.floor(i / 7) / 8;
    p.fromBufferAttribute(position, i).lerp(curve.getPointAt(t), t * 0.9);
    position.setXYZ(i, p.x, p.y, p.z);
  }
  tube.computeVertexNormals();
  return onBone(tube, bone, color);
};
const simple = (p: THREE.Vector3) => [p.z * 1.5 + p.x * 0.4, p.y * 1.5 + p.x * 0.6] as const;
/** Loose hair: tufts that stick out unevenly. */
const shaggy = (depth: number, density: number) => (p: THREE.Vector3) =>
  depth * (Math.sin(p.x * density + p.y * density * 0.6) * Math.sin(p.y * density * 1.1 - p.z * density) * 0.5 + 0.5);

const CAT: Plan = {
  hips: [0.58, -0.36], middle: [0.6, 0.02], neck: [0.66, 0.4], head: [0.77, 0.6], tail: [0.62, -0.5], tail2: [0.4, -0.78],
  front: [[0.095, 0.56, 0.3, 0.078], [0.1, 0.36, 0.25, 0.056], [0.1, 0.16, 0.3, 0.043], [0.1, 0.05, 0.3, 0.04]],
  hind: [[0.095, 0.54, -0.38, 0.1], [0.11, 0.38, -0.28, 0.06], [0.11, 0.19, -0.44, 0.036], [0.11, 0.05, -0.4, 0.038]],
  leg: '#ffffff', foot: '#ffffff', paw: [1.1, 0.72, 1.45],
};

function cat(map: THREE.Texture | null, coat: string, belly: string, uv: Parameters<typeof sculpt>[1]['uv'], maned: boolean): Beast {
  const plan = { ...CAT, leg: coat, foot: belly };
  const body = sculpt([
    { bone: 0, a: [0, 0.59, -0.38], ra: 0.145, color: coat },
    { bone: 0, a: [0, 0.57, -0.3], b: [0, 0.57, -0.02], ra: 0.14, rb: 0.145, color: coat },
    { bone: 1, a: [0, 0.57, 0], b: [0, 0.59, 0.26], ra: 0.145, rb: 0.165, color: coat },
    { bone: 0, a: [0, 0.48, -0.26], b: [0, 0.475, 0], ra: 0.075, color: belly, pale: 1 },
    { bone: 1, a: [0, 0.475, 0], b: [0, 0.49, 0.24], ra: 0.09, color: belly, pale: 1 },
    ...both((s) => [{ bone: 1, a: [s * 0.075, 0.68, 0.24], ra: 0.08, color: coat } satisfies Blob]),
    { bone: 2, a: [0, 0.64, 0.38], b: [0, 0.76, 0.58], ra: 0.125, rb: 0.1, color: coat },
    { bone: 2, a: [0, 0.57, 0.42], b: [0, 0.68, 0.58], ra: 0.07, color: belly, pale: 1 },
    { bone: 4, a: [0, 0.63, -0.48], b: [0, 0.4, -0.78], ra: 0.045, rb: 0.03, color: coat, limb: true },
    { bone: 5, a: [0, 0.4, -0.78], b: [0, 0.32, -1.08], ra: 0.03, rb: 0.026, color: maned ? '#6b4426' : coat, limb: true },
    ...legs(plan),
  ], { cell: 0.034, soft: 0.07, uv, patches: true });
  // A round skull, a short broad muzzle and full cheeks.
  const head = sculpt([
    { bone: 3, a: [0, 0.81, 0.62], ra: 0.115, size: [1.06, 0.94, 1], color: coat },
    { bone: 3, a: [0, 0.835, 0.68], b: [0, 0.795, 0.765], ra: 0.056, rb: 0.036, size: [1.1, 1, 1], color: coat },
    ...both((s): Blob[] => [
      { bone: 3, a: [s * 0.085, 0.765, 0.63], ra: 0.066, size: [0.9, 1.15, 0.85], color: belly, pale: 0.75 },
      { bone: 3, a: [s * 0.034, 0.752, 0.752], ra: 0.047, size: [1, 0.85, 1], color: belly, pale: 1 },
      { bone: 3, a: [s * 0.055, 0.862, 0.7], ra: 0.024, size: [1.3, 0.8, 1], color: belly, pale: 0.9 },
      { bone: 3, a: [s * 0.088, 0.905, 0.595], ra: 0.042, size: [1, 1, 0.55], color: coat, pale: 0.1 },
    ]),
    { bone: 3, a: [0, 0.71, 0.735], ra: 0.036, size: [1.25, 0.8, 1], color: belly, pale: 1 },
  ], { cell: 0.018, soft: 0.03, uv, patches: true });
  const parts: Beast['parts'] = [
    { geometry: join([body, head]), map },
    {
      map: null,
      geometry: join([
        ...eyes(maned ? '#d9962e' : '#cfc23c', 0.0145, 0.05, 0.828, 0.722),
        ball('#5a2c26', 0.021, 0, 0.782, 0.793, 3, [1.35, 0.75, 0.7]),
        ...[-1, 1].map((s) => ball('#2a1712', 0.022, s * 0.09, 0.907, 0.613, 3, [0.95, 1, 0.4])),
        ...[-1, 1].flatMap((s) => [0.012, -0.004, -0.02].map((dy) => horn([[s * 0.06, 0.752 + dy, 0.785], [s * 0.115, 0.755 + dy * 2, 0.785], [s * 0.16, 0.74 + dy * 3, 0.76]], 0.0024, '#f4ead8'))),
        ...[-1, 1].map((s) => horn([[0, 0.764, 0.8], [s * 0.012, 0.735, 0.8], [s * 0.05, 0.726, 0.775]], 0.0042, '#2a1712')),
      ]),
    },
  ];
  if (maned) {
    const mane = '#a8683c';
    // Only the males, half of them, wear one.
    parts.push({
      map: photo('lion', 2.2), who: (id) => id % 2 === 1,
      geometry: sculpt([
        { bone: 2, a: [0, 0.79, 0.52], ra: 0.17, size: [1.08, 1.12, 0.62], color: mane },
        { bone: 2, a: [0, 0.66, 0.46], ra: 0.17, size: [1, 1.15, 0.75], color: '#7d4726' },
        { bone: 1, a: [0, 0.7, 0.3], ra: 0.14, size: [0.95, 0.9, 1.1], color: '#7d4726' },
        { bone: 1, a: [0, 0.46, 0.38], ra: 0.085, size: [0.8, 1.3, 1], color: '#5c321a' },
        ...both((s): Blob[] => [{ bone: 3, a: [s * 0.105, 0.77, 0.58], ra: 0.07, size: [0.8, 1.4, 0.8], color: mane }]),
        { bone: 3, a: [0, 0.915, 0.58], ra: 0.055, size: [1.3, 0.8, 1], color: mane },
        { bone: 5, a: [0, 0.32, -1.1], ra: 0.045, size: [0.9, 0.9, 1.5], color: '#4a2814' },
      ], { cell: 0.03, soft: 0.05, relief: shaggy(0.045, 62), uv: (p) => [p.x * 2 + p.z, p.y * 1.4] }),
    });
  }
  return { bones: skeleton(plan), parts, height: 1.05, length: 0.95, step: 1.25, reach: 0.5, graze: 0.75 };
}

/** The photo shows a real tiger skin laid flat: along it from neck to rump, and up it from spine to belly. */
const tigerSkin: Parameters<typeof sculpt>[1]['uv'] = (p, n, pale, limb, middle) => {
  const clamp = (v: number) => Math.min(0.97, Math.max(0.03, v));
  if (limb && middle.y < 0.5) return [clamp(0.5 + p.y * 0.72), clamp(0.3 + pale * 0.6 + Math.abs(p.x) * 0.5)];
  if (middle.z > 0.55) return [clamp(0.62 + (p.y - 0.8) * 2.2 + (p.z - 0.6) * 0.7), clamp(Math.max(0.15 + Math.abs(p.x) * 2.5, pale))];
  return [clamp(0.6 - p.z * 0.72), clamp(Math.max((1 - n.y) / 2, pale * 0.95))];
};

function goat(): Beast {
  const plan: Plan = {
    hips: [0.52, -0.22], middle: [0.53, 0], neck: [0.58, 0.22], head: [0.8, 0.4], tail: [0.6, -0.33], tail2: [0.66, -0.4],
    front: [[0.065, 0.48, 0.18, 0.055], [0.07, 0.34, 0.16, 0.034], [0.07, 0.17, 0.19, 0.021], [0.07, 0.03, 0.18, 0.022]],
    hind: [[0.065, 0.48, -0.23, 0.07], [0.08, 0.35, -0.16, 0.042], [0.075, 0.19, -0.28, 0.02], [0.075, 0.03, -0.25, 0.022]],
    leg: '#9a7650', foot: '#2a1d14', paw: [1, 1.1, 1.15],
  };
  const coat = '#a98257';
  const pale = '#efe2ca';
  return {
    bones: skeleton(plan), height: 1, length: 0.6, step: 0.75, reach: 0.5, graze: 1.35,
    parts: [{
      map: fur(),
      geometry: join([
        sculpt([
          { bone: 0, a: [0, 0.53, -0.2], b: [0, 0.52, 0], ra: 0.12, rb: 0.125, color: coat },
          { bone: 1, a: [0, 0.52, 0], b: [0, 0.54, 0.17], ra: 0.125, rb: 0.115, color: coat },
          { bone: 0, a: [0, 0.43, -0.12], b: [0, 0.43, 0.08], ra: 0.075, color: pale },
          { bone: 0, a: [0, 0.64, -0.18], b: [0, 0.65, 0.16], ra: 0.02, color: '#4a3322' },
          { bone: 2, a: [0, 0.57, 0.2], b: [0, 0.77, 0.36], ra: 0.085, rb: 0.055, color: coat },
          { bone: 4, a: [0, 0.6, -0.31], b: [0, 0.67, -0.38], ra: 0.03, rb: 0.018, color: pale },
          ...legs(plan),
        ], { cell: 0.026, soft: 0.045, uv: simple }),
        sculpt([
          { bone: 3, a: [0, 0.82, 0.39], b: [0, 0.75, 0.53], ra: 0.058, rb: 0.034, color: '#8f6a45' },
          { bone: 3, a: [0, 0.735, 0.535], ra: 0.032, color: pale },
          ...both((s): Blob[] => [
            { bone: 3, a: [s * 0.06, 0.84, 0.36], b: [s * 0.15, 0.81, 0.34], ra: 0.022, rb: 0.012, color: '#8f6a45' },
            { bone: 3, a: [s * 0.03, 0.825, 0.45], ra: 0.02, color: pale },
          ]),
          { bone: 3, a: [0, 0.71, 0.49], b: [0, 0.62, 0.49], ra: 0.02, rb: 0.006, color: pale },
        ], { cell: 0.016, soft: 0.022, uv: simple }),
        ...eyes('#c99a3a', 0.011, 0.045, 0.82, 0.455),
        ...[-1, 1].map((s) => horn([[s * 0.03, 0.87, 0.39], [s * 0.05, 0.99, 0.33], [s * 0.08, 1.02, 0.2], [s * 0.1, 0.95, 0.12]], 0.022, '#5a4836')),
        ...[-1, 1].map((s) => ball('#2a1712', 0.006, s * 0.014, 0.745, 0.565)),
      ]),
    }],
  };
}

function pig(): Beast {
  const plan: Plan = {
    hips: [0.42, -0.22], middle: [0.43, 0], neck: [0.45, 0.22], head: [0.44, 0.34], tail: [0.5, -0.38], tail2: [0.4, -0.43],
    front: [[0.085, 0.36, 0.2, 0.075], [0.09, 0.24, 0.18, 0.045], [0.09, 0.12, 0.2, 0.026], [0.09, 0.03, 0.2, 0.026]],
    hind: [[0.085, 0.38, -0.24, 0.09], [0.1, 0.25, -0.18, 0.05], [0.095, 0.13, -0.27, 0.027], [0.095, 0.03, -0.24, 0.026]],
    leg: '#4e3b33', foot: '#1d1411', paw: [1, 1, 1.15],
  };
  const coat = '#6f5646';
  return {
    bones: skeleton(plan), height: 0.78, length: 0.62, step: 0.62, reach: 0.5, graze: 0.45,
    parts: [{
      map: fur(),
      geometry: join([
        sculpt([
          { bone: 0, a: [0, 0.42, -0.22], b: [0, 0.42, 0], ra: 0.155, rb: 0.17, color: coat },
          { bone: 1, a: [0, 0.42, 0], b: [0, 0.46, 0.2], ra: 0.17, rb: 0.165, color: coat },
          { bone: 0, a: [0, 0.57, -0.15], b: [0, 0.64, 0.15], ra: 0.025, rb: 0.035, size: [0.7, 1, 1], color: '#2b1e18' },
          { bone: 2, a: [0, 0.47, 0.22], b: [0, 0.45, 0.36], ra: 0.14, rb: 0.115, color: coat },
          { bone: 2, a: [0, 0.6, 0.18], b: [0, 0.57, 0.34], ra: 0.03, color: '#2b1e18' },
          { bone: 4, a: [0, 0.48, -0.37], b: [0, 0.36, -0.42], ra: 0.015, rb: 0.01, color: '#4e3b33' },
          ...legs(plan),
        ], { cell: 0.028, soft: 0.05, uv: simple, relief: shaggy(0.012, 90) }),
        sculpt([
          { bone: 3, a: [0, 0.46, 0.36], b: [0, 0.38, 0.57], ra: 0.105, rb: 0.045, color: coat },
          { bone: 3, a: [0, 0.375, 0.6], ra: 0.043, size: [1.05, 0.9, 0.5], color: '#b98474' },
          ...both((s): Blob[] => [{ bone: 3, a: [s * 0.075, 0.55, 0.36], b: [s * 0.1, 0.63, 0.33], ra: 0.034, rb: 0.014, color: '#54403a' }]),
        ], { cell: 0.018, soft: 0.03, uv: simple }),
        ...eyes('#4a2f1c', 0.011, 0.063, 0.475, 0.47),
        ...[-1, 1].map((s) => horn([[s * 0.04, 0.36, 0.53], [s * 0.08, 0.38, 0.55], [s * 0.085, 0.44, 0.53]], 0.012, '#f4ecd8')),
        ...[-1, 1].map((s) => ball('#3a1f1a', 0.009, s * 0.017, 0.378, 0.62)),
      ]),
    }],
  };
}

function elephant(): Beast {
  const plan: Plan = {
    hips: [1.1, -0.42], middle: [1.15, 0], neck: [1.25, 0.42], head: [1.35, 0.62], tail: [1.2, -0.86], tail2: [0.85, -0.95],
    front: [[0.24, 0.95, 0.34, 0.2], [0.25, 0.6, 0.3, 0.145], [0.25, 0.3, 0.33, 0.125], [0.25, 0.1, 0.32, 0.135]],
    hind: [[0.24, 0.95, -0.5, 0.22], [0.25, 0.62, -0.42, 0.155], [0.25, 0.32, -0.52, 0.125], [0.25, 0.1, -0.48, 0.135]],
    leg: '#8b8583', foot: '#7c7674', paw: [1, 0.9, 1.05],
  };
  const hide = '#918b88';
  const uv = (p: THREE.Vector3) => [p.z * 1.1 + p.x * 0.5, p.y * 1.1 + p.x * 0.5] as const;
  return {
    bones: [...skeleton(plan), { parent: 3, at: [0, 1.22, 1.0] }, { parent: 18, at: [0, 0.82, 1.17] }],
    height: 1.9, length: 1.35, step: 1.7, reach: 0.34, graze: 0.12,
    parts: [{
      map: elephantHide(),
      geometry: join([
        sculpt([
          { bone: 0, a: [0, 1.13, -0.45], b: [0, 1.12, 0], ra: 0.4, rb: 0.44, color: hide },
          { bone: 1, a: [0, 1.12, 0], b: [0, 1.18, 0.35], ra: 0.44, rb: 0.38, color: hide },
          { bone: 0, a: [0, 0.98, -0.2], b: [0, 0.98, 0.1], ra: 0.38, color: '#857f7c' },
          { bone: 2, a: [0, 1.28, 0.45], b: [0, 1.36, 0.65], ra: 0.31, rb: 0.27, color: hide },
          { bone: 3, a: [0, 1.4, 0.76], ra: 0.26, color: hide },
          ...both((s): Blob[] => [
            { bone: 3, a: [s * 0.1, 1.56, 0.76], ra: 0.14, color: hide },
            { bone: 3, a: [s * 0.12, 1.2, 0.86], ra: 0.12, color: hide },
            { bone: 3, a: [s * 0.4, 1.34, 0.6], ra: 0.27, size: [0.17, 1.15, 0.9], color: '#837a77' },
            { bone: 3, a: [s * 0.4, 1.12, 0.62], ra: 0.14, size: [0.2, 1, 0.8], color: '#a88f89' },
          ]),
          { bone: 18, a: [0, 1.24, 0.95], b: [0, 0.82, 1.18], ra: 0.15, rb: 0.1, color: hide },
          { bone: 19, a: [0, 0.82, 1.18], b: [0, 0.36, 1.2], ra: 0.1, rb: 0.06, color: '#857f7c' },
          { bone: 4, a: [0, 1.25, -0.84], b: [0, 0.85, -0.95], ra: 0.035, rb: 0.022, color: '#7c7674' },
          { bone: 5, a: [0, 0.85, -0.95], b: [0, 0.55, -0.95], ra: 0.02, rb: 0.03, color: '#3a3432' },
          ...legs(plan),
        ], { cell: 0.055, soft: 0.11, uv }),
        ...eyes('#6b4a28', 0.02, 0.2, 1.42, 0.92),
        ...[-1, 1].map((s) => horn([[s * 0.13, 1.16, 0.98], [s * 0.18, 0.98, 1.16], [s * 0.17, 0.97, 1.36], [s * 0.13, 1.06, 1.5]], 0.042, '#f6efdc')),
        ...[0, 1, 2, 3].flatMap((leg) => [-1, 0, 1].map((i) => {
          const [x, , z] = (leg < 2 ? plan.front : plan.hind)[3];
          return ball('#d6cdbf', 0.03, x * (leg % 2 ? 1 : -1) + i * 0.065, 0.045, z + 0.135 - Math.abs(i) * 0.02, LEG(leg) + 2, [1, 0.9, 0.5]);
        })),
      ]),
    }],
  };
}

function crocodile(): Beast {
  const plan: Plan = {
    hips: [0.17, -0.3], middle: [0.18, 0], neck: [0.18, 0.32], head: [0.17, 0.42], tail: [0.17, -0.45], tail2: [0.15, -0.88],
    front: [[0.13, 0.15, 0.24, 0.045], [0.24, 0.14, 0.2, 0.036], [0.27, 0.06, 0.24, 0.028], [0.28, 0.03, 0.28, 0.026]],
    hind: [[0.13, 0.15, -0.32, 0.055], [0.26, 0.14, -0.28, 0.04], [0.29, 0.06, -0.36, 0.03], [0.3, 0.03, -0.32, 0.028]],
    leg: '#66683f', foot: '#565a37', paw: [1.2, 0.6, 1.7],
  };
  const back = '#6a6c42';
  const belly = '#cfc593';
  const scutes = (from: number, to: number, count: number, bone: number, y: number, x: number) => Array.from({ length: count }, (_, i) => {
    const t = i / (count - 1);
    return [-1, 1].map((s) => onBone(new THREE.ConeGeometry(0.022, 0.05, 4).translate(s * x * (1 - t * 0.3), y + 0.015, from + (to - from) * t), bone, '#474a2b'));
  }).flat();
  return {
    bones: skeleton(plan), height: 0.35, length: 1.15, step: 0.8, reach: 0.45, graze: 0,
    parts: [{
      map: scales(),
      geometry: join([
        sculpt([
          { bone: 0, a: [0, 0.17, -0.36], b: [0, 0.17, 0], ra: 0.115, rb: 0.13, size: [1.35, 0.85, 1], color: back },
          { bone: 1, a: [0, 0.17, 0], b: [0, 0.17, 0.26], ra: 0.13, rb: 0.105, size: [1.35, 0.85, 1], color: back },
          { bone: 0, a: [0, 0.1, -0.3], b: [0, 0.1, 0.24], ra: 0.075, size: [1.5, 0.7, 1], color: belly },
          { bone: 2, a: [0, 0.17, 0.3], b: [0, 0.17, 0.44], ra: 0.095, rb: 0.085, size: [1.2, 0.85, 1], color: back },
          { bone: 4, a: [0, 0.17, -0.42], b: [0, 0.15, -0.88], ra: 0.105, rb: 0.062, size: [0.9, 1.05, 1], color: back },
          { bone: 5, a: [0, 0.15, -0.88], b: [0, 0.14, -1.4], ra: 0.062, rb: 0.015, size: [0.6, 1.3, 1], color: back },
          ...legs(plan),
        ], { cell: 0.03, soft: 0.045, uv: (p) => [p.z * 2.4, p.x * 2.4 + p.y] }),
        sculpt([
          { bone: 3, a: [0, 0.18, 0.47], ra: 0.088, size: [1.15, 0.75, 1.1], color: back },
          { bone: 3, a: [0, 0.17, 0.52], b: [0, 0.155, 0.82], ra: 0.075, rb: 0.052, size: [1.15, 0.6, 1], color: back },
          { bone: 3, a: [0, 0.125, 0.5], b: [0, 0.125, 0.81], ra: 0.064, rb: 0.044, size: [1.15, 0.5, 1], color: belly },
          { bone: 3, a: [0, 0.185, 0.835], ra: 0.036, size: [1.2, 0.8, 0.9], color: '#4c4f30' },
          ...both((s): Blob[] => [{ bone: 3, a: [s * 0.05, 0.235, 0.53], ra: 0.026, color: back }]),
        ], { cell: 0.02, soft: 0.025, uv: (p) => [p.z * 3, p.x * 3] }),
        ...eyes('#d8c23a', 0.014, 0.055, 0.25, 0.543),
        ...scutes(0.24, -0.36, 9, 0, 0.27, 0.05), ...scutes(-0.46, -0.86, 6, 4, 0.255, 0.035), ...scutes(-0.92, -1.3, 6, 5, 0.21, 0.004),
        ...[-1, 1].flatMap((s) => Array.from({ length: 8 }, (_, i) => onBone(new THREE.ConeGeometry(0.007, 0.028, 4).rotateX(i % 2 ? 0 : Math.PI).translate(s * (0.08 - i * 0.0026), 0.142, 0.55 + i * 0.036), 3, '#f4ecd8'))),
      ]),
    }],
  };
}

export function horse(): Beast {
  const plan: Plan = {
    hips: [0.8, -0.32], middle: [0.8, 0], neck: [0.88, 0.32], head: [1.17, 0.58], tail: [0.86, -0.48], tail2: [0.6, -0.6],
    front: [[0.09, 0.72, 0.26, 0.085], [0.095, 0.5, 0.24, 0.052], [0.095, 0.25, 0.26, 0.032], [0.095, 0.05, 0.26, 0.036]],
    hind: [[0.095, 0.74, -0.33, 0.12], [0.11, 0.54, -0.26, 0.065], [0.105, 0.3, -0.4, 0.034], [0.105, 0.05, -0.36, 0.036]],
    leg: '#6f4027', foot: '#241812', paw: [1.05, 1.1, 1.25],
  };
  const coat = '#8a5232';
  const dark = '#1f1511';
  return {
    bones: skeleton(plan), height: 1.4, length: 0.95, step: 1.9, reach: 0.55, graze: 0.9,
    parts: [{
      map: fur(),
      geometry: join([
        sculpt([
          { bone: 0, a: [0, 0.83, -0.32], ra: 0.16, color: coat },
          { bone: 0, a: [0, 0.79, -0.25], b: [0, 0.77, 0], ra: 0.155, rb: 0.16, color: coat },
          { bone: 1, a: [0, 0.77, 0], b: [0, 0.8, 0.25], ra: 0.16, rb: 0.155, color: coat },
          { bone: 2, a: [0, 0.88, 0.3], b: [0, 1.16, 0.55], ra: 0.13, rb: 0.075, size: [0.8, 1, 1], color: coat },
          { bone: 2, a: [0, 1.0, 0.28], b: [0, 1.26, 0.52], ra: 0.035, rb: 0.03, size: [0.7, 1, 1], color: dark },
          { bone: 4, a: [0, 0.9, -0.46], b: [0, 0.6, -0.62], ra: 0.04, rb: 0.055, color: dark },
          { bone: 5, a: [0, 0.6, -0.62], b: [0, 0.32, -0.62], ra: 0.055, rb: 0.02, color: dark },
          ...legs(plan),
        ], { cell: 0.036, soft: 0.06, uv: simple }),
        sculpt([
          { bone: 3, a: [0, 1.19, 0.6], b: [0, 1.0, 0.8], ra: 0.076, rb: 0.046, size: [0.85, 1, 1], color: coat },
          { bone: 3, a: [0, 1.0, 0.8], ra: 0.045, color: '#4a2a1c' },
          { bone: 3, a: [0, 1.2, 0.68], b: [0, 1.06, 0.82], ra: 0.016, color: '#efe2ca' },
          { bone: 3, a: [0, 1.27, 0.58], b: [0, 1.2, 0.67], ra: 0.022, color: dark },
          ...both((s): Blob[] => [{ bone: 3, a: [s * 0.035, 1.26, 0.57], b: [s * 0.045, 1.34, 0.56], ra: 0.021, rb: 0.008, color: coat }]),
        ], { cell: 0.02, soft: 0.03, uv: simple }),
        ...eyes('#3a2114', 0.013, 0.055, 1.17, 0.66),
        // A saddle cloth with a gold hem, and reins.
        ...[['#b5382a', 0.186, 0.34], ['#e3b04a', 0.184, 0.4]].map(([color, r, length]) =>
          onBone(new THREE.CylinderGeometry(r as number, r as number, length as number, 16, 1, true, -Math.PI * 0.68, Math.PI * 1.36).rotateX(Math.PI / 2).scale(1, 1.02, 1).translate(0, 0.79, 0.02), 1, color as string)),
        ...[-1, 1].map((s) => horn([[s * 0.05, 1.03, 0.77], [s * 0.1, 1.05, 0.5], [s * 0.04, 1.08, 0.24]], 0.007, '#3a2418', 2)),
      ]),
    }],
  };
}

/** Humped cattle, the zebu of the seals: a dewlap under the neck, a hump over the shoulders and tall horns. White parts take the colour of each animal's coat. */
export function ox(coat = '#ffffff', horns = '#c9b896'): Beast {
  const plan: Plan = {
    hips: [0.72, -0.34], middle: [0.72, 0], neck: [0.8, 0.32], head: [0.92, 0.6], tail: [0.82, -0.52], tail2: [0.5, -0.57],
    front: [[0.11, 0.62, 0.26, 0.1], [0.115, 0.42, 0.24, 0.056], [0.115, 0.2, 0.26, 0.037], [0.115, 0.045, 0.26, 0.042]],
    hind: [[0.115, 0.66, -0.36, 0.13], [0.13, 0.46, -0.28, 0.068], [0.125, 0.25, -0.41, 0.038], [0.125, 0.045, -0.37, 0.042]],
    leg: coat, foot: '#211812', paw: [1.05, 1, 1.2],
  };
  const bones = skeleton(plan);
  for (const s of [-1, 1]) bones.push({ parent: 3, at: [s * 0.075, 0.965, 0.585] });
  return {
    bones, height: 1.25, length: 0.95, step: 1.15, reach: 0.38, graze: 1.0, ears: true,
    parts: [{
      map: fur(),
      geometry: join([
        sculpt([
          { bone: 0, a: [0, 0.74, -0.36], ra: 0.165, color: coat },
          { bone: 0, a: [0, 0.71, -0.28], b: [0, 0.68, 0], ra: 0.17, rb: 0.195, color: coat },
          { bone: 1, a: [0, 0.68, 0], b: [0, 0.72, 0.26], ra: 0.195, rb: 0.165, color: coat },
          // The bones of the hips and the shoulders show under the hide, and the backbone between them.
          ...both((s): Blob[] => [
            { bone: 0, a: [s * 0.1, 0.865, -0.3], b: [s * 0.075, 0.85, -0.45], ra: 0.042, rb: 0.035, color: coat },
            { bone: 1, a: [s * 0.1, 0.8, 0.2], b: [s * 0.125, 0.62, 0.27], ra: 0.06, rb: 0.07, color: coat },
          ]),
          { bone: 0, a: [0, 0.895, -0.42], b: [0, 0.885, 0], ra: 0.026, color: coat },
          { bone: 1, a: [0, 0.94, 0.2], b: [0, 0.86, 0.09], ra: 0.1, rb: 0.075, size: [0.72, 1.05, 1.05], color: coat },
          { bone: 2, a: [0, 0.78, 0.32], b: [0, 0.92, 0.56], ra: 0.13, rb: 0.085, size: [0.8, 1, 1], color: coat },
          { bone: 2, a: [0, 0.57, 0.33], b: [0, 0.74, 0.53], ra: 0.075, rb: 0.045, size: [0.34, 1.4, 1], color: coat },
          { bone: 4, a: [0, 0.84, -0.51], b: [0, 0.5, -0.57], ra: 0.026, rb: 0.016, color: coat },
          { bone: 5, a: [0, 0.5, -0.57], b: [0, 0.3, -0.57], ra: 0.022, rb: 0.04, color: '#1b1411' },
          ...legs(plan),
        ], { cell: 0.036, soft: 0.055, uv: simple }),
        sculpt([
          { bone: 3, a: [0, 0.97, 0.62], b: [0, 0.8, 0.82], ra: 0.08, rb: 0.052, size: [0.95, 1, 1], color: coat },
          { bone: 3, a: [0, 0.785, 0.835], ra: 0.052, size: [1.05, 0.85, 0.8], color: '#2a201c' },
          // Long ears that hang a little: wide in the middle and pointed at the end.
          ...both((s): Blob[] => [
            { bone: s < 0 ? 18 : 19, a: [s * 0.075, 0.965, 0.585], b: [s * 0.15, 0.925, 0.565], ra: 0.024, rb: 0.042, size: [1, 1, 0.5], color: coat },
            { bone: s < 0 ? 18 : 19, a: [s * 0.15, 0.925, 0.565], b: [s * 0.235, 0.87, 0.555], ra: 0.042, rb: 0.012, size: [1, 1, 0.5], color: coat },
          ]),
        ], { cell: 0.021, soft: 0.03, uv: simple }),
        ...[-1, 1].map((s) => ball('#0d0806', 0.011, s * 0.026, 0.8, 0.874, 3, [1, 0.8, 0.5])),
        ...eyes('#2c1a10', 0.013, 0.064, 0.925, 0.69),
        ...[-1, 1].map((s) => horn([[s * 0.045, 1.02, 0.6], [s * 0.13, 1.12, 0.58], [s * 0.16, 1.27, 0.6], [s * 0.1, 1.4, 0.64]], 0.028, horns)),
      ]),
    }],
  };
}

export const BEASTS = {
  goat, pig, elephant, crocodile,
  tiger: () => cat(photo('tiger'), '#ffffff', '#ffffff', tigerSkin, false),
  lion: () => cat(photo('lion'), '#fff2dc', '#fffdf6', (p) => [p.z * 0.9 + p.x * 0.3, p.y * 1.3 + p.x * 0.5], true),
};
