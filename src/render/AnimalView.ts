import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ANIMALS, type AnimalKind } from '../sim/defs';
import type { Animal } from '../sim/wildlife';
import type { Window } from './CameraRig';
import type { Ground } from './scenery';
import { elephantHide, fur, tigerStripes, tint } from './textures';

const CAPACITY = 40;
const ball = (color: string, r: number, sx: number, sy: number, sz: number, x: number, y: number, z: number, detail = 10) =>
  tint(new THREE.SphereGeometry(r, detail, Math.ceil(detail * 0.7)).scale(sx, sy, sz).translate(x, y, z), color);
const rod = (color: string, top: number, bottom: number, h: number, tiltX: number, x: number, y: number, z: number, tiltZ = 0) =>
  tint(new THREE.CylinderGeometry(top, bottom, h, 7).rotateX(tiltX).rotateZ(tiltZ).translate(x, y, z), color);
const pair = (make: (side: number) => THREE.BufferGeometry[]) => [-1, 1].flatMap(make);
const eyes = (gap: number, y: number, z: number, r = 0.022) => pair((s) => [ball('#140c08', r, 1, 1, 1, s * gap, y, z, 5)]);

interface Shape {
  texture: () => THREE.Texture;
  /** Built facing +z, standing on the ground. */
  body: () => THREE.BufferGeometry[];
  leg: { color: string; foot: string; r: number; h: number; x: number; front: number; back: number };
  height: number;
  length: number;
}

const cat = (coat: string, belly: string) => [
  ball(coat, 0.24, 0.82, 0.9, 1.95, 0, 0.56, 0),
  ball(belly, 0.2, 0.75, 0.7, 1.8, 0, 0.49, 0.02),
  ball(coat, 0.17, 1, 0.95, 1, 0, 0.78, 0.55),
  ball(belly, 0.09, 1.1, 0.75, 1, 0, 0.72, 0.69),
  ball('#3a1f18', 0.028, 1.2, 0.8, 1, 0, 0.755, 0.775, 6),
  ...pair((s) => [ball(coat, 0.055, 1, 1, 0.6, s * 0.11, 0.93, 0.52, 6)]),
  ...eyes(0.075, 0.82, 0.695),
  rod(coat, 0.025, 0.035, 0.55, 0.9, 0, 0.46, -0.62),
];

