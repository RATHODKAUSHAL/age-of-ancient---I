import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { type BuildingKind } from '../sim/defs';
import { noise } from '../sim/rng';
import type { Building } from '../sim/world';
import { photo, type TextureName } from './photoTextures';
import { bricks, soil, strokes, tint } from './textures';

/** Photographed surfaces, with a drawn one in case a picture is missing. */
export function makeMaterials() {
  const real = (name: TextureName, scale: number, spare: () => THREE.Texture, color = '#ffffff') =>
    new THREE.MeshLambertMaterial({ map: photo(name, scale) ?? spare(), color });
  const plain = () => strokes('#b8936a', 32, 62, false);
  return {
    brick: real('brick', 0.55, () => bricks(17, 42, 52), '#fff0e4'),
    mud: real('mud', 0.4, plain, '#fff2e0'),
    plaster: real('plaster', 0.4, plain, '#fff6e6'),
    mudbrick: real('mudbrick', 0.55, () => bricks(30, 34, 60), '#fff0dc'),
    paving: real('paving', 0.5, () => bricks(32, 26, 66), '#fff4e2'),
    stone: real('stonewall', 0.6, () => bricks(32, 10, 60), '#fff6ea'),
    thatch: real('thatch', 0.6, () => strokes('#c9ad6c', 42, 66, true), '#fff0cc'),
    planks: real('planks', 0.6, () => strokes('#7a5434', 26, 40, true), '#ffe8cc'),
    roof: real('roofplanks', 0.6, () => strokes('#7a5434', 26, 40, true), '#ffd9b8'),
    dark: new THREE.MeshLambertMaterial({ color: '#2c1d14' }),
    /** Small things, coloured one by one. */
    paint: new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }),
    soil: new THREE.MeshLambertMaterial({ map: soil(30, 42) }),
    fertile: new THREE.MeshLambertMaterial({ map: soil(26, 27) }),
    crop: new THREE.MeshLambertMaterial({ vertexColors: true }),
    water: new THREE.MeshPhongMaterial({ color: '#3f97a3', shininess: 80 }),
    plot: new THREE.MeshLambertMaterial({ color: '#a99a7c' }),
  };
}
export type Materials = ReturnType<typeof makeMaterials>;
type Material = keyof Materials;

const FACES = (w: number, h: number, d: number) => [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
/** A box standing on height y, with its texture kept the same size on every face. */
function slab(w: number, h: number, d: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  const { uv } = g.attributes;
  FACES(w, h, d).forEach(([u, v], f) => {
    for (let i = f * 4; i < f * 4 + 4; i++) uv.setXY(i, uv.getX(i) * u, uv.getY(i) * v);
  });
  return g;
}
const scaleUv = (g: THREE.BufferGeometry, u: number, v: number) => {
  const { uv } = g.attributes;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * u, uv.getY(i) * v);
  return g;
};

export function stoneWallShape(): THREE.BufferGeometry {
  return mergeGeometries([
    slab(1, 1.35, 1).translate(0, 0.375, 0),
    ...[-0.25, 0.25].flatMap((x) => [-0.25, 0.25].map((z) => slab(0.34, 0.24, 0.34).translate(x, 1.16, z))),
  ]);
}
export function woodWallShape(): THREE.BufferGeometry {
  const stakes: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) {
    for (let k = 0; k < 4; k++) {
      if (i % 3 && k % 3) continue;
      const h = 1.3 + noise(i * 3, k * 5, 8) * 0.18;
      const at = [(i - 1.5) * 0.25, (k - 1.5) * 0.25] as const;
      stakes.push(scaleUv(new THREE.CylinderGeometry(0.115, 0.125, h, 6, 1, true), 0.5, 1).translate(at[0], h / 2 - 0.3, at[1]));
      stakes.push(new THREE.ConeGeometry(0.115, 0.2, 6).translate(at[0], h - 0.2, at[1]));
    }
  }
  for (const y of [0.25, 0.75]) {
    for (const s of [-1, 1]) {
      stakes.push(slab(1, 0.08, 0.06).translate(0, y, s * 0.49), slab(0.06, 0.08, 1).translate(s * 0.49, y, 0));
    }
  }
  return mergeGeometries(stakes);
}

const PICKS = 4;
/** Neighbours differ: each house has one of four looks, fixed by where it stands. */
export const lookOf = (b: { x: number; z: number }) => Math.floor(noise(b.x * 1.7 + 0.5, b.z * 2.3 + 0.5, 77) * 997) % PICKS;

export function heightOf(b: { kind: BuildingKind; level: number }): number {
  return {
    center: 4.4, bridge: 0.7, woodWall: 1.3, woodTower: 3.1, storehouse: 2.1, house: [1.8, 2, 2.9][b.level - 1], farm: 0.4, garden: 0.5, brickyard: 1.2, kiln: 1.5,
    tradingYard: 1.6, guardhouse: 3.3, tower: 3.4, wall: 1.3, gate: 1.95, well: 1.3, granary: 2.2, greatBath: 1.8,
  }[b.kind];
}

/** The planks of a bridge rise a little towards the middle. x is a place on the map. */
export function deckHeight(b: { x: number; w: number }, x: number): number {
  const t = (x - b.x + 1) / (b.w + 2);
  return 0.03 + 0.55 * Math.sin(Math.PI * Math.min(1, Math.max(0, t))) ** 0.7;
}

class Builder {
  readonly parts = new Map<Material, THREE.BufferGeometry[]>();

  put(m: Material, g: THREE.BufferGeometry) {
    const flat = g.index ? g.toNonIndexed() : g;
    const list = this.parts.get(m);
    if (list) list.push(flat);
    else this.parts.set(m, [flat]);
  }
  box(m: Material, w: number, h: number, d: number, x: number, y: number, z: number, tilt = 0) {
    this.put(m, slab(w, h, d).rotateX(tilt).translate(x, y + h / 2, z));
  }
  color(color: string, g: THREE.BufferGeometry) {
    this.put('paint', tint(g, color));
  }
  colorBox(color: string, w: number, h: number, d: number, x: number, y: number, z: number, turn = 0) {
    this.color(color, new THREE.BoxGeometry(w, h, d).rotateZ(turn).translate(x, y + h / 2, z));
  }
  post(x: number, y: number, z: number, h: number, r = 0.05, m: Material = 'planks') {
    this.put(m, scaleUv(new THREE.CylinderGeometry(r * 0.9, r, h, 8, 1), r * 6, h).translate(x, y + h / 2, z));
  }

