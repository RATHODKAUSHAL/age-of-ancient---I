import * as THREE from 'three';
import { ANIMALS, type AnimalKind } from '../sim/defs';
import type { Animal } from '../sim/wildlife';
import { type Beast, BEASTS, LEG } from './beasts';
import { behind, DISTANT, type Window } from './CameraRig';
import { join, onBone, type Pose, Rig, sculpt, simpler, turnTo } from './creature';
import type { Ground } from './scenery';
import { scales } from './textures';

const CAPACITY = 48;
const CYCLE = Math.PI * 2;
/** Tiles per second above which an animal runs instead of walking. */
const RUN = 2.6;
const LAND = Object.keys(BEASTS) as (keyof typeof BEASTS)[];
const isFish = (kind: AnimalKind): kind is 'fish' | 'bigFish' => kind === 'fish' || kind === 'bigFish';
const FISH_SIZE = { fish: 1.15, bigFish: 2 };

/** How one body moves. Shared by wild animals and the horses of the army. */
export interface Gait {
  /** Where in the cycle of steps it is, in full cycles. */
  phase: number;
  /** 0 standing, 1 walking or running. */
  effort: number;
  /** 0 walking, 1 galloping. */
  run: number;
  /** 0 head up, 1 head down to the ground. */
  graze: number;
  /** 0 upright, 1 creeping low. */
  crouch: number;
  /** 0 calm, 1 striking with head and paws. */
  strike: number;
  /** 0 alive, 1 lying on its side. */
  fallen: number;
  time: number;
}

/** Real animals walk with one foot at a time: hind right, front right, hind left, front left. At a gallop the pairs work together. */
const WALK = [0.25, 0.75, 0, 0.5];
const GALLOP = [0.5, 0.62, 0, 0.12];

export function moveBeast(a: Pose, root: THREE.Vector3, beast: Beast, g: Gait) {
  a.fill(0);
  const live = 1 - g.fallen;
  const e = g.effort * live;
  const turn = (bone: number, x: number, y = 0, z = 0) => {
    a[bone * 3] += x;
    a[bone * 3 + 1] += y;
    a[bone * 3 + 2] += z;
  };
  const swing = beast.reach * (1 + g.run * 0.45);
  for (let leg = 0; leg < 4; leg++) {
    const start = WALK[leg] + (GALLOP[leg] - WALK[leg]) * g.run;
    const t = (g.phase + start) * CYCLE;
    const s = Math.sin(t) * e;
    // While the leg comes forward it folds; on the ground it is straight.
    const lift = Math.max(0, Math.cos(t)) ** 1.5 * e * (1 + g.run * 0.5);
    const b = LEG(leg);
    const low = g.crouch * live;
    if (leg < 2) {
      turn(b, -swing * s + low * 0.55 - g.strike * (leg ? 0.2 : 1.1) * live, 0, 0);
      turn(b + 1, -lift * 0.75 - low * 1.0 - g.strike * 0.4 * live);
      turn(b + 2, lift * 1.25 + low * 0.45);
    } else {
      turn(b, -swing * s - lift * 0.25 - low * 0.5);
      turn(b + 1, lift * 0.85 + low * 0.95);
      turn(b + 2, -lift * 0.6 - low * 0.45);
    }
    // A dead animal's legs go loose.
    turn(b, g.fallen * (leg < 2 ? -0.35 : 0.3) * (leg % 2 ? 1 : 0.6));
  }
  const beat = Math.sin(g.phase * CYCLE);
  const bound = Math.sin(g.phase * CYCLE + 0.8) * g.run * e;
  root.set(0, -g.crouch * live * beast.height * 0.1 + Math.abs(bound) * beast.height * 0.09 + Math.sin(g.phase * CYCLE * 2) * 0.012 * e * beast.height, 0);
  // Hips and shoulders roll against each other, and at a gallop the back bends.
  turn(0, bound * 0.13, beat * 0.05 * e, beat * 0.045 * e);
  turn(1, -bound * 0.26, -beat * 0.09 * e, -beat * 0.07 * e);
  const breath = Math.sin(g.time * 1.7) * 0.015 * live;
  const look = Math.sin(g.time * 0.31) * Math.sin(g.time * 0.83) * 0.55 * (1 - e) * (1 - g.graze) * live;
  const chew = g.graze > 0.8 ? Math.sin(g.time * 7) * 0.05 : 0;
  turn(2, g.graze * beast.graze + breath + bound * 0.2 + g.crouch * 0.25 * live + g.strike * 0.25 + Math.sin(g.phase * CYCLE * 2) * 0.05 * e, look * 0.5 + beat * 0.05 * e);
  turn(3, -g.graze * beast.graze * 0.35 + chew - bound * 0.12 - g.crouch * 0.2 * live - g.strike * 0.35, look * 0.6, look * 0.12);
  const flick = Math.sin(g.time * 1.3) * 0.3 + Math.sin(g.time * 0.47) * 0.25;
  turn(4, -g.run * e * 0.75, flick * live + beat * 0.12 * e);
  turn(5, -g.run * e * 0.35 - 0.35 * live, flick * 0.9 * live);
  if (beast.ears) {
    // Flies: an ear flicks, and now and then the tail lashes from side to side.
    for (const s of [0, 1]) {
      const itch = Math.max(0, Math.sin(g.time * (0.83 + s * 0.31) + s * 2)) ** 14;
      turn(18 + s, Math.sin(g.time * 0.6 + s) * 0.12, itch * Math.sin(g.time * 27) * 0.35 * live, (s ? 1 : -1) * (0.1 + g.graze * 0.12) + itch * Math.sin(g.time * 31) * 0.45 * live);
    }
    const lash = Math.max(0, Math.sin(g.time * 0.57)) ** 5 * live;
    const swing = Math.sin(g.time * 5.2);
    turn(4, -lash * 0.25, 0, Math.sin(g.time * 1.1) * 0.1 * live + swing * lash * 0.75);
    turn(5, 0, 0, Math.sin(g.time * 1.1 - 0.7) * 0.14 * live + Math.sin(g.time * 5.2 - 0.9) * lash * 0.95);
  } else if (a.length > 18 * 3) {
    // The trunk hangs, sways, and now and then curls up to the mouth.
    const curl = Math.max(0, Math.sin(g.time * 0.4)) ** 4 * (1 - e) * live;
    turn(18, 0.1 - curl * 0.25 + Math.sin(g.time * 0.9) * 0.08, Math.sin(g.time * 0.7) * 0.12);
    turn(19, -curl * 1.5 + Math.sin(g.time * 0.9 + 1) * 0.14, Math.sin(g.time * 0.7 + 0.6) * 0.2);
  }
}

