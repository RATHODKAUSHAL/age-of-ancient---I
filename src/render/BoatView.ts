import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BOATS } from '../sim/defs';
import type { Boat, Voyage } from '../sim/fleet';
import { type Building, TICKS_PER_SECOND, type World } from '../sim/world';
import type { Window } from './CameraRig';
import type { Ground } from './scenery';
import { tint } from './textures';

/**
 * A flat-bottomed boat with high ends, like the one on a seal and an amulet from Mohenjo-daro. It faces +z.
 * `beam` is half its width, `rise` how far the ends curve up.
 */
function hull(long: number, beam: number, deep: number, rise: number): THREE.BufferGeometry {
  const stations = 18;
  const ring = (t: number): [number, number][] => {
    const wide = beam * Math.max(0.12, 1 - Math.abs(t) ** 3.2);
    const foot = rise * 0.8 * Math.abs(t) ** 3;
    const edge = deep + rise * Math.abs(t) ** 3;
    // From one edge down, across the bottom and up again, and back along the inside.
    return [[-wide, edge], [-wide * 0.96, (foot + edge) / 2], [-wide * 0.7, foot], [wide * 0.7, foot], [wide * 0.96, (foot + edge) / 2], [wide, edge], [wide * 0.86, edge], [wide * 0.8, foot + deep * 0.35], [-wide * 0.8, foot + deep * 0.35], [-wide * 0.86, edge]];
  };
  const TONES = ['#8a5f38', '#6f4a2b', '#5a3b23', '#6f4a2b', '#8a5f38', '#b98d58', '#7b5532', '#a57c50', '#7b5532', '#b98d58'];
  const parts: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 10; k++) {
    const position: number[] = [];
    for (let i = 0; i < stations; i++) {
      const [t0, t1] = [i, i + 1].map((s) => (s / stations) * 2 - 1);
      const [a, b] = [ring(t0)[k], ring(t0)[(k + 1) % 10]];
      const [c, d] = [ring(t1)[k], ring(t1)[(k + 1) % 10]];
      const [z0, z1] = [(t0 * long) / 2, (t1 * long) / 2];
      position.push(...a, z0, ...b, z0, ...c, z1, ...c, z1, ...b, z0, ...d, z1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.computeVertexNormals();
    parts.push(tint(g, TONES[k]));
  }
  return mergeGeometries(parts);
}

const plain = (g: THREE.BufferGeometry, color: string) => {
  const flat = tint(g, color);
  flat.deleteAttribute('uv');
  return flat;
};
const box = (color: string, w: number, h: number, d: number, x: number, y: number, z: number) => plain(new THREE.BoxGeometry(w, h, d).translate(x, y, z), color);
const pole = (color: string, r: number, from: [number, number, number], to: [number, number, number]) => {
  const a = new THREE.Vector3(...from);
  const line = new THREE.Vector3(...to).sub(a);
  const g = new THREE.CylinderGeometry(r, r, line.length(), 6).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), line.clone().normalize()));
  return plain(g.translate(a.x + line.x / 2, a.y + line.y / 2, a.z + line.z / 2), color);
};
/** A seated man, seen from afar. */
const sailor = (x: number, y: number, z: number, cloth: string) => [
  plain(new THREE.CylinderGeometry(0.1, 0.15, 0.2, 9).translate(x, y + 0.1, z), cloth),
  plain(new THREE.CylinderGeometry(0.075, 0.1, 0.27, 9).translate(x, y + 0.32, z), '#8d5a3a'),
  plain(new THREE.SphereGeometry(0.08, 10, 8).translate(x, y + 0.54, z), '#8d5a3a'),
  plain(new THREE.SphereGeometry(0.084, 10, 6, 0, Math.PI * 2, 0, 1.5).translate(x, y + 0.56, z - 0.01), '#f1e6cd'),
  pole('#8d5a3a', 0.026, [x - 0.09, y + 0.42, z], [x - 0.17, y + 0.26, z + 0.2]),
  pole('#8d5a3a', 0.026, [x + 0.09, y + 0.42, z], [x + 0.17, y + 0.26, z + 0.2]),
];

function fishingBoat(): THREE.BufferGeometry {
  return mergeGeometries([
    hull(2.1, 0.3, 0.2, 0.34),
    box('#a57c50', 0.48, 0.035, 0.14, 0, 0.2, 0.35), box('#a57c50', 0.48, 0.035, 0.14, 0, 0.2, -0.35),
    pole('#7b5532', 0.018, [0.2, 0.62, -0.5], [0.42, -0.1, -0.95]),
    plain(new THREE.CylinderGeometry(0.13, 0.1, 0.16, 10).translate(0, 0.16, 0.05), '#c9a868'),
    plain(new THREE.SphereGeometry(0.1, 8, 5).scale(1, 0.4, 1).translate(0, 0.25, 0.05), '#b9c0ba'),
  ]);
}

