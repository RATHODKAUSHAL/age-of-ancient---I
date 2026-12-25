import * as THREE from 'three';

const PITCH = THREE.MathUtils.degToRad(38);
/** A narrow lens from far away gives the flat look of a classic isometric game. */
const LENS = 20;
const MIN_DISTANCE = 22;
const MAX_DISTANCE = 100;
const DIAGONAL = Math.SQRT1_2;
const EDGE_PIXELS = 6;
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

/** Fixed-angle strategy camera: it pans over the ground and zooms, but never rotates. */
export class CameraRig {
  readonly camera = new THREE.PerspectiveCamera(LENS, 1, 2, 320);
  readonly target = new THREE.Vector3();
  private distance = 56;
  private wantedDistance = 56;
  private keys = new Set<string>();
  /** Mouse position while it is over the page, for edge scrolling. */
  pointer: { x: number; y: number } | null = null;

  constructor(private mapSize: number) {}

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
    this.wantedDistance = THREE.MathUtils.clamp(
      this.wantedDistance * Math.exp(wheelDelta * 0.0012),
      MIN_DISTANCE,
      MAX_DISTANCE,
    );
  }

  get zoomed(): number {
    return this.distance;
  }

  /** Ground tiles visible from the middle to the top of the screen, roughly. */
  get reach(): number {
    return (this.distance * Math.tan(THREE.MathUtils.degToRad(LENS / 2))) / Math.sin(PITCH);
  }

  /** On-screen size of one tile. */
  pixelsPerTile(viewHeight: number): number {
    return viewHeight / (2 * this.distance * Math.tan(THREE.MathUtils.degToRad(LENS / 2)));
  }

  update(dt: number, width: number, height: number) {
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
