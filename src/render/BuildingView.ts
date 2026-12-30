import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BUILDINGS, type BuildingKind, CROPS, isLine, isLow, isWall } from '../sim/defs';
import { noise } from '../sim/rng';
import type { Age } from '../sim/ages';
import type { Room } from '../sim/courtdefs';
import type { Blaze } from './Blaze';
import { CAMPFIRE } from './courtModels';
import { type Building, isField, type Unit } from '../sim/world';
import type { Ground } from './scenery';
import type { Graphics } from '../storage';
import { breeze, Builder, buildModel, heightOf, makeMaterials, MOST_GRAVES, type Materials, refine, SAILS_AT, sails, streetShape, TANK } from './buildingModels';
import { ALONE, DOOR, doorLeaf, gateTurn, type Joins, joinsKey, joinsOf, LOOKOUT } from './defences';
import { air } from './creature';
import { setFires } from './lamps';
import { Site } from './construction';
import { paint, tint } from './textures';
import { WallView } from './WallView';
import { EXTRAS, Watch } from './Watch';

/** A few stalks with heavy golden ears. */
function wheat(): THREE.BufferGeometry {
  return mergeGeometries([[-0.05, 0, 0.12], [0.05, 0.03, -0.1], [0, -0.05, 0.02]].flatMap(([x, z, lean]) => [
    tint(new THREE.CylinderGeometry(0.012, 0.018, 0.46, 3).rotateZ(lean).translate(x, 0.23, z), '#a8a04a'),
    tint(new THREE.ConeGeometry(0.045, 0.2, 5).rotateZ(lean).translate(x - lean * 0.48, 0.52, z), '#e2b548'),
  ]));
}

/** A leafy plant with blossoms of several colours. */
function flowers(): THREE.BufferGeometry {
  return mergeGeometries([
    tint(new THREE.IcosahedronGeometry(0.15, 0).scale(1, 0.7, 1).translate(0, 0.1, 0), '#5f8a3c'),
    ...[[0, 0.36, 0, '#e8483c'], [0.12, 0.28, 0.06, '#f4c23a'], [-0.1, 0.3, 0.08, '#f2ecff'], [0.02, 0.26, -0.13, '#d65a9a']].flatMap(([x, y, z, color]) => [
      tint(new THREE.CylinderGeometry(0.008, 0.01, y as number, 3).translate(x as number, (y as number) / 2, z as number), '#5f8a3c'),
      tint(new THREE.IcosahedronGeometry(0.06, 0).scale(1, 0.55, 1).translate(x as number, y as number, z as number), color as string),
    ]),
  ]);
}

/** A cotton bush with open bolls. */
function cotton(): THREE.BufferGeometry {
  return mergeGeometries([
    tint(new THREE.IcosahedronGeometry(0.15, 1).scale(1, 0.95, 1).translate(0, 0.17, 0), '#6f8a42'),
    ...[[0.1, 0.3, 0.05], [-0.09, 0.28, 0.08], [0.02, 0.34, -0.06], [-0.05, 0.2, 0.14], [0.13, 0.19, -0.05]].map(([x, y, z]) => tint(new THREE.IcosahedronGeometry(0.052, 0).translate(x, y, z), '#ffffff')),
  ]);
}

const MAX_WALLS = 1500;
const MAX_FIRES = 120;
/** Where a fire burns at night: a share of the width, and steps in front of the building. */
const FIRES: Partial<Record<BuildingKind, readonly [number, number]>> = {
  center: [0.2, 0.55], house: [0.85, 0.5], guardhouse: [0.5, 0.45], market: [0.5, 0.5], temple: [0.75, 0.4], kiln: [0.3, 0.35], granary: [0.75, 0.4], storehouse: [0.2, 0.4], tradingYard: [0.2, 0.4], cattleShed: [0.75, 0.4], palace: [0.3, 0.7], armoury: [0.85, 0.4], dairy: [0.8, 0.4], drillYard: [0.08, 0.35],
};
/** Where flames come out of a burning building, as shares of its size and height. */
const LICKS = [[0.5, 0.5, 0.8], [0.22, 0.35, 0.62], [0.8, 0.65, 0.66], [0.35, 0.95, 0.12], [0.72, 0.98, 0.3], [0.15, 0.8, 0.35], [0.6, 0.2, 0.75]] as const;