  /** Harappan pots: red clay with black bands. */
  pot(x: number, z: number, s = 1, y = 0) {
    const shape = [[0.05, 0], [0.12, 0.06], [0.155, 0.16], [0.13, 0.25], [0.07, 0.3], [0.09, 0.34]].map(([r, h]) => new THREE.Vector2(r * s, h * s));
    this.color('#b4583a', new THREE.LatheGeometry(shape, 12).translate(x, y, z));
    this.color('#2b1712', new THREE.CylinderGeometry(0.149 * s, 0.1575 * s, 0.03 * s, 12, 1, true).translate(x, y + 0.185 * s, z));
    this.color('#1d100c', new THREE.CircleGeometry(0.078 * s, 10).rotateX(-Math.PI / 2).translate(x, y + 0.325 * s, z));
  }
  plant(x: number, z: number, s = 1, bloom = '#e8583c', y = 0) {
    for (let i = 0; i < 4; i++) {
      const a = i * 1.7 + x * 5;
      this.color(i % 2 ? '#6f8f3c' : '#557a34', new THREE.IcosahedronGeometry(0.12 * s, 0).scale(1, 0.85, 1).translate(x + Math.cos(a) * 0.09 * s, y + (0.09 + i * 0.03) * s, z + Math.sin(a) * 0.09 * s));
      this.color(bloom, new THREE.IcosahedronGeometry(0.035 * s, 0).translate(x + Math.cos(a) * 0.13 * s, y + (0.2 + (i % 2) * 0.05) * s, z + Math.sin(a) * 0.13 * s));
    }
  }
  /** A framed opening. `side` z faces the front of the building, x its left side. */
  opening(side: 'x' | 'z', x: number, y: number, z: number, w: number, h: number, door = false) {
    const place = (m: Material, across: number, up: number, deep: number, a: number, b: number) =>
      (side === 'z' ? this.box(m, across, up, deep, x + a, y + b, z) : this.box(m, deep, up, across, x, y + b, z + a));
    place('dark', w, h, 0.06, 0, 0);
    place('planks', w + 0.16, 0.08, 0.13, 0, h);
    for (const s of [-1, 1]) place('planks', 0.07, h, 0.11, s * (w / 2 + 0.02), 0);
    if (door) place('planks', w * 0.46, h * 0.96, 0.09, -w * 0.25, 0);
    else {
      place('planks', w + 0.12, 0.05, 0.13, 0, -0.05);
      for (const t of [-0.25, 0, 0.25]) place('planks', 0.03, h, 0.09, w * t, 0);
    }
  }
  /** Two slopes and the walls below them. The ridge runs along x, or along z when turned. */
  gable(m: Material, wall: Material, w: number, d: number, x: number, y: number, z: number, rise: number, turned = false, over = 0.18, thick = 0.1) {
    const [along, across] = turned ? [d, w] : [w, d];
    const turn = turned ? Math.PI / 2 : 0;
    const angle = Math.atan2(rise, across / 2);
    const slope = Math.hypot(rise, across / 2) + over;
    for (const s of [-1, 1]) {
      const g = slab(along + over * 2, thick, slope).translate(0, thick / 2, s * (slope / 2)).rotateX(s * angle);
      this.put(m, g.translate(0, rise, 0).rotateY(turn).translate(x, y, z));
    }
    this.put('planks', slab(along + over * 2 + 0.04, 0.08, 0.12).translate(0, rise + thick, 0).rotateY(turn).translate(x, y, z));
    for (const s of [-1, 1]) {
      const g = new THREE.BufferGeometry();
      const e = (s * along) / 2;
      const corners = s > 0 ? [[e, 0, across / 2], [e, 0, -across / 2], [e, rise, 0]] : [[e, 0, -across / 2], [e, 0, across / 2], [e, rise, 0]];
      g.setAttribute('position', new THREE.Float32BufferAttribute(corners.flat(), 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute([s, 0, 0, s, 0, 0, s, 0, 0], 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, across, 0, across / 2, rise], 2));
      this.put(wall, g.rotateY(turn).translate(x, y, z));
    }
  }
  /** A flat roof with a low wall around it and the ends of its beams showing. */
  flatRoof(m: Material, w: number, d: number, x: number, y: number, z: number, wall = 0.16) {
    this.box('thatch', w - 0.1, 0.05, d - 0.1, x, y, z);
    for (const s of [-1, 1]) {
      this.box(m, w, wall, 0.12, x, y, z + s * (d / 2 - 0.06));
      this.box(m, 0.12, wall, d - 0.24, x + s * (w / 2 - 0.06), y, z);
    }
    const beams = Math.max(3, Math.round(w / 0.45));
    for (let i = 0; i < beams; i++) {
      this.put('planks', new THREE.CylinderGeometry(0.04, 0.04, 0.2, 6).rotateX(Math.PI / 2).translate(x + (i - (beams - 1) / 2) * (w / beams), y - 0.12, z + d / 2 + 0.05));
    }
  }
  fence(x0: number, z0: number, x1: number, z1: number) {
    const n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / 0.22));
    for (let i = 0; i <= n; i++) this.colorBox('#8a6540', 0.035, 0.3 + (i % 2) * 0.04, 0.035, x0 + ((x1 - x0) * i) / n, 0, z0 + ((z1 - z0) * i) / n);
    const g = new THREE.BoxGeometry(Math.hypot(x1 - x0, z1 - z0), 0.03, 0.025).rotateY(-Math.atan2(z1 - z0, x1 - x0));
    this.color('#a57c50', g.translate((x0 + x1) / 2, 0.22, (z0 + z1) / 2));
  }
  shield(x: number, y: number, z: number, color: string, side: 'x' | 'z' = 'z', r = 0.17) {
    for (const [size, tone, out] of [[r, '#d9964e', 0], [r * 0.85, color, 0.015], [r * 0.3, '#e8b45a', 0.035]] as const) {
      const g = new THREE.CylinderGeometry(size, size, 0.04, 16);
      if (side === 'z') g.rotateX(Math.PI / 2).translate(x, y, z + out);
      else g.rotateZ(Math.PI / 2).translate(x - out, y, z);
      this.color(tone, g);
    }
  }
  spear(x: number, y: number, z: number, lean = 0.12, h = 1.25) {
    const move = (g: THREE.BufferGeometry) => g.rotateX(-lean).translate(x, y, z);
    this.color('#7b5532', move(new THREE.CylinderGeometry(0.014, 0.016, h, 6).translate(0, h / 2, 0)));
    this.color('#d08a4c', move(new THREE.ConeGeometry(0.035, 0.17, 4).scale(1, 1, 0.5).translate(0, h + 0.07, 0)));
  }
  sword(x: number, y: number, z: number, turn: number) {
    const move = (g: THREE.BufferGeometry) => g.rotateZ(turn).translate(x, y, z);
    this.color('#e6e0d4', move(new THREE.BoxGeometry(0.045, 0.44, 0.014).translate(0, 0.12, 0)));
    this.color('#e0b24a', move(new THREE.BoxGeometry(0.15, 0.03, 0.03).translate(0, -0.11, 0)));
    this.color('#4a2c1a', move(new THREE.BoxGeometry(0.03, 0.12, 0.03).translate(0, -0.18, 0)));
  }
  banner(x: number, y: number, z: number, h: number, color: string) {
    this.post(x, y, z, h, 0.03);
    this.color('#e8b84c', new THREE.SphereGeometry(0.055, 8, 6).translate(x, y + h, z));
    const flag = new THREE.PlaneGeometry(0.5, 0.34, 6, 1);
    const { position } = flag.attributes;
    for (let i = 0; i < position.count; i++) position.setZ(i, Math.sin((position.getX(i) + 0.25) * 9) * 0.045);
    this.color(color, flag.translate(x + 0.27, y + h - 0.24, z));
  }

  group(materials: Materials): THREE.Group {
    const model = new THREE.Group();
    for (const [name, list] of this.parts) {
      const mesh = new THREE.Mesh(mergeGeometries(list), materials[name]);
      for (const g of list) g.dispose();
      mesh.castShadow = mesh.receiveShadow = true;
      model.add(mesh);
    }
    return model;
  }
}

