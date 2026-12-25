import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FIGHTERS, type FighterKind, type Resource } from '../sim/defs';
import type { Unit, Walker } from '../sim/world';
import type { Ground } from './scenery';

export const RESOURCE_COLORS: Record<Resource, string> = {
  food: '#d9a441',
  wood: '#8a5a33',
  clay: '#a8694a',
  bricks: '#c0573a',
  pottery: '#e08a5b',
  copper: '#4f9a86',
};
const BUNDLE = Object.fromEntries(
  Object.entries(RESOURCE_COLORS).map(([k, v]) => [k, new THREE.Color(v)]),
) as Record<Resource, THREE.Color>;

/** What the view needs to know about a person: villagers, guards and raiders alike. */
type Figure = Walker & Pick<Unit, 'id' | 'hp' | 'working' | 'focus' | 'carry'> & { kind: FighterKind };

const CLOTHES: Record<FighterKind, string> = {
  villager: '#efe6d2',
  spearman: '#3f7f93',
  archer: '#5d8a4a',
  slinger: '#c79a3a',
  bandit: '#4b3b45',
  bowman: '#6d3f3a',
  brute: '#2f2a2a',
};
const TUNIC = Object.fromEntries(Object.entries(CLOTHES).map(([k, v]) => [k, new THREE.Color(v)])) as Record<FighterKind, THREE.Color>;
const SIZE: Partial<Record<FighterKind, number>> = { brute: 1.28, spearman: 1.05 };

const stick = (w: number, h: number, d: number, x: number, y: number, z: number) =>
  new THREE.BoxGeometry(w, h, d).translate(x, y, z);
/** Held in the right hand, which hangs 0.34 below the shoulder. */
const WEAPONS: Partial<Record<FighterKind, () => THREE.BufferGeometry>> = {
  spearman: () => mergeGeometries([stick(0.04, 0.04, 1.5, 0, -0.32, 0.25), stick(0.08, 0.05, 0.2, 0, -0.32, 1.05)]),
  archer: () => new THREE.TorusGeometry(0.34, 0.022, 4, 10, Math.PI).rotateY(Math.PI / 2).rotateX(Math.PI / 2).translate(0, -0.32, 0),
  slinger: () => mergeGeometries([stick(0.025, 0.4, 0.025, 0, -0.5, 0.05), stick(0.11, 0.11, 0.11, 0, -0.72, 0.05)]),
  bandit: () => stick(0.05, 0.05, 0.4, 0, -0.34, 0.2),
  bowman: () => new THREE.TorusGeometry(0.34, 0.022, 4, 10, Math.PI).rotateY(Math.PI / 2).rotateX(Math.PI / 2).translate(0, -0.32, 0),
  brute: () => mergeGeometries([stick(0.07, 0.07, 0.6, 0, -0.34, 0.25), stick(0.17, 0.17, 0.32, 0, -0.34, 0.6)]),
};
const HEALTHY = new THREE.Color('#8fcf5a');
const HURT = new THREE.Color('#e8542f');

interface Part {
  mesh: THREE.InstancedMesh;
  /** Joint the part swings from, and how far it swings when walking. */
  pivot: THREE.Vector3;
  swing: number;
  arm: boolean;
}

interface Pose {
  x: number;
  y: number;
  z: number;
  facing: number;
  stride: number;
  /** 0 standing, 1 walking. */
  effort: number;
  /** 0 resting, 1 working. */
  labour: number;
}

/** Draws every unit with one instanced mesh per body part, so large crowds stay cheap. */
export class UnitView {
  readonly group = new THREE.Group();
  private parts: Part[] = [];
  private rings: THREE.InstancedMesh;
  private bundles: THREE.InstancedMesh;
  private bars: THREE.InstancedMesh;
  private weapons = new Map<FighterKind, THREE.InstancedMesh>();
  private scale = new THREE.Vector3();
  private barColor = new THREE.Color();
  private poses = new Map<number, Pose>();
  private matrix = new THREE.Matrix4();
  private local = new THREE.Matrix4();

