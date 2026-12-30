import * as THREE from 'three';
import type { Rig } from './creature';
import { B, HAND, SKELETON } from './people';

/** Lengths and resting directions of an arm or a leg. */
interface Limb {
  upper: number;
  lower: number;
  start: THREE.Vector3;
  long: number;
  short: number;
  /** Undo the way each half points when the body stands still. */
  restUpper: THREE.Matrix4;
  restLower: THREE.Matrix4;
  /** Elbows fold one way, knees the other. */
  fold: 1 | -1;
}

const X = new THREE.Vector3(1, 0, 0);
const at = (bone: number) => new THREE.Vector3(...SKELETON[bone].at);
/** The turn that brings a limb pointing along `line`, hinged around `hinge`, back to rest, as columns. */
function basis(out: THREE.Matrix4, line: THREE.Vector3, hinge: THREE.Vector3): THREE.Matrix4 {
  const y = scratch.y.copy(line).negate();
  const z = scratch.z.crossVectors(hinge, y).normalize();
  const x = scratch.x.crossVectors(y, z);
  return out.makeBasis(x, y, z);
}
const scratch = { x: new THREE.Vector3(), y: new THREE.Vector3(), z: new THREE.Vector3() };

function limb(upper: number, end: number, fold: 1 | -1): Limb {
  const [a, b, c] = [at(upper), at(upper + 1), at(end)];
  const [u, l] = [b.clone().sub(a), c.clone().sub(b)];
  const rest = (line: THREE.Vector3) => basis(new THREE.Matrix4(), line.clone().normalize(), X).transpose();
  return { upper, lower: upper + 1, start: a, long: u.length(), short: l.length(), restUpper: rest(u), restLower: rest(l), fold };
}
const ARMS = [limb(B.arm[0], B.hand[0], 1), limb(B.arm[1], B.hand[1], 1)];
const LEGS = [limb(B.leg[0], B.foot[0], -1), limb(B.leg[1], B.foot[1], -1)];
/** From the wrist to the middle of the fist. */
const GRIP = [0, 1].map((k) => new THREE.Vector3(...(k ? [-HAND[0], HAND[1], HAND[2]] as const : HAND)).sub(at(B.hand[k])));

/** Brings hands and feet to where they should be, and bends elbows and knees to suit. Places are in the space of the body, with the ground at 0. */
export class Reach {
  private start = new THREE.Vector3();
  private line = new THREE.Vector3();
  private side = new THREE.Vector3();
  private joint = new THREE.Vector3();
  private u = new THREE.Vector3();
  private l = new THREE.Vector3();
  private hinge = new THREE.Vector3();
  private wrist = new THREE.Vector3();
  private down = new THREE.Vector3();
  private turnUpper = new THREE.Matrix4();
  private turnLower = new THREE.Matrix4();
  private turnHand = new THREE.Matrix4();
  private parent = new THREE.Matrix4();
  private spare = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private was = new THREE.Quaternion();
  private euler = new THREE.Euler();

  constructor(private rig: Rig) {}

  /** Mixes a turn into the angles of a bone. */
  private give(bone: number, m: THREE.Matrix4, weight: number) {
    const { angles: a } = this.rig;
    this.q.setFromRotationMatrix(m);
    if (weight < 1) {
      this.was.setFromEuler(this.euler.set(a[bone * 3], a[bone * 3 + 1], a[bone * 3 + 2]));
      this.q.copy(this.was.slerp(this.q, weight));
    }
    this.euler.setFromQuaternion(this.q);
    a[bone * 3] = this.euler.x;
    a[bone * 3 + 1] = this.euler.y;
    a[bone * 3 + 2] = this.euler.z;
  }

