import * as THREE from 'three';

const PITCH = THREE.MathUtils.degToRad(38);
/** A narrow lens from far away gives the flat look of a classic isometric game. */
const LENS = 20;
const MIN_DISTANCE = 22;
const MAX_DISTANCE = 100;
const DIAGONAL = Math.SQRT1_2;
const EDGE_PIXELS = 6;
/** How far the view of the king turns for each pixel a finger moves. */
const TOUCH_TURN = 0.006;
const PAN_KEYS: Record<string, [number, number]> = {
  KeyW: [0, -1],
  ArrowUp: [0, -1],
  KeyS: [0, 1],
  ArrowDown: [0, 1],
  KeyA: [-1, 0],
  ArrowLeft: [-1, 0],
  KeyD: [1, 0],
  ArrowRight: [1, 0],
};

/** A circle on the ground that holds everything in view. */
/** From this camera distance on, people and animals are drawn in less detail. */
export const DISTANT = 36;

export interface Window {
  /** How far away the camera is. */
  zoom: number;
  x: number;
  z: number;
  r: number;
  /** Seen from the ground: which way the camera looks, so that what is behind it need not be drawn. */
  look?: { x: number; z: number; dx: number; dz: number };
}

/** Whether somebody here stands so close to the camera that he would fill the picture. */
export const atLens = ({ look }: Window, x: number, z: number) => !!look && Math.hypot(x - look.x, z - look.z) < 1.5;
/** Whether a person or animal here is surely behind the camera, or too far to the side. */
export const behind = ({ look }: Window, x: number, z: number) => {
  if (!look) return false;
  const ahead = (x - look.x) * look.dx + (z - look.z) * look.dz;
  return ahead < -3 || ahead < 0.5 * Math.hypot(x - look.x, z - look.z) - 4;
};

/** The view from behind somebody who walks on the ground. */
interface Eye {
  yaw: number;
  /** Above 0 it looks down. */
  pitch: number;
  distance: number;
  wanted: number;
  /** How far things are drawn. */
  far: number;
  height: number;
  y: number;
  detail: number;
  /** `lift` of the rig, reached softly. */
  lift: number;
}
const EYE_LENS = 56;

/** A strategy camera that pans over the ground and zooms, but never rotates; or, with an `eye`, a view from the ground. */
export class CameraRig {
  readonly camera = new THREE.PerspectiveCamera(LENS, 1, 2, 320);
  readonly target = new THREE.Vector3();
  private distance = 56;
  private wantedDistance = 56;
  private keys = new Set<string>();
  /** Mouse position while it is over the page, for edge scrolling. */
  pointer: { x: number; y: number } | null = null;

  eye: Eye | null = null;
  /** How much higher the picture lies on the screen from the ground, as a share of its height. */
  lift = 0;
  /** How far the view is free between two points, from the first. */
  clear: ((from: THREE.Vector3, to: THREE.Vector3) => number) | null = null;
  heightAt: ((x: number, z: number) => number) | null = null;

  constructor(private mapSize: number) {}

  /** Goes down to the ground, behind somebody who looks this way. */
  descend(yaw: number, far: number, detail: number) {
    this.releaseAll();
    // On an upright phone he would fill the picture from close by.
    this.eye = { yaw, pitch: 0.2, distance: 9, wanted: this.camera.aspect < 1 ? 7.5 : 4.8, lift: 0, far, height: 1.2, y: this.heightAt?.(this.target.x, this.target.z) ?? 0, detail };
    this.lens(EYE_LENS, 0.12, 700);
  }

  ascend() {
    this.eye = null;
    this.camera.clearViewOffset();
    this.lens(LENS, 2, 320);
  }

  private lens(fov: number, near: number, far: number) {
    Object.assign(this.camera, { fov, near, far });
    this.camera.updateProjectionMatrix();
  }

  turn(yaw: number, pitch: number) {
    const { eye } = this;
    if (!eye) return;
    eye.yaw += yaw;
    eye.pitch = THREE.MathUtils.clamp(eye.pitch + pitch, -0.45, 1.15);
  }

