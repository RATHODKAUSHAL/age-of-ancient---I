import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Caravan } from '../sim/world';
import type { Ground } from './scenery';

const box = (w: number, h: number, d: number, x: number, y: number, z: number) =>
  new THREE.BoxGeometry(w, h, d).translate(x, y, z);

/** An ox cart with solid wooden wheels, like the clay models found at Harappan sites, and its driver. */
export class CaravanView {
  readonly group = new THREE.Group();
  private wheels: THREE.Mesh[] = [];
  private legs: THREE.Mesh[] = [];
  private stride = 0;
  private facing = Math.PI / 2;
  private at = new THREE.Vector3();

  constructor(private ground: Ground) {
    const add = (color: string, geometries: THREE.BufferGeometry[]) => {
      const mesh = new THREE.Mesh(mergeGeometries(geometries), new THREE.MeshLambertMaterial({ color }));
      mesh.castShadow = true;
      this.group.add(mesh);
      return mesh;
    };
    // Built facing +z: two oxen in front, the cart behind.
    const oxen = [-0.27, 0.27];
    add('#d9cdb8', oxen.flatMap((x) => [
      box(0.3, 0.36, 0.78, x, 0.62, 0.75), box(0.18, 0.2, 0.22, x, 0.86, 0.95), box(0.18, 0.2, 0.32, x, 0.76, 1.25),
    ]));
    add('#4a3a2c', oxen.flatMap((x) => [-0.09, 0.09].map((s) => box(0.035, 0.26, 0.035, x + s, 0.97, 1.2))));
    for (const s of [-1, 1]) {
      const legs = add('#c4b59c', oxen.map((x) => box(0.08, 0.45, 0.08, x, -0.22, 0)));
      legs.position.set(0, 0.46, 0.75 + s * 0.28);
      this.legs.push(legs);
    }
    add('#7a5434', [
      box(0.95, 0.08, 1.15, 0, 0.5, -0.45), box(0.06, 0.06, 1.2, 0, 0.55, 0.55), box(0.8, 0.07, 0.07, 0, 0.84, 0.98),
      ...[-0.45, 0.45].flatMap((x) => [box(0.05, 0.3, 1.1, x, 0.68, -0.45)]),
    ]);
    add('#a4553a', [[-0.22, -0.2], [0.2, -0.28], [-0.05, -0.62]].map(([x, z]) =>
      new THREE.SphereGeometry(0.19, 8, 6).translate(x, 0.7, z)));
    add('#c9ad6c', [box(0.5, 0.26, 0.3, 0.05, 0.68, -0.86)]);
    for (const x of [-0.55, 0.55]) {
      const wheel = add('#5f4029', [
        new THREE.CylinderGeometry(0.36, 0.36, 0.08, 14).rotateZ(Math.PI / 2), box(0.11, 0.6, 0.07, 0, 0, 0),
      ].map((g) => g.toNonIndexed()));
      wheel.position.set(x, 0.36, -0.45);
      this.wheels.push(wheel);
    }
    // The driver walks beside the oxen.
    add('#3d6f86', [new THREE.CylinderGeometry(0.12, 0.2, 0.7, 8).translate(0.78, 0.42, 0.6)]);
    add('#8a5a3c', [new THREE.SphereGeometry(0.125, 8, 6).translate(0.78, 0.9, 0.6)]);
    add('#e9dcc0', [new THREE.SphereGeometry(0.14, 8, 6).scale(1, 0.6, 1).translate(0.78, 0.98, 0.6)]);
    this.group.visible = false;
  }

  update(caravan: Caravan | null, alpha: number, dt: number) {
    this.group.visible = !!caravan;
    if (!caravan) return;
    const x = caravan.prevX + (caravan.x - caravan.prevX) * alpha;
    const z = caravan.prevZ + (caravan.z - caravan.prevZ) * alpha;
    this.at.set(x, this.ground.footingAt(x, z), z);
    const [next] = caravan.path;
    if (next) {
      const wanted = Math.atan2(next.x - caravan.x, next.z - caravan.z);
      const turn = Math.atan2(Math.sin(wanted - this.facing), Math.cos(wanted - this.facing));
      this.facing += turn * (1 - Math.exp(-dt * 5));
      this.stride += dt * 7;
      for (const w of this.wheels) w.rotation.x += dt * 6;
    }
    this.legs.forEach((leg, i) => (leg.rotation.x = next ? Math.sin(this.stride + i * Math.PI) * 0.45 : 0));
    this.group.position.copy(this.at);
    this.group.rotation.y = this.facing;
  }

  bounds(out: THREE.Box3): THREE.Box3 | null {
    if (!this.group.visible) return null;
    out.min.copy(this.at).add(new THREE.Vector3(-0.9, 0, -0.9));
    out.max.copy(this.at).add(new THREE.Vector3(0.9, 1.2, 0.9));
    return out;
  }
}