function hut(b: Builder, w: number, d: number, look: number) {
  if (look === 0) {
    // A round hut under a cone of thatch, with a fenced vegetable garden.
    const x = -w * 0.2;
    b.put('mud', scaleUv(new THREE.CylinderGeometry(0.76, 0.82, 1.1, 20, 1, true), 5, 1.1).translate(x, 0.25, 0));
    b.put('thatch', scaleUv(new THREE.ConeGeometry(1.12, 0.95, 20, 1), 7, 1.4).translate(x, 1.22, 0));
    b.put('planks', new THREE.CylinderGeometry(0.05, 0.08, 0.2, 8).translate(x, 1.72, 0));
    b.opening('z', x + 0.05, 0, 0.79, 0.4, 0.72, true);
    b.color('#a5452f', new THREE.CylinderGeometry(0.815, 0.825, 0.1, 20, 1, true).translate(x, 0.12, 0));
    b.fence(w * 0.17, d / 2, w / 2, d / 2);
    b.fence(w / 2, d / 2, w / 2, -d / 2);
    b.fence(w * 0.17, -d / 2, w / 2, -d / 2);
    b.box('fertile', w * 0.3, 0.1, d - 0.2, w * 0.33, -0.05, 0);
    for (let i = 0; i < 6; i++) b.plant(w * (0.25 + (i % 2) * 0.17), -d * 0.34 + Math.floor(i / 2) * d * 0.32, 0.8, ['#e8483c', '#f4c23a', '#d65a9a'][i % 3]);
    b.pot(x - 0.62, 0.72, 0.85);
  } else if (look === 1) {
    // Reed walls and a steep thatched roof over a porch.
    b.box('mud', w * 0.74, 1.25, d * 0.72, -w * 0.08, -0.3, -d * 0.1);
    b.gable('thatch', 'mud', w * 0.74, d * 0.95, -w * 0.08, 0.95, -d * 0.02, 0.68, false, 0.16, 0.13);
    for (const s of [-1, 1]) b.post(-w * 0.08 + s * w * 0.35, 0, d * 0.42, 0.98);
    b.opening('z', -w * 0.02, 0, d * 0.27, 0.42, 0.74, true);
    b.opening('x', -w * 0.455, 0.4, -d * 0.1, 0.34, 0.3);
    b.pot(w * 0.4, d * 0.3);
    b.pot(w * 0.42, d * 0.08, 0.8);
    b.pot(w * 0.33, d * 0.45, 0.65);
  } else if (look === 2) {
    // A mud house with a flat roof, a ladder and a striped awning.
    b.box('mud', w * 0.8, 1.5, d * 0.85, w * 0.06, -0.3, -d * 0.06);
    b.flatRoof('mud', w * 0.8, d * 0.85, w * 0.06, 1.2, -d * 0.06);
    b.opening('z', w * 0.18, 0, d * 0.37, 0.42, 0.78, true);
    b.opening('z', -w * 0.18, 0.42, d * 0.37, 0.34, 0.32);
    for (let i = 0; i < 6; i++) b.color(i % 2 ? '#f0e4c8' : '#c04a34', new THREE.BoxGeometry(0.14, 0.03, 0.5).rotateX(0.35).translate(w * 0.18 + (i - 2.5) * 0.14, 0.95, d * 0.47));
    for (const s of [-1, 1]) b.color('#8a6540', new THREE.CylinderGeometry(0.02, 0.02, 1.65, 5).rotateZ(-0.24).translate(-w * 0.43, 0.75, -d * 0.1 + s * 0.13));
    for (let i = 0; i < 5; i++) b.colorBox('#a57c50', 0.03, 0.03, 0.28, -w * 0.485 + i * 0.065, 0.2 + i * 0.27, -d * 0.1);
    b.pot(-w * 0.3, d * 0.44, 0.9);
    b.pot(w * 0.25, -d * 0.2, 0.75, 1.24);
  } else {
    // A gabled cottage beside a flower bed.
    b.box('plaster', w * 0.58, 1.3, d * 0.86, w * 0.16, -0.3, -d * 0.02);
    b.gable('thatch', 'plaster', w * 0.58, d * 0.86, w * 0.16, 1, -d * 0.02, 0.6, true, 0.17, 0.12);
    b.opening('z', w * 0.16, 0, d * 0.42, 0.42, 0.74, true);
    b.color('#a5452f', new THREE.BoxGeometry(w * 0.585, 0.09, d * 0.87).translate(w * 0.16, 0.08, -d * 0.02));
    b.box('fertile', w * 0.28, 0.1, d * 0.7, -w * 0.32, -0.04, 0);
    b.fence(-w * 0.48, d * 0.4, -w * 0.16, d * 0.4);
    b.fence(-w * 0.48, d * 0.4, -w * 0.48, -d * 0.4);
    for (let i = 0; i < 6; i++) b.plant(-w * (0.24 + (i % 2) * 0.15), -d * 0.28 + Math.floor(i / 2) * d * 0.27, 0.85, ['#f4c23a', '#e8483c', '#f2ecff'][i % 3]);
    b.pot(w * 0.46, d * 0.46, 0.7);
  }
}

