import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { type NodeKind, NODES } from '../sim/defs';
import type { ResourceNode } from '../sim/map';
import type { World } from '../sim/world';
import { DrawnWindow, type Window } from './CameraRig';
import type { Ground } from './scenery';
import { photo } from './photoTextures';
import { bark, leaves, rock, tint } from './textures';

/** Only big shapes get the finer mesh: there are hundreds of trees on a map. */
const blob = (r: number, x: number, y: number, z: number, squash = 1) =>
  new THREE.IcosahedronGeometry(r, r > 0.6 ? 1 : 0).scale(1, squash, 1).translate(x, y, z);

interface Shape {
  geometry: THREE.BufferGeometry;
  material: THREE.MeshLambertMaterial;
  /** Leaves disappear from a felled tree before the trunk is used up. */
  leafy?: boolean;
}
const surface = (map: THREE.Texture, color = '#ffffff') => new THREE.MeshLambertMaterial({ map, color, flatShading: true });

const SHAPES: Record<NodeKind, () => Shape[]> = {
  tree: () => {
    const foliage = leaves();
    return [
      { geometry: mergeGeometries([
        new THREE.CylinderGeometry(0.06, 0.13, 1.15, 7).rotateZ(0.1).translate(0, 0.55, 0).toNonIndexed(),
        new THREE.CylinderGeometry(0.03, 0.05, 0.5, 5).rotateZ(-0.8).translate(0.14, 1.05, 0.04).toNonIndexed(),
      ]), material: surface(bark()) },
      { geometry: mergeGeometries([blob(0.62, 0, 1.3, 0, 0.55), blob(0.42, 0.42, 1.5, 0.15, 0.55)]), material: surface(foliage, '#c9d29a'), leafy: true },
      { geometry: mergeGeometries([blob(0.42, -0.35, 1.58, -0.18, 0.55), blob(0.3, 0.1, 1.74, -0.1, 0.55)]), material: surface(foliage, '#eef0be'), leafy: true },
    ];
  },
  bush: () => [
    { geometry: mergeGeometries([blob(0.36, 0, 0.26, 0, 0.8), blob(0.26, 0.24, 0.24, 0.16, 0.8), blob(0.24, -0.22, 0.2, 0.14, 0.8)]), material: surface(leaves(), '#cfdc9c') },
    { geometry: mergeGeometries([[0.1, 0.5, 0.25], [-0.22, 0.42, 0.18], [-0.1, 0.55, -0.1], [0.36, 0.4, 0.22], [-0.3, 0.32, -0.05], [0.02, 0.34, 0.36]].map(
      ([x, y, z]) => blob(0.06, x, y, z))), material: new THREE.MeshLambertMaterial({ color: '#c8402c' }) },
  ],
  stone: () => [{ geometry: mergeGeometries([blob(0.42, 0, 0.17, 0, 0.85), blob(0.28, 0.32, 0.1, 0.2, 0.9), blob(0.2, -0.28, 0.08, 0.26, 0.9)]), material: surface(photo('rock', 1.2) ?? rock(36, 6), '#f0ebe4') }],
  clay: () => [{ geometry: mergeGeometries([blob(0.5, 0, 0, 0, 0.42), blob(0.3, 0.3, 0.02, 0.25, 0.5), blob(0.24, -0.2, 0.13, -0.12, 0.5)]), material: surface(photo('mud', 1) ?? rock(17, 42), '#d08a68') }],
  copper: () => [{ geometry: mergeGeometries([blob(0.42, 0, 0.16, 0, 0.8), blob(0.26, 0.28, 0.1, 0.22, 0.9), blob(0.17, -0.14, 0.42, 0.14, 0.7)]), material: surface(rock(28, 14, '#3f9c88')) }],
};
const TOP: Record<NodeKind, number> = { tree: 1.9, bush: 0.6, stone: 0.6, clay: 0.35, copper: 0.6 };
/** Small, medium and big are easy to tell apart. */
const SCALE: Record<NodeKind, readonly [number, number, number]> = {
  tree: [0.68, 1, 1.42],
  bush: [0.75, 1, 1.25],
  stone: [0.62, 0.95, 1.4],
  clay: [0.8, 1.05, 1.35],
  copper: [0.65, 0.95, 1.35],
};
const FALL_SECONDS = 1.1;
const LYING = Math.PI / 2 - 0.09;

/** Trees, bushes and rocks: one instanced mesh per shape. */
export class NodeView {
  readonly group = new THREE.Group();
  /** Called when a tree comes down, for sound. */
  onFall: ((n: ResourceNode) => void) | null = null;
  private shapes = new Map<NodeKind, { mesh: THREE.InstancedMesh; leafy: boolean }[]>();
  private stumps: THREE.InstancedMesh;
  /** Every node, with a matrix per shape. Only those in view are handed to the graphics card. */
  private items = new Map<number, { node: ResourceNode; shapes: Float32Array; stump: Float32Array | null }>();
  private drawn = new DrawnWindow();
  private stale = true;
  /** How far each felled tree has tipped over, from 0 to 1. */
  private tipped = new Map<number, number>();
  private base = new THREE.Matrix4();
  private step = new THREE.Matrix4();

