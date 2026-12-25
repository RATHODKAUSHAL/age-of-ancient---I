import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { type NodeKind, NODES } from '../sim/defs';
import type { ResourceNode } from '../sim/map';
import type { World } from '../sim/world';
import type { Ground } from './scenery';

type Shape = [THREE.BufferGeometry, string];

const box = (w: number, h: number, d: number, x: number, y: number, z: number) =>
  new THREE.BoxGeometry(w, h, d).toNonIndexed().translate(x, y, z);
/** Only big shapes get the finer mesh: there are hundreds of trees on a map. */
const blob = (r: number, x: number, y: number, z: number, squash = 1) =>
  new THREE.IcosahedronGeometry(r, r > 0.6 ? 1 : 0).scale(1, squash, 1).translate(x, y, z);

const SHAPES: Record<NodeKind, () => Shape[]> = {
  tree: () => [
    [new THREE.CylinderGeometry(0.06, 0.12, 1.1, 5, 1, true).rotateZ(0.12).translate(0, 0.5, 0), '#6b4f35'],
    [mergeGeometries([blob(0.62, 0, 1.3, 0, 0.5), blob(0.42, 0.42, 1.5, 0.15, 0.5)]), '#69763a'],
    [mergeGeometries([blob(0.42, -0.35, 1.58, -0.18, 0.5), blob(0.3, 0.1, 1.72, -0.1, 0.5)]), '#7f8a48'],
  ],
  bush: () => [
    [mergeGeometries([blob(0.36, 0, 0.26, 0, 0.8), blob(0.26, 0.24, 0.24, 0.16, 0.8)]), '#6f7f3d'],
    [mergeGeometries([[0.1, 0.5, 0.25], [-0.22, 0.42, 0.18], [-0.1, 0.55, -0.1], [0.36, 0.4, 0.22], [-0.3, 0.32, -0.05]].map(
      ([x, y, z]) => blob(0.06, x, y, z))), '#b8432f'],
  ],
  goat: () => [
    [mergeGeometries([
      box(0.24, 0.26, 0.56, 0, 0.45, 0), box(0.12, 0.26, 0.13, 0, 0.62, 0.3), box(0.14, 0.14, 0.24, 0, 0.74, 0.4),
      ...[[-0.08, 0.2], [0.08, 0.2], [-0.08, -0.2], [0.08, -0.2]].map(([x, z]) => box(0.06, 0.34, 0.06, x, 0.17, z)),
    ]), '#8a6a48'],
    [mergeGeometries([box(0.03, 0.22, 0.04, -0.05, 0.9, 0.33), box(0.03, 0.22, 0.04, 0.05, 0.9, 0.33), box(0.05, 0.05, 0.12, 0, 0.55, -0.32)]), '#3b2b20'],
  ],
  clay: () => [
    [mergeGeometries([blob(0.5, 0, 0, 0, 0.42), blob(0.3, 0.3, 0.02, 0.25, 0.5)]), '#a8694a'],
    [blob(0.24, -0.2, 0.13, -0.12, 0.5), '#c08058'],
  ],
  copper: () => [
    [mergeGeometries([blob(0.42, 0, 0.16, 0, 0.8), blob(0.26, 0.28, 0.1, 0.22, 0.9)]), '#857a6b'],
    [mergeGeometries([blob(0.17, -0.14, 0.42, 0.14, 0.7), blob(0.12, 0.3, 0.3, 0.3, 0.7), blob(0.1, 0.18, 0.42, -0.12, 0.7)]), '#4f9a86'],
  ],
};
const TOP: Record<NodeKind, number> = { tree: 1.9, bush: 0.6, goat: 0.95, clay: 0.35, copper: 0.6 };

/** Trees, bushes, animals and ore: one instanced mesh per shape. */
export class NodeView {
  readonly group = new THREE.Group();
  private meshes = new Map<NodeKind, THREE.InstancedMesh[]>();
  private slots = new Map<number, { kind: NodeKind; slot: number; node: ResourceNode }>();

  constructor(
    private world: World,
    private ground: Ground,
  ) {
    for (const kind of Object.keys(SHAPES) as NodeKind[]) {
      const nodes = world.map.nodes.filter((n) => n.kind === kind);
      this.meshes.set(kind, SHAPES[kind]().map(([geometry, color]) => {
        const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshLambertMaterial({ color, flatShading: true }), nodes.length);
        mesh.castShadow = mesh.receiveShadow = true;
        this.group.add(mesh);
        return mesh;
      }));
      nodes.forEach((node, slot) => {
        this.slots.set(node.id, { kind, slot, node });
        this.place(node.id);
      });
    }
  }

  update() {
    for (const id of this.world.changedNodes) this.place(id);
    this.world.changedNodes.clear();
  }

  private place(id: number) {
    const { kind, slot, node } = this.slots.get(id)!;
    const left = Math.max(0, node.amount) / NODES[kind].amount;
    const wild = ((id * 7919) % 97) / 97;
    // Mounds and bushes shrink as they are used; trees and animals simply disappear.
    const steady = kind === 'tree' || kind === 'goat';
    const size = left <= 0 ? 0 : (kind === 'tree' ? 0.85 + wild * 0.45 : 1) * (steady ? 1 : 0.55 + left * 0.45);
    const matrix = new THREE.Matrix4().compose(
      new THREE.Vector3(node.x + 0.5, this.ground.heightAt(node.x + 0.5, node.z + 0.5), node.z + 0.5),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), wild * Math.PI * 2),
      new THREE.Vector3().setScalar(size),
    );
    for (const mesh of this.meshes.get(kind)!) {
      mesh.setMatrixAt(slot, matrix);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  bounds(n: ResourceNode, out: THREE.Box3): THREE.Box3 {
    const y = this.ground.heightAt(n.x + 0.5, n.z + 0.5);
    out.min.set(n.x + 0.05, y, n.z + 0.05);
    out.max.set(n.x + 0.95, y + TOP[n.kind], n.z + 0.95);
    return out;
  }
}