function brickHouse(b: Builder, w: number, d: number, look: number) {
  const wall: Material = look % 2 ? 'plaster' : 'mudbrick';
  b.box('mudbrick', w + 0.05, 0.42, d + 0.05, 0, -0.3, 0);
  b.box(wall, w * 0.62, 1.75, d * 0.92, -w * 0.18, -0.3, 0);
  b.box(wall, w * 0.4, 1.4, d * 0.78, w * 0.3, -0.3, -d * 0.07);
  b.flatRoof(wall, w * 0.4, d * 0.78, w * 0.3, 1.1, -d * 0.07);
  if (look < 2) b.gable('roof', wall, w * 0.62, d * 0.92, -w * 0.18, 1.45, 0, 0.5, look === 1, 0.14, 0.08);
  else b.flatRoof(wall, w * 0.62, d * 0.92, -w * 0.18, 1.45, 0, 0.2);
  b.opening('z', -w * 0.22, 0.1, d * 0.46, 0.46, 0.82, true);
  b.opening('z', w * 0.3, 0.5, d * 0.32, 0.36, 0.34);
  b.opening('x', -w * 0.49, 0.65, 0, 0.4, 0.36);
  if (look % 2) for (let i = 0; i < 3; i++) b.plant(w * (0.18 + i * 0.13), d * 0.46, 0.8, ['#e8483c', '#f4c23a', '#d65a9a'][i]);
  else {
    b.pot(w * 0.2, d * 0.45, 1.05);
    b.pot(w * 0.33, d * 0.47, 0.8);
  }
  b.pot(w * 0.36, -d * 0.2, 0.75, 1.14);
}

function courtyardHouse(b: Builder, w: number, d: number, look: number) {
  b.box('brick', w, 0.4, d, 0, -0.3, 0);
  b.box('paving', w * 0.5, 0.03, d * 0.45, w * 0.22, 0.1, d * 0.24);
  b.box('brick', w, 1.3, d * 0.52, 0, 0.1, -d * 0.24);
  b.box('plaster', w * 0.42, 1.3, d * 0.5, -w * 0.29, 0.1, d * 0.25);
  b.flatRoof('plaster', w * 0.42, d * 0.5, -w * 0.29, 1.4, d * 0.25);
  // An upper floor with a wooden balcony.
  const ux = look % 2 ? 0 : w * 0.12;
  b.box('plaster', w * 0.72, 0.85, d * 0.44, ux, 1.4, -d * 0.26);
  b.gable('roof', 'plaster', w * 0.72, d * 0.44, ux, 2.25, -d * 0.26, 0.42, false, 0.14, 0.08);
  b.box('planks', w * 0.6, 0.06, 0.3, w * 0.2, 1.4, d * 0.08);
  for (let i = 0; i < 6; i++) b.post(w * 0.2 + (i - 2.5) * w * 0.115, 1.45, d * 0.13 + 0.05, 0.3, 0.02);
  b.box('planks', w * 0.6, 0.04, 0.05, w * 0.2, 1.74, d * 0.13 + 0.05);
  b.opening('z', w * 0.2, 1.48, -d * 0.03, 0.34, 0.6, true);
  b.opening('z', w * 0.28, 0.12, d * 0.03, 0.4, 0.75, true);
  b.opening('z', -w * 0.29, 0.1, d * 0.5, 0.42, 0.82, true);
  b.opening('x', -w * 0.505, 0.6, d * 0.2, 0.36, 0.34);
  b.opening('x', -w * 0.505, 0.6, -d * 0.25, 0.36, 0.34);
  b.box('brick', w * 0.5, 0.4, 0.1, w * 0.23, 0.1, d / 2 - 0.05);
  b.plant(w * 0.4, d * 0.36, 1, '#f4c23a', 0.12);
  b.plant(w * 0.12, d * 0.38, 0.8, '#d65a9a', 0.12);
  b.pot(w * 0.26, d * 0.32, 0.95, 0.12);
}