  constructor(
    private world: World,
    private ground: Ground,
  ) {
    const { nodes } = world.map;
    for (const kind of Object.keys(SHAPES) as NodeKind[]) {
      const mine = nodes.filter((n) => n.kind === kind);
      this.shapes.set(kind, SHAPES[kind]().map(({ geometry, material, leafy }) => {
        const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, mine.length));
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        this.group.add(mesh);
        return { mesh, leafy: !!leafy };
      }));
      for (const node of mine) this.items.set(node.id, { node, shapes: new Float32Array(16 * this.shapes.get(kind)!.length), stump: null });
    }
    this.stumps = new THREE.InstancedMesh(
      mergeGeometries([
        tint(new THREE.CylinderGeometry(0.12, 0.15, 0.2, 8).translate(0, 0.08, 0), '#6b4a30'),
        tint(new THREE.CylinderGeometry(0.105, 0.105, 0.02, 8).translate(0, 0.185, 0), '#d9b583'),
      ]),
      new THREE.MeshLambertMaterial({ vertexColors: true }),
      Math.max(1, nodes.filter((n) => n.kind === 'tree').length),
    );
    this.stumps.frustumCulled = false;
    this.group.add(this.stumps);
    for (const { node } of this.items.values()) {
      if (node.kind === 'tree' && node.fell <= 0) this.tipped.set(node.id, 1);
      this.place(node.id);
    }
  }

  update(dt: number, window: Window) {
    for (const id of this.world.changedNodes) {
      const node = this.items.get(id)?.node;
      if (!node) continue;
      if (node.kind === 'tree' && node.fell <= 0 && !this.tipped.has(id)) {
        this.tipped.set(id, 0);
        this.onFall?.(node);
      }
      this.place(id);
    }
    this.world.changedNodes.clear();
    for (const [id, t] of this.tipped) {
      if (t >= 1) continue;
      this.tipped.set(id, Math.min(1, t + dt / FALL_SECONDS));
      this.place(id);
    }
    if (this.drawn.moved(window) || this.stale) this.fill();
  }

  /** Copies the nodes in view into the meshes. */
  private fill() {
    this.stale = false;
    const all = [this.stumps, ...[...this.shapes.values()].flat().map((s) => s.mesh)];
    for (const mesh of all) mesh.count = 0;
    for (const { node, shapes, stump } of this.items.values()) {
      if (!this.drawn.holds(node.x, node.z)) continue;
      this.shapes.get(node.kind)!.forEach(({ mesh }, i) => {
        // The last cell of a matrix is 1, and 0 here for a shape that is gone.
        if (shapes[i * 16 + 15]) mesh.instanceMatrix.array.set(shapes.subarray(i * 16, i * 16 + 16), mesh.count++ * 16);
      });
      if (stump) this.stumps.instanceMatrix.array.set(stump, this.stumps.count++ * 16);
    }
    for (const mesh of all) {
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0, mesh.count * 16);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  private place(id: number) {
    const item = this.items.get(id)!;
    const { node } = item;
    this.stale = true;
    const { kind } = node;
    const left = Math.max(0, node.amount) / NODES[kind].amounts[node.size];
    const wild = ((id * 7919) % 97) / 97;
    const full = SCALE[kind][node.size] * (0.94 + wild * 0.12);
    const x = node.x + 0.5;
    const z = node.z + 0.5;
    const tip = this.tipped.get(id);
    this.base.makeTranslation(x, this.ground.heightAt(x, z), z);
    if (tip !== undefined && !item.stump) {
      item.stump = new Float32Array(this.step.copy(this.base).scale(new THREE.Vector3().setScalar(full)).elements);
    }
    if (tip !== undefined) {
      // It starts slowly, gathers speed, and lands in its own direction.
      const away = wild * Math.PI * 2;
      const axis = new THREE.Vector3(Math.cos(away), 0, Math.sin(away));
      this.base.multiply(this.step.makeTranslation(0, 0.14 * tip * full, 0));
      this.base.multiply(this.step.makeRotationAxis(axis, tip * tip * tip * LYING));
    }
    this.base.multiply(this.step.makeRotationY(wild * Math.PI * 2));
    this.shapes.get(kind)!.forEach(({ leafy }, i) => {
      const gone = left <= 0 || (leafy && tip === 1 && left < 0.75);
      const size = full * (kind === 'tree' ? 0.6 + 0.4 * left : 0.55 + 0.45 * left);
      item.shapes.set(this.step.copy(this.base).scale(new THREE.Vector3().setScalar(size)).elements, i * 16);
      if (gone) item.shapes[i * 16 + 15] = 0;
    });
  }

  bounds(n: ResourceNode, out: THREE.Box3): THREE.Box3 {
    const y = this.ground.heightAt(n.x + 0.5, n.z + 0.5);
    const scale = SCALE[n.kind][n.size];
    const top = n.kind === 'tree' && n.fell <= 0 ? 0.5 : TOP[n.kind] * scale;
    out.min.set(n.x + 0.05, y, n.z + 0.05);
    out.max.set(n.x + 0.95, y + top, n.z + 0.95);
    return out;
  }
}
