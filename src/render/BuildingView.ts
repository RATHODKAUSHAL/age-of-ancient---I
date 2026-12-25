import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BUILDINGS, type BuildingKind, YEAR } from '../sim/defs';
import { noise } from '../sim/rng';
import type { Building, World } from '../sim/world';
import type { Ground } from './scenery';

function paint(size: number, draw: (c: CanvasRenderingContext2D) => void): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  draw(canvas.getContext('2d')!);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function bricks(hue: number, saturation: number, light: number): THREE.Texture {
  return paint(128, (c) => {
    c.fillStyle = `hsl(${hue + 6} ${saturation * 0.6}% ${light}%)`;
    c.fillRect(0, 0, 128, 128);
    for (let row = 0; row < 8; row++) {
      for (let col = -1; col < 4; col++) {
        // Wrap the half brick at the edge so the pattern repeats without a seam.
        const shade = noise((col + 4) % 4, row, 9);
        c.fillStyle = `hsl(${hue + shade * 8} ${saturation + shade * 8}% ${light - 2 + shade * 10}%)`;
        c.fillRect(col * 32 + (row % 2) * 16 + 1, row * 16 + 1, 30, 14);
      }
    }
  });
}

/** Fine strokes: upright for reed walls and thatch, scattered for mud plaster. */
function strokes(base: string, hue: number, light: number, upright: boolean): THREE.Texture {
  return paint(128, (c) => {
    c.fillStyle = base;
    c.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 420; i++) {
      const a = noise(i, 0, 21);
      const b = noise(i, 7, 22);
      c.fillStyle = `hsl(${hue + a * 8} 38% ${light + (b - 0.5) * 26}% / 0.5)`;
      if (upright) c.fillRect(Math.floor(a * 64) * 2, b * 128 - 24, 2, 48);
      else c.fillRect(a * 124, b * 126, 4 + a * 5, 2);
    }
    if (upright) {
      c.fillStyle = 'rgb(80 52 28 / 0.45)';
      c.fillRect(0, 40, 128, 3);
      c.fillRect(0, 104, 128, 3);
    }
  });
}

const FACES = (w: number, h: number, d: number) => [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];

/** One tile of wall with a battered foot and a single merlon, so neighbours join up. */
function wallShape(): THREE.BufferGeometry {
  return mergeGeometries([
    new THREE.BoxGeometry(1, 1.35, 0.98).translate(0, 0.35, 0),
    new THREE.BoxGeometry(0.55, 0.24, 0.55).translate(0, 1.14, 0),
  ]);
}