/** The seat of the village council: terraces, a pillared porch, and a pavilion on the roof. */
function mainBuilding(b: Builder, w: number, d: number) {
  b.box('stone', w, 0.62, d, 0, -0.3, 0);
  b.box('brick', w - 0.5, 0.3, d - 0.5, 0, 0.32, 0);
  for (let i = 0; i < 4; i++) b.box('paving', 1.5, 0.155 * (4 - i), 0.2, 0, 0, d / 2 - 0.27 + i * 0.17);
  const y = 0.62;
  const back = -d * 0.12;
  b.box('plaster', w - 0.9, 1.35, d * 0.6, 0, y, back);
  const front = back + d * 0.3;
  for (const [h, t, color] of [[0.12, 0.02, '#9c3a26'], [1.12, 0.02, '#9c3a26'], [1.04, 0.015, '#e0b04a']] as const) {
    b.colorBox(color, w - 0.9 + t, h === 1.04 ? 0.05 : 0.09, d * 0.6 + t, 0, y + h, back);
  }
  // The porch, on red pillars with golden heads.
  const porch = front + 0.62;
  for (let i = 0; i < 6; i++) {
    const x = (i - 2.5) * ((w - 1.2) / 5);
    b.color('#a5402a', new THREE.CylinderGeometry(0.075, 0.095, 1.06, 12).translate(x, y + 0.6, porch));
    b.color('#e3b04a', new THREE.CylinderGeometry(0.13, 0.08, 0.12, 12).translate(x, y + 1.16, porch));
    b.color('#e3b04a', new THREE.CylinderGeometry(0.115, 0.13, 0.1, 12).translate(x, y + 0.05, porch));
  }
  b.box('planks', w - 0.8, 0.12, 0.85, 0, y + 1.22, front + 0.36);
  b.opening('z', 0, y, front + 0.01, 0.66, 0.98, true);
  for (const s of [-1, 1]) {
    b.opening('z', s * w * 0.27, y + 0.4, front + 0.01, 0.42, 0.44);
    b.opening('x', -(w - 0.9) / 2 - 0.01, y + 0.42, back + s * d * 0.16, 0.4, 0.42);
  }
  b.box('plaster', w - 0.7, 0.16, d * 0.6 + 0.2, 0, y + 1.35, back);
  // Rounded battlements, as on later city walls.
  for (let i = 0; i < 11; i++) for (const s of [-1, 1]) b.put('plaster', slab(0.24, 0.2, 0.1).translate((i - 5) * ((w - 0.95) / 10), y + 1.61, back + s * (d * 0.3 + 0.03)));
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) b.put('plaster', slab(0.1, 0.2, 0.24).translate(s * (w / 2 - 0.42), y + 1.61, back + (i - 2) * d * 0.13));
  // The upper hall.
  const top = y + 1.5;
  b.box('brick', w * 0.52, 0.92, d * 0.4, 0, top, back);
  b.colorBox('#e0b04a', w * 0.525, 0.06, d * 0.405, 0, top + 0.78, back);
  for (const x of [-0.7, 0, 0.7]) b.opening('z', x, top + 0.2, back + d * 0.2 + 0.01, 0.3, 0.46);
  b.opening('x', -w * 0.26 - 0.01, top + 0.2, back, 0.34, 0.46);
  b.gable('roof', 'planks', w * 0.52, d * 0.42, 0, top + 0.92, back, 0.62, false, 0.24, 0.1);
  for (const s of [-1, 1]) {
    b.color('#e8b84c', new THREE.SphereGeometry(0.08, 10, 8).translate(s * (w * 0.26 + 0.2), top + 1.72, back));
    b.color('#e8b84c', new THREE.ConeGeometry(0.035, 0.26, 8).translate(s * (w * 0.26 + 0.2), top + 1.9, back));
    b.banner(s * (w / 2 - 0.55), y + 1.5, front, 1.25, s < 0 ? '#b8322a' : '#2f7f88');
    // Humped bulls guard the steps, like those on the seals.
    const bx = s * 1.12;
    const bz = d / 2 - 0.28;
    b.box('stone', 0.36, 0.3, 0.6, bx, 0.3, bz);
    const bull = (g: THREE.BufferGeometry) => b.color('#b0703a', g.translate(bx, 0.6, bz));
    bull(new THREE.SphereGeometry(0.13, 10, 8).scale(0.9, 0.95, 1.7).translate(0, 0.17, -0.02));
    bull(new THREE.SphereGeometry(0.075, 8, 6).translate(0, 0.31, 0.08));
    bull(new THREE.SphereGeometry(0.075, 8, 6).scale(0.85, 1, 1.4).translate(0, 0.24, 0.25));
    for (const l of [-1, 1]) {
      for (const f of [-0.14, 0.12]) bull(new THREE.CylinderGeometry(0.03, 0.03, 0.14, 6).translate(l * 0.07, 0.06, f));
      b.color('#5a4030', new THREE.ConeGeometry(0.018, 0.16, 6).rotateZ(-l * 0.5).translate(bx + l * 0.075, 0.96, bz + 0.22));
    }
    b.pot(s * (w / 2 - 0.16), d / 2 - 0.16, 0.95, 0.32);
    b.pot(s * (w / 2 - 0.95), d / 2 - 0.42, 1.2, 0.62);
    b.plant(s * (w / 2 - 0.45), d / 2 - 0.42, 1.2, '#e8583c', 0.62);
  }
}