const SHAPES: Record<AnimalKind, Shape> = {
  goat: {
    texture: fur,
    body: () => [
      ball('#a07c55', 0.19, 0.8, 0.95, 1.6, 0, 0.47, 0),
      ball('#e4d6bd', 0.15, 0.75, 0.6, 1.5, 0, 0.4, 0),
      rod('#a07c55', 0.07, 0.1, 0.28, 0.6, 0, 0.62, 0.28),
      ball('#8a6845', 0.09, 0.85, 0.9, 1.5, 0, 0.76, 0.4),
      ball('#e4d6bd', 0.05, 1, 0.8, 1, 0, 0.73, 0.52, 6),
      rod('#d9c8a8', 0.012, 0.03, 0.12, 0, 0, 0.63, 0.47),
      ...pair((s) => [rod('#4a3b2c', 0.012, 0.028, 0.3, -0.55, s * 0.05, 0.93, 0.3, s * -0.15), ball('#8a6845', 0.05, 1.5, 0.5, 0.7, s * 0.11, 0.8, 0.34, 6)]),
      ...eyes(0.065, 0.79, 0.46, 0.017),
      ball('#e4d6bd', 0.04, 0.8, 1.2, 1, 0, 0.6, -0.32, 6),
    ],
    leg: { color: '#8f6e4b', foot: '#33251a', r: 0.036, h: 0.36, x: 0.09, front: 0.2, back: -0.2 },
    height: 1, length: 0.55,
  },
  pig: {
    texture: fur,
    body: () => [
      ball('#6b5142', 0.22, 0.85, 0.9, 1.55, 0, 0.4, 0),
      ball('#3f2e26', 0.16, 0.35, 0.75, 1.9, 0, 0.52, 0),
      ball('#6b5142', 0.15, 0.9, 0.9, 1.25, 0, 0.42, 0.36),
      rod('#c08a7c', 0.055, 0.075, 0.12, Math.PI / 2, 0, 0.38, 0.57),
      ...pair((s) => [ball('#54403a', 0.06, 0.8, 1.2, 0.5, s * 0.1, 0.56, 0.32, 6), rod('#f2ead6', 0.006, 0.018, 0.09, 0.5, s * 0.07, 0.38, 0.56, s * -0.5)]),
      ...eyes(0.095, 0.47, 0.48, 0.017),
      rod('#54403a', 0.012, 0.018, 0.16, 0.7, 0, 0.46, -0.38),
    ],
    leg: { color: '#54403a', foot: '#241a15', r: 0.045, h: 0.25, x: 0.1, front: 0.2, back: -0.2 },
    height: 0.75, length: 0.55,
  },
  tiger: {
    texture: tigerStripes,
    body: () => cat('#e08a35', '#f6ead6'),
    leg: { color: '#e08a35', foot: '#f3e2c8', r: 0.062, h: 0.44, x: 0.12, front: 0.3, back: -0.32 },
    height: 1.05, length: 0.8,
  },
  lion: {
    texture: fur,
    body: () => [
      ...cat('#d0a05a', '#ecd9b0'),
      ball('#7a4a22', 0.26, 1, 1.05, 0.62, 0, 0.77, 0.42),
      ball('#8f5a2a', 0.19, 1, 1.1, 0.8, 0, 0.6, 0.42),
      ball('#5e3818', 0.055, 1, 1.3, 1, 0, 0.29, -0.84, 6),
    ],
    leg: { color: '#c4944f', foot: '#e3cb9b', r: 0.062, h: 0.44, x: 0.12, front: 0.3, back: -0.32 },
    height: 1.1, length: 0.8,
  },
  elephant: {
    texture: elephantHide,
    body: () => [
      ball('#8b8684', 0.56, 0.86, 0.92, 1.3, 0, 1.12, -0.05, 14),
      ball('#8b8684', 0.34, 0.95, 1.1, 0.95, 0, 1.38, 0.78, 12),
      rod('#837e7c', 0.09, 0.15, 0.55, 0.25 + Math.PI, 0, 1.0, 1.1),
      rod('#7b7674', 0.055, 0.09, 0.45, Math.PI - 0.12, 0, 0.55, 1.14),
      ...pair((s) => [
        ball('#7c7674', 0.32, 0.16, 1.1, 0.85, s * 0.42, 1.32, 0.62, 10),
        ball('#b89a94', 0.24, 0.12, 1.1, 0.85, s * 0.455, 1.31, 0.66, 8),
        rod('#f6efdc', 0.012, 0.04, 0.5, 1.15, s * 0.16, 0.98, 1.2),
      ]),
      ...eyes(0.27, 1.45, 0.98, 0.03),
      rod('#6f6a68', 0.02, 0.03, 0.6, 0.15, 0, 0.95, -0.78),
    ],
    leg: { color: '#7f7a78', foot: '#5d5856', r: 0.15, h: 0.78, x: 0.27, front: 0.36, back: -0.42 },
    height: 1.85, length: 1.3,
  },
};

interface Pose {
  x: number;
  z: number;
  facing: number;
  stride: number;
  /** 0 standing, 1 lying on its side. */
  fallen: number;
}

export class AnimalView {
  readonly group = new THREE.Group();
  /** Per kind: the body, and the two diagonal pairs of legs. */
  private meshes = new Map<AnimalKind, THREE.InstancedMesh[]>();
  private poses = new Map<number, Pose>();
  private matrix = new THREE.Matrix4();
  private local = new THREE.Matrix4();
  private scale = new THREE.Vector3();