/** Draws each building as one merged mesh per material, and keeps them in step with the world. */
export class BuildingView {
  readonly group = new THREE.Group();
  private views = new Map<number, { key: string; root: THREE.Group; model: THREE.Group; plot: THREE.Mesh; badge: THREE.Sprite; crops?: THREE.InstancedMesh }>();
  private materials = {
    brick: new THREE.MeshLambertMaterial({ map: bricks(17, 42, 52) }),
    mud: new THREE.MeshLambertMaterial({ map: strokes('#b8936a', 32, 62, false) }),
    mudbrick: new THREE.MeshLambertMaterial({ map: bricks(30, 34, 60) }),
    paving: new THREE.MeshLambertMaterial({ map: bricks(32, 26, 66) }),
    reed: new THREE.MeshLambertMaterial({ map: strokes('#b99a5e', 40, 56, true) }),
    thatch: new THREE.MeshLambertMaterial({ map: strokes('#c9ad6c', 42, 66, true) }),
    timber: new THREE.MeshLambertMaterial({ color: '#7a5434' }),
    dark: new THREE.MeshLambertMaterial({ color: '#3a281c' }),
    pot: new THREE.MeshLambertMaterial({ color: '#a4553a' }),
    soil: new THREE.MeshLambertMaterial({ color: '#8d6b45' }),
    fertile: new THREE.MeshLambertMaterial({ color: '#5c4630' }),
    crop: new THREE.MeshLambertMaterial({ color: '#ffffff' }),
    water: new THREE.MeshPhongMaterial({ color: '#3f97a3', shininess: 80 }),
    plot: new THREE.MeshLambertMaterial({ color: '#a99a7c' }),
  };
  private cropShape = new THREE.ConeGeometry(0.11, 0.55, 4).translate(0, 0.27, 0);
  private cropColor = new THREE.Color();
  private hammer = new THREE.SpriteMaterial({
    depthTest: false,
    map: paint(64, (c) => {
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
  private walls = new THREE.InstancedMesh(wallShape(), this.materials.brick, 1500);
  private wallKey = '';

  constructor(
    private world: World,
    private ground: Ground,
  ) {
    this.walls.castShadow = this.walls.receiveShadow = true;
    this.walls.frustumCulled = false;
    this.walls.count = 0;
    this.group.add(this.walls);
  }

  private isPlainWall(b: Building): boolean {
    return b.kind === 'wall' && b.progress >= 1 && b.hp >= 100;
  }

  private updateWalls() {
    const plain = [...this.world.buildings.values()].filter((b) => this.isPlainWall(b)).slice(0, 1500);
    const key = plain.map((b) => b.id).join();
    if (key === this.wallKey) return;
    this.wallKey = key;
    const matrix = new THREE.Matrix4();
    plain.forEach((b, i) => this.walls.setMatrixAt(i, matrix.makeTranslation(b.x + 0.5, this.baseHeight(b), b.z + 0.5)));
    this.walls.count = plain.length;
    this.walls.instanceMatrix.needsUpdate = true;
  }

  update() {
    const { buildings } = this.world;
    for (const [id, view] of this.views) {
      const b = buildings.get(id);
      if (b && !this.isPlainWall(b)) continue;
      this.drop(view.root);
      this.views.delete(id);
    }
    this.updateWalls();
    for (const b of buildings.values()) {
      if (this.isPlainWall(b)) continue;
      const key = `${b.level}${b.fertile}`;
      let view = this.views.get(b.id);
      if (!view || view.key !== key) {
        if (view) this.drop(view.root);
        view = this.create(b, key);
        this.views.set(b.id, view);
      }
      view.model.visible = b.progress > 0;
      view.model.scale.y = b.kind === 'farm' ? 1 : Math.max(0.04, b.progress);
      view.plot.visible = b.progress < 1;
      view.badge.visible = b.progress < 1 || b.hp < 100;
      view.badge.position.y = BuildingView.height(b) + 0.7;
      if (view.crops) this.grow(view.crops, b);
    }
  }

  /** Free textures and materials that the scene walk cannot see. */
  dispose() {
    for (const m of [...Object.values(this.materials), this.hammer]) {
      (m as THREE.MeshLambertMaterial).map?.dispose();
      m.dispose();
    }
    this.cropShape.dispose();
  }

  private drop(root: THREE.Group) {
    this.group.remove(root);
    root.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) {
        o.dispose();
        (o.material as THREE.Material).dispose(); // Crops own their material; the rest is shared.
      }
      else if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
  }

  /** Crops sprout after the flood, ripen to gold and are cut before the next one. */
  private grow(crops: THREE.InstancedMesh, b: Building) {
    const season = (this.world.seconds % YEAR) / YEAR;
    crops.visible = b.progress >= 1;
    crops.scale.y = 0.35 + Math.min(1, season * 1.7) * 0.85;
    this.cropColor.set('#7c8f3c').lerp(new THREE.Color('#d8b04a'), Math.min(1, Math.max(0, season * 2 - 0.5)));
    (crops.material as THREE.MeshLambertMaterial).color.copy(this.cropColor);
  }

  static height(b: { kind: BuildingKind; level: number }): number {
    return { storehouse: 1.8, house: [1.4, 1.75, 2.3][b.level - 1], farm: 0.4, brickyard: 1, kiln: 1.5, tradingYard: 1.5, guardhouse: 1.8, tower: 3, wall: 1.25, gate: 1.9, well: 0.6, granary: 1.9, greatBath: 1.8 }[b.kind];
  }

  bounds(b: Building, out: THREE.Box3): THREE.Box3 {
    const y = this.baseHeight(b);
    out.min.set(b.x, y - 0.3, b.z);
    out.max.set(b.x + b.w, y + Math.max(0.15, BuildingView.height(b) * (b.kind === 'farm' ? 0.4 : b.progress)), b.z + b.d);
    return out;
  }

  private baseHeight(b: Building): number {
    return this.ground.heightAt(b.x + b.w / 2, b.z + b.d / 2);
  }

  private create(b: Building, key: string) {
    const root = new THREE.Group();
    root.position.set(b.x + b.w / 2, this.baseHeight(b), b.z + b.d / 2);
    const model = this.model(b);
    const plot = new THREE.Mesh(new THREE.BoxGeometry(b.w - 0.1, 0.3, b.d - 0.1).translate(0, -0.1, 0), this.materials.plot);
    plot.receiveShadow = true;
    const badge = new THREE.Sprite(this.hammer);
    badge.scale.setScalar(0.75);
    badge.renderOrder = 5;
    root.add(model, plot, badge);
    let crops: THREE.InstancedMesh | undefined;
    if (b.kind === 'farm') {
      const rows = 8;
      crops = new THREE.InstancedMesh(this.cropShape, this.materials.crop.clone(), rows * 11);
      const matrix = new THREE.Matrix4();
      for (let i = 0; i < rows * 11; i++) {
        const row = Math.floor(i / 11);
        const col = i % 11;
        matrix.makeRotationY(i * 1.3).setPosition((col - 5) * 0.33 + noise(i, 1, 4) * 0.12, 0, (row - 3.5) * 0.45);
        crops.setMatrixAt(i, matrix);
      }
      crops.position.y = 0.1;
      crops.castShadow = true;
      root.add(crops);
    }
    this.group.add(root);
    return { key, root, model, plot, badge, crops };
  }

  private model(b: Building): THREE.Group {
    type Material = keyof BuildingView['materials'];
    const parts = new Map<Material, THREE.BufferGeometry[]>();
    const put = (m: Material, g: THREE.BufferGeometry) => {
      const flat = g.index ? g.toNonIndexed() : g;
      const list = parts.get(m);
      if (list) list.push(flat);
      else parts.set(m, [flat]);
    };
    /** A box standing on height y, with its texture kept the same size on every face. */
    const box = (m: Material, w: number, h: number, d: number, x: number, y: number, z: number, tilt = 0) => {
      const g = new THREE.BoxGeometry(w, h, d);
      const { uv } = g.attributes;
      FACES(w, h, d).forEach(([u, v], f) => {
        for (let i = f * 4; i < f * 4 + 4; i++) uv.setXY(i, uv.getX(i) * u, uv.getY(i) * v);
      });
      put(m, g.rotateX(tilt).translate(x, y + h / 2, z));
    };
    const pot = (x: number, z: number, s = 1) =>
      put('pot', new THREE.SphereGeometry(0.15 * s, 8, 6).scale(1, 1.1, 1).translate(x, 0.14 * s, z));
    const w = b.w - 0.3;
    const d = b.d - 0.3;

    if (b.kind === 'house' && b.level === 1) {
      box('reed', w - 0.3, 1.35, d - 0.25, 0, -0.3, -0.05);
      box('thatch', w + 0.05, 0.12, d + 0.2, 0, 1.08, 0, 0.13);
      box('dark', 0.42, 0.75, 0.05, 0.3, 0, d / 2 - 0.16);
      for (const s of [-1, 1]) box('timber', 0.07, 1.05, 0.07, s * (w / 2 - 0.12), 0, d / 2 - 0.02);
      pot(-w / 2 + 0.35, d / 2 + 0.02);
      pot(-w / 2 + 0.62, d / 2 + 0.05, 0.8);
    } else if (b.kind === 'house' && b.level === 3) {
      // Two wings of baked brick around a small open court, with an upper room.
      box('brick', w, 0.4, d, 0, -0.3, 0);
      box('paving', w * 0.5, 0.03, d * 0.5, w * 0.2, 0.1, d * 0.22);
      box('brick', w, 1.35, d * 0.5, 0, 0.1, -d * 0.25);
      box('brick', w * 0.42, 1.35, d * 0.5, -w * 0.29, 0.1, d * 0.25);
      box('brick', w * 0.58, 0.55, 0.12, w * 0.21, 0.1, d / 2 - 0.06);
      box('brick', 0.12, 0.55, d * 0.5, w / 2 - 0.06, 0.1, d * 0.25);
      box('thatch', w - 0.2, 0.04, d * 0.5 - 0.15, 0, 1.45, -d * 0.25);
      box('thatch', w * 0.42 - 0.15, 0.04, d * 0.5 - 0.1, -w * 0.29, 1.45, d * 0.23);
      box('brick', w * 0.45, 0.75, d * 0.42, w * 0.22, 1.45, -d * 0.25);
      box('timber', w * 0.45 + 0.12, 0.08, d * 0.42 + 0.12, w * 0.22, 2.2, -d * 0.25);
      box('dark', 0.3, 0.4, 0.05, w * 0.22, 1.6, -d * 0.04);
      box('dark', 0.42, 0.85, 0.05, -w * 0.29, 0.1, d / 2 + 0.01);
      box('timber', 0.58, 0.08, 0.1, -w * 0.29, 0.95, d / 2 + 0.02);
      pot(w * 0.12, d * 0.3, 1.1);
      pot(w * 0.3, d * 0.34, 0.9);
    } else if (b.kind === 'house') {
      const h = 1.3 + noise(b.x, b.z, 3) * 0.2;
      box('mud', w, h + 0.3, d, 0, -0.3, 0);
      box('mudbrick', w + 0.06, 0.45, d + 0.06, 0, -0.3, 0);
      box('thatch', w - 0.2, 0.04, d - 0.2, 0, h, 0);
      for (const s of [-1, 1]) {
        box('mud', w, 0.14, 0.12, 0, h, s * (d / 2 - 0.06));
        box('mud', 0.12, 0.14, d - 0.24, s * (w / 2 - 0.06), h, 0);
      }
      for (let i = 0; i < 6; i++) box('timber', 0.07, 0.07, 0.16, (i - 2.5) * (w / 6.5), h - 0.16, d / 2 + 0.05);
      box('dark', 0.45, 0.82, 0.05, 0.35, 0, d / 2 + 0.01);
      box('timber', 0.6, 0.08, 0.1, 0.35, 0.82, d / 2 + 0.02);
      box('mud', 0.8, 0.4, 0.7, -w / 4, h, -d / 6);
      pot(-w / 2 + 0.25, d / 2 + 0.12, 1.1);
    } else if (b.kind === 'storehouse') {
      box('mudbrick', w, 0.55, d, 0, -0.3, 0);
      box('mud', w - 0.35, 1.2, d * 0.56, 0, 0.25, -d * 0.18);
      box('thatch', w - 0.1, 0.13, d * 0.72, 0, 1.5, -d * 0.18, 0.12);
      box('dark', 0.6, 0.85, 0.05, 0, 0.25, d * 0.105);
      for (const s of [-1, 1]) {
        box('timber', 0.09, 0.95, 0.09, s * (w / 2 - 0.2), 0.25, d / 2 - 0.15);
        for (let i = 0; i < 2; i++) box('thatch', 0.42, 0.3, 0.36, s * (0.72 + i * 0.03), 0.25 + i * 0.3, d * 0.27);
      }
      box('reed', w - 0.05, 0.06, d * 0.42, 0, 1.2, d * 0.3, 0.1);
      pot(0.2, d / 2 + 0.05, 1.2);
    } else if (b.kind === 'brickyard') {
      box('soil', w, 0.36, d, 0, -0.3, 0);
      for (let row = 0; row < 4; row++) {
        for (let col = 0; col < 5; col++) box('pot', 0.28, 0.1, 0.17, -w / 2 + 0.3 + col * 0.36, 0.06, d / 2 - 0.3 - row * 0.32);
      }
      for (let layer = 0; layer < 4; layer++) box('mudbrick', 0.75, 0.18, 0.6 - layer * 0.08, -w / 4, 0.06 + layer * 0.18, -d / 2 + 0.55);
      for (const [x, z] of [[0.15, -d / 2 + 0.2], [w / 2 - 0.15, -d / 2 + 0.2], [0.15, 0.1], [w / 2 - 0.15, 0.1]]) box('timber', 0.08, 0.95, 0.08, x, 0.05, z);
      box('thatch', w / 2 + 0.1, 0.1, d / 2 + 0.15, w / 4, 0.95, -d / 4, 0.1);
    } else if (b.kind === 'kiln') {
      box('soil', w, 0.36, d, 0, -0.3, 0);
      put('mudbrick', new THREE.CylinderGeometry(0.62, 0.8, 0.75, 14).translate(-0.5, 0.42, -0.45));
      put('mudbrick', new THREE.SphereGeometry(0.62, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.75, 1).translate(-0.5, 0.79, -0.45));
      put('dark', new THREE.CylinderGeometry(0.15, 0.17, 0.12, 10).translate(-0.5, 1.27, -0.45));
      box('dark', 0.36, 0.34, 0.1, -0.5, 0.06, 0.33);
      for (let i = 0; i < 6; i++) box('timber', 0.7, 0.1, 0.1, 0.8, 0.06 + Math.floor(i / 3) * 0.1, -1.05 + (i % 3) * 0.13);
      for (let i = 0; i < 9; i++) pot(-0.95 + (i % 5) * 0.42 + Math.floor(i / 5) * 0.2, 0.75 + Math.floor(i / 5) * 0.38, 0.95 + (i % 3) * 0.15);
      put('pot', new THREE.CylinderGeometry(0.2, 0.2, 0.06, 12).translate(0.85, 0.2, -0.1));
    } else if (b.kind === 'wall') {
      put('brick', wallShape());
    } else if (b.kind === 'gate') {
      for (const [x, z] of [[-0.41, -0.41], [0.41, -0.41], [-0.41, 0.41], [0.41, 0.41]]) box('brick', 0.18, 1.95, 0.18, x, -0.3, z);
      box('timber', 1.04, 0.14, 1.04, 0, 1.6, 0);
      box('brick', 1.04, 0.16, 1.04, 0, 1.74, 0);
    } else if (b.kind === 'tower') {
      box('brick', w + 0.1, 0.7, d + 0.1, 0, -0.3, 0);
      box('mudbrick', w - 0.2, 1.8, d - 0.2, 0, 0.4, 0);
      box('timber', w + 0.1, 0.12, d + 0.1, 0, 2.2, 0);
      for (const s of [-1, 1]) {
        box('mudbrick', w + 0.1, 0.35, 0.12, 0, 2.32, s * (d / 2));
        box('mudbrick', 0.12, 0.35, d - 0.02, s * (w / 2), 2.32, 0);
        for (const t of [-1, 1]) box('timber', 0.08, 0.85, 0.08, s * (w / 2 - 0.08), 2.32, t * (d / 2 - 0.08));
      }
      box('thatch', w + 0.35, 0.1, d + 0.35, 0, 3.1, 0, 0.08);
      box('dark', 0.45, 0.8, 0.05, 0, 0.4, d / 2 - 0.09);
    } else if (b.kind === 'guardhouse') {
      box('brick', w, 0.42, d, 0, -0.3, 0);
      box('mud', w, 1.45, d * 0.5, 0, 0.12, -d * 0.25);
      box('thatch', w - 0.2, 0.05, d * 0.5 - 0.2, 0, 1.57, -d * 0.25);
      for (let i = 0; i < 6; i++) box('mud', 0.36, 0.2, 0.14, (i - 2.5) * (w / 6), 1.57, -0.07);
      box('dark', 0.55, 0.9, 0.05, -w * 0.2, 0.12, 0.01);
      box('mudbrick', 0.14, 0.6, d * 0.5, w / 2 - 0.07, 0.12, d * 0.25);
      box('mudbrick', 0.14, 0.6, d * 0.5, -w / 2 + 0.07, 0.12, d * 0.25);
      // A rack of spears and a straw target in the drill yard.
      box('timber', 1.1, 0.06, 0.08, w * 0.24, 0.75, 0.25);
      for (let i = 0; i < 4; i++) box('timber', 0.04, 1.25, 0.04, w * 0.24 - 0.45 + i * 0.3, 0.12, 0.3, 0.1);
      put('thatch', new THREE.CylinderGeometry(0.32, 0.32, 0.14, 14).rotateX(Math.PI / 2).translate(-w * 0.25, 0.7, d / 2 - 0.3));
      box('timber', 0.07, 0.5, 0.07, -w * 0.25, 0.12, d / 2 - 0.4);
    } else if (b.kind === 'tradingYard') {
      box('paving', w, 0.42, d, 0, -0.3, 0);
      box('mudbrick', w, 0.5, 0.18, 0, 0.12, -d / 2 + 0.09);
      box('mudbrick', 0.18, 0.5, d, w / 2 - 0.09, 0.12, 0);
      for (const x of [-w / 2 + 0.25, 0, w / 2 - 0.4]) for (const z of [-d / 2 + 0.35, 0.15]) box('timber', 0.09, 1.2, 0.09, x, 0.12, z);
      box('reed', w - 0.1, 0.07, d * 0.62, 0, 1.3, -d * 0.2, 0.1);
      box('timber', 1.1, 0.35, 0.45, -0.75, 0.12, -0.35);
      for (let i = 0; i < 3; i++) box(i === 1 ? 'thatch' : 'reed', 0.42, 0.3, 0.4, 0.6 + (i % 2) * 0.45, 0.12 + (i === 2 ? 0.3 : 0), -0.6);
      for (let i = 0; i < 4; i++) put('pot', new THREE.SphereGeometry(0.17, 8, 6).translate(-1.45 + i * 0.4, 0.28, d / 2 - 0.35));
      // Balance scales: the Harappans were known for their exact stone weights.
      box('timber', 0.05, 0.75, 0.05, 1.05, 0.12, 0.75);
      box('timber', 0.7, 0.04, 0.05, 1.05, 0.85, 0.75);
      for (const s of [-1, 1]) put('pot', new THREE.CylinderGeometry(0.13, 0.08, 0.05, 10).translate(1.05 + s * 0.32, 0.55, 0.75));
    } else if (b.kind === 'farm') {
      box(b.fertile ? 'fertile' : 'soil', b.w - 0.1, 0.4, b.d - 0.1, 0, -0.33, 0);
      for (let i = 0; i < 8; i++) box(b.fertile ? 'fertile' : 'soil', b.w - 0.3, 0.07, 0.2, 0, 0.07, (i - 3.5) * 0.45);
    } else if (b.kind === 'well') {
      put('brick', new THREE.CylinderGeometry(0.4, 0.42, 0.75, 18).translate(0, 0.08, 0));
      put('water', new THREE.CircleGeometry(0.28, 18).rotateX(-Math.PI / 2).translate(0, 0.46, 0));
    } else if (b.kind === 'granary') {
      box('brick', w, 0.85, d, 0, -0.3, 0);
      for (let col = 0; col < 3; col++) {
        for (const s of [-1, 1]) {
          const x = (col - 1) * (w / 3);
          box('brick', w / 3 - 0.35, 1.1, d / 2 - 0.45, x, 0.55, s * (d / 4));
          box('timber', w / 3 - 0.2, 0.14, d / 2 - 0.3, x, 1.65, s * (d / 4));
          box('thatch', w / 3 - 0.4, 0.08, d / 2 - 0.5, x, 1.79, s * (d / 4));
        }
      }
    } else {
      // A sunken pool with steps at both ends, inside a pillared court.
      box('paving', w, 0.7, d, 0, -0.3, 0);
      const pw = w * 0.46;
      const pd = d * 0.4;
      box('water', pw, 0.02, pd, 0, 0.4, 0);
      for (const s of [-1, 1]) {
        box('brick', pw + 0.4, 0.14, 0.2, 0, 0.4, s * (pd / 2 + 0.1));
        box('brick', 0.2, 0.14, pd, s * (pw / 2 + 0.1), 0.4, 0);
        box('paving', 0.3, 0.07, pd * 0.6, s * (pw / 2 - 0.15), 0.4, 0);
        // The sides facing the camera stay low so the pool can be seen.
        box('brick', 0.35, s < 0 ? 0.45 : 1.3, d, s * (w / 2 - 0.175), 0.4, 0);
        for (let i = 0; i < 6; i++) box('brick', 0.24, s > 0 ? 0.5 : 1, 0.24, (i - 2.5) * (w / 7), 0.4, s * (d / 2 - 0.55));
      }
      box('timber', w - 0.7, 0.14, 0.7, 0, 1.4, -(d / 2 - 0.4));
    }

    const model = new THREE.Group();
    for (const [name, list] of parts) {
      const mesh = new THREE.Mesh(mergeGeometries(list), this.materials[name]);
      for (const g of list) g.dispose();
      mesh.castShadow = mesh.receiveShadow = true;
      model.add(mesh);
    }
    return model;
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

  show(kind: BuildingKind, tiles: { x: number; z: number; ok: boolean }[]) {
    const { w, d } = BUILDINGS[kind];
    const h = Math.max(0.2, BuildingView.height({ kind, level: 1 }) * 0.6);
    tiles.slice(0, 200).forEach(({ x, z, ok }, i) => {
      this.matrix.makeScale(w, h, d).setPosition(x + w / 2, this.ground.heightAt(x + w / 2, z + d / 2) + 0.03, z + d / 2);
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