/** Two floors under a wooden roof, with a drill yard and weapons along the front and the side. */
function armyHouse(b: Builder, w: number, d: number) {
  b.box('stone', w, 0.42, d, 0, -0.3, 0);
  const hw = w * 0.72;
  const hd = d * 0.62;
  const x = w * 0.12;
  const z = -d * 0.17;
  const front = z + hd / 2;
  b.box('stone', hw, 1.15, hd, x, 0.12, z);
  b.box('planks', hw + 0.3, 0.1, hd + 0.3, x, 1.27, z);
  b.box('plaster', hw - 0.05, 0.95, hd - 0.05, x, 1.37, z);
  // The frame of beams on the upper floor.
  for (let i = 0; i < 5; i++) b.box('planks', 0.08, 0.95, 0.05, x + (i - 2) * ((hw - 0.13) / 4), 1.37, front);
  for (let i = 0; i < 3; i++) b.box('planks', 0.05, 0.95, 0.08, x - hw / 2 + 0.01, 1.37, z + (i - 1) * (hd / 2 - 0.07));
  b.box('planks', hw, 0.08, 0.06, x, 1.84, front);
  b.gable('roof', 'planks', hw, hd, x, 2.32, z, 0.72, false, 0.3, 0.09);
  b.opening('z', x - hw * 0.22, 0.12, front + 0.01, 0.6, 0.9, true);
  for (const s of [-1, 1]) b.opening('z', x + s * hw * 0.25, 1.5, front + 0.02, 0.32, 0.36);
  b.opening('x', x - hw / 2 - 0.01, 1.5, z, 0.32, 0.36);
  // Shields and crossed swords on the wall.
  b.shield(x + hw * 0.12, 0.8, front + 0.03, '#b8322a');
  b.shield(x + hw * 0.37, 0.8, front + 0.03, '#2f7f88');
  b.sword(x + hw * 0.245, 0.72, front + 0.05, 0.6);
  b.sword(x + hw * 0.245, 0.72, front + 0.07, -0.6);
  b.shield(x - hw / 2 - 0.03, 0.75, z + 0.3, '#e0a02e', 'x');
  b.shield(x - hw / 2 - 0.03, 0.75, z - 0.3, '#b8322a', 'x');
  // A rack of spears beside the house.
  const rz = d * 0.1;
  for (const s of [-1, 1]) b.post(-w * 0.4 + s * 0.42, 0.12, rz, 0.8, 0.035);
  b.box('planks', 0.95, 0.06, 0.07, -w * 0.4, 0.82, rz);
  for (let i = 0; i < 5; i++) b.spear(-w * 0.4 - 0.34 + i * 0.17, 0.12, rz + 0.14, 0.12);
  // Straw target and a practice post in the yard.
  b.post(-w * 0.05, 0.12, d * 0.36, 0.75, 0.04);
  for (const [r, color, out] of [[0.3, '#d9bd78', 0], [0.2, '#b8322a', 0.045], [0.08, '#f4e6c4', 0.055]] as const) {
    b.color(color, new THREE.CylinderGeometry(r, r, 0.1, 18).rotateX(Math.PI / 2).translate(-w * 0.05, 0.72, d * 0.36 + 0.06 + out));
  }
  b.post(w * 0.3, 0.12, d * 0.36, 0.95, 0.06);
  b.box('planks', 0.62, 0.07, 0.07, w * 0.3, 0.8, d * 0.36);
  b.put('thatch', scaleUv(new THREE.CylinderGeometry(0.13, 0.16, 0.5, 10), 2, 0.8).translate(w * 0.3, 0.62, d * 0.36));
  b.color('#d9bd78', new THREE.SphereGeometry(0.11, 10, 8).translate(w * 0.3, 1.12, d * 0.36));
  b.banner(w * 0.44, 0.12, d * 0.42, 2, '#b8322a');
}

function tower(b: Builder, w: number, d: number, wooden: boolean) {
  const top = wooden ? 1.95 : 2.15;
  if (wooden) {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.post(sx * (w / 2 - 0.09), -0.3, sz * (d / 2 - 0.09), top + 1.2, 0.075);
    for (const s of [-1, 1]) {
      for (const lean of [-1, 1]) {
        const g = slab(0.06, 1.25, 0.05).rotateZ(lean * 0.62).translate(0, 0.85, s * (d / 2 - 0.07));
        b.put('planks', g);
        b.put('planks', slab(0.05, 1.25, 0.06).rotateX(lean * 0.62).translate(s * (w / 2 - 0.07), 0.85, 0));
      }
      b.box('planks', w, 0.08, 0.08, 0, 0.3, s * (d / 2 - 0.08));
      b.box('planks', 0.08, 0.08, d, s * (w / 2 - 0.08), 0.3, 0);
    }
  } else {
    b.box('stone', w, 0.9, d, 0, -0.3, 0);
    b.box('stone', w - 0.12, top - 0.6, d - 0.12, 0, 0.6, 0);
    for (const y of [1, 1.55]) {
      b.box('dark', 0.1, 0.34, 0.05, 0, y, d / 2 - 0.05);
      b.box('dark', 0.05, 0.34, 0.1, -w / 2 + 0.05, y, 0);
    }
  }
  const pw = w + 0.32;
  const pd = d + 0.32;
  b.box('planks', pw, 0.1, pd, 0, top, 0);
  for (const s of [-1, 1]) {
    b.box(wooden ? 'planks' : 'stone', pw, 0.3, 0.09, 0, top + 0.1, s * (pd / 2 - 0.045));
    b.box(wooden ? 'planks' : 'stone', 0.09, 0.3, pd - 0.18, s * (pw / 2 - 0.045), top + 0.1, 0);
    if (!wooden) for (const t of [-1, 1]) b.post(s * (pw / 2 - 0.1), top + 0.1, t * (pd / 2 - 0.1), 0.72, 0.04);
  }
  if (wooden) b.put('thatch', scaleUv(new THREE.ConeGeometry(pw * 0.78, 0.55, 4, 1), 4, 1).rotateY(Math.PI / 4).translate(0, top + 1.05, 0));
  else b.put('roof', scaleUv(new THREE.ConeGeometry(pw * 0.8, 0.5, 4, 1), 4, 1).rotateY(Math.PI / 4).translate(0, top + 1.05, 0));
  b.banner(w * 0.1, top + 1.15, 0, 0.5, wooden ? '#e0a02e' : '#b8322a');
  // The lookout.
  b.color('#a56c48', new THREE.SphereGeometry(0.085, 10, 8).translate(0.05, top + 0.66, 0.05));
  b.color('#c23b2e', new THREE.SphereGeometry(0.095, 10, 6, 0, Math.PI * 2, 0, 1.5).translate(0.05, top + 0.69, 0.04));
  b.color('#5f9a4a', new THREE.CylinderGeometry(0.08, 0.13, 0.5, 10).translate(0.05, top + 0.34, 0.05));
}

