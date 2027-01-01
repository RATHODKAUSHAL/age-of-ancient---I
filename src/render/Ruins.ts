import * as THREE from 'three';
import type { World } from '../sim/world';
import { Builder, type Materials } from './buildingModels';
import { ruin } from './greatModels';
import type { Ground } from './scenery';

/** Old places out in the country. They are built when the king first comes near enough to see them. */
export class Ruins {
  readonly group = new THREE.Group();
  private shown = new Map<number, THREE.Group>();

  constructor(private world: World, private ground: Ground, private materials: Materials) {}

  update() {
    this.world.glory.state.ruins?.forEach((r, i) => {
      if (this.shown.has(i) || !this.world.fog.knows(r.x, r.z)) return;
      const b = new Builder();
      ruin(b, r.kind);
      const model = b.group(this.materials, 0.5, i + 1);
      model.position.set(r.x, this.ground.heightAt(r.x, r.z), r.z);
      model.rotation.y = i * 1.3;
      this.shown.set(i, model);
      this.group.add(model);
    });
  }

  dispose() {
    for (const model of this.shown.values()) model.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
  }
}
