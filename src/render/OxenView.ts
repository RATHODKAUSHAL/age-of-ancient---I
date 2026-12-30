import * as THREE from 'three';
import type { Building, Unit } from '../sim/world';
import { type Gait, moveBeast } from './AnimalView';
import { type Beast, ox } from './beasts';
import { DISTANT, type Window } from './CameraRig';
import { join, Rig, simpler } from './creature';
import type { Ground } from './scenery';
import { tint } from './textures';

const CAPACITY = 90;
/** Where the team walks, seen from the farmer. */
const AHEAD = 1.32;
const APART = 0.3;
/** The herds of the Indus: grey-white, red, dun, dark and spotted. Colour, how much of it is white, and how dark the shoulders are. */
const COATS = ([
  ['#d6cdbf', 0, 0.5], ['#8a4f30', 0, 0.25], ['#a99f93', 0, 0.6], ['#6e3f28', 0.46, 0.1], ['#b08a62', 0, 0.35], ['#3b2f29', 0.4, 0.1], ['#cfc4b2', 0, 0.25], ['#7c5a42', 0, 0.45], ['#9a6a44', 0.52, 0.1],
] as const).map(([color, white, shoulders]) => ({ color: new THREE.Color(color), white, shoulders }));

/** Everything cattle do: they pull the plough and the traders' cart, and stand in their sheds. */
export class OxenView {
  readonly group = new THREE.Group();
  private rig: Rig;
  private beast: Beast;
  private body: THREE.InstancedMesh;
  private ploughs: THREE.InstancedMesh;
  private gaits = new Map<string, Gait & { x: number; z: number; facing: number }>();
  private matrix = new THREE.Matrix4();