function bridge(b: Builder, r: { x: number; w: number; d: number }) {
  const mid = r.x + r.w / 2;
  const planks = Math.round((r.w + 2) / 0.22);
  const step = (r.w + 2) / planks;
  for (let i = 0; i < planks; i++) {
    const x = r.x - 1 + (i + 0.5) * step;
    const y = deckHeight(r, x);
    const slope = Math.atan2(deckHeight(r, x + step / 2) - deckHeight(r, x - step / 2), step);
    const width = r.d - 0.12 + noise(i, 3, 5) * 0.12;
    b.put('planks', slab(step * 1.02 * Math.hypot(1, Math.tan(slope)), 0.07, width).rotateZ(slope).translate(x - mid, y - 0.035, 0));
    for (const s of [-1, 1]) {
      b.put('planks', slab(step * 1.15, 0.12, 0.09).rotateZ(slope).translate(x - mid, y - 0.12, s * (r.d / 2 - 0.2)));
      b.put('planks', slab(step * 1.15, 0.055, 0.055).rotateZ(slope).translate(x - mid, y + 0.42, s * (r.d / 2 - 0.06)));
    }
  }
  const posts = Math.max(3, Math.round(r.w / 1.6));
  for (let i = 0; i <= posts; i++) {
    const x = r.x + (r.w * i) / posts;
    const y = deckHeight(r, x);
    for (const s of [-1, 1]) {
      b.post(x - mid, -1.1, s * (r.d / 2 - 0.06), y + 1.6, 0.07);
      b.color('#d9b06a', new THREE.TorusGeometry(0.075, 0.018, 5, 10).rotateX(Math.PI / 2).translate(x - mid, y + 0.42, s * (r.d / 2 - 0.06)));
    }
    b.box('planks', 0.1, 0.1, r.d, x - mid, y - 0.28, 0);
  }
}