interface Look extends Gait {
  x: number;
  z: number;
  y: number;
  facing: number;
}

export class AnimalView {
  readonly group = new THREE.Group();
  private herds = new Map<AnimalKind, { rig: Rig; beast: Beast; parts: { mesh: THREE.InstancedMesh; who?: (id: number) => boolean }[] }>();
  private shoal: { rig: Rig; mesh: THREE.InstancedMesh };
  private rings: THREE.InstancedMesh;
  private looks = new Map<number, Look>();
  private matrix = new THREE.Matrix4();
  private local = new THREE.Matrix4();
  private scale = new THREE.Vector3();
  private color = new THREE.Color();

  constructor(private ground: Ground) {
    for (const kind of LAND) {
      const beast = BEASTS[kind]();
      const plain = simpler(BEASTS[kind]);
      const rig = new Rig(beast.bones, CAPACITY);
      const parts = beast.parts.map(({ geometry, map, who }, i) => {
        const mesh = rig.part(geometry, new THREE.MeshLambertMaterial({ map, vertexColors: true }), true, plain.parts[i].geometry);
        this.group.add(mesh);
        return { mesh, who };
      });
      this.herds.set(kind, { rig, beast, parts });
    }
    this.shoal = this.makeShoal();
    this.rings = new THREE.InstancedMesh(
      new THREE.RingGeometry(0.86, 1, 24).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#e8fbff', transparent: true, opacity: 0.55, depthWrite: false }), 60,
    );
    this.rings.frustumCulled = false;
    this.group.add(this.rings);
  }

  /** River carp: three bones, for the body, the tail and the tail fin. */
  private makeShoal() {
    const rig = new Rig([{ parent: -1, at: [0, 0, 0] }, { parent: 0, at: [0, 0, -0.04] }, { parent: 1, at: [0, 0, -0.17] }], CAPACITY);
    const geometry = join([
      sculpt([
        { bone: 0, a: [0, 0, 0.13], b: [0, 0, -0.02], ra: 0.045, rb: 0.062, size: [0.7, 1.15, 1], color: '#d9c9a0' },
        { bone: 0, a: [0, 0.035, 0.1], b: [0, 0.045, -0.03], ra: 0.035, size: [0.7, 1, 1], color: '#7d6a3e' },
        { bone: 1, a: [0, 0, -0.03], b: [0, 0, -0.18], ra: 0.056, rb: 0.018, size: [0.65, 1.1, 1], color: '#c8ad72' },
        { bone: 0, a: [0, 0.085, 0.0], b: [0, 0.06, -0.08], ra: 0.03, rb: 0.012, size: [0.35, 1, 1], color: '#b5562f' },
      ], { cell: 0.016, soft: 0.02, uv: (p) => [p.z * 5, p.y * 5] }),
      ...[-1, 1].map((s) => onBone(new THREE.CircleGeometry(0.07, 5, 0, 2.2).rotateZ(s > 0 ? 0.35 : -2.55).rotateY(Math.PI / 2).translate(0, 0, -0.17), 2, '#b5562f')),
      ...[-1, 1].map((s) => onBone(new THREE.SphereGeometry(0.009, 6, 5).translate(s * 0.03, 0.014, 0.135), 0, '#0c0806')),
    ]);
    const mesh = rig.part(geometry, new THREE.MeshPhongMaterial({ map: scales(), vertexColors: true, shininess: 70, side: THREE.DoubleSide }));
    this.group.add(mesh);
    return { rig, mesh };
  }

