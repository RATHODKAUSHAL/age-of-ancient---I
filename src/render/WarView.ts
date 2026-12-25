import * as THREE from 'three';
import type { Shot } from '../sim/raids';
import type { Ground } from './scenery';

const CAPACITY = 80;
const FLIGHT = 0.28;

/** Arrows and sling balls in the air. Purely for show: the simulation has already decided the hit. */
export class ShotView {
  readonly mesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.05, 0.05, 0.5),
    new THREE.MeshBasicMaterial({ color: '#3b2a1c' }),
    CAPACITY,
  );
  private flying: { from: THREE.Vector3; to: THREE.Vector3; age: number }[] = [];
  private dummy = new THREE.Object3D();
  private ahead = new THREE.Vector3();

  constructor(private ground: Ground) {
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }

  update(shots: Shot[], dt: number) {
    for (const s of shots) {
      this.flying.push({
        from: new THREE.Vector3(s.from.x, this.ground.footingAt(s.from.x, s.from.z) + (s.high ? 2.6 : 0.8), s.from.z),
        to: new THREE.Vector3(s.to.x, this.ground.footingAt(s.to.x, s.to.z) + 0.6, s.to.z),
        age: 0,
      });
    }
    shots.length = 0;
    this.flying = this.flying.filter((f) => (f.age += dt) < FLIGHT).slice(-CAPACITY);
    this.flying.forEach((f, i) => {
      this.place(f, f.age / FLIGHT, this.dummy.position);
      this.dummy.lookAt(this.place(f, f.age / FLIGHT + 0.05, this.ahead));
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    });
    this.mesh.count = this.flying.length;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  private place(f: { from: THREE.Vector3; to: THREE.Vector3 }, t: number, out: THREE.Vector3) {
    out.lerpVectors(f.from, f.to, t);
    out.y += Math.sin(Math.min(1, t) * Math.PI) * f.from.distanceTo(f.to) * 0.07;
    return out;
  }
}