  /** Which way is forward and which is right on the ground. */
  get ahead(): { x: number; z: number } {
    return this.eye ? { x: Math.sin(this.eye.yaw), z: Math.cos(this.eye.yaw) } : { x: DIAGONAL, z: -DIAGONAL };
  }
  get right(): { x: number; z: number } {
    return this.eye ? { x: -Math.cos(this.eye.yaw), z: Math.sin(this.eye.yaw) } : { x: DIAGONAL, z: DIAGONAL };
  }
  /** The middle of what matters in the picture. */
  get focus(): { x: number; z: number } {
    if (!this.eye) return this.target;
    const { x, z } = this.ahead;
    return { x: this.target.x + x * 13, z: this.target.z + z * 13 };
  }

  private follow(dt: number) {
    const eye = this.eye!;
    const { target, camera } = this;
    const ease = (rate: number) => 1 - Math.exp(-dt * rate);
    eye.distance += (eye.wanted - eye.distance) * ease(7);
    // The panels cover the bottom of the picture, so he is shown a little higher.
    if (!camera.view || Math.abs(this.lift - eye.lift) > 0.001) {
      eye.lift += (this.lift - eye.lift) * ease(7);
      camera.setViewOffset(camera.aspect, 1, 0, eye.lift, camera.aspect, 1);
    }
    eye.y += (this.heightAt!(target.x, target.z) - eye.y) * ease(12);
    const flat = Math.cos(eye.pitch);
    const { ahead, right } = this;
    const aside = Math.min(0.42, eye.distance * 0.1);
    const from = new THREE.Vector3(target.x, eye.y + eye.height, target.z);
    const to = new THREE.Vector3(from.x - ahead.x * flat * eye.distance + right.x * aside, from.y + Math.sin(eye.pitch) * eye.distance, from.z - ahead.z * flat * eye.distance + right.z * aside);
    const free = this.clear?.(from, to) ?? Infinity;
    const long = from.distanceTo(to);
    if (free < long) to.lerpVectors(from, to, Math.max(0.12, (free - 0.25) / long));
    to.y = Math.max(to.y, this.heightAt!(to.x, to.z) + 0.25);
    camera.position.copy(to);
    camera.lookAt(to.x + ahead.x * flat, to.y - Math.sin(eye.pitch), to.z + ahead.z * flat);
    camera.updateMatrixWorld();
  }

  static isPanKey(code: string) {
    return code in PAN_KEYS;
  }

  setKey(code: string, down: boolean) {
    if (down) this.keys.add(code);
    else this.keys.delete(code);
  }

  releaseAll() {
    this.keys.clear();
    this.pointer = null;
  }

  lookAt(x: number, z: number) {
    this.target.set(x, 0, z);
  }

  zoom(wheelDelta: number) {
    if (this.eye) {
      this.eye.wanted = THREE.MathUtils.clamp(this.eye.wanted * Math.exp(wheelDelta * 0.0012), 1.8, 12);
      return;
    }
    this.wantedDistance = THREE.MathUtils.clamp(
      this.wantedDistance * Math.exp(wheelDelta * 0.0012),
      MIN_DISTANCE,
      MAX_DISTANCE,
    );
  }

  /** A finger moves over the picture by this many pixels, and the ground goes with it. */
  drag(right: number, down: number, viewHeight: number) {
    if (this.eye) this.turn(-right * TOUCH_TURN, down * TOUCH_TURN);
    else this.shift(-right / this.pixelsPerTile(viewHeight), -down / this.pixelsPerTile(viewHeight));
  }

  /** Two fingers bring the ground nearer (below 1) or further away. What lies between them, seen from the middle of the picture, stays there. */
  pinch(factor: number, right: number, down: number, viewHeight: number) {
    if (this.eye) {
      this.eye.wanted = THREE.MathUtils.clamp(this.eye.wanted * factor, 1.8, 12);
      return;
    }
    const before = 1 / this.pixelsPerTile(viewHeight);
    this.approach(this.distance * factor);
    const change = before - 1 / this.pixelsPerTile(viewHeight);
    this.shift(right * change, down * change);
  }

  /** Goes to this distance at once. */
  approach(distance: number) {
    this.distance = this.wantedDistance = THREE.MathUtils.clamp(distance, MIN_DISTANCE, MAX_DISTANCE);
  }

  /** Moves the view over the ground, in tiles as they look on the screen. */
  private shift(right: number, down: number) {
    const deep = down / Math.sin(PITCH);
    this.target.x = THREE.MathUtils.clamp(this.target.x + (right - deep) * DIAGONAL, 0, this.mapSize);
    this.target.z = THREE.MathUtils.clamp(this.target.z + (right + deep) * DIAGONAL, 0, this.mapSize);
  }