export function buildModel(b: Building, materials: Materials): THREE.Group {
  const m = new Builder();
  const w = b.w - 0.3;
  const d = b.d - 0.3;
  const box: Builder['box'] = (...a) => m.box(...a);
  const look = lookOf(b);
  switch (b.kind) {
    case 'house':
      (b.level === 1 ? hut : b.level === 2 ? brickHouse : courtyardHouse)(m, w, d, look);
      break;
    case 'center': mainBuilding(m, w, d); break;
    case 'guardhouse': armyHouse(m, w, d); break;
    case 'tower': tower(m, b.w, b.d, false); break;
    case 'woodTower': tower(m, b.w, b.d, true); break;
    case 'bridge': bridge(m, b); break;
    case 'wall': m.put('stone', stoneWallShape()); break;
    case 'woodWall': m.put('planks', woodWallShape()); break;
    case 'gate':
      for (const [x, z] of [[-0.41, -0.41], [0.41, -0.41], [-0.41, 0.41], [0.41, 0.41]]) m.post(x, -0.3, z, 2, 0.1);
      box('planks', 1.1, 0.14, 1.1, 0, 1.6, 0);
      box('roof', 1.2, 0.08, 1.2, 0, 1.74, 0);
      m.shield(0, 1.68, 0.57, '#b8322a', 'z', 0.15);
      m.shield(-0.57, 1.68, 0, '#b8322a', 'x', 0.15);
      break;
    case 'storehouse':
      box('stone', w, 0.55, d, 0, -0.3, 0);
      box('mudbrick', w - 0.35, 1.1, d * 0.56, 0, 0.25, -d * 0.18);
      m.gable('thatch', 'mudbrick', w - 0.35, d * 0.6, 0, 1.35, -d * 0.18, 0.6, false, 0.2, 0.13);
      m.opening('z', 0, 0.25, d * 0.105, 0.72, 0.85, true);
      for (const s of [-1, 1]) {
        // Tied sacks of grain.
        for (let i = 0; i < 3; i++) m.color(i % 2 ? '#d9c08c' : '#cbb07a', new THREE.SphereGeometry(0.2, 10, 8).scale(1, 0.85, 0.85).translate(s * (0.72 + (i === 2 ? 0.12 : i * 0.3)), 0.4 + (i === 2 ? 0.26 : 0), d * 0.3));
      }
      for (let i = 0; i < 6; i++) m.color('#7b5532', new THREE.CylinderGeometry(0.06, 0.06, 0.75, 7).rotateX(Math.PI / 2).translate(w / 2 - 0.2 - (i % 3) * 0.13, 0.31 + Math.floor(i / 3) * 0.12, 0.35));
      m.pot(-0.25, d / 2 - 0.12, 1.1, 0.25);
      m.pot(0.12, d / 2 - 0.1, 0.9, 0.25);
      break;
    case 'brickyard':
      box('soil', w, 0.36, d, 0, -0.3, 0);
      for (let row = 0; row < 4; row++) for (let col = 0; col < 5; col++) m.colorBox((row + col) % 3 ? '#b36a48' : '#c07a54', 0.28, 0.1, 0.17, -w / 2 + 0.3 + col * 0.36, 0.06, d / 2 - 0.3 - row * 0.32);
      for (let layer = 0; layer < 5; layer++) box('brick', 0.85 - layer * 0.07, 0.17, 0.65 - layer * 0.07, -w / 4, 0.06 + layer * 0.17, -d / 2 + 0.55);
      for (const [x, z] of [[0.15, -d / 2 + 0.2], [w / 2 - 0.15, -d / 2 + 0.2], [0.15, 0.1], [w / 2 - 0.15, 0.1]]) m.post(x, 0.05, z, 0.95);
      box('thatch', w / 2 + 0.2, 0.12, d / 2 + 0.25, w / 4, 0.95, -d / 4, 0.12);
      m.color('#8a4f34', new THREE.SphereGeometry(0.32, 10, 6).scale(1, 0.5, 1).translate(w * 0.28, 0.1, -0.5));
      m.pot(w / 2 - 0.2, d / 2 - 0.2, 0.9, 0.05);
      break;
    case 'kiln':
      box('soil', w, 0.36, d, 0, -0.3, 0);
      m.put('mudbrick', scaleUv(new THREE.CylinderGeometry(0.62, 0.8, 0.75, 18), 4, 0.75).translate(-0.5, 0.42, -0.45));
      m.put('mudbrick', scaleUv(new THREE.SphereGeometry(0.62, 18, 7, 0, Math.PI * 2, 0, Math.PI / 2), 4, 1).scale(1, 0.75, 1).translate(-0.5, 0.79, -0.45));
      m.put('dark', new THREE.CylinderGeometry(0.15, 0.17, 0.12, 10).translate(-0.5, 1.27, -0.45));
      box('dark', 0.36, 0.34, 0.1, -0.5, 0.06, 0.33);
      m.color('#ff8a2e', new THREE.SphereGeometry(0.12, 8, 6).scale(1, 0.7, 0.4).translate(-0.5, 0.16, 0.38));
      for (let i = 0; i < 6; i++) m.color('#7b5532', new THREE.CylinderGeometry(0.055, 0.055, 0.7, 7).rotateZ(Math.PI / 2).translate(0.8, 0.11 + Math.floor(i / 3) * 0.11, -1.05 + (i % 3) * 0.13));
      for (let i = 0; i < 9; i++) m.pot(-0.95 + (i % 5) * 0.42 + Math.floor(i / 5) * 0.2, 0.75 + Math.floor(i / 5) * 0.38, 0.85 + (i % 3) * 0.12, 0.05);
      // The potter's wheel.
      m.color('#8a6540', new THREE.CylinderGeometry(0.24, 0.24, 0.06, 16).translate(0.85, 0.2, -0.1));
      m.pot(0.85, -0.1, 0.7, 0.23);
      break;
    case 'tradingYard':
      box('paving', w, 0.42, d, 0, -0.3, 0);
      box('mudbrick', w, 0.5, 0.18, 0, 0.12, -d / 2 + 0.09);
      box('mudbrick', 0.18, 0.5, d, w / 2 - 0.09, 0.12, 0);
      for (const x of [-w / 2 + 0.25, 0, w / 2 - 0.4]) for (const z of [-d / 2 + 0.35, 0.15]) m.post(x, 0.12, z, 1.2);
      for (let i = 0; i < 8; i++) m.color(i % 2 ? '#f0e4c8' : '#c04a34', new THREE.BoxGeometry((w - 0.1) / 8, 0.05, d * 0.66).rotateX(0.12).translate((i - 3.5) * ((w - 0.1) / 8), 1.38, -d * 0.2));
      box('planks', 1.1, 0.35, 0.45, -0.75, 0.12, -0.35);
      for (let i = 0; i < 3; i++) m.color(['#d65a3a', '#e3b04a', '#3f8c86'][i], new THREE.CylinderGeometry(0.09, 0.09, 0.4, 8).rotateX(Math.PI / 2).translate(-1.05 + i * 0.28, 0.56, -0.35));
      for (let i = 0; i < 3; i++) m.color(i === 1 ? '#d9c08c' : '#cbb07a', new THREE.SphereGeometry(0.23, 10, 8).scale(1, 0.85, 0.9).translate(0.6 + (i % 2) * 0.45, 0.3 + (i === 2 ? 0.3 : 0), -0.6));
      for (let i = 0; i < 4; i++) m.pot(-1.45 + i * 0.4, d / 2 - 0.35, 1.05, 0.12);
      // Balance scales: the Harappans were known for their exact stone weights.
      box('planks', 0.05, 0.75, 0.05, 1.05, 0.12, 0.75);
      box('planks', 0.7, 0.04, 0.05, 1.05, 0.85, 0.75);
      for (const s of [-1, 1]) {
        m.color('#d08a4c', new THREE.CylinderGeometry(0.13, 0.08, 0.05, 12).translate(1.05 + s * 0.32, 0.55, 0.75));
        m.color('#5a3d24', new THREE.CylinderGeometry(0.006, 0.006, 0.3, 4).translate(1.05 + s * 0.32, 0.72, 0.75));
      }
      break;
    case 'farm': {
      const earth = b.fertile ? 'fertile' : 'soil';
      box(earth, b.w - 0.1, 0.4, b.d - 0.1, 0, -0.33, 0);
      for (let i = 0; i < 8; i++) box(earth, b.w - 0.3, 0.07, 0.2, 0, 0.07, (i - 3.5) * 0.45);
      break;
    }
    case 'garden':
      box(b.fertile ? 'fertile' : 'soil', b.w - 0.15, 0.4, b.d - 0.15, 0, -0.31, 0);
      for (const s of [-1, 1]) {
        box('mudbrick', b.w - 0.06, 0.3, 0.1, 0, -0.1, s * (b.d / 2 - 0.08));
        box('mudbrick', 0.1, 0.3, b.d - 0.06, s * (b.w / 2 - 0.08), -0.1, 0);
      }
      break;
    case 'well':
      m.put('brick', scaleUv(new THREE.CylinderGeometry(0.4, 0.43, 0.75, 20, 1, true), 2.6, 0.75).translate(0, 0.08, 0));
      m.put('paving', new THREE.RingGeometry(0.28, 0.42, 20).rotateX(-Math.PI / 2).translate(0, 0.46, 0));
      m.put('water', new THREE.CircleGeometry(0.29, 18).rotateX(-Math.PI / 2).translate(0, 0.43, 0));
      for (const s of [-1, 1]) m.post(s * 0.38, 0, 0, 1.15, 0.04);
      m.put('planks', new THREE.CylinderGeometry(0.05, 0.05, 0.86, 8).rotateZ(Math.PI / 2).translate(0, 1.1, 0));
      m.color('#d9b06a', new THREE.CylinderGeometry(0.01, 0.01, 0.4, 4).translate(0.05, 0.9, 0));
      m.pot(0.05, 0, 0.6, 0.55);
      break;
    case 'granary':
      box('brick', w, 0.85, d, 0, -0.3, 0);
      for (let col = 0; col < 3; col++) {
        for (const s of [-1, 1]) {
          const x = (col - 1) * (w / 3);
          box('brick', w / 3 - 0.35, 0.95, d / 2 - 0.45, x, 0.55, s * (d / 4));
          m.gable('roof', 'planks', w / 3 - 0.35, d / 2 - 0.45, x, 1.5, s * (d / 4), 0.45, false, 0.12, 0.08);
          m.opening('z', x, 0.75, s * (d / 4) + d / 4 - 0.22, 0.3, 0.34);
        }
      }
      for (const s of [-1, 1]) m.color('#d9c08c', new THREE.SphereGeometry(0.2, 10, 8).scale(1, 0.85, 0.9).translate(s * 0.6, 0.72, d / 2 - 0.14));
      break;
    default: {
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
        m.pot(s * (w / 2 - 0.8), d / 2 - 0.3, 1.2, 0.4);
      }
      box('roof', w - 0.7, 0.14, 0.75, 0, 1.4, -(d / 2 - 0.4));
    }
  }
  return m.group(materials);
}