/** The cabin, two steering oars and a square sail. */
function tradeShip(): THREE.BufferGeometry {
  const sail = new THREE.PlaneGeometry(1.45, 1.2, 10, 6);
  const { position } = sail.attributes;
  for (let i = 0; i < position.count; i++) position.setZ(i, 0.24 * Math.cos((position.getX(i) / 1.45) * Math.PI) * Math.cos((position.getY(i) / 1.2) * Math.PI * 0.8));
  sail.computeVertexNormals();
  const stripes = tint(sail.toNonIndexed(), '#efe3c6');
  const { position: at, color } = stripes.attributes;
  const red = new THREE.Color('#b5472f');
  // Whole squares of cloth, so the stripes have straight edges.
  for (let i = 0; i < at.count; i += 3) {
    const middle = (at.getX(i) + at.getX(i + 1) + at.getX(i + 2)) / 3;
    if (Math.floor((middle + 0.725) / 0.145) % 4 === 1) for (let k = 0; k < 3; k++) color.setXYZ(i + k, red.r, red.g, red.b);
  }
  stripes.deleteAttribute('uv');
  return mergeGeometries([
    hull(3.5, 0.55, 0.32, 0.62),
    // Cabin of reeds with a curved roof.
    box('#c9a868', 0.62, 0.42, 0.72, 0, 0.44, -0.5), box('#4a2f1e', 0.24, 0.3, 0.02, 0, 0.4, -0.135),
    plain(new THREE.CylinderGeometry(0.4, 0.4, 0.86, 12, 1, false, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2).scale(1, 0.45, 1).translate(0, 0.64, -0.5), '#a98450'),
    ...[-1, 1].flatMap((s) => [pole('#7b5532', 0.03, [s * 0.3, 1.0, -1.15], [s * 0.62, -0.15, -1.65]), box('#6b4a30', 0.05, 0.36, 0.17, s * 0.61, -0.02, -1.62)]),
    pole('#6b4a30', 0.045, [0, 0.1, 0.3], [0, 2.35, 0.3]), pole('#7b5532', 0.03, [-0.82, 2.12, 0.36], [0.82, 2.12, 0.36]), pole('#7b5532', 0.026, [-0.78, 0.92, 0.36], [0.78, 0.92, 0.36]),
    pole('#d8c79c', 0.009, [0, 2.3, 0.3], [0, 0.85, 1.6]), pole('#d8c79c', 0.009, [0, 2.3, 0.3], [0, 0.85, -1.55]),
    stripes.translate(0, 1.52, 0.4),
    // Cargo: jars and bales.
    ...[[-0.2, 0.75], [0.12, 0.88], [-0.05, 1.12]].map(([x, z]) => plain(new THREE.SphereGeometry(0.14, 9, 7).scale(1, 1.15, 1).translate(x, 0.34, z), '#b4583a')),
    box('#d8cba6', 0.34, 0.22, 0.26, 0.2, 0.32, 0.55),
    ...sailor(0.02, 0.36, -1.12, '#d9b26a'),
  ]);
}

/** A net on the water with floats around it. */
function net(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const b = ((i + 1) / 12) * Math.PI * 2;
    const at = (t: number, r: number): [number, number, number] => [Math.cos(t) * r, 0.03, Math.sin(t) * r];
    parts.push(plain(new THREE.SphereGeometry(0.04, 6, 5).translate(...at(a, 0.75)), i % 2 ? '#d9b26a' : '#f1e6cd'));
    parts.push(pole('#e6dcc0', 0.009, at(a, 0.75), at(b, 0.75)), pole('#d8cfb4', 0.006, at(a, 0.45), at(b, 0.45)), pole('#d8cfb4', 0.006, at(a, 0.75), at(a, 0.08)));
  }
  return mergeGeometries(parts);
}

const MOST = 40;

/** Fishing boats, trade ships and their nets. */
export class BoatView {
  readonly group = new THREE.Group();
  private material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  private meshes = {
    fishing: this.mesh(fishingBoat()),
    fisher: this.mesh(mergeGeometries(sailor(0, 0.16, -0.38, '#4f7f86'))),
    ship: this.mesh(tradeShip()),
    net: this.mesh(net()),
  };
  private facing = new Map<number, number>();
  private time = 0;
  private matrix = new THREE.Matrix4();
  private turn = new THREE.Quaternion();
  private lean = new THREE.Euler(0, 0, 0, 'YXZ');
  private size = new THREE.Vector3(1, 1, 1);
  private at = new THREE.Vector3();