  /** Works out both halves of a limb. Afterwards `l` is the direction of the lower half. */
  private solve({ start, long, short, fold, restUpper, restLower }: Limb, target: THREE.Vector3, bow: THREE.Vector3) {
    this.start.copy(start).applyMatrix4(this.parent);
    this.line.subVectors(target, this.start);
    const far = THREE.MathUtils.clamp(this.line.length(), Math.abs(long - short) + 0.02, (long + short) * 0.998);
    this.line.normalize();
    this.side.copy(bow).addScaledVector(this.line, -bow.dot(this.line));
    if (this.side.lengthSq() < 1e-4) this.side.set(0, 0, -fold).addScaledVector(this.line, fold * this.line.z);
    this.side.normalize();
    const along = (long * long - short * short + far * far) / (2 * far);
    const out = Math.sqrt(Math.max(0, long * long - along * along));
    this.joint.copy(this.start).addScaledVector(this.line, along).addScaledVector(this.side, out);
    this.u.subVectors(this.joint, this.start).normalize();
    this.l.copy(this.start).addScaledVector(this.line, far).sub(this.joint).normalize();
    this.hinge.crossVectors(this.u, this.side).multiplyScalar(fold).normalize();
    basis(this.turnUpper, this.u, this.hinge).multiply(restUpper);
    basis(this.turnLower, this.l, this.hinge).multiply(restLower);
  }

  private apply(limb: Limb, weight: number) {
    this.give(limb.upper, this.spare.extractRotation(this.parent).transpose().multiply(this.turnUpper), weight);
    this.give(limb.lower, this.spare.copy(this.turnUpper).transpose().multiply(this.turnLower), weight);
  }

  /** The way a fist sits around a handle that points along `along`, on an arm that points along `line`. */
  private fist(along: THREE.Vector3, line: THREE.Vector3): THREE.Matrix4 {
    this.down.copy(line).addScaledVector(along, -line.dot(along));
    // Hardly any wrist can hold a stick in line with the arm: then the hand stays upright.
    if (this.down.lengthSq() < 0.03) this.down.set(0, -1, 0.3).addScaledVector(along, along.y - 0.3 * along.z);
    this.down.normalize();
    return basis(this.turnHand, this.down, scratch.x.crossVectors(along, this.down));
  }

  /** Puts a hand (0 right, 1 left) around a handle at `target`. `bow` is where the elbow goes. The chest must have its angles already. */
  hand(k: number, target: THREE.Vector3, along: THREE.Vector3, bow: THREE.Vector3, weight: number) {
    if (weight < 0.005) return;
    const arm = ARMS[k];
    this.parent.copy(this.rig.frame(B.chest));
    this.l.copy(arm.start).applyMatrix4(this.parent);
    this.l.subVectors(target, this.l).normalize();
    for (let i = 0; i < 2; i++) {
      this.fist(along, this.l);
      this.wrist.copy(GRIP[k]).applyMatrix4(this.turnHand);
      this.wrist.subVectors(target, this.wrist);
      this.solve(arm, this.wrist, bow);
    }
    this.fist(along, this.l);
    this.apply(arm, weight);
    this.give(B.hand[k], this.spare.copy(this.turnLower).transpose().multiply(this.turnHand), weight);
  }

  /** Turns only the hand, so that what it holds points along `along`. */
  aim(k: number, along: THREE.Vector3, weight: number) {
    if (weight < 0.005) return;
    const lower = this.spare.extractRotation(this.rig.frame(ARMS[k].lower));
    this.l.set(0, -1, 0).applyMatrix4(lower);
    this.fist(along, this.l);
    this.give(B.hand[k], lower.transpose().multiply(this.turnHand), weight);
  }

  /** Sets a foot (0 right, 1 left) down flat, or tilted by `tilt`. `knee` is where the knee goes. */
  foot(k: number, target: THREE.Vector3, knee: THREE.Vector3, tilt: number, turn: number, weight: number) {
    if (weight < 0.005) return;
    this.parent.copy(this.rig.frame(B.hips));
    this.solve(LEGS[k], target, knee);
    this.apply(LEGS[k], weight);
    this.turnHand.makeRotationFromEuler(this.euler.set(tilt, turn, 0));
    this.give(B.foot[k], this.spare.copy(this.turnLower).transpose().multiply(this.turnHand), weight);
  }

  /** 0 is an open hand, 1 a fist. */
  curl(k: number, amount: number) {
    const { angles: a } = this.rig;
    const s = k ? -1 : 1;
    a[B.fingers[k] * 3 + 2] = s * amount * 1.45;
    a[B.tips[k] * 3 + 2] = s * amount * 1.75;
    a[B.thumb[k] * 3 + 2] = s * amount * 0.55;
    a[B.thumb[k] * 3 + 1] = s * amount * 0.5;
  }
}