  constructor(private ground: Ground) {
    for (const kind of Object.keys(SHAPES) as AnimalKind[]) {
      const { texture, body, leg } = SHAPES[kind];
      const material = new THREE.MeshLambertMaterial({ map: texture(), vertexColors: true });
      const limb = (x: number, z: number) => [
        rod(leg.color, leg.r, leg.r * 0.8, leg.h, 0, x, -leg.h / 2, z),
        rod(leg.foot, leg.r * 0.95, leg.r * 1.05, leg.h * 0.14, 0, x, -leg.h * 0.93, z),
      ];
      const shapes = [
        mergeGeometries(body()),
        mergeGeometries([...limb(-leg.x, 0), ...limb(leg.x, 0)]),
        mergeGeometries([...limb(-leg.x, 0), ...limb(leg.x, 0)]),
      ];
      this.meshes.set(kind, shapes.map((geometry) => {
        const mesh = new THREE.InstancedMesh(geometry, material, CAPACITY);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.castShadow = true;
        mesh.frustumCulled = false;
        this.group.add(mesh);
        return mesh;
      }));
    }
  }

  update(animals: Map<number, Animal>, alpha: number, dt: number, window: Window) {
    for (const meshes of this.meshes.values()) for (const m of meshes) m.count = 0;
    for (const id of this.poses.keys()) if (!animals.has(id)) this.poses.delete(id);
    for (const a of animals.values()) {
      let pose = this.poses.get(a.id);
      if (!pose) {
        pose = { x: a.x, z: a.z, facing: a.id * 2.4, stride: a.id, fallen: a.dead ? 1 : 0 };
        this.poses.set(a.id, pose);
      }
      pose.x = a.prevX + (a.x - a.prevX) * alpha;
      pose.z = a.prevZ + (a.z - a.prevZ) * alpha;
      const moving = !a.dead && a.path.length > 0;
      if (moving) {
        const wanted = Math.atan2(a.path[0].x - a.x, a.path[0].z - a.z);
        const turn = Math.atan2(Math.sin(wanted - pose.facing), Math.cos(wanted - pose.facing));
        pose.facing += turn * (1 - Math.exp(-dt * 5));
        pose.stride += dt * 8 * (0.6 + ANIMALS[a.kind].pace);
      }
      if (a.dead) pose.fallen = Math.min(1, pose.fallen + dt * 2.5);

      if (Math.hypot(pose.x - window.x, pose.z - window.z) > window.r) continue;
      const { leg } = SHAPES[a.kind];
      const meshes = this.meshes.get(a.kind)!;
      if (meshes[0].count >= CAPACITY) continue;
      const left = a.dead ? 0.65 + 0.35 * (a.amount / ANIMALS[a.kind].food) : 1;
      const y = this.ground.heightAt(pose.x, pose.z);
      meshes.forEach((mesh, i) => {
        this.matrix.makeRotationY(pose.facing).setPosition(pose.x, y + pose.fallen * leg.x * 1.6, pose.z);
        this.matrix.multiply(this.local.makeRotationZ((pose.fallen * Math.PI) / 2)).scale(this.scale.setScalar(left));
        if (i) {
          const swing = moving ? Math.sin(pose.stride) * 0.45 * (i === 1 ? 1 : -1) : 0;
          this.matrix.multiply(this.local.makeRotationX(swing).setPosition(0, leg.h, i === 1 ? leg.front : leg.back));
        }
        mesh.setMatrixAt(mesh.count++, this.matrix);
      });
    }
    for (const meshes of this.meshes.values()) {
      for (const m of meshes) {
        m.visible = m.count > 0;
        m.instanceMatrix.needsUpdate = true;
      }
    }
  }

  bounds(a: Animal, out: THREE.Box3): THREE.Box3 {
    const { height, length } = SHAPES[a.kind];
    const pose = this.poses.get(a.id) ?? a;
    const y = this.ground.heightAt(pose.x, pose.z);
    const r = length * 0.7;
    out.min.set(pose.x - r, y, pose.z - r);
    out.max.set(pose.x + r, y + (a.dead ? height * 0.6 : height), pose.z + r);
    return out;
  }
}