  constructor(private ground: Ground) {
    this.beast = ox();
    this.rig = new Rig(this.beast.bones, CAPACITY);
    const [{ geometry, map }] = this.beast.parts;
    this.body = this.rig.part(geometry, new THREE.MeshLambertMaterial({ map, vertexColors: true }), true, simpler(ox).parts[0].geometry, 'hide');
    this.body.setColorAt(0, COATS[0].color);
    this.body.receiveShadow = true;
    // Built around the farmer's feet: handle, share, beam and yoke.
    const beam = (from: THREE.Vector3, to: THREE.Vector3, r: number, color = '#7b5532') => {
      const line = to.clone().sub(from);
      return tint(new THREE.CylinderGeometry(r, r, line.length(), 6).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), line.clone().normalize())).translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2), color);
    };
    const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    this.ploughs = new THREE.InstancedMesh(join([
      beam(v(0, 0.62, 0.3), v(0, 0.05, 0.56), 0.026), beam(v(-0.13, 0.62, 0.3), v(0.13, 0.62, 0.3), 0.02),
      beam(v(0, 0.14, 0.52), v(0, -0.06, 0.78), 0.045, '#5f4029'), beam(v(0, 0.16, 0.54), v(0, 0.84, AHEAD + 0.36), 0.026),
      beam(v(-APART - 0.16, 0.92, AHEAD + 0.36), v(APART + 0.16, 0.92, AHEAD + 0.36), 0.036, '#6b4a30'),
    ]), new THREE.MeshLambertMaterial({ vertexColors: true }), 24);
    this.ploughs.castShadow = true;
    this.ploughs.frustumCulled = false;
    this.group.add(this.body, this.ploughs);
  }

  private gait(key: string, x: number, z: number, facing: number) {
    let g = this.gaits.get(key);
    if (!g) {
      const n = [...key].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 997, 7);
      g = { x, z, facing, phase: n * 0.37, effort: 0, run: 0, graze: 0, crouch: 0, strike: 0, fallen: 0, time: n * 1.7 };
      this.gaits.set(key, g);
    }
    return g;
  }

  /** One animal. `grazes` lets it lower its head when it stands. */
  private stand(key: string, x: number, z: number, facing: number, dt: number, grazes: boolean, coat: number) {
    if (this.rig.full) return;
    const g = this.gait(key, x, z, facing);
    const moved = Math.min(0.4, Math.hypot(x - g.x, z - g.z));
    g.x = x;
    g.z = z;
    g.facing = facing;
    g.time += dt;
    g.phase += moved / this.beast.step;
    const ease = (rate: number) => 1 - Math.exp(-dt * rate);
    g.effort += ((moved > 0.0005 ? 1 : 0) - g.effort) * ease(6);
    g.graze += ((grazes && Math.sin(g.time * 0.21 + coat * 2) > 0.1 ? 0.85 : 0) - g.graze) * ease(2);
    moveBeast(this.rig.angles, this.rig.root, this.beast, g);
    const look = COATS[Math.abs(coat * 5 + 2) % COATS.length];
    this.rig.own[0] = look.white;
    this.rig.own[1] = look.shoulders;
    this.rig.own[2] = Math.abs(coat % 37);
    const row = this.rig.pose();
    this.matrix.makeRotationY(facing).setPosition(x, this.ground.footingAt(x, z), z);
    this.rig.show(this.body, row, this.matrix, look.color);
  }

  /** Where every animal stood when it was last drawn. */
  *places(): Iterable<{ x: number; z: number; effort: number }> {
    yield* this.gaits.values();
  }

  update(world: { units: Unit[]; buildings: Map<number, Building> }, people: { position(id: number): { x: number; y: number; z: number; facing: number } | undefined }, carts: { x: number; z: number; facing: number }[], dt: number, window: Window) {
    this.rig.begin(window.zoom > DISTANT);
    this.ploughs.count = 0;
    const near = (x: number, z: number) => Math.hypot(x - window.x, z - window.z) < window.r;
    const team = (key: string, x: number, z: number, facing: number, ahead: number, coat: number) => {
      for (const s of [-1, 1]) {
        this.stand(`${key}${s}`, x + Math.sin(facing) * ahead + Math.cos(facing) * s * APART, z + Math.cos(facing) * ahead - Math.sin(facing) * s * APART, facing, dt, false, coat + (s > 0 ? 1 : 0));
      }
    };
    for (const u of world.units) {
      const at = u.ploughing ? people.position(u.id) : undefined;
      if (!at || !near(at.x, at.z) || this.ploughs.count >= 24) continue;
      team(`p${u.id}`, at.x, at.z, at.facing, AHEAD, u.id);
      this.ploughs.setMatrixAt(this.ploughs.count++, this.matrix.makeRotationY(at.facing).setPosition(at.x, this.ground.heightAt(at.x, at.z) + 0.05, at.z));
    }
    carts.forEach((c, i) => near(c.x, c.z) && team(`cart${i}`, c.x, c.z, c.facing, 0.75, 1 + i));
    for (const b of world.buildings.values()) {
      if (!b.herd || b.progress < 1 || !near(b.x + 2, b.z + 2)) continue;
      for (let i = 0; i < b.herd; i++) {
        const [dx, dz, facing] = STALLS[i % STALLS.length];
        this.stand(`h${b.id}.${i}`, b.x + b.w / 2 + dx, b.z + b.d / 2 + dz, facing, dt, true, b.id + i);
      }
    }
    this.rig.end();
    this.ploughs.visible = this.ploughs.count > 0;
    this.ploughs.instanceMatrix.needsUpdate = true;
    if (this.gaits.size > 200) this.gaits.clear();
  }

  dispose() {
    this.rig.dispose();
  }
}

/** Places in a cattle shed, from its middle. */
const STALLS = [[-1.05, 0.95, 2.2], [0.35, 1.0, -0.6], [-1.15, -0.05, 1.2], [0.2, 0.05, 2.9], [1.25, 0.35, -1.9], [-0.35, 0.75, 0.3]] as const;
