import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BUILDINGS, type BuildingKind, CROPS, isLine, isLow } from '../sim/defs';
import { noise } from '../sim/rng';
import { type Building, isField, type World } from '../sim/world';
import type { Ground } from './scenery';
import type { Graphics } from '../storage';
import { buildModel, heightOf, makeMaterials, refine, SAILS_AT, sails, stoneWallShape, streetShape, woodWallShape } from './buildingModels';
import { Site } from './construction';
import { paint, tint } from './textures';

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
const MAX_FIRES = 80;
/** Where a fire burns at night: a share of the width, and steps in front of the building. */
const FIRES: Partial<Record<BuildingKind, readonly [number, number]>> = {
  center: [0.2, 0.55], house: [0.85, 0.5], guardhouse: [0.5, 0.45], market: [0.5, 0.5], temple: [0.75, 0.4], kiln: [0.3, 0.35], granary: [0.75, 0.4], storehouse: [0.2, 0.4], tradingYard: [0.2, 0.4], gate: [1.3, 0.3], tower: [0.5, 0.4], cattleShed: [0.75, 0.4],
};

/** Draws each building as one merged mesh per material, and keeps them in step with the world. */
export class BuildingView {
  readonly group = new THREE.Group();
  private views = new Map<number, { key: string; root: THREE.Group; model: THREE.Group; plot: THREE.Mesh; badge: THREE.Sprite; crops?: THREE.InstancedMesh; sails?: THREE.Mesh; site?: Site }>();
  private spin = 0;
  private place = new THREE.Matrix4();
  private glow: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private flames: THREE.InstancedMesh;
  private materials = makeMaterials();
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
  private walls = {
    wall: { mesh: new THREE.InstancedMesh(stoneWallShape(), this.materials.stone, MAX_WALLS), key: '' },
    woodWall: { mesh: new THREE.InstancedMesh(woodWallShape(), this.materials.planks, MAX_WALLS), key: '' },
  };
  /** So are finished streets. Each is one or a few meshes, one for each material. */
  private streets = {
    road: { meshes: this.streetMeshes(false), key: '' },
    drain: { meshes: this.streetMeshes(true), key: '' },
  };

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
      const drained = (x: number, z: number) => (this.world.streetAt(x, z) === 2 ? 1 : 0);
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
    private world: World,
    private ground: Ground,
  ) {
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
    for (const { mesh } of Object.values(this.walls)) {
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.count = 0;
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
    const plain = [...this.world.buildings.values()].filter((b) => this.isPlainWall(b));
    this.updateStreets(plain);
    const matrix = new THREE.Matrix4();
    for (const kind of ['wall', 'woodWall'] as const) {
      const mine = plain.filter((b) => b.kind === kind).slice(0, MAX_WALLS);
      const key = mine.map((b) => b.id).join();
      const { mesh } = this.walls[kind];
      if (key === this.walls[kind].key) continue;
      this.walls[kind].key = key;
      mine.forEach((b, i) => mesh.setMatrixAt(i, matrix.makeTranslation(b.x + 0.5, this.baseHeight(b), b.z + 0.5)));
      mesh.count = mine.length;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  /** `night` is 0 by day and 1 when it is dark: then lamps shine in the houses and fires burn in front of them. */
  update(dt = 0, night = 0, wind = 0.5) {
    const { buildings } = this.world;
    this.spin += dt * (0.5 + wind);
    this.materials.dark.emissive.set('#ff9436').multiplyScalar(night * 0.85);
    this.updateFires(night);
    for (const [id, view] of this.views) {
      const b = buildings.get(id);
      if (b && !this.isPlainWall(b)) continue;
      this.drop(view);
      this.views.delete(id);
    }
    this.updateWalls();
    this.ground.decks = [...buildings.values()].filter((b) => b.kind === 'bridge' && b.progress >= 1);
    for (const b of buildings.values()) {
      if (this.isPlainWall(b)) continue;
      const key = `${this.stateOf(b)}${b.level}${b.fertile}${b.kind === 'center' ? this.world.progress.state.age : ''}`;
      let view = this.views.get(b.id);
      if (!view || view.key !== key) {
        if (view) this.drop(view);
        view = this.create(b, key);
        this.views.set(b.id, view);
      }
      view.model.visible = b.progress > 0;
      if (view.site) view.site.update(b.progress < 1 ? b.progress : b.upgrading ?? 0);
      // Only the heaps of earth beside a new canal grow.
      else if (b.kind === 'canal') view.model.scale.y = 0.2 + b.progress * 0.8;
      view.plot.visible = b.progress < 1 && b.kind !== 'dock' && b.kind !== 'bridge';
      view.badge.visible = b.progress < 1 || b.hp < 100;
      view.badge.position.y = BuildingView.height(b) + 0.7;
      if (view.crops) this.grow(view.crops, b);
      if (view.sails) {
        view.sails.rotation.z = this.spin;
        view.sails.visible = b.progress > 0.9;
      }
    }
  }

  /** A warm glow on the ground at each doorstep, and a flame in it. */
  private updateFires(night: number) {
    const lit = night > 0.03;
    this.glow.visible = this.flames.visible = lit;
    if (!lit) return;
    let n = 0;
    const flicker = this.spin * 9;
    for (const b of this.world.buildings.values()) {
      const at = FIRES[b.kind];
      if (!at || b.progress < 1 || n >= MAX_FIRES) continue;
      const x = b.x + b.w * at[0];
      const z = b.z + b.d + at[1];
      const y = this.ground.heightAt(x, z);
      const live = 0.9 + Math.sin(flicker + b.id * 2.1) * 0.06 + Math.sin(flicker * 2.7 + b.id) * 0.05;
      this.glow.setMatrixAt(n, this.place.makeScale(live, 1, live).setPosition(x, y + 0.05, z));
      this.flames.setMatrixAt(n++, this.place.makeScale(1, live * 1.1, 1).setPosition(x, y, z));
    }
    this.glow.count = this.flames.count = n;
    this.glow.instanceMatrix.needsUpdate = this.flames.instanceMatrix.needsUpdate = true;
    this.glow.material.opacity = night * 0.6;
  }

  /** Free textures and materials that the scene walk cannot see. */
  dispose() {
    for (const m of [...Object.values(this.materials), this.hammer]) {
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
        id: -1, kind, x: 0, z: 0, w, d, level: 1, progress: 1, hp: 100, fertile: false,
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
    return this.ground.heightAt(b.x + b.w / 2, b.z + b.d / 2);
  }

  private create(b: Building, key: string) {
    const root = new THREE.Group();
    root.position.set(b.x + b.w / 2, this.baseHeight(b), b.z + b.d / 2);
    const model = buildModel(b, this.materials, key ? this.world.progress.state.age : 2);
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
    let site: Site | undefined;
    const state = key && this.stateOf(b);
    if (state === 'better' || (state === 'site' && !isField(b.kind) && b.kind !== 'canal')) {
      site = new Site(b, state === 'site' ? model : null, root.position.y, this.materials, turned ? -1 : 1);
      root.add(site.group);
    }
    this.group.add(root);
    return { key, root, model, plot, badge, crops, sails, site };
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