  get zoomed(): number {
    return this.distance;
  }

  /** Ground tiles visible from the middle to the top of the screen, roughly. */
  get reach(): number {
    if (this.eye) return 14;
    return (this.distance * Math.tan(THREE.MathUtils.degToRad(LENS / 2))) / Math.sin(PITCH);
  }

  /** Half the width and half the depth of the ground in view, in tiles. */
  get view(): { across: number; up: number } {
    return { across: this.reach * Math.sin(PITCH) * this.camera.aspect, up: this.reach };
  }

  /** The ground in view, with room for tall trees and their shadows. */
  get window(): Window {
    if (this.eye) {
      const { x, z } = this.camera.position;
      return { x: this.target.x, z: this.target.z, r: this.eye.far, zoom: this.eye.detail, look: { x, z, dx: this.ahead.x, dz: this.ahead.z } };
    }
    const { across, up } = this.view;
    return { x: this.target.x, z: this.target.z, r: Math.hypot(across, up) * 1.1 + 5, zoom: this.distance };
  }

  /** On-screen size of one tile. */
  pixelsPerTile(viewHeight: number): number {
    if (this.eye) return viewHeight / (2 * 9 * Math.tan(THREE.MathUtils.degToRad(EYE_LENS / 2)));
    return viewHeight / (2 * this.distance * Math.tan(THREE.MathUtils.degToRad(LENS / 2)));
  }

  update(dt: number, width: number, height: number) {
    if (this.eye) {
      this.follow(dt);
      return;
    }
    let dx = 0;
    let dz = 0;
    for (const key of this.keys) {
      dx += PAN_KEYS[key][0];
      dz += PAN_KEYS[key][1];
    }
    if (this.pointer) {
      const { x, y } = this.pointer;
      if (x < EDGE_PIXELS) dx -= 1;
      if (x >= width - EDGE_PIXELS) dx += 1;
      if (y < EDGE_PIXELS) dz -= 1;
      if (y >= height - EDGE_PIXELS) dz += 1;
    }
    const length = Math.hypot(dx, dz);
    if (length) {
      const step = (this.distance * 0.42 * dt) / length;
      this.target.x += (dx - dz) * DIAGONAL * step;
      this.target.z += (dx + dz) * DIAGONAL * step;
    }
    this.target.x = THREE.MathUtils.clamp(this.target.x, 0, this.mapSize);
    this.target.z = THREE.MathUtils.clamp(this.target.z, 0, this.mapSize);
    this.distance += (this.wantedDistance - this.distance) * (1 - Math.exp(-dt * 12));
    this.camera.position.set(
      this.target.x - Math.cos(PITCH) * DIAGONAL * this.distance,
      Math.sin(PITCH) * this.distance,
      this.target.z + Math.cos(PITCH) * DIAGONAL * this.distance,
    );
    this.camera.lookAt(this.target);
    this.camera.updateMatrixWorld();
  }
}

/** Remembers which part of the map was drawn last, and says when to draw another. */
export class DrawnWindow {
  private at: Window = { x: 0, z: 0, r: -1, zoom: 0 };

  /** True when the view has left the part drawn last. The new part is a little larger than the view. */
  moved(w: Window): boolean {
    const { at } = this;
    // From the ground, the view may also turn away from the part drawn last.
    const turned = w.look && (!at.look || w.look.dx * at.look.dx + w.look.dz * at.look.dz < 0.94);
    if (Math.hypot(w.x - at.x, w.z - at.z) + w.r <= at.r && w.r > at.r * 0.5 && !turned && !w.look === !at.look) return false;
    this.at = { x: w.x, z: w.z, r: w.r + 8, zoom: 0, look: w.look };
    return true;
  }

  get window(): Window {
    return this.at;
  }

  holds(x: number, z: number): boolean {
    const { x: ax, z: az, r, look } = this.at;
    const away = (x - ax) ** 2 + (z - az) ** 2;
    // From the ground, only what lies ahead or close by, whose shadow may reach into the picture.
    return away < r * r && (!look || away < 256 || (x - ax) * look.dx + (z - az) * look.dz > 0.17 * Math.sqrt(away));
  }
}