/** The buildings of one city, and how far it has come. */
export interface Town {
  readonly buildings: Map<number, Building>;
  readonly age: Age;
  streetAt(x: number, z: number): number;
  /** Which rooms the palace has. Without a court it has them all. */
  readonly court?: { readonly state: { readonly rooms: readonly Room[]; readonly works: unknown } };
}

/** The leaves of a gate. 1 is wide open. */
interface Doors {
  leaves: THREE.Group[];
  open: number;
}

/** Draws each building as one merged mesh per material, and keeps them in step with the world. */
export class BuildingView {
  readonly group = new THREE.Group();
  private views = new Map<number, { key: string; root: THREE.Group; model: THREE.Group; plot: THREE.Mesh; badge: THREE.Sprite; crops?: THREE.InstancedMesh; sails?: THREE.Mesh; tank?: THREE.Mesh; doors?: Doors; site?: Site }>();
  private spin = 0;
  /** The city has been drawn once. */
  private settled = false;
  private place = new THREE.Matrix4();
  private glow: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private flames: THREE.InstancedMesh;
  readonly materials: Materials;
  private plants = { farm: wheat(), garden: flowers(), cottonField: cotton() };
  private mill = sails();
  private hammer = new THREE.SpriteMaterial({
    depthTest: false,
    map: paint(64, 64, (c) => {
      c.fillStyle = '#4a2f1e';
      c.beginPath();
      c.arc(32, 32, 28, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = '#ffe9a3';
      c.lineWidth = 4;
      c.stroke();
      c.translate(32, 34);
      c.rotate(0.7);
      c.fillStyle = '#ffe9a3';
      c.fillRect(-3, -10, 6, 28);
      c.fillRect(-13, -18, 26, 11);
    }),
  });

  /** Sound walls are drawn together; there can be hundreds. */
  private walls: WallView;
  /** Everything that is part of the city wall, and what stands beside it. */
  private defences = new Map<number, { joins: Joins; key: string }>();
  private defenceKey = '';
  private guards: Watch;
  /** Tiles beside the wall where another building stands. */
  private taken = new Set<string>();
  /** Raiders are near: the gates close. */
  alarm = false;
  /** Whether one of the city's own people is at a gate, so that it opens for them. */
  passing: (x: number, z: number) => boolean = () => false;
  /** So are finished streets. Each is one or a few meshes, one for each material. */
  private streets: Record<'road' | 'drain', { meshes: THREE.InstancedMesh[]; key: string }>;

  private streetMeshes(drained: boolean): THREE.InstancedMesh[] {
    return Object.entries(streetShape(drained)).map(([name, shape]) => {
      const mesh = new THREE.InstancedMesh(shape, this.materials[name as 'paving'], MAX_WALLS);
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.group.add(mesh);
      return mesh;
    });
  }

  private updateStreets(plain: Building[]) {
    for (const kind of ['road', 'drain'] as const) {
      const mine = plain.filter((b) => b.kind === kind).slice(0, MAX_WALLS);
      // A new neighbour of any kind can turn the drain.
      const key = plain.filter((b) => b.kind === 'drain' || b.kind === kind).map((b) => b.id).join();
      const { meshes } = this.streets[kind];
      if (key === this.streets[kind].key) continue;
      this.streets[kind].key = key;
      const drained = (x: number, z: number) => (this.town.streetAt(x, z) === 2 ? 1 : 0);
      const matrix = new THREE.Matrix4();
      mine.forEach((b, i) => {
        const across = drained(b.x, b.z - 1) + drained(b.x, b.z + 1) > drained(b.x - 1, b.z) + drained(b.x + 1, b.z);
        if (across && kind === 'drain') matrix.makeRotationY(Math.PI / 2);
        else matrix.identity();
        matrix.setPosition(b.x + 0.5, this.baseHeight(b), b.z + 0.5);
        for (const mesh of meshes) mesh.setMatrixAt(i, matrix);
      });
      for (const mesh of meshes) {
        mesh.count = mine.length;
        mesh.instanceMatrix.needsUpdate = true;
      }
    }
  }

  constructor(
    private town: Town,
    private ground: Ground,
    /** Another view to share the surfaces with. This one then draws a city that is not the player's: a few new buildings at a time, so that nothing stutters. */
    private guest?: BuildingView,
  ) {
    this.materials = guest?.materials ?? makeMaterials();
    this.guards = new Watch(EXTRAS + (guest ? 1_000_000 : 500_000));
    this.walls = new WallView(this.materials);
    this.group.add(this.walls.group);
    this.streets = { road: { meshes: this.streetMeshes(false), key: '' }, drain: { meshes: this.streetMeshes(true), key: '' } };
    const light = paint(128, 128, (c) => {
      const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, 'rgb(255 190 110)');
      g.addColorStop(0.35, 'rgb(190 96 34)');
      g.addColorStop(1, 'rgb(0 0 0)');
      c.fillStyle = g;
      c.fillRect(0, 0, 128, 128);
    });
    this.glow = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(4.6, 4.6).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: light, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), MAX_FIRES,
    );
    this.flames = new THREE.InstancedMesh(mergeGeometries([
      ...[0, 1, 2].map((i) => tint(new THREE.CylinderGeometry(0.022, 0.026, 0.3, 5).rotateZ(1.25).translate(0, 0.04, 0).rotateY(i * 2.1), '#4a2f1e')),
      tint(new THREE.ConeGeometry(0.09, 0.28, 7).translate(0, 0.17, 0), '#ff8a2a'), tint(new THREE.ConeGeometry(0.05, 0.19, 6).translate(0.03, 0.15, 0.04), '#ffd86a'),
    ]), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }), MAX_FIRES);
    for (const mesh of [this.glow, this.flames]) {
      mesh.frustumCulled = false;
      mesh.visible = false;
      this.group.add(mesh);
    }
  }

  setGraphics(graphics: Graphics) {
    refine(this.materials, graphics);
  }

  private isPlainWall(b: Building): boolean {
    return isLine(b.kind) && b.progress >= 1 && (b.hp >= 100 || b.kind === 'canal');
  }

  /** What stands there: the building, or the work on it. */
  private stateOf(b: Building): string {
    return b.progress <= 0 ? 'plan' : b.progress < 1 ? 'site' : b.upgrading !== null ? 'better' : '';
  }

  private updateWalls() {
    const { buildings } = this.town;
    this.updateStreets([...buildings.values()].filter((b) => this.isPlainWall(b)));
    const line = [...buildings.values()].filter((b) => isWall(b.kind) || b.kind in LOOKOUT);
    const key = line.map((b) => `${b.id}${b.progress > 0 ? (b.progress >= 1 ? '+' : '-') : ''}${b.hp >= 100 ? '' : Math.ceil(b.hp / 25)}`).join();
    if (key === this.defenceKey) return;
    const at = new Map(line.filter((b) => b.progress > 0).map((b) => [`${b.x},${b.z}`, b.kind]));
    const center = [...buildings.values()].find((b) => b.kind === 'center');
    const middle = center ? { x: center.x + center.w / 2, z: center.z + center.d / 2 } : { x: 0, z: 0 };
    this.defences = new Map(line.map((b) => {
      const joins = joinsOf(b, (x, z) => at.get(`${x},${z}`), middle);
      return [b.id, { joins, key: joinsKey(joins) }];
    }));
    const sound = line.filter((b) => isWall(b.kind) && this.isPlainWall(b)).map((b) => ({ b, ...this.defences.get(b.id)!, y: this.baseHeight(b) }));
    this.taken = new Set([...buildings.values()].filter((b) => !isLow(b.kind) && !isField(b.kind)).flatMap((b) => Array.from({ length: b.w * b.d }, (_, i) => `${b.x + (i % b.w)},${b.z + Math.floor(i / b.w)}`)));
    if (this.walls.update(sound, this.guest ? 6 : 400)) this.defenceKey = key;
  }

  /** Lookouts and gate guards. `foes` decides whether the gates are shut and where the arrows go. */
  watch(foes: readonly { x: number; z: number }[], dt: number): Unit[] {
    this.alarm = foes.length > 0;
    const posts = [...this.defences].flatMap(([id, { joins }]) => {
      const b = this.town.buildings.get(id);
      return b && b.kind in LOOKOUT ? [{ b, joins }] : [];
    });
    return this.guards.people(posts, (b) => this.baseHeight(b), (x, z) => this.ground.footingAt(x, z), foes, this.alarm, dt, (x, z) => {
      const tile = `${Math.floor(x)},${Math.floor(z)}`;
      return !this.taken.has(tile) || posts.some(({ b }) => `${b.x},${b.z}` === tile);
    });
  }

  /** The two leaves of a gate, and the way they turn. */
  private hang(model: THREE.Group, joins: Joins): Doors {
    const m = new Builder();
    doorLeaf(m);
    const frame = new THREE.Group();
    const turn = gateTurn(joins);
    // They hang on the outer side and open inwards.
    const outer = turn ? joins.out[0] : joins.out[1];
    frame.rotation.y = turn + (outer < 0 ? Math.PI : 0);
    const leaves = [-1, 1].map((s) => {
      const leaf = m.group(this.materials);
      leaf.position.set(s * DOOR.half, 0, DOOR.at);
      frame.add(leaf);
      return leaf;
    });
    model.add(frame);
    const doors = { leaves, open: 1 };
    this.turnLeaves(doors);
    return doors;
  }

  private turnLeaves({ leaves, open }: Doors) {
    const angle = open * open * (3 - 2 * open) * Math.PI * 0.48;
    leaves[0].rotation.y = angle;
    leaves[1].rotation.y = Math.PI - angle;
  }

  /** Open by day, closed at night and when raiders come, but never in front of the city's own people. */
  private swing(doors: Doors, b: Building, dt: number, night: number) {
    const open = (night < 0.6 && !this.alarm) || this.passing(b.x + 0.5, b.z + 0.5);
    const next = Math.min(1, Math.max(0, doors.open + (open ? 1.6 : -0.7) * dt));
    if (next === doors.open) return;
    doors.open = next;
    this.turnLeaves(doors);
  }

  /** `night` is 0 by day and 1 when it is dark: then lamps shine in the houses and fires burn in front of them. */
  update(dt = 0, night = 0, wind = 0.5) {
    const { buildings } = this.town;
    this.spin += dt * (0.5 + wind);
    if (!this.guest) {
      this.materials.dark.emissive.set('#ff9436').multiplyScalar(night * 0.85);
      breeze.value = (breeze.value + dt * (0.6 + wind * 0.8)) % 1000;
      air.value = breeze.value;
      // The ripples of all reservoirs drift with the wind.
      this.materials.tank.normalMap!.offset.set(this.spin * 0.035, this.spin * 0.022);
    }
    this.updateFires(night);
    for (const [id, view] of this.views) {
      const b = buildings.get(id);
      if (b && !this.isPlainWall(b)) continue;
      this.drop(view);
      this.views.delete(id);
    }
    this.updateWalls();
    if (!this.guest) this.ground.decks = [...buildings.values()].filter((b) => b.kind === 'bridge' && b.progress >= 1);
    let fresh = 0;
    const started = performance.now();
    for (const b of buildings.values()) {
      if (this.isPlainWall(b)) continue;
      const key = `${this.stateOf(b)}${b.level}${b.fertile}${b.kind === 'center' ? this.town.age : ''}${b.graves === undefined ? '' : Math.min(MOST_GRAVES, b.graves)}${this.defences.get(b.id)?.key ?? ''}${b.kind === 'palace' ? this.town.court?.state.rooms.join() ?? '' : ''}`;
      let view = this.views.get(b.id);
      if (!view || view.key !== key) {
        // Several at once would hold up the picture, so the rest wait for the next one. Only a city that is just being loaded appears whole.
        if (this.guest ? ++fresh > 2 : this.settled && ++fresh > 1 && performance.now() - started > 6) continue;
        if (view) this.drop(view);
        view = this.create(b, key);
        this.views.set(b.id, view);
      }
      view.model.visible = b.progress > 0;
      if (view.site) view.site.update(b.progress < 1 ? b.progress : b.upgrading ?? 0);
      // Only the heaps of earth beside a new canal grow.
      else if (b.kind === 'canal') view.model.scale.y = 0.2 + b.progress * 0.8;
      view.plot.visible = b.progress < 1 && b.kind !== 'dock' && b.kind !== 'bridge';
      view.badge.visible = b.progress < 1 || (b.hp < 100 && !b.fire) || (b.kind === 'palace' && !!this.town.court?.state.works);
      view.badge.position.y = BuildingView.height(b) + 0.7;
      if (view.doors) this.swing(view.doors, b, dt, night);
      if (view.crops) this.grow(view.crops, b);
      if (view.tank) {
        const level = b.progress < 1 ? 0 : b.water ?? 0;
        view.tank.visible = level > 0.01;
        view.tank.position.y = TANK.bed + (TANK.full - TANK.bed) * level;
      }
      if (view.sails) {
        view.sails.rotation.z = this.spin;
        view.sails.visible = b.progress > 0.9;
      }
    }
    this.settled = true;
  }

  /** Fires that burn outside the houses: the hearth of the evening, or a feast. */
  open: Blaze[] = [];

  /** Every fire with real flames: those, the camps of the army, and whatever has caught fire. */
  blazes(night: number): Blaze[] {
    const list = [...this.open];
    for (const b of this.town.buildings.values()) {
      if (b.kind === 'camp' && b.progress >= 1 && night > 0.03) list.push({ x: b.x + b.w / 2 + CAMPFIRE[0], z: b.z + b.d / 2 + CAMPFIRE[1], y: 0.08, size: 0.75 });
      if (!b.fire) continue;
      const high = BuildingView.height(b);
      const n = Math.min(LICKS.length, 2 + Math.round(b.fire * 5));
      for (let i = 0; i < n; i++) {
        const [u, v, h] = LICKS[i];
        list.push({ x: b.x + b.w * u, z: b.z + b.d * v, y: high * h * 0.9, size: (0.5 + b.fire * 1.1) * (0.8 + noise(b.id, i, 512) * 0.5) * Math.min(1.5, 0.6 + Math.max(b.w, b.d) * 0.12) });
      }
    }
    return list;
  }

  /** A warm glow on the ground at each doorstep, and a flame in it. */
  private updateFires(night: number) {
    const lit = night > 0.03;
    this.glow.visible = this.flames.visible = lit;
    const whose = this.guest ? 'guest' : 'own';
    if (!lit) {
      setFires(whose, []);
      return;
    }
    const fires: THREE.Vector4[] = [];
    let n = 0;
    let glows = 0;
    const flicker = this.spin * 9;
    const live = (id: number) => 0.9 + Math.sin(flicker + id * 2.1) * 0.06 + Math.sin(flicker * 2.7 + id) * 0.05;
    const glow = (x: number, z: number, id: number, size: number) => {
      if (glows < MAX_FIRES) this.glow.setMatrixAt(glows++, this.place.makeScale(live(id) * size, 1, live(id) * size).setPosition(x, this.ground.heightAt(x, z) + 0.05, z));
    };
    const flame = (x: number, y: number, z: number, id: number, size: number) => {
      fires.push(new THREE.Vector4(x, y + 0.25, z, (0.65 + size * 0.5) * live(id)));
      if (n < MAX_FIRES) this.flames.setMatrixAt(n++, this.place.makeScale(size, live(id) * 1.1 * size, size).setPosition(x, y, z));
    };
    for (const b of this.town.buildings.values()) {
      if (b.progress < 1) continue;
      const at = FIRES[b.kind];
      if (at) {
        const x = b.x + b.w * at[0];
        const z = b.z + b.d + at[1];
        glow(x, z, b.id, 1);
        flame(x, this.ground.heightAt(x, z), z, b.id, 1);
      } else if (b.kind === 'gate') {
        const [x, y, z] = [b.x + 0.5, this.baseHeight(b), b.z + 0.5];
        const turned = gateTurn(this.defences.get(b.id)?.joins ?? ALONE);
        for (const e of [-1, 1]) {
          glow(x + (turned ? e * 0.95 : 0), z + (turned ? 0 : e * 0.95), b.id + e, 0.95);
          for (const s of [-0.46, 0.46]) flame(x + (turned ? e * 0.7 : s), y + 1.27, z + (turned ? s : e * 0.7), b.id + e + s * 3, 0.55);
        }
      } else if (b.kind === 'tower' || b.kind === 'woodTower') {
        const [x, z] = [b.x + 0.5, b.z + 0.5];
        flame(x - 0.33, this.baseHeight(b) + LOOKOUT[b.kind] + 0.1, z + 0.33, b.id, 0.55);
        glow(x - 0.4, z + 0.9, b.id, 0.9);
      }
    }
    for (const f of this.blazes(night)) {
      // The small flames of a great fire add no light of their own.
      if (f.wood === 0) continue;
      glow(f.x, f.z, f.x, Math.min(1.5, 0.9 + f.size * 0.6));
      fires.push(new THREE.Vector4(f.x, this.ground.heightAt(f.x, f.z) + (f.y ?? 0) + 0.4 * f.size, f.z, Math.min(1.3, 0.85 + f.size * 0.4) * live(f.x)));
    }
    setFires(whose, fires);
    this.glow.count = glows;
    this.flames.count = n;
    this.glow.instanceMatrix.needsUpdate = this.flames.instanceMatrix.needsUpdate = true;
    this.glow.material.opacity = night * 0.6;
  }

  /** Free textures and materials that the scene walk cannot see. */
  dispose() {
    // A guest only borrows the surfaces.
    for (const m of [...(this.guest ? [] : Object.values(this.materials)), this.hammer]) {
      (m as THREE.MeshLambertMaterial).map?.dispose();
      (m as THREE.MeshLambertMaterial).normalMap?.dispose();
      m.dispose();
    }
    for (const p of Object.values(this.plants)) p.dispose();
    this.mill.dispose();
  }

  private drop({ root, site }: { root: THREE.Group; site?: Site }) {
    this.group.remove(root);
    site?.dispose();
    root.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) {
        o.dispose();
        (o.material as THREE.Material).dispose(); // Crops own their material; the rest is shared.
      }
      else if (o instanceof THREE.Mesh && o.geometry !== this.mill) o.geometry.dispose();
    });
  }

  /** Bare after sowing, then green shoots, then ripe plants that vanish row by row as they are picked. */
  private grow(plants: THREE.InstancedMesh, b: Building) {
    const crop = b.crop!;
    const total = plants.instanceMatrix.count;
    const material = plants.material as THREE.MeshLambertMaterial;
    plants.visible = b.progress >= 1 && crop.stage !== 'sow';
    if (crop.stage === 'ripe') {
      plants.count = Math.ceil((total * crop.food) / CROPS[b.kind]!.food);
      plants.scale.y = 1;
      material.color.set('#ffffff');
    } else {
      plants.count = total;
      plants.scale.y = 0.12 + crop.progress * 0.88;
      material.color.set('#7fae4a').lerp(new THREE.Color('#ffffff'), Math.max(0, crop.progress * 2 - 1));
    }
  }

  static height(b: { kind: BuildingKind; level: number }): number {
    return heightOf(b);
  }

  bounds(b: Building, out: THREE.Box3): THREE.Box3 {
    const y = this.baseHeight(b);
    out.min.set(b.x, y - 0.3, b.z);
    out.max.set(b.x + b.w, y + Math.max(0.15, BuildingView.height(b) * (isField(b.kind) ? 0.4 : isLow(b.kind) || b.progress >= 1 ? 1 : 0.35 + b.progress * 0.65)), b.z + b.d);
    return out;
  }

  /** Small pictures of every building for the menu, drawn once with the real models. */
  thumbnails(renderer: THREE.WebGLRenderer, size = 112): Record<BuildingKind, string> {
    const target = new THREE.WebGLRenderTarget(size, size, { samples: 4 });
    const scene = new THREE.Scene();
    const sun = new THREE.DirectionalLight('#fff0d4', 2.8);
    sun.position.set(-3, 5, 2);
    scene.add(sun, new THREE.HemisphereLight('#dfeaf2', '#8a7350', 1.7));
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 60);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const context = canvas.getContext('2d')!;
    const pixels = new Uint8Array(size * size * 4);
    const pictures = {} as Record<BuildingKind, string>;
    const gamma = Uint8ClampedArray.from({ length: 256 }, (_, i) => 255 * (i / 255) ** (1 / 2.2));
    for (const kind of Object.keys(BUILDINGS) as BuildingKind[]) {
      const { w, d } = BUILDINGS[kind];
      const sample = {
        id: -1, kind, x: 0, z: 0, w, d, level: 1, progress: 1, hp: 100, fertile: false, water: 0.85,
        crop: isField(kind) ? { stage: 'ripe', progress: 0, food: CROPS[kind]!.food } : null,
      } as unknown as Building;
      const { root, plot, badge, crops } = this.create(sample, '');
      this.group.remove(root);
      plot.visible = badge.visible = false;
      if (crops) this.grow(crops, sample);
      root.position.set(0, 0, 0);
      scene.add(root);
      const h = BuildingView.height({ kind, level: 1 });
      const reach = Math.max((w + d) * 0.38, h * 0.62 + (w + d) * 0.16);
      camera.left = camera.bottom = -reach;
      camera.right = camera.top = reach;
      camera.updateProjectionMatrix();
      camera.position.set(-10, 9 + h / 2, 10);
      camera.lookAt(0, h * 0.42, 0);
      renderer.setRenderTarget(target);
      renderer.setClearColor(0x000000, 0);
      renderer.clear();
      renderer.render(scene, camera);
      renderer.readRenderTargetPixels(target, 0, 0, size, size, pixels);
      const image = context.createImageData(size, size);
      for (let i = 0; i < size * size; i++) {
        const from = ((size - 1 - Math.floor(i / size)) * size + (i % size)) * 4;
        for (let k = 0; k < 3; k++) image.data[i * 4 + k] = gamma[pixels[from + k]];
        image.data[i * 4 + 3] = pixels[from + 3];
      }
      context.putImageData(image, 0, 0);
      pictures[kind] = canvas.toDataURL();
      scene.remove(root);
      this.drop({ root });
    }
    renderer.setRenderTarget(null);
    target.dispose();
    return pictures;
  }

  private baseHeight(b: Building): number {
    if (b.kind === 'bridge' || b.kind === 'dock') return 0;
    if (b.kind === 'burialGround') {
      // Low and flat: on a slope the ground would cover the graves.
      let top = -Infinity;
      for (let z = b.z; z <= b.z + b.d; z++) for (let x = b.x; x <= b.x + b.w; x++) top = Math.max(top, this.ground.heightAt(x, z));
      return top;
    }
    return this.ground.heightAt(b.x + b.w / 2, b.z + b.d / 2);
  }

  private create(b: Building, key: string) {
    const joins = (key && this.defences.get(b.id)?.joins) || ALONE;
    const root = new THREE.Group();
    root.position.set(b.x + b.w / 2, this.baseHeight(b), b.z + b.d / 2);
    const model = buildModel(b, this.materials, key ? this.town.age : 2, joins, key ? this.town.court?.state.rooms : undefined);
    const turned = b.kind === 'dock' && this.waterSide(b) < 0;
    if (turned) model.rotation.y = Math.PI;
    const plot = new THREE.Mesh(new THREE.BoxGeometry(b.w - 0.1, 0.3, b.d - 0.1).translate(0, -0.1, 0), this.materials.tilled);
    plot.receiveShadow = true;
    const badge = new THREE.Sprite(this.hammer);
    badge.scale.setScalar(0.75);
    badge.renderOrder = 5;
    root.add(model, plot, badge);
    let crops: THREE.InstancedMesh | undefined;
    if (isField(b.kind)) {
      const spacing = b.kind === 'farm' ? { x: 0.33, z: 0.45 } : b.kind === 'cottonField' ? { x: 0.44, z: 0.5 } : { x: 0.42, z: 0.42 };
      const cols = Math.floor((b.w - 0.3) / spacing.x);
      const rows = Math.floor((b.d - 0.3) / spacing.z) + 1;
      crops = new THREE.InstancedMesh(this.plants[b.kind as 'farm' | 'garden' | 'cottonField'], this.materials.crop.clone(), rows * cols);
      const matrix = new THREE.Matrix4();
      for (let i = 0; i < rows * cols; i++) {
        const row = Math.floor(i / cols);
        const col = i % cols;
        const size = 0.85 + noise(i, 2, 4) * 0.35;
        matrix.makeRotationY(i * 1.3).scale(new THREE.Vector3(size, size, size));
        matrix.setPosition((col - (cols - 1) / 2) * spacing.x + noise(i, 1, 4) * 0.1, 0, (row - (rows - 1) / 2) * spacing.z);
        crops.setMatrixAt(i, matrix);
      }
      crops.position.y = 0.1;
      crops.castShadow = true;
      root.add(crops);
    }
    let sails: THREE.Mesh | undefined;
    if (b.kind === 'windmill') {
      sails = new THREE.Mesh(this.mill, this.materials.paint);
      sails.castShadow = true;
      // They face the player.
      const axle = new THREE.Group();
      axle.position.set(...SAILS_AT);
      axle.rotation.y = -Math.PI / 4;
      axle.add(sails);
      model.add(axle);
    }
    const doors = b.kind === 'gate' ? this.hang(model, joins) : undefined;
    let tank: THREE.Mesh | undefined;
    if (b.kind === 'reservoir') {
      const [w, d] = [b.w - 0.9, b.d - 0.9];
      const surface = new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2);
      const { uv } = surface.attributes;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w * 0.4, uv.getY(i) * d * 0.4);
      tank = new THREE.Mesh(surface, this.materials.tank);
      tank.position.y = TANK.bed + (TANK.full - TANK.bed) * (b.water ?? 0);
      tank.receiveShadow = true;
      model.add(tank);
    }
    let site: Site | undefined;
    const state = key && this.stateOf(b);
    if (state === 'better' || (state === 'site' && !isField(b.kind) && b.kind !== 'canal')) {
      site = new Site(b, state === 'site' ? model : null, root.position.y, this.materials, turned ? -1 : 1);
      root.add(site.group);
    }
    this.group.add(root);
    return { key, root, model, plot, badge, crops, sails, tank, doors, site };
  }

  /** 1 when the water lies on the right of a landing, -1 when on the left. */
  private waterSide(b: Building): number {
    if (b.id < 0) return 1;
    const low = (x: number) => this.ground.heightAt(x, b.z + b.d / 2);
    return low(b.x + b.w) <= low(b.x) ? 1 : -1;
  }
}

/** Tinted footprints that follow the pointer while choosing a place. */
export class Ghost {
  readonly mesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.45, depthWrite: false }),
    200,
  );
  private matrix = new THREE.Matrix4();
  private color = new THREE.Color();

  constructor(private ground: Ground) {
    this.mesh.frustumCulled = false;
    this.mesh.setColorAt(0, this.color);
    this.hide();
  }

  show(kind: BuildingKind, tiles: { x: number; z: number; w: number; d: number; ok: boolean }[]) {
    const h = Math.max(0.2, BuildingView.height({ kind, level: 1 }) * 0.6);
    tiles.slice(0, 200).forEach(({ x, z, w, d, ok }, i) => {
      this.matrix.makeScale(w, h, d).setPosition(x + w / 2, Math.max(0, this.ground.heightAt(x + w / 2, z + d / 2)) + 0.03, z + d / 2);
      this.mesh.setMatrixAt(i, this.matrix);
      this.mesh.setColorAt(i, this.color.set(ok ? '#9fd66b' : '#e0563c'));
    });
    this.mesh.count = Math.min(200, tiles.length);
    this.mesh.visible = true;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
  }

  hide() {
    this.mesh.visible = false;
  }
}