  update(animals: Map<number, Animal>, alpha: number, dt: number, window: Window, seen: (x: number, z: number) => boolean) {
    for (const { rig } of this.herds.values()) rig.begin(window.zoom > DISTANT);
    this.shoal.rig.begin();
    this.rings.count = 0;
    for (const id of this.looks.keys()) if (!animals.has(id)) this.looks.delete(id);
    for (const a of animals.values()) {
      let look = this.looks.get(a.id);
      const x = a.prevX + (a.x - a.prevX) * alpha;
      const z = a.prevZ + (a.z - a.prevZ) * alpha;
      if (!look) {
        look = { x, z, y: 0, facing: a.id * 2.4, phase: a.id * 0.37, effort: 0, run: 0, graze: 0, crouch: 0, strike: 0, fallen: a.dead ? 1 : 0, time: a.id * 5.3 };
        this.looks.set(a.id, look);
      }
      const far = Math.hypot(x - window.x, z - window.z) > window.r || behind(window, x, z) || !seen(x, z);
      if (far) {
        look.x = x;
        look.z = z;
        if (a.dead) look.fallen = 1;
        continue;
      }
      this.live(a, look, x, z, dt, animals);
      if (isFish(a.kind)) this.drawFish(a, look, a.kind);
      else this.drawBeast(a, look);
    }
    for (const { rig } of this.herds.values()) rig.end();
    this.shoal.rig.end();
    this.rings.visible = this.rings.count > 0;
    this.rings.instanceMatrix.needsUpdate = true;
  }

  /** Works out what the animal is doing from what the simulation says about it. */
  private live(a: Animal, look: Look, x: number, z: number, dt: number, animals: Map<number, Animal>) {
    const moved = Math.min(0.5, Math.hypot(x - look.x, z - look.z));
    look.x = x;
    look.z = z;
    look.time += dt;
    if (!dt) return;
    const ease = (rate: number) => 1 - Math.exp(-dt * rate);
    const walking = !a.dead && a.path.length > 0;
    const speed = walking ? 2.6 * (a.pace ?? 1) : 0;
    const prey = a.prey != null ? animals.get(a.prey) : undefined;
    const eating = !!prey?.dead && !walking;
    const foe = prey ?? null;
    if (walking) look.facing = turnTo(look.facing, Math.atan2(a.path[0].x - a.x, a.path[0].z - a.z), ease(speed > RUN ? 9 : 4.5));
    else if (foe) look.facing = turnTo(look.facing, Math.atan2(foe.x - a.x, foe.z - a.z), ease(6));
    const step = isFish(a.kind) ? 0.5 : this.herds.get(a.kind)!.beast.step;
    look.phase += moved / (step * (speed > RUN ? 1.5 : 1));
    look.effort += ((walking ? 1 : 0) - look.effort) * ease(6);
    look.run += ((speed > RUN ? 1 : 0) - look.run) * ease(5);
    // Between walks, plant eaters graze and hunters look around.
    const peaceful = !walking && !a.dead && a.angry === null && !ANIMALS[a.kind].hunts;
    const down = eating || (peaceful && Math.sin(look.time * 0.22 + a.id) > -0.45);
    look.graze += ((down ? 1 : 0) - look.graze) * ease(2.5);
    look.crouch += ((foe && !foe.dead && speed <= RUN ? 1 : 0) - look.crouch) * ease(4);
    const bite = a.angry !== null && !walking ? Math.max(0, Math.sin(look.time * 5)) : 0;
    look.strike += (bite - look.strike) * ease(14);
    if (a.dead) look.fallen = Math.min(1, look.fallen + dt * 2.2);
  }