  constructor(
    private capacity: number,
    private ground: Ground,
  ) {
    const skin = '#8a5a3c';
    const origin = new THREE.Vector3();
    this.addPart(new THREE.CylinderGeometry(0.12, 0.2, 0.46, 8).translate(0, 0.56, 0), '#ffffff', origin, 0);
    this.addPart(new THREE.CylinderGeometry(0.185, 0.185, 0.07, 8).translate(0, 0.5, 0), '#b4472f', origin, 0);
    this.addPart(new THREE.SphereGeometry(0.125, 10, 8).translate(0, 0.92, 0), skin, origin, 0);
    this.addPart(new THREE.SphereGeometry(0.13, 10, 8).scale(1, 0.8, 1).translate(0, 0.97, -0.03), '#241a16', origin, 0);
    for (const s of [-1, 1]) {
      this.addPart(new THREE.BoxGeometry(0.09, 0.36, 0.1).translate(0, -0.18, 0), skin, new THREE.Vector3(s * 0.08, 0.36, 0), s * 0.7);
      this.addPart(new THREE.BoxGeometry(0.065, 0.36, 0.07).translate(0, -0.17, 0), skin, new THREE.Vector3(s * 0.18, 0.76, 0), -s * 0.6, true);
    }
    this.rings = new THREE.InstancedMesh(
      new THREE.RingGeometry(0.34, 0.42, 28).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#fff3b0', transparent: true, opacity: 0.95, depthWrite: false }),
      capacity,
    );
    this.rings.frustumCulled = false;
    this.bundles = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(0.2, 1).scale(1.15, 0.75, 1),
      new THREE.MeshLambertMaterial({ flatShading: true }),
      capacity,
    );
    this.bundles.frustumCulled = false;
    this.bundles.castShadow = true;
    this.bundles.setColorAt(0, BUNDLE.food);
    this.bars = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(0.7, 0.08),
      new THREE.MeshBasicMaterial({ depthTest: false, transparent: true }),
      capacity,
    );
    this.bars.frustumCulled = false;
    this.bars.renderOrder = 4;
    this.bars.setColorAt(0, HEALTHY);
    for (const [kind, shape] of Object.entries(WEAPONS)) {
      const mesh = new THREE.InstancedMesh(shape(), new THREE.MeshLambertMaterial({ color: '#4d3a28' }), capacity);
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      this.weapons.set(kind as FighterKind, mesh);
      this.group.add(mesh);
    }
    this.group.add(this.rings, this.bundles, this.bars);
  }

  private addPart(geometry: THREE.BufferGeometry, color: string, pivot: THREE.Vector3, swing: number, arm = false) {
    const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshLambertMaterial({ color }), this.capacity);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    this.group.add(mesh);
    this.parts.push({ mesh, pivot, swing, arm });
  }

  position(id: number): Pose | undefined {
    return this.poses.get(id);
  }

  /** `alpha` is how far we are between the previous tick and the current one. */
  update(units: readonly Figure[], selected: Set<number>, alpha: number, dt: number, camera: THREE.Camera) {
    let ring = 0;
    let bundle = 0;
    let bar = 0;
    for (const mesh of this.weapons.values()) mesh.count = 0;
    if (this.poses.size > units.length + 40) {
      const alive = new Set(units.map((u) => u.id));
      for (const id of this.poses.keys()) if (!alive.has(id)) this.poses.delete(id);
    }
    units.forEach((u, i) => {
      let pose = this.poses.get(u.id);
      if (!pose) {
        pose = { x: u.x, y: 0, z: u.z, facing: 0, stride: u.id * 1.7, effort: 0, labour: 0 };
        this.poses.set(u.id, pose);
      }
      pose.x = u.prevX + (u.x - u.prevX) * alpha;
      pose.z = u.prevZ + (u.z - u.prevZ) * alpha;
      pose.y = this.ground.heightAt(pose.x, pose.z);

      const walking = u.path.length > 0;
      const ahead = walking ? u.path[0] : u.working ? u.focus : null;
      if (ahead) {
        const wanted = Math.atan2(ahead.x - u.x, ahead.z - u.z);
        const turn = Math.atan2(Math.sin(wanted - pose.facing), Math.cos(wanted - pose.facing));
        pose.facing += turn * (1 - Math.exp(-dt * 12));
        pose.stride += dt * (walking ? 10 : 7);
      }
      pose.effort += ((walking ? 1 : 0) - pose.effort) * (1 - Math.exp(-dt * 10));

      pose.labour += ((u.working && !walking ? 1 : 0) - pose.labour) * (1 - Math.exp(-dt * 8));
      const chop = (-1.1 + Math.sin(pose.stride) * 0.7) * pose.labour;
      const swing = Math.sin(pose.stride) * pose.effort;
      const bob = Math.abs(Math.cos(pose.stride)) * 0.035 * pose.effort;
      const size = SIZE[u.kind] ?? 1;
      this.scale.setScalar(size);
      this.parts[0].mesh.setColorAt(i, TUNIC[u.kind]);
      const weapon = this.weapons.get(u.kind);
      for (const { mesh, pivot, swing: amount, arm } of this.parts) {
        this.matrix.makeRotationY(pose.facing).scale(this.scale).setPosition(pose.x, pose.y + bob, pose.z);
        if (amount) {
          this.local.makeRotationX(swing * amount + (arm ? chop : 0)).setPosition(pivot);
          this.matrix.multiply(this.local);
        }
        mesh.setMatrixAt(i, this.matrix);
        if (weapon && arm && pivot.x < 0) weapon.setMatrixAt(weapon.count++, this.matrix);
      }
      const full = FIGHTERS[u.kind].hp;
      if (u.hp < full) {
        const left = Math.max(0.05, u.hp / full);
        this.matrix.compose(this.scale.set(pose.x, pose.y + 1.35 * size, pose.z), camera.quaternion, new THREE.Vector3(left, 1, 1));
        this.bars.setMatrixAt(bar, this.matrix);
        this.bars.setColorAt(bar++, this.barColor.lerpColors(HURT, HEALTHY, left));
      }
      if (u.carry) {
        this.matrix.makeRotationY(pose.facing).setPosition(pose.x, pose.y + bob + 1.13, pose.z);
        this.bundles.setMatrixAt(bundle, this.matrix);
        this.bundles.setColorAt(bundle++, BUNDLE[u.carry.resource]);
      }
      if (selected.has(u.id)) {
        this.matrix.makeTranslation(pose.x, Math.max(pose.y, this.ground.waterLevel) + 0.04, pose.z);
        this.rings.setMatrixAt(ring++, this.matrix);
      }
    });
    this.bars.count = bar;
    this.bars.instanceMatrix.needsUpdate = true;
    this.bars.instanceColor!.needsUpdate = true;
    for (const mesh of this.weapons.values()) mesh.instanceMatrix.needsUpdate = true;
    const tunics = this.parts[0].mesh.instanceColor;
    if (tunics) tunics.needsUpdate = true;
    for (const { mesh } of this.parts) {
      mesh.count = units.length;
      mesh.instanceMatrix.needsUpdate = true;
    }
    this.bundles.count = bundle;
    this.bundles.instanceMatrix.needsUpdate = true;
    this.bundles.instanceColor!.needsUpdate = true;
    this.rings.count = ring;
    this.rings.instanceMatrix.needsUpdate = true;
  }
}
