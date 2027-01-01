import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { type NodeKind, NODES } from '../sim/defs';
import type { ResourceNode } from '../sim/map';
import { createRng } from '../sim/rng';
import type { World } from '../sim/world';
import { DrawnWindow, type Window } from './CameraRig';
import { makeRoom } from './patches';
import type { Ground } from './scenery';
import { photo } from './photoTextures';
import { bushShapes, LEAFY_TREES, type PlantShape, treeShapes } from './plants';
import { cutWood, rock } from './textures';

const blob = (r: number, x: number, y: number, z: number, squash = 1) => new THREE.IcosahedronGeometry(r, 0).scale(1, squash, 1).translate(x, y, z);

/** A boulder: a ball that frost and rivers have split along a few planes, with rounded edges and dark, earthy feet. */
function boulder(seed: number, r: number, x: number, y: number, z: number, squash = 1, cuts = 13): THREE.BufferGeometry {
  const rng = createRng(seed);
  const ball = new THREE.IcosahedronGeometry(1, r > 0.35 ? 4 : 2);
  ball.deleteAttribute('uv');
  ball.deleteAttribute('normal');
  const g = mergeVertices(ball, 0.001);
  const p = new THREE.Vector3();
  const planes = Array.from({ length: cuts }, () => new THREE.Vector4(...new THREE.Vector3(rng() - 0.5, (rng() - 0.35) * 0.9, rng() - 0.5).normalize(), 0.68 + rng() * 0.22));
  const { position } = g.attributes;
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i);
    for (const { x: nx, y: ny, z: nz, w } of planes) {
      const over = p.x * nx + p.y * ny + p.z * nz - w;
      if (over > 0) p.set(p.x - nx * over, p.y - ny * over, p.z - nz * over);
    }
    p.multiplyScalar(1 + Math.sin(p.x * 9 + seed) * Math.sin(p.y * 11) * Math.sin(p.z * 8 + seed) * 0.05);
    position.setXYZ(i, p.x * r + x, p.y * r * squash + y, p.z * r + z);
  }
  g.computeVertexNormals();
  const flat = g.toNonIndexed();
  const { position: at, normal } = flat.attributes;
  const uv = new Float32Array(at.count * 2);
  const color = new Float32Array(at.count * 3);
  const face = new THREE.Vector3();
  for (let i = 0; i < at.count; i += 3) {
    face.set(0, 0, 0);
    for (let k = 0; k < 3; k++) face.add(p.fromBufferAttribute(normal, i + k));
    const [ax, ay, az] = [Math.abs(face.x), Math.abs(face.y), Math.abs(face.z)];
    for (let k = i; k < i + 3; k++) {
      const [px, py, pz] = [at.getX(k), at.getY(k), at.getZ(k)];
      uv.set(ay > ax && ay > az ? [px, pz] : ax > az ? [pz, py] : [px, py], k * 2);
      const light = 0.42 + 0.66 * Math.min(1, Math.max(0, py / 0.34)) * (0.75 + 0.25 * normal.getY(k));
      color.set([light, light * 0.97, light * 0.92], k * 3);
    }
  }
  flat.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  flat.setAttribute('color', new THREE.BufferAttribute(color, 3));
  return flat;
}
/** Ore shows on a rock in crusts and veins. */
function seam(material: THREE.MeshLambertMaterial, ore: string, much: number): THREE.MeshLambertMaterial {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uOre = { value: new THREE.Color(ore) };
    shader.uniforms.uMuch = { value: much };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uOre;\nuniform float uMuch;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float grain = dot(diffuseColor.rgb, vec3(0.6));
        float crust = sin(vMapUv.x * 5.3 + sin(vMapUv.y * 6.1) * 1.7) * sin(vMapUv.y * 4.7 + sin(vMapUv.x * 7.3) * 1.3) + (grain - 0.4) * 1.6;
        diffuseColor.rgb = mix(diffuseColor.rgb, uOre * (0.4 + grain * 1.5), smoothstep(1.0 - uMuch, 1.3 - uMuch, crust) * 0.85);`);
  };
  material.customProgramCacheKey = () => 'seam';
  return material;
}

/** Leaves disappear from a felled tree before the trunk is used up. */
type Shape = Omit<PlantShape, 'material'> & { material: THREE.Material };
const surface = (map: THREE.Texture, color = '#ffffff') => new THREE.MeshLambertMaterial({ map, color, vertexColors: true });

const ROCKS: Record<Exclude<NodeKind, 'tree' | 'bush'>, () => Shape[]> = {
  stone: () => [{ geometry: mergeGeometries([boulder(1, 0.46, 0, 0.17, 0, 0.9), boulder(2, 0.3, 0.34, 0.1, 0.2, 0.9), boulder(3, 0.2, -0.3, 0.06, 0.28, 0.9), boulder(4, 0.13, 0.12, 0.03, 0.46)]), material: surface(photo('rock', 1.1) ?? rock(36, 6), '#fff4e2') }],
  clay: () => [{ geometry: mergeGeometries([boulder(5, 0.54, 0, 0, 0, 0.46, 5), boulder(6, 0.32, 0.3, 0.02, 0.25, 0.55, 5), boulder(7, 0.25, -0.2, 0.13, -0.12, 0.55, 5)]), material: surface(photo('mud', 1) ?? rock(17, 42), '#e08d66') }],
  copper: () => [{ geometry: mergeGeometries([boulder(8, 0.46, 0, 0.16, 0, 0.86), boulder(9, 0.28, 0.3, 0.1, 0.22, 0.9), boulder(10, 0.19, -0.16, 0.4, 0.12, 0.75), boulder(11, 0.13, -0.36, 0.03, 0.26)]), material: seam(surface(photo('rock', 1.1) ?? rock(28, 14), '#d9b79c'), '#2f8f7c', 0.72) }],
  gold: () => [
    { geometry: mergeGeometries([boulder(12, 0.46, 0, 0.16, 0, 0.88), boulder(13, 0.29, 0.31, 0.1, 0.18, 0.9), boulder(14, 0.21, -0.25, 0.1, 0.24, 0.9), boulder(15, 0.19, -0.08, 0.4, -0.06, 0.8)]), material: seam(surface(photo('rock', 1.1) ?? rock(30, 16), '#e6cfae'), '#d9971c', 0.6) },
    {
      // Nuggets that catch the light.
      geometry: mergeGeometries([[0.02, 0.36, 0.3, 0.07], [0.33, 0.3, 0.3, 0.055], [-0.26, 0.24, 0.38, 0.06], [-0.3, 0.32, 0.02, 0.065], [0.1, 0.52, 0.06, 0.06], [-0.14, 0.14, 0.44, 0.045], [0.42, 0.14, 0.36, 0.04]].map(([x, y, z, r]) => blob(r, x, y, z, 0.8))),
      material: new THREE.MeshPhongMaterial({ color: '#f4b92e', emissive: '#4a3000', specular: '#fff0b0', shininess: 90, flatShading: true }),
    },
  ],
};
const shapesOf = (kind: NodeKind): Shape[][] => (kind === 'tree' ? treeShapes() : kind === 'bush' ? bushShapes() : [ROCKS[kind]()]);
const KINDS = Object.keys(NODES) as NodeKind[];
const TOP: Record<NodeKind, number> = { tree: 1.9, bush: 0.6, stone: 0.6, clay: 0.35, copper: 0.6, gold: 0.6 };
/** Small, medium and big are easy to tell apart. */
const SCALE: Record<NodeKind, readonly [number, number, number]> = {
  tree: [0.85, 1.2, 1.6],
  bush: [0.9, 1.15, 1.45],
  stone: [0.62, 0.95, 1.4],
  clay: [0.8, 1.05, 1.35],
  copper: [0.65, 0.95, 1.35],
  gold: [0.65, 0.95, 1.35],
};
const FALL_SECONDS = 1.1;
const LYING = Math.PI / 2 - 0.09;

/** What an axe leaves: bark that spreads into roots, a sloping cut with the rings of the years, a splinter where it broke, and chips around it. */
function stump(): THREE.BufferGeometry {
  const position: number[] = [];
  const uv: number[] = [];
  const color: number[] = [];
  const put = (p: readonly number[], u: number, v: number, shade: number) => {
    position.push(p[0], p[1], p[2]);
    uv.push(u, v);
    color.push(shade, shade, shade);
  };
  const SIDES = 20;
  const lines = [[-0.06, 1.75, 0.5], [0.02, 1.4, 0.72], [0.09, 1.06, 0.95], [0.22, 0.93, 1.05]];
  const at = (i: number, row: number) => {
    const a = (i / SIDES) * Math.PI * 2;
    const [y, r] = lines[row];
    // Five roots run out at the foot; higher up the trunk is only a little out of round.
    const roots = Math.max(0, Math.sin(a * 5 + 0.7)) ** 2 * (row === 0 ? 0.95 : row === 1 ? 0.42 : row === 2 ? 0.12 : 0.04);
    const wide = 0.125 * r * (0.9 + roots + Math.sin(a * 2 + 1) * 0.05);
    const rim = row === 3 ? Math.cos(a - 0.6) * 0.035 + (i % SIDES === 3 ? 0.075 : i % SIDES === 4 ? 0.05 : 0) + (i % 3) * 0.006 : 0;
    return [Math.cos(a) * wide, y + rim, Math.sin(a) * wide];
  };
  for (let i = 0; i < SIDES; i++) {
    for (let row = 0; row < 3; row++) {
      const corner = (k: number, r: number) => put(at(i + k, r), (((i % 5) + k) / 5) * 0.48 + 0.01, lines[r][0] * 2.4 + 0.2, lines[r][2]);
      for (const [k, r] of [[0, row], [0, row + 1], [1, row], [1, row], [0, row + 1], [1, row + 1]]) corner(k, r);
    }
    // The cut, a little lower in the middle. The right half of the picture shows its rings.
    const ring = (k: number) => {
      const p = at(i + k, 3);
      put(p, 0.75 + p[0] * 1.9, 0.5 + p[2] * 3.8, 1);
    };
    put([0.004, 0.2, 0], 0.75, 0.5, 0.95);
    ring(1);
    ring(0);
  }
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4 + 0.5;
    const r = 0.27 + (i % 4) * 0.07;
    const s = 0.022 + (i % 3) * 0.011;
    const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
    const [c, d] = [Math.cos(a * 3) * s, Math.sin(a * 3) * s];
    for (const [px, pz, h] of [[-c - d, -d + c, 0.012], [c - d, d + c, 0.03], [c + d, d - c, 0.014], [-c - d, -d + c, 0.012], [c + d, d - c, 0.014], [-c + d, -d - c, 0.026]]) put([x + px * 0.7, h, z + pz * 1.3], 0.72 + px, 0.6 + pz, 0.92 - (i % 3) * 0.12);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  g.computeVertexNormals();
  return g;
}

interface Item {
  node: ResourceNode;
  look: string;
  shapes: Float32Array;
  stump: Float32Array | null;
}

/** Trees, bushes and rocks: one instanced mesh per shape. */
export class NodeView {
  readonly group = new THREE.Group();
  /** Called when a tree comes down, for sound. */
  onFall: ((n: ResourceNode) => void) | null = null;
  /** By kind and variety. */
  private shapes = new Map<string, { mesh: THREE.InstancedMesh; leafy: boolean }[]>();
  private stumps: THREE.InstancedMesh;
  private built = 0;
  /** Every node that was in view once, with a matrix per shape, sorted by square of land. Only those in view are handed to the graphics card. */
  private items = new Map<number, Item>();
  private plots = new Map<number, Item[]>();
  private drawn = new DrawnWindow();
  private stale = true;
  private turn = -1;
  private varieties = new Map<NodeKind, number>();
  /** How far each felled tree has tipped over, from 0 to 1. */
  private tipped = new Map<number, number>();
  private base = new THREE.Matrix4();
  private step = new THREE.Matrix4();

  constructor(
    private world: World,
    private ground: Ground,
  ) {
    for (const kind of KINDS) {
      const varieties = shapesOf(kind);
      this.varieties.set(kind, varieties.length);
      varieties.forEach((shapes, v) => {
        this.shapes.set(`${kind}${v}`, shapes.map(({ geometry, material, leafy, shadow }) => {
          const mesh = new THREE.InstancedMesh(geometry, material, 64);
          mesh.castShadow = shadow !== 'none';
          if (shadow === 'only') {
            // The shadow is drawn before the picture, where nothing is left of it.
            let count = 0;
            mesh.onBeforeRender = () => {
              count = mesh.count;
              mesh.count = 0;
            };
            mesh.onAfterRender = () => (mesh.count = count);
          }
          // Crowns are lit by their own colours. Looking up shadows for so many leaves would cost a third of the frame.
          mesh.receiveShadow = !leafy;
          // Crowns come first, so that the branches and the ground they hide need no paint.
          if (leafy) mesh.renderOrder = -1;
          mesh.frustumCulled = false;
          this.group.add(mesh);
          return { mesh, leafy: !!leafy };
        }));
      });
    }
    this.stumps = new THREE.InstancedMesh(stump(), new THREE.MeshLambertMaterial({ map: cutWood(), vertexColors: true }), 64);
    this.stumps.castShadow = this.stumps.receiveShadow = true;
    this.stumps.frustumCulled = false;
    this.group.add(this.stumps);
  }

  /** Date palms keep their feet in water: they stand along the rivers, and only here and there on the dry plain. */
  private sort({ id, x, z }: ResourceNode): number {
    const { map } = this.world;
    const chance = map.riverDist[z * map.size + x] < 8 ? 0.62 : 0.08;
    const palm = ((id * 7919 + x * 31) % 101) / 101 < chance;
    return palm ? LEAFY_TREES + ((id * 7 + x) % (this.varieties.get('tree')! - LEAFY_TREES)) : (id * 7 + x) % LEAFY_TREES;
  }

  /** The nodes of a square of land. The first time, their places are worked out. */
  private plot(key: number, nodes: readonly ResourceNode[]): Item[] {
    let list = this.plots.get(key);
    if (list) return list;
    list = nodes.map((node) => {
      const look = `${node.kind}${node.kind === 'tree' ? this.sort(node) : (node.id * 7 + node.x) % this.varieties.get(node.kind)!}`;
      const item: Item = { node, look, shapes: new Float32Array(16 * this.shapes.get(look)!.length), stump: null };
      this.items.set(node.id, item);
      if (node.kind === 'tree' && node.fell <= 0) this.tipped.set(node.id, 1);
      this.place(node.id);
      return item;
    });
    this.plots.set(key, list);
    return list;
  }

  update(dt: number, window: Window) {
    if (this.built !== this.world.buildings.size) {
      this.built = this.world.buildings.size;
      this.stale = true;
    }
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
    // One plot outside the view each time, so that it is ready when the view moves on.
    for (const [key, nodes] of this.world.plotsNear(window.x, window.z, window.r + 26)) {
      if (this.plots.has(key)) continue;
      const { stale } = this;
      this.plot(key, nodes);
      this.stale = stale;
      break;
    }
    if (this.drawn.moved(window) || this.stale || this.turn !== this.world.fog.turn) this.fill();
  }

  /** Copies the nodes in view into the meshes. */
  private fill() {
    const { fog } = this.world;
    this.turn = fog.turn;
    const all = [this.stumps, ...[...this.shapes.values()].flat().map((s) => s.mesh)];
    for (const mesh of all) mesh.count = 0;
    // The nearest first, seen from the camera, so that what they hide need not be painted.
    const { x, z, r } = this.drawn.window;
    const near: Item[] = [];
    for (const [key, nodes] of this.world.plotsNear(x, z, r)) for (const item of this.plot(key, nodes)) if (this.drawn.holds(item.node.x, item.node.z) && fog.knows(item.node.x, item.node.z)) near.push(item);
    this.stale = false;
    const counts = new Map<string, number>();
    for (const { look } of near) counts.set(look, (counts.get(look) ?? 0) + 1);
    for (const [look, n] of counts) for (const { mesh } of this.shapes.get(look)!) makeRoom(mesh, n);
    makeRoom(this.stumps, near.length);
    if (this.drawn.window.look) near.sort((a, b) => Math.hypot(a.node.x - x, a.node.z - z) - Math.hypot(b.node.x - x, b.node.z - z));
    else near.sort((a, b) => b.node.z - b.node.x - (a.node.z - a.node.x));
    const covered = (n: ResourceNode) => n.amount <= 0 && [...this.world.buildings.values()].some((b) => n.x >= b.x && n.x < b.x + b.w && n.z >= b.z && n.z < b.z + b.d);
    for (const { node, look, shapes, stump } of near) {
      this.shapes.get(look)!.forEach(({ mesh }, i) => {
        // The last cell of a matrix is 1, and 0 here for a shape that is gone.
        if (shapes[i * 16 + 15]) mesh.instanceMatrix.array.set(shapes.subarray(i * 16, i * 16 + 16), mesh.count++ * 16);
      });
      // Whoever builds here digs out the old stump first.
      if (stump && !covered(node)) this.stumps.instanceMatrix.array.set(stump, this.stumps.count++ * 16);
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
    this.shapes.get(item.look)!.forEach(({ leafy }, i) => {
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