  constructor(private ground: Ground) {}

  private mesh(geometry: THREE.BufferGeometry): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geometry, this.material, MOST);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.count = 0;
    this.group.add(mesh);
    return mesh;
  }

  private put(mesh: THREE.InstancedMesh, id: number, x: number, z: number, facing: number, sway: number, built = 1) {
    if (mesh.count >= MOST) return;
    this.lean.set(Math.sin(this.time * 1.1 + id) * 0.025 * sway, facing, Math.sin(this.time * 0.9 + id * 2) * 0.045 * sway);
    this.at.set(x, this.ground.waterLevel - 0.07 + Math.sin(this.time * 1.4 + id * 1.7) * 0.018 * sway, z);
    this.size.set(1, 1, built);
    mesh.setMatrixAt(mesh.count++, this.matrix.compose(this.at, this.turn.setFromEuler(this.lean), this.size));
  }

  private heading(w: Boat | Voyage, dt: number, rest: number): number {
    const now = this.facing.get(w.id) ?? rest;
    const [next] = w.path;
    const wanted = next ? Math.atan2(next.x - w.x, next.z - w.z) : rest;
    const turned = now + Math.atan2(Math.sin(wanted - now), Math.cos(wanted - now)) * (1 - Math.exp(-dt * 2.2));
    this.facing.set(w.id, turned);
    return turned;
  }

  update(world: World, alpha: number, dt: number, window: Window) {
    this.time += dt;
    const { meshes, facing } = this;
    for (const m of Object.values(meshes)) m.count = 0;
    const near = (x: number, z: number) => Math.hypot(x - window.x, z - window.z) < window.r;
    const { boats, voyages } = world.fleet.state;
    const place = (w: Boat | Voyage) => [w.prevX + (w.x - w.prevX) * alpha, w.prevZ + (w.z - w.prevZ) * alpha] as const;
    for (const o of boats) {
      const [x, z] = place(o);
      // At its landing a boat lies along the stream; while fishing it keeps the way it came.
      const turn = this.heading(o, dt, o.phase === 'fishing' ? facing.get(o.id) ?? 0 : 0);
      if (!near(x, z)) continue;
      this.put(meshes.fishing, o.id, x, z, turn, 1);
      if (o.phase !== 'moored') this.put(meshes.fisher, o.id, x, z, turn, 1);
      if (o.phase === 'fishing') this.put(meshes.net, o.id, x + Math.cos(turn) * 1.1, z - Math.sin(turn) * 1.1, turn + this.time * 0.05, 0.3);
    }
    for (const v of voyages) {
      if (!v.swims || (v.phase === 'away' && !v.far)) continue;
      const [x, z] = place(v);
      const turn = this.heading(v, dt, facing.get(v.id) ?? 0);
      if (near(x, z)) this.put(meshes.ship, v.id, x, z, turn, 1);
    }
    for (const b of world.buildings.values()) {
      if (b.kind !== 'dock' || b.progress < 1 || !near(b.x, b.z)) continue;
      const home = (b.ships ?? 0) - voyages.filter((v) => v.home === b.id).length;
      for (let n = 0; n < home; n++) this.moor(world, meshes.ship, b, n, 1);
      // The boat being built grows on the water beside the landing.
      if (b.hull) this.moor(world, b.hull.kind === 'ship' ? meshes.ship : meshes.fishing, b, b.hull.kind === 'ship' ? b.ships ?? 0 : BOATS.ship.most + world.fleet.count(b, 'fishing') - 1, 0.25 + 0.75 * b.hull.progress);
    }
    if (facing.size > 200) facing.clear();
    for (const m of Object.values(meshes)) {
      m.visible = m.count > 0;
      m.instanceMatrix.needsUpdate = true;
    }
  }

  private moor(world: World, mesh: THREE.InstancedMesh, b: Building, n: number, built: number) {
    const tile = mesh === this.meshes.ship ? world.fleet.shipBerth(b, n) : world.fleet.boatBerth(b, n - BOATS.ship.most);
    if (tile < 0) return;
    const { x, z } = world.center(tile);
    this.put(mesh, b.id + n, x, z, 0, built < 1 ? 0.3 : 0.7, built);
  }
}

/** How long a voyage still is, in seconds, while it is beyond the map. */
export const secondsLeft = (world: World, v: Voyage) => Math.max(0, Math.ceil((v.until - world.tick) / TICKS_PER_SECOND));