  private drawBeast(a: Animal, look: Look) {
    const { rig, beast, parts } = this.herds.get(a.kind)!;
    if (rig.full) return;
    const swims = a.kind === 'crocodile' && !a.dead;
    moveBeast(rig.angles, rig.root, beast, look);
    if (a.kind === 'crocodile') {
      // It swims with its tail, legs trailing.
      const wave = look.time * (1.5 + look.effort * 5);
      rig.angles[4 * 3 + 1] = Math.sin(wave) * (0.12 + look.effort * 0.35);
      rig.angles[5 * 3 + 1] = Math.sin(wave - 0.9) * (0.2 + look.effort * 0.5);
      rig.angles[5 * 3] = rig.angles[4 * 3] = 0;
      rig.angles[2 * 3 + 1] = -Math.sin(wave) * 0.1 * look.effort;
    }
    const row = rig.pose();
    const left = a.dead ? 0.65 + 0.35 * (a.amount / ANIMALS[a.kind].food) : 1;
    look.y = swims ? this.ground.waterLevel - 0.17 : this.ground.footingAt(look.x, look.z);
    const thick = a.kind === 'elephant' ? 0.36 : a.kind === 'crocodile' ? 0.05 : 0.12;
    const fall = a.kind === 'crocodile' ? look.fallen * 2.6 : (look.fallen * Math.PI) / 2;
    this.matrix.makeRotationY(look.facing).setPosition(look.x, look.y + look.fallen * thick, look.z);
    this.matrix.multiply(this.local.makeRotationZ(fall)).scale(this.scale.setScalar(left));
    for (const { mesh, who } of parts) if (!who || who(a.id)) rig.show(mesh, row, this.matrix);
  }

  private drawFish(a: Animal, look: Look, kind: 'fish' | 'bigFish') {
    const { rig, mesh } = this.shoal;
    if (rig.full) return;
    const size = FISH_SIZE[kind];
    // Every few seconds a fish leaps out of the water.
    const clock = (look.time * 0.13 + a.id * 0.618) % 1;
    const leap = a.dead ? 0 : clock < 0.1 ? Math.sin((clock / 0.1) * Math.PI) : 0;
    const flap = Math.sin(look.time * (4 + look.effort * 7 + leap * 10));
    rig.angles.fill(0);
    rig.angles[1] = -flap * 0.1;
    rig.angles[4] = flap * 0.35 * (a.dead ? 0.1 : 1);
    rig.angles[7] = Math.sin(look.time * (4 + look.effort * 7) - 0.9) * 0.55 * (a.dead ? 0.1 : 1);
    rig.root.set(0, 0, 0);
    const row = rig.pose();
    look.y = a.dead ? this.ground.heightAt(look.x, look.z) + 0.05 : this.ground.waterLevel + 0.005 + leap * 0.42 * Math.sqrt(size);
    this.matrix.makeRotationY(look.facing).setPosition(look.x, look.y, look.z);
    if (leap) this.matrix.multiply(this.local.makeRotationX(((clock / 0.1) * 2 - 1) * 0.9));
    if (a.dead) this.matrix.multiply(this.local.makeRotationZ(Math.PI / 2));
    this.matrix.scale(this.scale.setScalar(size * (a.dead ? 0.7 + 0.3 * (a.amount / ANIMALS[kind].food) : 1)));
    rig.show(mesh, row, this.matrix, this.color.set(kind === 'fish' ? '#ffffff' : '#ffd9b0'));
    // Rings on the water, where it moves and where it falls back in.
    const age = clock < 0.1 ? 0 : clock < 0.22 ? (clock - 0.1) / 0.12 : ((look.time * 0.6 + a.id) % 1);
    if (!a.dead && this.rings.count < 60) {
      const r = (0.12 + age * (clock > 0.1 && clock < 0.22 ? 0.75 : 0.28)) * Math.sqrt(size);
      this.matrix.makeScale(r, 1, r).setPosition(look.x, this.ground.waterLevel + 0.015, look.z);
      this.rings.setMatrixAt(this.rings.count++, this.matrix);
    }
  }

  dispose() {
    for (const { rig } of this.herds.values()) rig.dispose();
    this.shoal.rig.dispose();
  }

  bounds(a: Animal, out: THREE.Box3): THREE.Box3 {
    const look = this.looks.get(a.id);
    const x = look?.x ?? a.x;
    const z = look?.z ?? a.z;
    const { height, length } = isFish(a.kind) ? { height: 0.3, length: FISH_SIZE[a.kind] * 0.4 } : this.herds.get(a.kind)!.beast;
    const swims = ANIMALS[a.kind].swims && !a.dead;
    const y = swims ? this.ground.waterLevel - 0.1 : this.ground.heightAt(x, z);
    const r = length * 0.7;
    out.min.set(x - r, y, z - r);
    out.max.set(x + r, y + (a.dead ? Math.max(0.25, height * 0.5) : height), z + r);
    return out;
  }
}
