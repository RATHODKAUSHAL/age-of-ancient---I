import type { Age } from '../sim/ages';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { type BuildingKind } from '../sim/defs';
import { noise } from '../sim/rng';
import type { Building } from '../sim/world';
import type { Graphics } from '../storage';
import { ROOM_LIST, type Room } from '../sim/courtdefs';
import { armoury, camp, dairyYard, drillYard, dryingYard, palace } from './courtModels';
import { greatDock, greatGranary, pillaredHall } from './greatModels';
import { type BumpName, bump, photo, type TextureName } from './photoTextures';
import { ALONE, gate, type Joins, stoneTower, stoneWall, woodTower, woodWall } from './defences';
import { bark, bricks, clods, soil, strokes, tint, unshared } from './textures';
import { lamplit } from './lamps';
import { herb, leafBall } from './plants';
import { sunworn, weather } from './weathering';

/** Photographed surfaces, with a drawn one in case a picture is missing. */
export function makeMaterials() {
  const real = (name: TextureName, scale: number, spare: () => THREE.Texture, color = '#ffffff') =>
    new THREE.MeshLambertMaterial({ map: photo(name, scale) ?? spare(), color });
  const plain = () => strokes('#b8936a', 32, 62, false);
  return {
    brick: weather(real('brick', 0.55, () => bricks(17, 42, 52), '#fff0e4')),
    mud: weather(real('mud', 0.6, plain, '#fff4e6'), '#7a5334', [1, 0.6]),
    plaster: weather(real('plaster', 0.4, plain, '#fff6e6'), undefined, [1, 0]),
    mudbrick: weather(real('mudbrick', 0.55, () => bricks(30, 34, 60), '#f4ece0'), undefined, [0.75, 0]),
    paving: lamplit(real('paving', 0.5, () => bricks(32, 26, 66), '#fff4e2')),
    stone: weather(real('stonewall', 0.6, () => bricks(32, 10, 60), '#fff6ea')),
    thatch: sunworn(real('thatch', 0.6, () => strokes('#c9ad6c', 42, 66, true), '#f3e2bd')),
    planks: sunworn(real('planks', 0.6, () => strokes('#7a5434', 26, 40, true), '#fff0da'), 0.6),
    roof: sunworn(real('roofplanks', 0.6, () => strokes('#7a5434', 26, 40, true), '#ffd9b8')),
    dark: new THREE.MeshLambertMaterial({ color: '#2c1d14' }),
    /** Trunks with their bark on. */
    log: weather(new THREE.MeshLambertMaterial({ map: bark(), color: '#e6d2bd' }), '#6b4a30'),
    /** Flags. They move in the wind; see `flutter`. */
    cloth: flutter(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })),
    /** Small things, coloured one by one. */
    paint: lamplit(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })),
    soil: new THREE.MeshLambertMaterial({ map: soil(30, 42) }),
    fertile: new THREE.MeshLambertMaterial({ map: soil(26, 27) }),
    /** Ploughed both ways, like the field found at Kalibangan. */
    tilled: new THREE.MeshLambertMaterial({ map: clods(), color: '#cfc4b0' }),
    tilledRich: new THREE.MeshLambertMaterial({ map: clods(), color: '#9a7f63' }),
    crop: new THREE.MeshLambertMaterial({ vertexColors: true }),
    water: new THREE.MeshPhongMaterial({ color: '#3f97a3', shininess: 80 }),
    /** The surface of a reservoir. Its ripples move with `tankWaves`. */
    tank: new THREE.MeshPhongMaterial({ color: '#2f7f88', specular: '#c9d8cf', shininess: 70, normalMap: ripples(), normalScale: new THREE.Vector2(1.5, 1.5), transparent: true, opacity: 0.9 }),
  };
}
/** Waves run along every flag, from the pole to its free end. */
export const breeze = { value: 0 };
function flutter(material: THREE.MeshLambertMaterial): THREE.MeshLambertMaterial {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uBreeze = breeze;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uBreeze;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float along = uv.x;
        float beat = uBreeze * 5.0 + modelMatrix[3].x * 1.7 + modelMatrix[3].z;
        transformed.z += (sin(along * 7.0 - beat) * 0.075 + sin(along * 12.0 - beat * 1.6 + uv.y * 2.0) * 0.025) * along;
        transformed.y -= along * along * (0.05 + 0.03 * sin(beat * 0.4));`);
  };
  material.customProgramCacheKey = () => 'flag';
  return material;
}
/** Slopes of small waves, tiling. */
function ripples(): THREE.DataTexture {
  const side = 64;
  const data = new Uint8Array(side * side * 4);
  const turn = (Math.PI * 2) / side;
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      let [dx, dy] = [0, 0];
      for (const [kx, ky, size, from] of [[2, 1, 0.22, 0], [-1, 3, 0.2, 1.7], [4, -2, 0.12, 3.1], [3, 5, 0.09, 0.6], [-6, 2, 0.06, 2.2]]) {
        const s = Math.cos((x * kx + y * ky) * turn + from) * size;
        dx += s * Math.sign(kx);
        dy += s * Math.sign(ky);
      }
      data.set([128 + dx * 120, 128 + dy * 120, 255, 255], (y * side + x) * 4);
    }
  }
  const t = new THREE.DataTexture(data, side, side);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
export type Materials = ReturnType<typeof makeMaterials>;
type Material = keyof Materials;

/** Which surfaces have bumps, and how deep they are. */
const BUMPY: Partial<Record<Material, [BumpName, number]>> = {
  brick: ['brick-bump', 0.9], mud: ['mud-bump', 1.6], plaster: ['plaster-bump', 1.1], mudbrick: ['mudbrick-bump', 0.6], paving: ['paving-bump', 0.9],
  stone: ['stonewall-bump', 0.9], thatch: ['thatch-bump', 1], planks: ['planks-bump', 1], roof: ['roofplanks-bump', 1],
};
/** Make the surfaces as fine as the player asked for. */
export function refine(materials: Materials, graphics: Graphics) {
  for (const [name, m] of Object.entries(materials) as [Material, THREE.MeshLambertMaterial][]) {
    const bumpy = BUMPY[name];
    if (bumpy) {
      const [picture, depth] = bumpy;
      if (graphics !== 'high') {
        m.normalMap?.dispose();
        m.normalMap = null;
      } else if (!m.normalMap) {
        m.normalMap = bump(picture);
        if (m.normalMap && m.map) m.normalMap.repeat.copy(m.map.repeat);
        m.normalScale.setScalar(depth);
      }
    }
    if (m.defines) {
      const drawn = m.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile;
      for (const extra of ['STREAKS', 'LAMPS']) {
        if (graphics === 'low') delete m.defines[extra];
        else if (drawn) m.defines[extra] = 1;
      }
    }
    m.needsUpdate = true;
  }
}

const FACES = (w: number, h: number, d: number) => [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
/** A box standing on height y, with its texture kept the same size on every face. */
function slab(w: number, h: number, d: number, across = 1, deep = 1): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d, across, 1, deep);
  const { uv } = g.attributes;
  let i = 0;
  FACES(w, h, d).forEach(([u, v], f) => {
    const corners = [deep + 1, deep + 1, across + 1, across + 1, across + 1, across + 1][f] * (f === 2 || f === 3 ? deep + 1 : 2);
    for (const end = i + corners; i < end; i++) uv.setXY(i, uv.getX(i) * u, uv.getY(i) * v);
  });
  return g;
}
/** The 36 corners of a box: which side of the middle they lie on, where they look, and their place on the picture. */
const BOX = (() => {
  const { position, normal, uv } = new THREE.BoxGeometry(2, 2, 2).toNonIndexed().attributes;
  return { side: position.array as Float32Array, normal: normal.array as Float32Array, uv: uv.array as Float32Array };
})();
/** The same as a slab moved to its place, without the many steps in between: buildings are made of hundreds of boxes. `sized`: the texture keeps its size on every face. */
function block(w: number, h: number, d: number, x: number, y: number, z: number, sized = true): THREE.BufferGeometry {
  const position = new Float32Array(108);
  const uv = new Float32Array(BOX.uv);
  const [a, b, c] = [w / 2, h / 2, d / 2];
  for (let i = 0; i < 108; i += 3) {
    position[i] = Math.fround(BOX.side[i] * a) + x;
    position[i + 1] = Math.fround(BOX.side[i + 1] * b) + y;
    position[i + 2] = Math.fround(BOX.side[i + 2] * c) + z;
  }
  // Two faces along x, two along y and two along z, of six corners each.
  if (sized) {
    for (let i = 0; i < 36; i++) {
      uv[i * 2] *= i < 12 ? d : w;
      uv[i * 2 + 1] *= i >= 12 && i < 24 ? d : h;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(BOX.normal), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}
/** Lets a mat hang through between its supports, with small bumps. The mat lies around the middle. */
function sag(g: THREE.BufferGeometry, w: number, d: number, by: number, rough: number): THREE.BufferGeometry {
  const { position } = g.attributes;
  for (let i = 0; i < position.count; i++) {
    const [x, z] = [position.getX(i), position.getZ(i)];
    const [u, v] = [Math.min(1, Math.abs(x / w) * 2), Math.min(1, Math.abs(z / d) * 2)];
    position.setY(i, position.getY(i) - by * (1 - u * u) * (0.35 + 0.65 * (1 - v * v)) + (noise(x * 3.1 + 40, z * 3.1 + 40, 421) - 0.5) * rough * 2);
  }
  g.computeVertexNormals();
  return g;
}
/** The name of a shape that throws no shadow. */
const FINE = 'fine';
/** Loose ends of straw along the lower edge of a slope of thatch. */
function fringe(long: number, slope: number, side: number, thick: number): THREE.BufferGeometry {
  const n = Math.round(long / 0.075);
  const position: number[] = [];
  const normal: number[] = [];
  const color: number[] = [];
  const tones = ['#b89a5e', '#9c7f4a', '#c9ae74', '#84693e'].map((c) => new THREE.Color(c));
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n - 0.5) * long;
    const [a, b, t] = [noise(i, 1, 431), noise(i, 2, 431), tones[Math.floor(noise(i, 3, 431) * 3.99)]];
    const z = side * (slope - 0.03);
    const h = thick * (0.25 + b * 0.6);
    // Wound so that each side of the roof shows its face to the sky.
    for (const [px, py, pz] of [[x - 0.045 * -side, h, z], [x + 0.045 * -side, h, z], [x + (a - 0.5) * 0.12, h - 0.05 - a * 0.08, z + side * (0.06 + b * 0.1)]]) {
      position.push(px, py, pz);
      normal.push(0, 1, 0);
      color.push(t.r, t.g, t.b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.name = FINE;
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 6), 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  return g;
}
/** Walls that hands have made and years have worn: finer than a plain box, with chipped edges. Nobody sees their underside. */
const EARTHEN: readonly Material[] = ['mud', 'plaster', 'mudbrick'];
function worn(w: number, h: number, d: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const n = (v: number) => Math.min(6, Math.max(1, Math.round(v / 0.42)));
  const box = new THREE.BoxGeometry(w, h, d, n(w), n(h), n(d)).toNonIndexed();
  const { position, normal } = box.attributes;
  const keep: number[] = [];
  const normals: number[] = [];
  const uv: number[] = [];
  const chip = Math.min(0.042, Math.min(w, h, d) * 0.16);
  // Thick walls lean inwards as they rise.
  const batter = h > 0.85 && Math.min(w, d) > 0.8 ? 0.032 : 0;
  for (let i = 0; i < position.count; i++) {
    const [nx, ny] = [normal.getX(i), normal.getY(i)];
    if (ny < -0.5) continue;
    let [px, py, pz] = [position.getX(i), position.getY(i), position.getZ(i)];
    const [ex, ey, ez] = [w / 2 - Math.abs(px) < 0.001, h / 2 - py < 0.001, d / 2 - Math.abs(pz) < 0.001];
    if (nx) uv.push(pz, py);
    else if (ny) uv.push(px, pz);
    else uv.push(px, py);
    // The same place always gives the same chip, so that no gap opens between two faces.
    if (+ex + +ey + +ez > 1) {
      const bite = chip * (0.2 + noise(px * 7.3 + x * 3.1, py * 6.1 + pz * 8.7 + z * 2.3 + y, 411) * 1.1);
      if (ex) px -= Math.sign(px) * bite;
      if (ey) py -= bite * 0.8;
      if (ez) pz -= Math.sign(pz) * bite;
    }
    const high = py / h + 0.5;
    px *= 1 - (batter * 2 * high) / w;
    pz *= 1 - (batter * 2 * high) / d;
    keep.push(px + x, py + y + h / 2, pz + z);
    normals.push(nx, ny, normal.getZ(i));
  }
  box.dispose();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(keep, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

/** Bends a whole model a little out of true. It only looks at the place of a point, so doors and beams stay on their walls. */
function lean(g: THREE.BufferGeometry, by: number, seed: number) {
  const p = g.attributes.position.array as Float32Array;
  const n = g.attributes.normal.array as Float32Array;
  // Plain numbers instead of lists: a building must appear without holding up the picture.
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i];
    const y = p[i + 1];
    const z = p[i + 2];
    const high = by * 0.7 * Math.min(1, Math.max(0, y / 0.3));
    const a = x * 2.1 + y * 1.5 + z * 2.7 + seed;
    const b = x * -2.9 + y * 2.3 + z * 1.7 + seed * 2;
    const c = x * 1.3 + y * 3.1 - z * 2.4 + seed * 3;
    p[i] = x + Math.sin(a) * by;
    p[i + 1] = y + Math.sin(b) * high;
    p[i + 2] = z + Math.sin(c) * by;
    // The surface turns with it, so that light shows the dents.
    const ta = Math.cos(a) * by * n[i] * 2.2;
    const tb = Math.cos(b) * high * n[i + 1] * 2.2;
    const tc = Math.cos(c) * by * n[i + 2] * 2.2;
    const nx = n[i] - ta * 2.1 + tb * 2.9 - tc * 1.3;
    const ny = n[i + 1] - ta * 1.5 - tb * 2.3 - tc * 3.1;
    const nz = n[i + 2] - ta * 2.7 - tb * 1.7 + tc * 2.4;
    const long = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    n[i] = nx / long;
    n[i + 1] = ny / long;
    n[i + 2] = nz / long;
  }
}
/** How crooked each kind of building is. City walls and streets must fit their neighbours, so they stay straight. */
const CROOKED: Partial<Record<BuildingKind, number>> = {
  storehouse: 0.022, cattleShed: 0.025, kiln: 0.016, brickyard: 0.018, weaver: 0.016, beadMaker: 0.016, shellCutter: 0.016, coppersmith: 0.018, sealCutter: 0.014, healer: 0.02, dairy: 0.018, dryingYard: 0.02, armoury: 0.012, camp: 0.012, granary: 0.01, market: 0.012, windmill: 0.01,
};

const scaleUv = (g: THREE.BufferGeometry, u: number, v: number) => {
  const { uv } = g.attributes;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * u, uv.getY(i) * v);
  return g;
};

const PICKS = 4;
/** A burial ground shows no more graves than this, however many rest there. */
export const MOST_GRAVES = 12;
/** Neighbours differ: each house has one of four looks, fixed by where it stands. */
export const lookOf = (b: { x: number; z: number }) => Math.floor(noise(b.x * 1.7 + 0.5, b.z * 2.3 + 0.5, 77) * 997) % PICKS;

export function heightOf(b: { kind: BuildingKind; level: number }): number {
  return {
    center: 4.4, bridge: 0.7, woodWall: 1.35, woodTower: 4, storehouse: 2.1, house: [1.7, 1.9, 2.6, 2.9][b.level - 1], farm: 0.4, garden: 0.5, brickyard: 1.2, kiln: 1.5,
    tradingYard: 1.6, guardhouse: 3.3, tower: 4.1, wall: 1.35, gate: 2.3, well: 1.3, granary: 2.3, greatBath: 1.8, market: 1.7, cattleShed: 1.5, temple: 3.2, windmill: 4,
    cottonField: 0.5, weaver: 1.7, beadMaker: 1.6, shellCutter: 1.5, coppersmith: 1.7, sealCutter: 1.6, road: 0.1, drain: 0.1, canal: 0.1, dock: 1.5, reservoir: 0.72, healer: 1.6, burialGround: 0.6,
    dryingYard: 1.1, dairy: 1.6, palace: 4.6, camp: 1.9, drillYard: 1.2, armoury: 2.2, greatGranary: 3.7, pillaredHall: 3.9, greatDock: 2.3,
  }[b.kind];
}

/** The planks of a bridge rise a little towards the middle. x is a place on the map. */
export function deckHeight(b: { x: number; w: number }, x: number): number {
  const t = (x - b.x + 1) / (b.w + 2);
  return 0.03 + 0.55 * Math.sin(Math.PI * Math.min(1, Math.max(0, t))) ** 0.7;
}

/** Never seen itself. */
const SHADE = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
/** Beads, handles and beam ends are too small for a shadow that anyone would miss. */
function throwsShadow(g: THREE.BufferGeometry): boolean {
  // So many corners for so little shade: jars throw the shadow of a plainer shape, see `shades`.
  if (g.name === FINE) return false;
  g.computeBoundingBox();
  const { min, max } = g.boundingBox!;
  return Math.hypot(max.x - min.x, max.y - min.y, max.z - min.z) > 0.3;
}

export class Builder {
  readonly parts = new Map<Material, THREE.BufferGeometry[]>();
  /** Smoke has blackened the walls here: a place and how far it reaches. */
  private smoked: [x: number, y: number, z: number, r: number][] = [];

  /** Seen only by the sun. */
  readonly shades: THREE.BufferGeometry[] = [];
  /** Flat roofs behind their low walls: dirt gathers and little light falls along the edges. */
  private sunk: [x0: number, z0: number, x1: number, z1: number, y: number][] = [];

  put(m: Material, g: THREE.BufferGeometry) {
    const flat = unshared(g);
    const list = this.parts.get(m);
    if (list) list.push(flat);
    else this.parts.set(m, [flat]);
  }
  box(m: Material, w: number, h: number, d: number, x: number, y: number, z: number, tilt = 0) {
    if (!tilt && EARTHEN.includes(m) && h > 0.4) this.put(m, worn(w, h, d, x, y, z));
    else if (!tilt) this.put(m, block(w, h, d, x, y + h / 2, z));
    else this.put(m, slab(w, h, d).rotateX(tilt).translate(x, y + h / 2, z));
  }
  soot(x: number, y: number, z: number, r = 0.5) {
    this.smoked.push([x, y, z, r]);
  }
  color(color: string, g: THREE.BufferGeometry) {
    this.put('paint', tint(g, color));
  }
  colorBox(color: string, w: number, h: number, d: number, x: number, y: number, z: number, turn = 0) {
    this.color(color, turn ? new THREE.BoxGeometry(w, h, d).rotateZ(turn).translate(x, y + h / 2, z) : block(w, h, d, x, y + h / 2, z, false));
  }
  post(x: number, y: number, z: number, h: number, r = 0.05, m: Material = 'planks') {
    this.put(m, scaleUv(new THREE.CylinderGeometry(r * 0.9, r, h, 8, 1), r * 6, h).translate(x, y + h / 2, z));
  }

  /** Colours that change with height: the dirty foot of a pot, the bright shoulder of a sack. */
  private graded(g: THREE.BufferGeometry, color: string, y: number, h: number, foot = 0.5, top = 1.16) {
    const flat = tint(g, color);
    flat.name = FINE;
    const { position, color: c } = flat.attributes;
    for (let i = 0; i < c.count; i++) {
      const k = foot + (top - foot) * Math.min(1, Math.max(0, (position.getY(i) - y) / h));
      c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k);
    }
    this.put('paint', flat);
  }
  /** Harappan pots: fired clay with black bands. No two came out of the kiln in the same colour or shape. */
  pot(x: number, z: number, s = 1, y = 0) {
    const pick = Math.floor(noise(x * 9.1 + y * 3, z * 7.7, 433) * 997);
    // Round water jars, tall ones for oil and grain, and wide open ones.
    const shape = [
      [[0.05, 0], [0.12, 0.06], [0.155, 0.16], [0.13, 0.25], [0.07, 0.3], [0.09, 0.34]],
      [[0.045, 0], [0.1, 0.09], [0.145, 0.22], [0.14, 0.31], [0.08, 0.39], [0.068, 0.42], [0.09, 0.45]],
      [[0.06, 0], [0.14, 0.07], [0.168, 0.17], [0.15, 0.24], [0.125, 0.265], [0.15, 0.29]],
    ][pick % 3];
    const top = shape[shape.length - 1];
    this.graded(new THREE.LatheGeometry(shape.map(([r, h]) => new THREE.Vector2(r * s, h * s)), 10).translate(x, y, z), ['#a5583a', '#b56a42', '#8f4a33', '#b88257', '#9c6244'][pick % 5], y, 0.24 * s);
    const belly = shape[2];
    this.shades.push(new THREE.CylinderGeometry(belly[0] * 0.7 * s, belly[0] * 0.9 * s, top[1] * s, 5, 1, true).translate(x, y + (top[1] / 2) * s, z).toNonIndexed());
    if (pick % 4) this.color('#2b1712', new THREE.CylinderGeometry((belly[0] - 0.004) * s, (belly[0] + 0.003) * s, 0.024 * s, 10, 1, true).translate(x, y + (belly[1] + 0.03) * s, z));
    this.color('#1d100c', new THREE.CircleGeometry(top[0] * 0.86 * s, 10).rotateX(-Math.PI / 2).translate(x, y + (top[1] - 0.012) * s, z));
  }
  /** A flat basket with what was dried or picked. */
  basket(x: number, z: number, y: number, s: number, load: string) {
    this.graded(new THREE.CylinderGeometry(0.17 * s, 0.12 * s, 0.1 * s, 10, 1, true).translate(x, y + 0.05 * s, z), '#b08a52', y, 0.1 * s);
    this.color('#7d5a36', new THREE.CylinderGeometry(0.182 * s, 0.176 * s, 0.024 * s, 10, 1, true).translate(x, y + 0.096 * s, z));
    this.color(load, new THREE.SphereGeometry(0.16 * s, 8, 2, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.4, 1).translate(x, y + 0.075 * s, z));
  }
  /** Firewood, stacked against a wall. It lies along x. */
  firewood(x: number, y: number, z: number, long = 0.5) {
    for (let i = 0; i < 7; i++) {
      const row = i < 4 ? 0 : 1;
      const at = i < 4 ? i - 1.5 : i - 5;
      const r = 0.036 + noise(i, x, 437) * 0.014;
      this.color(['#6f4d30', '#85613f', '#5d4029'][i % 3], new THREE.CylinderGeometry(r, r, long * (0.85 + noise(i, z, 438) * 0.25), 5).rotateZ(Math.PI / 2).translate(x + (noise(i, 1, 439) - 0.5) * 0.06, y + 0.04 + row * 0.07, z + at * 0.088));
    }
  }
  /** Washing on a rope between two sticks. */
  washing(x0: number, x1: number, z: number, y: number) {
    for (const x of [x0, x1]) this.post(x, y, z, 0.52, 0.018);
    const long = x1 - x0;
    this.color('#8a6540', new THREE.BoxGeometry(long, 0.012, 0.012).translate((x0 + x1) / 2, y + 0.5, z));
    const n = Math.max(2, Math.round(long / 0.24));
    for (let i = 0; i < n; i++) {
      const wide = (long / n) * 0.84;
      const h = 0.26 + noise(i, x0 * 7, 441) * 0.14;
      this.drape(['#c9b88f', '#95523c', '#66706e', '#b08f50', '#d3c6a4'][Math.floor(noise(i, z * 5 + x0, 442) * 4.99)], wide, h, x0 + ((i + 0.5) / n) * long, y + 0.5, z);
    }
  }
  /** Cloth that hangs straight down in folds. */
  drape(color: string, w: number, h: number, x: number, y: number, z: number, side: 'x' | 'z' = 'z') {
    const g = new THREE.PlaneGeometry(w, h, 7, 1).translate(0, -h / 2, 0);
    const { position } = g.attributes;
    for (let i = 0; i < position.count; i++) position.setZ(i, Math.sin((position.getX(i) / w) * 17 + x * 9) * 0.016 * (0.4 - position.getY(i) / h));
    g.computeVertexNormals();
    if (side === 'x') g.rotateY(-Math.PI / 2);
    this.graded(g.translate(x, y, z), color, y - h, h, 0.72, 1.08);
    const sheet = new THREE.PlaneGeometry(w, h);
    if (side === 'x') sheet.rotateY(-Math.PI / 2);
    this.shades.push(sheet.translate(x, y - h / 2, z).toNonIndexed());
  }
  /** A long red cloth with a golden border and the sign of the city, hanging from a rod on a wall that faces the front. */
  hanging(x: number, y: number, z: number, w: number, h: number, color: string, still = false) {
    this.color('#6b4a30', new THREE.CylinderGeometry(0.022, 0.022, w + 0.16, 6).rotateZ(Math.PI / 2).translate(x, y, z));
    for (const s of [-1, 1]) this.color('#d9a94a', new THREE.SphereGeometry(0.036, 7, 5).translate(x + s * (w / 2 + 0.08), y, z));
    const cloth = (g: THREE.BufferGeometry, tone: string, out: number) => {
      const { position, uv } = g.attributes;
      // Only a little of the wave of a flag, and more towards the free end.
      for (let i = 0; i < position.count; i++) uv.setXY(i, Math.max(0, -position.getY(i) / h) * 0.42, position.getX(i));
      this.put(still ? 'paint' : 'cloth', tint(g.translate(x, y, z + out), tone));
    };
    const sheet = new THREE.PlaneGeometry(w, h, 2, 5).translate(0, -h / 2, 0);
    const { position } = sheet.attributes;
    // It ends in a point.
    for (let i = 0; i < position.count; i++) if (position.getY(i) < -h + 0.01 && Math.abs(position.getX(i)) < 0.01) position.setY(i, -h - w * 0.28);
    cloth(sheet, color, 0.012);
    const gold = '#cf9f45';
    for (const s of [-1, 1]) cloth(new THREE.PlaneGeometry(w * 0.055, h, 1, 5).translate(s * w * 0.41, -h / 2, 0), gold, 0.02);
    cloth(new THREE.PlaneGeometry(w * 0.82, h * 0.03, 1, 1).translate(0, -h * 0.07, 0), gold, 0.02);
    const mid = -h * 0.46;
    cloth(new THREE.RingGeometry(w * 0.2, w * 0.265, 4, 1).translate(0, mid, 0), gold, 0.02);
    cloth(new THREE.CircleGeometry(w * 0.085, 4).translate(0, mid, 0), gold, 0.02);
    for (const [dx, dy] of [[0, 1], [0, -1]]) cloth(new THREE.CircleGeometry(w * 0.075, 4).translate(dx, mid + dy * w * 0.37, 0), gold, 0.02);
  }
  /** Flat pillars against a wall, as thick walls of mud have them. */
  ribs(m: Material, n: number, w: number, h: number, x: number, y: number, z: number, thick = 0.07) {
    for (let i = 0; i < n; i++) this.put(m, slab(0.17, h, thick * 2).translate(x + (i / (n - 1) - 0.5) * w, y + h / 2, z));
  }
  plant(x: number, z: number, s = 1, bloom = '#e8583c', y = 0) {
    const seed = Math.round(Math.abs(x * 97 + z * 57) * 10) + 1;
    this.put('paint', herb(seed, 0.34 * s, bloom).translate(x, y, z));
  }
  /** A framed opening. `side` z faces the front of the building, x its left side. */
  opening(side: 'x' | 'z', x: number, y: number, z: number, w: number, h: number, door = false) {
    const place = (m: Material, across: number, up: number, deep: number, a: number, b: number) =>
      (side === 'z' ? this.box(m, across, up, deep, x + a, y + b, z) : this.box(m, deep, up, across, x, y + b, z + a));
    place('dark', w, h, 0.06, 0, 0);
    // Lamps and hearths behind a door or a window have blackened the wall over it.
    if (noise(x * 5.3 + z, y * 4.1 + z * 3.7, 419) > (door ? 0.25 : 0.5)) this.soot(x, y + h + 0.05, z, door ? 0.55 : 0.4);
    place('planks', w + 0.2, 0.085, 0.17, 0, h);
    // The threshold stands out from the wall.
    if (door) place('planks', w + 0.14, 0.05, 0.26, 0, -0.012);
    for (const s of [-1, 1]) place('planks', 0.07, h, 0.11, s * (w / 2 + 0.02), 0);
    const curtain = door && w < 0.5 && noise(x * 3.7 + y, z * 5.9, 443) > 0.45;
    if (curtain) {
      const tone = ['#8a4030', '#59625f', '#ad8646', '#6d4a35'][Math.floor(noise(z * 4.3, x * 6.1, 444) * 3.99)];
      if (side === 'z') this.drape(tone, w * 0.66, h * 0.92, x - w * 0.16, y + h - 0.01, z + 0.065);
      else this.drape(tone, w * 0.66, h * 0.92, x - 0.065, y + h - 0.01, z - w * 0.16, 'x');
    } else if (door) place('planks', w * 0.46, h * 0.96, 0.09, -w * 0.25, 0);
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
      const soft = m === 'thatch';
      const long = along + over * 2;
      const set = (part: THREE.BufferGeometry) => part.rotateX(s * angle).translate(0, rise, 0).rotateY(turn).translate(x, y, z);
      if (!soft) {
        this.put(m, set(slab(long, thick, slope).translate(0, thick / 2, s * (slope / 2))));
        continue;
      }
      // Straw is laid from the eaves up, each layer over the one below, and its ends hang out unevenly.
      const LAYERS = 3;
      for (let i = 0; i < LAYERS; i++) {
        const end = (slope * (i + 1)) / LAYERS;
        const deep = slope / LAYERS + (i ? 0.24 : 0);
        const g = slab(long - i * 0.02, thick * 0.8, deep, 7, 2);
        // The upper edge of a layer goes under the next one.
        g.rotateX(s * 0.045).translate(0, thick * 0.42 + (LAYERS - 1 - i) * 0.028, s * (end - deep / 2));
        this.put(m, set(sag(g, long, slope * 2, 0.055, 0.02)));
        const ends = sag(fringe(long, end, s, thick * 0.8 + (LAYERS - 1 - i) * 0.03), long, slope * 2, 0.055, 0.02);
        const { normal } = ends.attributes;
        for (let k = 0; k < normal.count; k++) normal.setXYZ(k, 0, 1, 0);
        this.put('paint', set(ends));
      }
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
  /** A flat roof with a low wall around it, raised at the corners, and the ends of its beams showing on the sides in view. */
  flatRoof(m: Material, w: number, d: number, x: number, y: number, z: number, wall = 0.16) {
    const [fw, fd] = [w - 0.2, d - 0.2];
    const floor = new THREE.PlaneGeometry(1, 1, 4, 4).rotateX(-Math.PI / 2);
    const { position, uv } = floor.attributes;
    const at = (t: number, long: number) => (Math.abs(t) > 0.4 ? Math.sign(t) * (long / 2) : Math.abs(t) > 0.1 ? Math.sign(t) * (long / 2 - Math.min(0.2, long * 0.22)) : 0);
    for (let i = 0; i < position.count; i++) {
      const [px, pz] = [at(position.getX(i), fw), at(position.getZ(i), fd)];
      position.setXYZ(i, px, 0, pz);
      uv.setXY(i, px + x * 0.7, pz + z * 0.7 + y);
    }
    this.put('mud', floor.translate(x, y + 0.05, z));
    this.sunk.push([x - fw / 2, z - fd / 2, x + fw / 2, z + fd / 2, y + 0.05]);
    for (const s of [-1, 1]) {
      this.box(m, w, wall, 0.12, x, y, z + s * (d / 2 - 0.06));
      this.box(m, 0.12, wall, d - 0.24, x + s * (w / 2 - 0.06), y, z);
      if (wall > 0.13) for (const t of [-1, 1]) this.put(m, slab(0.19, wall + 0.09, 0.19).translate(x + s * (w / 2 - 0.085), y + wall / 2 + 0.045, z + t * (d / 2 - 0.085)));
    }
    const beam = (turned: boolean, along: number) => {
      const g = new THREE.CylinderGeometry(0.036, 0.042, 0.24, 5);
      if (turned) this.put('planks', g.rotateZ(Math.PI / 2).translate(x - w / 2 - 0.05, y - 0.12, z + along));
      else this.put('planks', g.rotateX(Math.PI / 2).translate(x + along, y - 0.12, z + d / 2 + 0.05));
    };
    for (const [long, turned] of [[w, false], [d, true]] as const) {
      const beams = Math.max(2, Math.round(long / 0.4));
      for (let i = 0; i < beams; i++) beam(turned, (i - (beams - 1) / 2) * (long / beams));
    }
  }
  /** A mat of reeds on poles, sloping down towards the front by `tilt`. */
  reeds(w: number, d: number, x: number, y: number, z: number, tilt = 0.16, turned = false) {
    const place = (g: THREE.BufferGeometry) => g.rotateX(tilt).rotateY(turned ? -Math.PI / 2 : 0).translate(x, y, z);
    const [across, deep] = turned ? [d, w] : [w, d];
    const hang = Math.min(0.09, across * 0.05);
    const sagged = (g: THREE.BufferGeometry) => place(sag(g, across, deep, hang, 0.012));
    this.put('thatch', sagged(slab(across, 0.05, deep, 6, 4)));
    const poles = Math.max(4, Math.round(across / 0.17));
    for (let i = 0; i < poles; i++) {
      const at = (i - (poles - 1) / 2) * (across / poles) + (noise(i, 2, 61) - 0.5) * 0.04;
      const long = deep + 0.08 + noise(i, 5, 62) * 0.1;
      this.color(['#c9a868', '#b8935a', '#d8bb7c', '#a98450'][i % 4], sagged(new THREE.CylinderGeometry(0.018, 0.022, long, 5, 4, true).rotateX(Math.PI / 2).rotateY((noise(i, 9, 63) - 0.5) * 0.09).translate(at, 0.043 + noise(i, 3, 64) * 0.012, 0)));
    }
    for (const t of [-0.32, 0.32]) this.color('#8a6540', sagged(new THREE.CylinderGeometry(0.018, 0.018, across + 0.04, 5, 6).rotateZ(Math.PI / 2).translate(0, 0.075, deep * t)));
  }
  /** Steps against a wall, climbing along x from `x0` to `x1`. */
  stairs(m: Material, x0: number, x1: number, z: number, height: number, width: number, y = 0) {
    const n = Math.max(4, Math.round(height / 0.17));
    for (let i = 0; i < n; i++) {
      const step = (x1 - x0) / n;
      this.box(m, Math.abs(step) + 0.01, (height * (i + 1)) / n, width, x0 + step * (i + 0.5), y, z);
    }
  }
  /** Cloth stretched over poles. It sags between them, and its front edge hangs down in tongues. With `band`, it is woven in stripes. */
  awning(color: string, w: number, d: number, x: number, y: number, z: number, tilt = 0.2, band?: string) {
    const n = Math.max(6, Math.round(w / 0.15));
    const g = unshared(new THREE.PlaneGeometry(w, d, n, 3).rotateX(-Math.PI / 2));
    const drop = Math.min(0.07, w * 0.05);
    const low = (px: number, pz: number) => -drop * Math.cos((px / w) * Math.PI * 2.02) * (1 - 0.3 * Math.abs(pz / d)) - 0.03 + Math.sin(px * 23 + pz * 5) * 0.004;
    const tongues: number[] = [];
    for (let i = 0; i < n; i++) {
      const [a, b] = [(i / n - 0.5) * w, ((i + 1) / n - 0.5) * w];
      const [ya, yb] = [low(a, d / 2), low(b, d / 2)];
      const long = 0.075;
      tongues.push(a, ya, d / 2, b, yb, d / 2, (a + b) / 2, (ya + yb) / 2 - long * 1.35, d / 2 + 0.02);
    }
    const { position } = g.attributes;
    for (let i = 0; i < position.count; i++) position.setY(i, low(position.getX(i), position.getZ(i)));
    const edge = new THREE.BufferGeometry();
    edge.setAttribute('position', new THREE.Float32BufferAttribute(tongues, 3));
    edge.setAttribute('normal', new THREE.Float32BufferAttribute(tongues.map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
    edge.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 6), 2));
    const [one, two, dark] = [new THREE.Color(color), new THREE.Color(band ?? color), new THREE.Color()];
    for (const part of [g, edge]) {
      const at = part.attributes.position;
      const tones = new Float32Array(at.count * 3);
      for (let i = 0; i < at.count; i += 3) {
        const middle = (at.getX(i) + at.getX(i + 1) + at.getX(i + 2)) / 3 / w + 0.5;
        const stripe = Math.min(n - 1, Math.floor(middle * n));
        for (let k = i; k < i + 3; k++) {
          // Bleached where it is stretched, dusty where it hangs through.
          const wear = 1.06 + (at.getY(k) + 0.03) * 2.6 + (noise(at.getX(k) * 6 + x, at.getZ(k) * 6 + z, 445) - 0.5) * 0.16;
          dark.copy(stripe % 2 ? two : one).multiplyScalar(part === edge ? 0.86 : wear);
          tones.set([dark.r, dark.g, dark.b], k * 3);
        }
      }
      part.setAttribute('color', new THREE.BufferAttribute(tones, 3));
    }
    g.computeVertexNormals();
    for (const part of [g, edge]) this.put('paint', part.rotateX(tilt).translate(x, y, z));
  }
  /** A small tree in a clay tub. */
  tub(x: number, z: number, s = 1, y = 0) {
    this.color('#a8532f', new THREE.CylinderGeometry(0.13 * s, 0.09 * s, 0.16 * s, 12).translate(x, y + 0.08 * s, z));
    this.color('#5a4030', new THREE.CylinderGeometry(0.018 * s, 0.025 * s, 0.3 * s, 5).translate(x, y + 0.3 * s, z));
    this.put('paint', leafBall(Math.round(Math.abs(x) * 100) + 3, 0.26 * s).translate(x, y + 0.5 * s, z));
  }
  /** A sleeping mat with stripes. */
  mat(x: number, y: number, z: number, w = 0.34, d = 0.5) {
    this.colorBox('#c4a873', w, 0.015, d, x, y, z);
    for (const t of [-0.3, 0, 0.3]) this.colorBox('#8a4a34', w * 0.92, 0.018, 0.03, x, y, z + t * d);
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
    const flag = new THREE.PlaneGeometry(0.5, 0.3, 10, 2);
    this.put('cloth', tint(flag.translate(x + 0.27, y + h - 0.24, z), color));
  }

  /** Darkens the earthen walls near fires, and bends everything a little. */
  private age(g: THREE.BufferGeometry, name: Material, crooked: number, seed: number) {
    if ((this.smoked.length || this.sunk.length) && EARTHEN.includes(name)) {
      const { position } = g.attributes;
      const soot = new Float32Array(position.count);
      for (let i = 0; i < soot.length; i++) {
        for (const [x, y, z, r] of this.smoked) {
          const up = position.getY(i) - y;
          // Smoke climbs, so the stain is taller than it is wide.
          const far = Math.hypot(position.getX(i) - x, position.getZ(i) - z, up > 0 ? up * 0.55 : up * 2.2) / r;
          if (far < 1) soot[i] = Math.max(soot[i], 1 - far);
        }
      }
      if (name === 'mud') {
        for (const [x0, z0, x1, z1, y] of this.sunk) {
          for (let i = 0; i < soot.length; i++) {
            const [px, pz] = [position.getX(i), position.getZ(i)];
            if (Math.abs(position.getY(i) - y) > 0.004 || px < x0 - 0.01 || px > x1 + 0.01 || pz < z0 - 0.01 || pz > z1 + 0.01) continue;
            if (Math.min(px - x0, x1 - px, pz - z0, z1 - pz) < 0.07) soot[i] = Math.max(soot[i], 0.62);
          }
        }
      }
      g.setAttribute('aSoot', new THREE.BufferAttribute(soot, 1));
    }
    if (crooked) lean(g, crooked, seed);
  }

  group(materials: Materials, crooked = 0, seed = 0): THREE.Group {
    const model = new THREE.Group();
    const solid: Float32Array[] = [];
    for (const [name, list] of this.parts) {
      const mesh = new THREE.Mesh(mergeGeometries(list), materials[name]);
      this.age(mesh.geometry, name, crooked, seed);
      if (name !== 'dark' && name !== 'water' && name !== 'tank') {
        const { array } = mesh.geometry.attributes.position;
        let from = 0;
        for (const g of list) {
          const to = from + g.attributes.position.count * 3;
          if (throwsShadow(g)) solid.push(array.subarray(from, to) as Float32Array);
          from = to;
        }
      }
      for (const g of list) g.dispose();
      mesh.receiveShadow = true;
      model.add(mesh);
    }
    for (const g of this.shades) solid.push(g.attributes.position.array as Float32Array);
    // One plain shape throws the shadow of the whole house, instead of every surface on its own.
    const all = new Float32Array(solid.reduce((n, a) => n + a.length, 0));
    let at = 0;
    for (const a of solid) {
      all.set(a, at);
      at += a.length;
    }
    const shade = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(all, 3)), SHADE);
    shade.castShadow = true;
    // The shadow is drawn before the picture, where nothing is left of it.
    shade.onBeforeRender = () => shade.geometry.setDrawRange(0, 0);
    shade.onAfterRender = () => shade.geometry.setDrawRange(0, Infinity);
    model.add(shade);
    return model;
  }
}

/** The square top of one tile of street: worn paving with a kerb of bricks set on edge. */
export function streetShape(drained: boolean): Partial<Record<'paving' | 'brick' | 'fertile', THREE.BufferGeometry>> {
  const top = 0.045;
  const flat = (g: THREE.BufferGeometry) => (g.index ? g.toNonIndexed() : g);
  if (!drained) return { paving: flat(slab(1, 0.5, 1).translate(0, top - 0.25, 0)) };
  // The drain runs along x. Brick covers lie over it, with a gap here and there to look inside and to clean it.
  return {
    paving: mergeGeometries([-1, 1].map((s) => slab(1, 0.5, 0.36).translate(0, top - 0.25, s * 0.32))),
    // Wet dark mud. The black of the windows would light up at night.
    fertile: flat(slab(1, 0.4, 0.28).translate(0, top - 0.215, 0)),
    brick: mergeGeometries([
      ...[-0.38, -0.13, 0.12].map((x) => slab(0.23, 0.05, 0.27).translate(x, top, 0)),
      ...[-1, 1].map((s) => slab(1, 0.07, 0.06).translate(0, top, s * 0.165)),
    ]),
  };
}

/** A craftsman's house: a mud-brick room at the back and an open, shaded yard in front, where the work is done. */
function workshop(b: Builder, w: number, d: number, shade: 'reeds' | string) {
  b.box('paving', w, 0.36, d, 0, -0.3, 0);
  b.box('mudbrick', w, 1.05, d * 0.42, 0, 0.06, -d * 0.29);
  b.flatRoof('mudbrick', w, d * 0.42, 0, 1.11, -d * 0.29, 0.16);
  b.opening('z', -w * 0.24, 0.08, -d * 0.075, 0.4, 0.72, true);
  b.opening('x', -w / 2 - 0.01, 0.48, -d * 0.29, 0.28, 0.28);
  b.box('mudbrick', 0.12, 0.4, d * 0.56, w / 2 - 0.06, 0.06, d * 0.2);
  for (const x of [-w / 2 + 0.1, w / 2 - 0.1]) b.post(x, 0.06, d * 0.4, 0.86, 0.032);
  if (shade === 'reeds') b.reeds(w * 0.98, d * 0.5, 0, 1.02, d * 0.16, 0.12);
  else b.awning(shade, w * 0.96, d * 0.52, 0, 1.03, d * 0.17, 0.14);
}

function hut(b: Builder, w: number, d: number, look: number) {
  if (look === 3) {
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
    b.pot(x - 0.78, 0.5, 0.7);
    b.basket(x + 0.56, 0.86, 0, 0.9, '#b8522e');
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
    b.firewood(-w * 0.32, 0, d * 0.33, 0.42);
    b.basket(w * 0.12, d * 0.46, 0, 0.9, '#d8b264');
    b.mat(w * 0.08, 0.005, d * 0.38, 0.5, 0.26);
  } else if (look === 2) {
    // A mud house with a flat roof, a ladder and a striped awning.
    b.box('mud', w * 0.8, 1.5, d * 0.85, w * 0.06, -0.3, -d * 0.06);
    b.flatRoof('mud', w * 0.8, d * 0.85, w * 0.06, 1.2, -d * 0.06);
    b.opening('z', w * 0.18, 0, d * 0.37, 0.42, 0.78, true);
    b.opening('z', -w * 0.18, 0.42, d * 0.37, 0.34, 0.32);
    b.awning('#cfbb90', w * 0.52, 0.5, w * 0.17, 1.04, d * 0.5, 0.24, '#8f4635');
    for (const s of [-1, 1]) b.post(w * 0.17 + s * w * 0.24, 0, d * 0.5 + 0.2, 0.92, 0.022);
    for (const s of [-1, 1]) b.color('#8a6540', new THREE.CylinderGeometry(0.02, 0.02, 1.65, 5).rotateZ(-0.24).translate(-w * 0.43, 0.75, -d * 0.1 + s * 0.13));
    for (let i = 0; i < 5; i++) b.colorBox('#a57c50', 0.03, 0.03, 0.28, -w * 0.485 + i * 0.065, 0.2 + i * 0.27, -d * 0.1);
    b.pot(-w * 0.3, d * 0.44, 0.9);
    b.pot(-w * 0.41, d * 0.46, 0.65);
    b.pot(w * 0.33, -d * 0.3, 0.85, 1.25);
    b.pot(w * 0.2, -d * 0.34, 0.65, 1.25);
    b.mat(w * 0.26, 1.25, d * 0.08, 0.36, 0.5);
    b.basket(-w * 0.18, d * 0.12, 1.25, 1, '#a83c22');
    b.basket(-w * 0.02, d * 0.2, 1.25, 0.85, '#d9b45e');
    b.washing(-w * 0.24, w * 0.12, -d * 0.24, 1.25);
    b.firewood(-w * 0.13, 0, d * 0.45, 0.4);
  } else {
    // Mud walls under a sloping mat of reeds, with a small yard fenced with sticks.
    b.box('mud', w * 0.7, 1.15, d * 0.8, -w * 0.12, -0.3, -d * 0.06);
    b.box('mud', w * 0.7, 0.3, 0.12, -w * 0.12, 0.85, -d * 0.4);
    b.reeds(w * 0.8, d * 1.02, -w * 0.12, 1.06, -d * 0.04, 0.2);
    b.opening('z', -w * 0.04, 0, d * 0.345, 0.36, 0.7, true);
    b.opening('x', -w * 0.475, 0.42, -d * 0.1, 0.28, 0.24);
    b.fence(w * 0.27, d * 0.46, w * 0.5, d * 0.46);
    b.fence(w * 0.5, d * 0.46, w * 0.5, -d * 0.42);
    // A clay oven.
    b.soot(w * 0.27, 0.35, -d * 0.12, 0.7);
    b.color('#c9a27c', new THREE.SphereGeometry(0.2, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(w * 0.37, 0, -d * 0.12));
    b.color('#2a1a12', new THREE.CircleGeometry(0.09, 10).translate(w * 0.37, 0.08, -d * 0.12 + 0.19));
    b.pot(-w * 0.36, d * 0.46, 0.8);
    b.pot(-w * 0.27, d * 0.5, 0.6);
    b.pot(w * 0.4, d * 0.3, 0.7);
    b.firewood(w * 0.36, 0, -d * 0.34, 0.4);
    b.basket(w * 0.2, d * 0.4, 0, 0.9, '#c98f3a');
  }
}

/** Mud brick with a flat roof behind a low wall: people sleep, cook and dry their pots up there. */
function brickHouse(b: Builder, w: number, d: number, look: number) {
  const top = 1.3;
  const stairs = look === 1 || look === 3;
  const wide = stairs ? w * 0.74 : w * 0.96;
  const x = stairs ? w * 0.13 : 0;
  b.box('mudbrick', wide + 0.08, 0.38, d + 0.04, x, -0.3, 0);
  b.box('mudbrick', wide, top + 0.3, d * 0.94, x, -0.3, 0);
  b.flatRoof('mudbrick', wide, d * 0.94, x, top, 0, 0.17);
  // Ribs of brick hold the long wall, and a course stands out under the roof.
  b.ribs('mudbrick', 4, wide - 0.17, top - 0.12, x, 0, d * 0.47, 0.045);
  b.box('mudbrick', wide + 0.05, 0.05, d * 0.94 + 0.05, x, top - 0.02, 0);
  b.opening('z', x + wide * (look % 2 ? 0.05 : 0.22), 0.04, d * 0.475, 0.42, 0.82, true);
  b.opening('z', x - wide * 0.28, 0.55, d * 0.475, 0.32, 0.26);
  b.opening('x', x - wide / 2 - 0.01, 0.55, -d * 0.12, 0.3, 0.26);
  const roof = top + 0.05;
  if (stairs) {
    // Outside stairs up the left side, and a reed roof over a corner of the terrace.
    b.stairs('mudbrick', -w * 0.5 - 0.08, x - wide / 2 + 0.06, -d * 0.28, top + 0.05, 0.36);
    for (const [px, pz] of [[0.02, -0.36], [0.4, -0.36], [0.02, 0.1], [0.4, 0.1]]) b.post(x + wide * px, roof, d * pz, 0.52, 0.026);
    b.reeds(wide * 0.5, d * 0.62, x + wide * 0.21, roof + 0.55, -d * 0.12, 0.1);
    b.mat(x + wide * 0.2, roof, -d * 0.12);
    b.pot(x - wide * 0.18, d * 0.18, 1.0, roof);
    b.pot(x - wide * 0.32, d * 0.05, 0.75, roof);
  } else {
    b.mat(x + wide * 0.26, roof, -d * 0.12);
    b.pot(x - wide * 0.32, d * 0.22, 0.8, roof);
    b.pot(x - wide * 0.2, d * 0.27, 0.65, roof);
    if (look === 2) {
      b.box('mudbrick', wide * 0.36, 0.62, d * 0.46, x - wide * 0.27, roof, -d * 0.2);
      b.box('mud', wide * 0.4, 0.06, d * 0.5, x - wide * 0.27, roof + 0.62, -d * 0.2);
      b.opening('z', x - wide * 0.27, roof, d * 0.035, 0.26, 0.46, true);
    } else {
      for (const [i, load] of ['#a83c22', '#d9b45e', '#6f3420'].entries()) b.basket(x + wide * (i * 0.13 - 0.16), d * (i % 2 ? 0.06 : -0.06), roof, 1, load);
    }
  }
  b.pot(x + wide * 0.44, d * 0.54, 0.95);
  b.pot(x + wide * 0.36, d * 0.57, 0.6);
  // Shade over the door.
  const door = x + wide * (look % 2 ? 0.05 : 0.22);
  const [cloth, band] = [['#c9b48a', '#8a4030'], ['#b98a3e', '#cfbb90'], ['#cfbb90', '#5d6a6c'], ['#9c4a34', undefined]][look] as [string, string | undefined];
  b.awning(cloth, 0.74, 0.44, door, 1.02, d * 0.475 + 0.2, 0.3, band);
  for (const s of [-1, 1]) b.post(door + s * 0.34, 0, d * 0.475 + 0.38, 0.93, 0.02);
  if (!stairs) b.washing(x - wide * 0.08, x + wide * 0.38, -d * 0.36, roof);
  b.basket(x + wide * 0.06, d * 0.24, roof, 0.95, '#c9a45a');
}

/** Two floors around a tiled court, with a gallery of wood. */
function courtyardHouse(b: Builder, w: number, d: number, look: number) {
  const wall: Material = look % 2 ? 'plaster' : 'mudbrick';
  b.box('brick', w, 0.38, d, 0, -0.3, 0);
  b.box('paving', w * 0.52, 0.03, d * 0.52, 0, 0.08, d * 0.22);
  // The back wing has an upper floor; the side wings are lower towards the player.
  b.box(wall, w, 1.05, d * 0.46, 0, 0.08, -d * 0.27);
  b.box(wall, w * 0.96, 0.95, d * 0.42, 0, 1.13, -d * 0.27);
  b.flatRoof(wall, w * 0.96, d * 0.42, 0, 2.08, -d * 0.27, 0.16);
  for (const s of [-1, 1]) {
    b.box(wall, w * 0.25, 1.05, d * 0.56, s * w * 0.375, 0.08, d * 0.22);
    b.flatRoof(wall, w * 0.25, d * 0.56, s * w * 0.375, 1.13, d * 0.22, 0.14);
  }
  b.colorBox('#8c3d2c', w * 0.965, 0.07, d * 0.43, 0, 1.12, -d * 0.27);
  b.ribs(wall, 5, w * 0.9, 0.86, 0, 1.18, -d * 0.06, 0.04);
  b.colorBox('#a5703a', w * 0.968, 0.04, d * 0.432, 0, 1.98, -d * 0.27);
  // Cloth from the gallery shades the court; reeds shade a corner of the roof.
  b.awning('#cdb88e', w * 0.46, d * 0.26, 0, 1.12, d * 0.2, 0.22, '#9c4a34');
  for (const px of [0.12, 0.42]) for (const pz of [-0.42, -0.13]) b.post(w * px, 2.13, d * pz, 0.5, 0.022);
  b.reeds(w * 0.36, d * 0.34, w * 0.27, 2.62, -d * 0.275, 0.08);
  b.washing(-w * 0.42, -w * 0.12, -d * 0.36, 2.13);
  // The gallery.
  b.box('planks', w * 0.5, 0.05, 0.24, 0, 1.12, d * 0.02);
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * w * 0.155;
    b.post(x, 0.08, d * 0.08, 1.04, 0.028);
    b.post(x, 1.17, d * 0.08, 0.28, 0.018);
  }
  b.box('planks', w * 0.5, 0.035, 0.04, 0, 1.44, d * 0.08);
  b.opening('z', 0, 0.1, -d * 0.035, 0.42, 0.74, true);
  for (const s of [-1, 1]) {
    b.opening('z', s * w * 0.16, 1.17, -d * 0.055, 0.26, 0.56, true);
    b.opening('z', s * w * 0.375, 0.45, d * 0.5, 0.28, 0.32);
    b.opening('z', s * w * 0.38, 1.45, -d * 0.055, 0.24, 0.3);
  }
  b.opening('x', -w * 0.5 - 0.01, 0.45, d * 0.2, 0.3, 0.3);
  b.opening('x', -w * 0.48 - 0.01, 1.42, -d * 0.27, 0.28, 0.32);
  // A gate of two posts and a beam, as on the way into a court.
  for (const s of [-1, 1]) b.box('plaster', 0.1, 0.72, 0.1, s * w * 0.13, 0.08, d * 0.47);
  b.box('plaster', w * 0.32, 0.1, 0.13, 0, 0.8, d * 0.47);
  b.tub(-w * 0.18, d * 0.3, 0.85, 0.1);
  b.tub(w * 0.18, d * 0.3, 0.85, 0.1);
  b.pot(w * 0.36, d * 0.2, 0.7, 1.18);
  b.pot(-w * 0.36, d * 0.3, 0.6, 1.18);
  b.mat(w * 0.27, 2.13, -d * 0.27);
  b.pot(-w * 0.2, -d * 0.18, 0.8, 2.13);
  b.pot(-w * 0.28, -d * 0.16, 0.6, 2.13);
  b.basket(-w * 0.38, d * 0.12, 1.18, 0.9, '#d9b45e');
  b.basket(w * 0.38, d * 0.34, 1.18, 0.9, '#a83c22');
  b.hanging(-w * 0.375, 1.02, d * 0.5 + 0.03, 0.2, 0.44, '#8c2a22', true);
}

/** The house of a rich trader: a terrace with blue cloth, outside stairs, a room on the roof and a bath. */
function greatHouse(b: Builder, w: number, d: number, look: number) {
  const flip = look % 2 ? -1 : 1;
  const wall: Material = look < 2 ? 'plaster' : 'mudbrick';
  b.box('brick', w + 0.1, 0.4, d + 0.1, 0, -0.3, 0);
  b.box('paving', w, 0.03, d, 0, 0.1, 0);
  b.box(wall, w * 0.98, 1.2, d * 0.56, 0, 0.12, -d * 0.21);
  b.flatRoof(wall, w * 0.98, d * 0.56, 0, 1.32, -d * 0.21, 0.18);
  b.colorBox('#8c3d2c', w * 0.985, 0.08, d * 0.565, 0, 0.5, -d * 0.21);
  const x = flip * w * 0.24;
  b.box(look < 2 ? 'mudbrick' : 'plaster', w * 0.42, 1.0, d * 0.44, x, 1.37, -d * 0.24);
  b.colorBox('#8c3d2c', w * 0.425, 0.07, d * 0.445, x, 2.18, -d * 0.24);
  b.ribs(wall, 6, w * 0.92, 0.66, 0, 0.6, d * 0.07, 0.045);
  b.hanging(flip * w * 0.02, 1.24, d * 0.07 + 0.07, 0.24, 0.66, '#8c2a22', true);
  b.flatRoof('plaster', w * 0.46, d * 0.48, x, 2.37, -d * 0.24, 0.13);
  for (const s of [-1, 1]) b.opening('z', x + s * w * 0.1, 1.55, -d * 0.015, 0.24, 0.46, true);
  b.opening('x', x - w * 0.21 - 0.01, 1.6, -d * 0.24, 0.26, 0.42);
  // Blue cloth over the terrace.
  const t = -flip * w * 0.24;
  for (const px of [-1, 1]) for (const pz of [-0.42, 0.03]) b.post(t + px * w * 0.18, 1.37, d * pz, 0.62, 0.024);
  b.awning('#5d6a6c', w * 0.42, d * 0.52, t, 2.02, -d * 0.2, 0.12);
  b.pot(t - 0.2, -d * 0.1, 0.8, 1.37);
  b.pot(t + 0.12, 0, 0.65, 1.37);
  b.awning('#cfbb90', 0.8, 0.46, flip * w * 0.2, 1.12, d * 0.07 + 0.24, 0.28, '#8f4635');
  for (const s of [-1, 1]) b.post(flip * w * 0.2 + s * 0.37, 0.12, d * 0.07 + 0.42, 0.9, 0.022);
  for (const [px, pz, s] of [[0.33, 0.44, 1.15], [0.24, 0.47, 0.85], [-0.33, 0.46, 1]]) b.pot(flip * w * px, d * pz, s, 0.13);
  b.basket(x - 0.1, -d * 0.2, 2.42, 0.9, '#d9b45e');
  b.stairs('plaster', -flip * w * 0.02, -flip * w * 0.47, d * 0.17, 1.34, 0.26, 0.1);
  b.opening('z', flip * w * 0.2, 0.12, d * 0.075, 0.44, 0.8, true);
  b.opening('z', flip * w * 0.4, 0.6, d * 0.075, 0.24, 0.3);
  b.opening('x', -w * 0.49 - 0.01, 0.62, -d * 0.2, 0.3, 0.32);
  // A brick bath and trees in tubs.
  b.box('brick', 0.62, 0.2, 0.34, flip * w * 0.1, 0.12, d * 0.36);
  b.box('water', 0.5, 0.02, 0.22, flip * w * 0.1, 0.305, d * 0.36);
  b.tub(w * 0.43, d * 0.36, 1, 0.12);
  b.tub(-w * 0.43, d * 0.42, 0.95, 0.12);
  b.banner(-flip * w * 0.45, 1.4, -d * 0.44, 0.8, '#c9842a');
}

/** The seat of the village council: terraces, a pillared porch, and a pavilion on the roof. */
/** It grows with the village: a hall under reeds, an upper floor, gold and bulls, and at last four domed corner towers. */
function mainBuilding(b: Builder, w: number, d: number, age: Age) {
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
  // Thick ribs along the walls, a step in the terrace, and the long red cloths of the village.
  for (const s of [-1, 1]) {
    for (const px of [0.17, 0.375]) b.put('plaster', slab(0.2, 1.3, 0.16).translate(s * w * px, y + 0.65, front + 0.02));
    for (const pz of [-0.24, 0, 0.24]) b.put('plaster', slab(0.14, 1.3, 0.22).translate(-(w - 0.9) / 2 - 0.02, y + 0.65, back + pz * d));
    b.hanging(s * w * 0.4, y + 1.28, front + 0.76, 0.34, 0.9, '#8c2219');
  }
  for (const pz of [-0.12, 0.12]) b.pot(-w / 2 + 0.17, back + pz * d, 1.05, 0.32);
  // The porch, on red pillars with golden heads.
  const porch = front + 0.62;
  for (let i = 0; i < 6; i++) {
    const x = (i - 2.5) * ((w - 1.2) / 5);
    b.color('#8f3a28', new THREE.CylinderGeometry(0.075, 0.1, 1.06, 12).translate(x, y + 0.6, porch));
    b.color('#c9974a', new THREE.CylinderGeometry(0.13, 0.08, 0.12, 12).translate(x, y + 1.16, porch));
    b.color('#b98a4a', new THREE.CylinderGeometry(0.115, 0.13, 0.1, 12).translate(x, y + 0.05, porch));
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
  if (age === 1) {
    // A terrace with a room of brick on it, reeds for shade, and everything the council needs on a hot night.
    b.flatRoof('plaster', w - 1.1, d * 0.56, 0, top - 0.02, back, 0.1);
    const deck = top + 0.03;
    b.box('mudbrick', w * 0.36, 0.86, d * 0.4, -w * 0.2, deck, back - d * 0.04);
    b.flatRoof('mudbrick', w * 0.38, d * 0.42, -w * 0.2, deck + 0.86, back - d * 0.04, 0.15);
    b.colorBox('#9c3a26', w * 0.363, 0.07, d * 0.403, -w * 0.2, deck + 0.7, back - d * 0.04);
    b.opening('z', -w * 0.24, deck, back + d * 0.16 + 0.005, 0.36, 0.6, true);
    b.opening('z', -w * 0.1, deck + 0.26, back + d * 0.16 + 0.005, 0.24, 0.26);
    b.opening('x', -w * 0.38 - 0.005, deck + 0.24, back - d * 0.04, 0.3, 0.3);
    for (const px of [0.06, 0.22, 0.38]) for (const pz of [-0.2, 0.17]) b.post(w * px, deck, back + d * pz, 0.72, 0.035);
    b.reeds(w * 0.4, d * 0.46, w * 0.22, deck + 0.76, back - d * 0.01, 0.1);
    b.mat(w * 0.16, deck, back, 0.44, 0.6);
    b.mat(w * 0.29, deck, back - d * 0.04, 0.44, 0.6);
    b.pot(w * 0.39, back + d * 0.02, 0.9, deck);
    b.pot(-w * 0.14, back + d * 0.02, 0.8, deck + 0.91);
    b.basket(-w * 0.25, back - d * 0.08, deck + 0.91, 1.1, '#d9b45e');
    b.basket(w * 0.02, back + d * 0.2, deck, 1, '#a83c22');
    for (const s of [-1, 1]) b.tub(s * (w / 2 - 0.42), d / 2 - 0.42, 1.1, 0.62);
    for (const s of [-1, 1]) {
      b.banner(s * (w / 2 - 0.55), y + 1.5, front, 1.1, s < 0 ? '#b8322a' : '#2f7f88');
      b.pot(s * (w / 2 - 0.16), d / 2 - 0.16, 0.95, 0.32);
      b.pot(s * (w / 2 - 0.95), d / 2 - 0.42, 1.2, 0.62);
    }
    return;
  }
  b.box('brick', w * 0.52, 0.92, d * 0.4, 0, top, back);
  b.colorBox('#e0b04a', w * 0.525, 0.06, d * 0.405, 0, top + 0.78, back);
  for (const x of [-0.7, 0, 0.7]) b.opening('z', x, top + 0.2, back + d * 0.2 + 0.01, 0.3, 0.46);
  b.opening('x', -w * 0.26 - 0.01, top + 0.2, back, 0.34, 0.46);
  b.gable('roof', 'planks', w * 0.52, d * 0.42, 0, top + 0.92, back, 0.62, false, 0.24, 0.1);
  if (age === 4) {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const [tx, tz] = [sx * (w / 2 - 0.62), back + sz * (d * 0.3 - 0.2)];
      b.box('brick', 0.62, 0.8, 0.62, tx, top, tz);
      b.colorBox('#e0b04a', 0.66, 0.06, 0.66, tx, top + 0.76, tz);
      b.color('#2f7f88', new THREE.SphereGeometry(0.33, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(tx, top + 0.82, tz));
      b.color('#e8b84c', new THREE.ConeGeometry(0.05, 0.3, 8).translate(tx, top + 1.28, tz));
      b.opening('z', tx, top + 0.22, tz + 0.32, 0.22, 0.36);
    }
  }
  for (const s of [-1, 1]) {
    b.color('#e8b84c', new THREE.SphereGeometry(0.08, 10, 8).translate(s * (w * 0.26 + 0.2), top + 1.72, back));
    b.color('#e8b84c', new THREE.ConeGeometry(0.035, 0.26, 8).translate(s * (w * 0.26 + 0.2), top + 1.9, back));
    b.banner(s * (w / 2 - 0.55), y + 1.5, front, 1.25, s < 0 ? '#b8322a' : '#2f7f88');
    b.pot(s * (w / 2 - 0.16), d / 2 - 0.16, 0.95, 0.32);
    b.pot(s * (w / 2 - 0.95), d / 2 - 0.42, 1.2, 0.62);
    b.plant(s * (w / 2 - 0.45), d / 2 - 0.42, 1.2, '#e8583c', 0.62);
    if (age < 3) continue;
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

/** A landing for boats, with the water on its right side. Height 0 is the bank. */
function dock(b: Builder, w: number, d: number) {
  const deck = 0.3;
  const left = -w / 2;
  // Mud bricks hold the bank; the jetty stands on posts in the river.
  b.box('mudbrick', w * 0.42, 0.85, d, left + w * 0.21, deck - 0.9, 0);
  b.box('paving', w * 0.42 + 0.04, 0.05, d + 0.04, left + w * 0.21, deck - 0.05, 0);
  const from = left + w * 0.42;
  const boards = Math.round((w * 0.58) / 0.19);
  for (let i = 0; i < boards; i++) b.box('planks', 0.175, 0.06, d * 0.62 + noise(i, 3, 95) * 0.12, from + ((i + 0.5) * w * 0.58) / boards, deck - 0.03, 0);
  for (const s of [-1, 1]) {
    b.box('planks', w * 0.58, 0.1, 0.1, from + w * 0.29, deck - 0.13, s * d * 0.28);
    for (let i = 0; i < 4; i++) b.post(from + 0.25 + (i * (w * 0.58 - 0.4)) / 3, -1.2, s * d * 0.33, i % 3 ? 1.5 : 1.95, 0.07);
  }
  // A shed for nets and baskets, open to the river.
  const x = left + w * 0.19;
  b.box('mudbrick', 0.14, 0.95, d * 0.6, left + 0.1, deck, -d * 0.12);
  b.box('mudbrick', w * 0.3, 0.95, 0.14, x, deck, -d * 0.4);
  for (const z of [-d * 0.4, d * 0.15]) b.post(left + w * 0.35, deck, z, 1, 0.045);
  b.post(left + 0.1, deck, d * 0.17, 1.05, 0.045);
  b.reeds(w * 0.38, d * 0.7, x, deck + 1.05, -d * 0.12, 0.08);
  for (const [px, pz, s] of [[-0.35, -0.75, 1.1], [0.0, -0.85, 0.9], [-0.42, -0.3, 0.85]]) b.pot(x + px, pz, s, deck);
  // Fish drying on a rack, and a net hung out beside it.
  const rz = d * 0.36;
  for (const s of [0, 1]) b.post(left + 0.3 + s * 1.15, deck, rz, 0.78, 0.03);
  b.box('planks', 1.3, 0.04, 0.04, left + 0.875, deck + 0.72, rz);
  for (let i = 0; i < 6; i++) b.color(i % 2 ? '#c9cdc4' : '#aeb6b0', new THREE.SphereGeometry(0.07, 7, 5).scale(0.5, 1.7, 0.7).translate(left + 0.42 + i * 0.18, deck + 0.56, rz));
  // Bales, a coil of rope and baskets wait on the jetty.
  b.colorBox('#d8cba6', 0.42, 0.26, 0.32, from + 0.35, deck + 0.03, -d * 0.16);
  b.colorBox('#c4835a', 0.36, 0.22, 0.3, from + 0.33, deck + 0.29, -d * 0.15);
  for (const y of [0, 0.05]) b.color('#c9ad6c', new THREE.TorusGeometry(0.14 - y * 0.5, 0.032, 5, 14).rotateX(Math.PI / 2).translate(from + w * 0.4, deck + 0.06 + y, d * 0.17));
  for (const s of [0, 1]) b.put('thatch', scaleUv(new THREE.CylinderGeometry(0.15, 0.11, 0.2, 10), 1, 0.4).translate(from + 0.9 + s * 0.34, deck + 0.13, -d * 0.2));
  b.banner(w / 2 - 0.2, deck, -d * 0.33, 1.35, '#2f7f88');
}

/** The lowest and the highest place of the water in a reservoir. */
export const TANK = { bed: 0.05, full: 0.56 };
/** A tank like those of Dholavira: walls of dressed stone, broad steps down to the water, and a channel that lets it in. */
function reservoir(b: Builder, w: number, d: number) {
  const top = 0.66;
  const [x, z] = [w / 2 - 0.12, d / 2 - 0.12];
  const thick = 0.42;
  b.box('mud', x * 2 - 0.2, 0.32, z * 2 - 0.2, 0, -0.28, 0);
  b.box('stone', x * 2, top + 0.3, thick, 0, -0.3, -z + thick / 2);
  b.box('stone', thick, top + 0.3, z * 2 - thick * 2, -x + thick / 2, -0.3, 0);
  b.box('stone', thick, top + 0.3, z * 2 - thick * 2, x - thick / 2, -0.3, 0);
  // The front wall leaves room for the way in.
  const gap = 0.95;
  const at = -w * 0.14;
  const left = at - gap / 2 + x;
  const right = x - at - gap / 2;
  b.box('stone', left, top + 0.3, thick, -x + left / 2, -0.3, z - thick / 2);
  b.box('stone', right, top + 0.3, thick, x - right / 2, -0.3, z - thick / 2);
  // Flat slabs on top of the walls, each a little different.
  const cap = (px: number, pz: number, along: number, turned: boolean) => {
    const n = Math.max(1, Math.round(along / 0.62));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n - 0.5;
      const h = 0.07 + noise(i, px * 3 + pz, 131) * 0.03;
      b.box('stone', turned ? thick + 0.08 : along / n - 0.025, h, turned ? along / n - 0.025 : thick + 0.08, px + (turned ? 0 : t * along), top, pz + (turned ? t * along : 0));
    }
  };
  cap(0, -z + thick / 2, x * 2, false);
  cap(-x + thick / 2, 0, z * 2 - thick * 2, true);
  cap(x - thick / 2, 0, z * 2 - thick * 2, true);
  cap(-x + left / 2, z - thick / 2, left, false);
  cap(x - right / 2, z - thick / 2, right, false);
  // Ledges run around under the water, and steps lead down from the gap.
  for (const [i, h] of [[0, 0.4], [1, 0.2]]) {
    const out = thick + 0.13 + i * 0.26;
    b.box('stone', x * 2 - thick * 2, h, 0.26, 0, 0, -z + out);
    b.box('stone', 0.26, h, z * 2 - thick * 2, -x + out, 0, 0);
  }
  for (let i = 0; i < 4; i++) {
    b.box('stone', gap, 0.6 - i * 0.14, 0.3, at, 0, z - 0.16 - i * 0.28);
    if (i < 3) b.box('stone', gap + 0.1, 0.45 - i * 0.16, 0.2, at, 0, z + 0.06 + i * 0.16);
  }
  // Where the water comes in.
  b.box('brick', 0.62, 0.2, 0.5, x - 0.1, top - 0.06, -z * 0.45);
  b.box('dark', 0.64, 0.09, 0.2, x - 0.1, top + 0.03, -z * 0.45);
  b.pot(at + gap / 2 + 0.28, z - 0.2, 0.95, top + 0.08);
  b.pot(at + gap / 2 + 0.6, z - 0.2, 0.75, top + 0.08);
  b.pot(at - gap / 2 - 0.25, z + 0.2, 1.05, 0);
  b.plant(-x - 0.02, z + 0.12, 1, '#efe6d2');
  b.plant(x - 0.1, z + 0.14, 0.9, '#e9b63c');
}

export function buildModel(b: Building, materials: Materials, age: Age = 2, joins: Joins = ALONE, rooms: readonly Room[] = ROOM_LIST): THREE.Group {
  const m = new Builder();
  const w = b.w - 0.3;
  const d = b.d - 0.3;
  const box: Builder['box'] = (...a) => m.box(...a);
  const look = lookOf(b);
  switch (b.kind) {
    case 'house':
      [hut, brickHouse, courtyardHouse, greatHouse][b.level - 1](m, w, d, look);
      break;
    case 'center': mainBuilding(m, w, d, age); break;
    case 'guardhouse': armyHouse(m, w, d); break;
    case 'palace': palace(m, w, d, rooms); break;
    case 'camp': camp(m, w, d); break;
    case 'greatGranary': greatGranary(m, w, d); break;
    case 'pillaredHall': pillaredHall(m, w, d); break;
    case 'greatDock': greatDock(m, w, d); break;
    case 'drillYard': drillYard(m, w, d); break;
    case 'armoury': armoury(m, w, d); break;
    case 'dryingYard': dryingYard(m, w, d); break;
    case 'dairy':
      workshop(m, w, d, 'reeds');
      dairyYard(m, w, d);
      break;
    case 'tower': stoneTower(m, joins); break;
    case 'woodTower': woodTower(m, joins); break;
    case 'bridge': bridge(m, b); break;
    case 'wall': stoneWall(m, joins); break;
    case 'woodWall': woodWall(m, joins); break;
    case 'gate': gate(m, joins); break;
    case 'storehouse':
      box('stone', w, 0.55, d, 0, -0.3, 0);
      box('mudbrick', w - 0.35, 1.1, d * 0.56, 0, 0.25, -d * 0.18);
      m.gable('thatch', 'mudbrick', w - 0.35, d * 0.6, 0, 1.35, -d * 0.18, 0.6, false, 0.2, 0.13);
      m.opening('z', 0, 0.25, d * 0.105, 0.72, 0.85, true);
      for (const s of [-1, 1]) {
        // Tied sacks of grain.
        for (let i = 0; i < 3; i++) m.color(i % 2 ? '#b89c68' : '#a5895a', new THREE.SphereGeometry(0.2, 10, 8).scale(1, 0.85, 0.85).translate(s * (0.72 + (i === 2 ? 0.12 : i * 0.3)), 0.4 + (i === 2 ? 0.26 : 0), d * 0.3));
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
    case 'kiln': {
      // A walled yard with a domed kiln, shelves of pots under reeds, and the potter's wheel.
      box('mud', w, 0.36, d, 0, -0.3, 0);
      box('mudbrick', w, 0.62, 0.13, 0, 0.05, -d / 2 + 0.07);
      box('mudbrick', 0.13, 0.62, d * 0.62, w / 2 - 0.07, 0.05, -d * 0.19);
      const [kx, kz] = [-w * 0.24, -d * 0.2];
      m.soot(kx, 0.3, kz + 0.5, 0.8);
      m.soot(kx, 0.3, -d / 2 + 0.07, 0.8);
      m.put('plaster', scaleUv(new THREE.CylinderGeometry(0.5, 0.64, 0.42, 20), 4, 0.5).translate(kx, 0.26, kz));
      m.color('#5a3a30', new THREE.SphereGeometry(0.47, 20, 9, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.05, 1).translate(kx, 0.45, kz));
      m.color('#2b1c18', new THREE.SphereGeometry(0.475, 20, 5, 0, Math.PI * 2, 0, 0.75).scale(1, 1.06, 1).translate(kx, 0.45, kz));
      m.color('#1a100c', new THREE.CylinderGeometry(0.09, 0.1, 0.09, 10).translate(kx, 0.95, kz));
      box('brick', 0.42, 0.36, 0.3, kx, 0.05, kz + 0.62);
      box('dark', 0.24, 0.24, 0.05, kx, 0.05, kz + 0.76);
      m.color('#ff8a2e', new THREE.SphereGeometry(0.09, 8, 6).scale(1, 0.7, 0.4).translate(kx, 0.13, kz + 0.79));
      for (let i = 0; i < 6; i++) m.color('#7b5532', new THREE.CylinderGeometry(0.045, 0.045, 0.6, 7).rotateX(Math.PI / 2).translate(-w * 0.44 + (i % 3) * 0.1, 0.1 + Math.floor(i / 3) * 0.09, d * 0.3));
      // Three shelves, each lower and further to the front.
      for (let i = 0; i < 3; i++) {
        const [y, z] = [0.62 - i * 0.27, -d * 0.34 + i * 0.27];
        box('planks', w * 0.42, 0.045, 0.25, w * 0.23, y, z);
        for (let k = 0; k < 4; k++) m.pot(w * 0.23 + (k - 1.5) * 0.27, z, 0.62 + ((k + i) % 2) * 0.1, y + 0.04);
      }
      for (const x of [0.02, 0.44]) for (const z of [-0.44, -0.02]) m.post(w * x, 0.05, d * z, z < -0.2 ? 1.2 : 1.05, 0.032);
      m.reeds(w * 0.5, d * 0.5, w * 0.23, 1.17, -d * 0.24, 0.13);
      const [px, pz] = [w * 0.22, d * 0.28];
      m.color('#6f7f92', new THREE.CylinderGeometry(0.4, 0.42, 0.05, 24).translate(px, 0.08, pz));
      m.color('#b4583a', new THREE.CylinderGeometry(0.3, 0.33, 0.06, 24).translate(px, 0.13, pz));
      m.color('#c76a48', new THREE.ConeGeometry(0.28, 0.14, 24).translate(px, 0.22, pz));
      m.pot(px, pz, 0.6, 0.24);
      for (let i = 0; i < 5; i++) m.pot(-w * 0.12 + (i % 3) * 0.2, d * (0.32 + Math.floor(i / 3) * 0.1), 0.62, 0.05);
      break;
    }
    case 'market': {
      // A brick hall behind a row of open stalls.
      box('paving', w, 0.38, d, 0, -0.3, 0);
      box('mudbrick', w, 1.15, d * 0.42, 0, 0.08, -d * 0.29);
      m.flatRoof('mudbrick', w, d * 0.42, 0, 1.23, -d * 0.29, 0.17);
      m.opening('x', -w / 2 - 0.01, 0.5, -d * 0.29, 0.34, 0.3);
      const stalls = 3;
      for (let i = 0; i <= stalls; i++) for (const z of [-0.07, 0.36]) m.post(-w / 2 + 0.08 + (i * (w - 0.16)) / stalls, 0.08, d * z, z < 0 ? 1.02 : 0.88, 0.035);
      for (let i = 0; i < stalls; i++) {
        const x = (i - (stalls - 1) / 2) * ((w - 0.16) / stalls);
        const wide = (w - 0.16) / stalls;
        if (i === 1) m.awning('#5d6a6c', wide - 0.02, d * 0.56, x, 1.06, d * 0.15, 0.13);
        else m.reeds(wide - 0.05, d * 0.52, x, 1.05, d * 0.15, 0.13);
        box('planks', wide - 0.18, 0.05, 0.34, x, 0.42, d * 0.24);
        box('mudbrick', wide - 0.24, 0.34, 0.24, x, 0.08, d * 0.24);
        m.opening('z', x, 0.1, -d * 0.075, 0.42, 0.72, true);
        for (let k = 0; k < 3; k++) {
          const gx = x + (k - 1) * 0.29;
          const gz = d * 0.24;
          if (i === 0) m.pot(gx, gz, 0.68, 0.47);
          else if (i === 1) m.color(['#c0392f', '#e3b04a', '#2f7f88'][k], new THREE.CylinderGeometry(0.075, 0.075, 0.3, 10).rotateX(Math.PI / 2).translate(gx, 0.55, gz));
          else {
            m.color('#c89a58', new THREE.CylinderGeometry(0.13, 0.1, 0.09, 12).translate(gx, 0.51, gz));
            for (let n = 0; n < 5; n++) m.color(['#e2b548', '#c8402c', '#8aa04a'][k], new THREE.IcosahedronGeometry(0.05, 0).translate(gx + Math.cos(n * 1.26) * 0.06, 0.57, gz + Math.sin(n * 1.26) * 0.06));
          }
        }
      }
      // Scales, sacks and jars in front and on the roof.
      m.post(w * 0.42, 0.08, d * 0.44, 0.62, 0.02);
      box('planks', 0.46, 0.03, 0.035, w * 0.42, 0.68, d * 0.44);
      for (const s of [-1, 1]) m.color('#d08a4c', new THREE.CylinderGeometry(0.09, 0.05, 0.035, 12).translate(w * 0.42 + s * 0.2, 0.46, d * 0.44));
      for (let i = 0; i < 3; i++) m.color(i % 2 ? '#b89c68' : '#a5895a', new THREE.SphereGeometry(0.16, 10, 8).scale(1, 0.85, 0.85).translate(-w * 0.42 + i * 0.26, 0.2, d * 0.46));
      m.pot(-w * 0.3, -d * 0.3, 0.9, 1.28);
      m.pot(-w * 0.2, -d * 0.25, 0.7, 1.28);
      m.mat(w * 0.2, 1.28, -d * 0.3, 0.5, 0.36);
      m.banner(w * 0.46, 1.25, -d * 0.4, 0.75, '#e0a02e');
      break;
    }
    case 'cattleShed': {
      box('mud', w, 0.33, d, 0, -0.3, 0);
      box('mudbrick', w, 0.95, 0.14, 0, 0.03, -d / 2 + 0.07);
      box('mudbrick', 0.14, 0.95, d * 0.36, -w / 2 + 0.07, 0.03, -d * 0.32);
      box('mudbrick', 0.14, 0.95, d * 0.36, w / 2 - 0.07, 0.03, -d * 0.32);
      for (let i = 0; i < 4; i++) m.post(-w / 2 + 0.12 + (i * (w - 0.24)) / 3, 0, -d * 0.12, 1.05, 0.045);
      m.reeds(w + 0.12, d * 0.46, 0, 1.12, -d * 0.31, 0.13);
      // A trough, hay, and a fence with a gap to come and go.
      box('mudbrick', w * 0.5, 0.24, 0.3, -w * 0.1, 0.03, -d * 0.36);
      box('water', w * 0.46, 0.02, 0.2, -w * 0.1, 0.24, -d * 0.36);
      m.put('thatch', scaleUv(new THREE.ConeGeometry(0.42, 0.62, 12), 3, 1).translate(w * 0.36, 0.33, -d * 0.28));
      const rail = (x0: number, z0: number, x1: number, z1: number) => {
        const long = Math.hypot(x1 - x0, z1 - z0);
        const n = Math.max(1, Math.round(long / 0.6));
        for (let i = 0; i <= n; i++) m.post(x0 + ((x1 - x0) * i) / n, -0.1, z0 + ((z1 - z0) * i) / n, 0.66, 0.035);
        for (const y of [0.2, 0.42]) m.put('planks', slab(long, 0.05, 0.04).rotateY(-Math.atan2(z1 - z0, x1 - x0)).translate((x0 + x1) / 2, y, (z0 + z1) / 2));
      };
      rail(-w / 2 + 0.05, -d * 0.12, -w / 2 + 0.05, d / 2 - 0.05);
      rail(-w / 2 + 0.05, d / 2 - 0.05, w * 0.18, d / 2 - 0.05);
      rail(w * 0.42, d / 2 - 0.05, w / 2 - 0.05, d / 2 - 0.05);
      rail(w / 2 - 0.05, d / 2 - 0.05, w / 2 - 0.05, -d * 0.12);
      m.pot(w * 0.44, d * 0.1, 0.95);
      m.pot(w * 0.4, d * 0.2, 0.75);
      break;
    }
    case 'temple': {
      // Terraces with broad steps, a pillared hall, and a sacred tree like the one on many seals.
      box('brick', w, 0.66, d, 0, -0.3, 0);
      box('mudbrick', w * 0.84, 0.36, d * 0.8, 0, 0.36, -d * 0.07);
      for (let i = 0; i < 5; i++) box('paving', w * 0.32, 0.145 * (5 - i), 0.17, 0, 0, d / 2 - 0.62 + i * 0.17);
      const y = 0.72;
      const hall = -d * 0.15;
      box('plaster', w * 0.56, 1.2, d * 0.42, 0, y, hall);
      m.colorBox('#8c3d2c', w * 0.565, 0.1, d * 0.425, 0, y + 0.1, hall);
      m.colorBox('#8c3d2c', w * 0.565, 0.07, d * 0.425, 0, y + 1.02, hall);
      m.flatRoof('plaster', w * 0.62, d * 0.47, 0, y + 1.2, hall, 0.17);
      box('mudbrick', w * 0.34, 0.5, d * 0.27, 0, y + 1.25, hall);
      m.flatRoof('plaster', w * 0.38, d * 0.31, 0, y + 1.75, hall, 0.13);
      m.color('#e8b84c', new THREE.SphereGeometry(0.13, 14, 10).translate(0, y + 2.05, hall));
      m.color('#e8b84c', new THREE.ConeGeometry(0.05, 0.3, 10).translate(0, y + 2.26, hall));
      const porch = hall + d * 0.21 + 0.42;
      for (let i = 0; i < 4; i++) {
        const x = (i - 1.5) * w * 0.17;
        m.color('#a5402a', new THREE.CylinderGeometry(0.065, 0.085, 0.92, 12).translate(x, y + 0.46, porch));
        m.color('#e3b04a', new THREE.CylinderGeometry(0.11, 0.07, 0.1, 12).translate(x, y + 0.96, porch));
      }
      box('planks', w * 0.62, 0.1, 0.56, 0, y + 1.01, porch - 0.2);
      m.opening('z', 0, y, hall + d * 0.21 + 0.01, 0.52, 0.86, true);
      for (const s of [-1, 1]) {
        m.opening('x', -w * 0.28 - 0.01, y + 0.42, hall + s * d * 0.1, 0.24, 0.34);
        // Oil lamps on stone pillars beside the steps.
        box('stone', 0.2, 0.62, 0.2, s * w * 0.22, 0.36, d * 0.36);
        m.color('#b4583a', new THREE.CylinderGeometry(0.15, 0.08, 0.08, 12).translate(s * w * 0.22, 1.02, d * 0.36));
        m.color('#ffb04a', new THREE.ConeGeometry(0.05, 0.16, 8).translate(s * w * 0.22, 1.13, d * 0.36));
        m.pot(s * w * 0.12, d * 0.29, 0.85, y);
        m.banner(s * w * 0.4, 0.72, -d * 0.4, 1.7, s < 0 ? '#c9842a' : '#b8322a');
      }
      // The pipal tree stands in a ring of bricks.
      const [tx, tz] = [-w * 0.37, d * 0.3];
      m.put('brick', scaleUv(new THREE.CylinderGeometry(0.34, 0.36, 0.2, 16), 3, 0.3).translate(tx, 0.45, tz));
      m.color('#6b4f3a', new THREE.CylinderGeometry(0.04, 0.075, 0.75, 7).translate(tx, 0.85, tz));
      for (let i = 0; i < 11; i++) {
        const a = i * 2.4;
        const out = i ? 0.14 + (i % 3) * 0.1 : 0;
        m.put('paint', leafBall(i * 7 + 5, 0.3).translate(tx + Math.cos(a) * out, 1.3 + (i % 4) * 0.12, tz + Math.sin(a) * out));
      }
      m.tub(w * 0.38, d * 0.33, 1.1, 0.36);
      break;
    }
    case 'windmill': {
      // A tower of stone and plaster. The sails turn on their own; see BuildingView.
      box('stone', w, 0.4, d, 0, -0.3, 0);
      m.put('stone', scaleUv(new THREE.CylinderGeometry(0.62, 0.74, 0.7, 20, 1), 5, 0.7).translate(0, 0.42, 0));
      m.put('plaster', scaleUv(new THREE.CylinderGeometry(0.44, 0.62, 1.6, 20, 1), 4, 1.6).translate(0, 1.55, 0));
      m.color('#8c3d2c', new THREE.CylinderGeometry(0.455, 0.465, 0.09, 20, 1, true).translate(0, 2.26, 0));
      m.put('thatch', scaleUv(new THREE.ConeGeometry(0.62, 0.62, 20, 1), 4, 1).translate(0, 2.64, 0));
      m.put('planks', new THREE.CylinderGeometry(0.05, 0.05, 0.9, 8).rotateX(Math.PI / 2).rotateY(-Math.PI / 4).translate(-0.28, 2.1, 0.28));
      m.opening('z', 0.05, 0.1, 0.72, 0.36, 0.62, true);
      m.opening('x', -0.55, 1.35, 0, 0.2, 0.24);
      // Water lifted by the wind runs into a basin.
      box('brick', 0.6, 0.22, 0.34, w * 0.27, 0.1, d * 0.4);
      box('water', 0.48, 0.02, 0.22, w * 0.27, 0.3, d * 0.4);
      m.pot(-w * 0.4, d * 0.38, 0.8, 0.1);
      break;
    }
    case 'tradingYard':
      box('paving', w, 0.42, d, 0, -0.3, 0);
      box('mudbrick', w, 0.5, 0.18, 0, 0.12, -d / 2 + 0.09);
      box('mudbrick', 0.18, 0.5, d, w / 2 - 0.09, 0.12, 0);
      for (const x of [-w / 2 + 0.25, 0, w / 2 - 0.4]) for (const z of [-d / 2 + 0.35, 0.15]) m.post(x, 0.12, z, 1.2);
      for (let i = 0; i < 8; i++) m.color(i % 2 ? '#dccfae' : '#a8452f', sag(new THREE.BoxGeometry((w - 0.1) / 8, 0.03, d * 0.66, 2, 1, 8).translate((i - 3.5) * ((w - 0.1) / 8), 0, 0), w, d * 0.66, 0.16, 0.012).rotateX(0.12).translate(0, 1.42, -d * 0.2));
      box('planks', 1.1, 0.35, 0.45, -0.75, 0.12, -0.35);
      for (let i = 0; i < 3; i++) m.color(['#d65a3a', '#e3b04a', '#3f8c86'][i], new THREE.CylinderGeometry(0.09, 0.09, 0.4, 8).rotateX(Math.PI / 2).translate(-1.05 + i * 0.28, 0.56, -0.35));
      for (let i = 0; i < 3; i++) m.color(i === 1 ? '#b89c68' : '#a5895a', new THREE.SphereGeometry(0.23, 10, 8).scale(1, 0.85, 0.9).translate(0.6 + (i % 2) * 0.45, 0.3 + (i === 2 ? 0.3 : 0), -0.6));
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
      // Ploughed ground inside a low bank of earth, with a ditch that brings water.
      box(b.fertile ? 'tilledRich' : 'tilled', b.w - 0.34, 0.4, b.d - 0.34, 0, -0.33, 0);
      for (const s of [-1, 1]) {
        box('soil', b.w - 0.02, 0.3, 0.17, 0, -0.18, s * (b.d / 2 - 0.1));
        box('soil', 0.17, 0.3, b.d - 0.1, s * (b.w / 2 - 0.1), -0.18, 0);
      }
      box('water', 0.07, 0.02, b.d - 0.5, b.w / 2 - 0.23, 0.075, 0);
      break;
    }
    case 'weaver': {
      workshop(m, w, d, '#cdbd98');
      // A loom pegged out on the ground, and finished cloth drying on the roof.
      for (const z of [0.12, 0.44]) m.post(-w * 0.02, 0.08, d * z, 0.05, 0.02);
      for (let i = 0; i < 9; i++) m.colorBox(i % 3 ? '#93402f' : '#d8c8a2', 0.085, 0.02, d * 0.34, -w * 0.1 + i * 0.087, 0.09, d * 0.28);
      for (const z of [0.1, 0.46]) m.color('#7b5532', new THREE.CylinderGeometry(0.025, 0.025, 0.95, 6).rotateZ(Math.PI / 2).translate(w * 0.02, 0.11, d * z));
      for (const x of [-0.42, 0.42]) m.post(w * x, 1.16, -d * 0.3, 0.55, 0.022);
      m.color('#a57c50', new THREE.CylinderGeometry(0.012, 0.012, w * 0.84, 4).rotateZ(Math.PI / 2).translate(0, 1.68, -d * 0.3));
      ['#93382b', '#4c5f70', '#bb9148', '#6a3f50'].forEach((color, i) => m.drape(color, 0.46, 0.44, (i - 1.5) * 0.56, 1.69, -d * 0.3));
      for (let i = 0; i < 4; i++) m.color('#f8f4ea', new THREE.IcosahedronGeometry(0.1, 1).translate(-w * 0.4 + (i % 2) * 0.13, 0.13 + (i > 1 ? 0.1 : 0), d * 0.36 + (i % 3) * 0.05));
      break;
    }
    case 'beadMaker': {
      workshop(m, w, d, 'reeds');
      // The small oven that turns carnelian red, a bench with bow drills, and strings of beads.
      m.color('#c9a27c', new THREE.SphereGeometry(0.24, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(-w * 0.36, 0.06, d * 0.3));
      m.color('#ff8a2e', new THREE.SphereGeometry(0.075, 8, 6).scale(1, 0.8, 0.5).translate(-w * 0.36, 0.13, d * 0.3 + 0.22));
      box('planks', 0.95, 0.06, 0.3, w * 0.08, 0.32, d * 0.28);
      for (const x of [-0.4, 0.4]) box('mudbrick', 0.1, 0.27, 0.26, w * 0.08 + x, 0.06, d * 0.28);
      for (let i = 0; i < 12; i++) m.color(['#c8402c', '#e07a3a', '#2f7f88'][i % 3], new THREE.CylinderGeometry(0.022, 0.022, 0.07, 7).rotateZ(Math.PI / 2).translate(w * 0.08 - 0.4 + i * 0.073, 0.41, d * 0.28 + (i % 2) * 0.07));
      for (let k = 0; k < 3; k++) for (let i = 0; i < 9; i++) m.color(['#c8402c', '#f0e4c8', '#e3b04a'][(i + k) % 3], new THREE.IcosahedronGeometry(0.028, 0).translate(w * 0.12 + k * 0.3 + (i - 4) * 0.028, 0.84 - Math.cos((i - 4) * 0.36) * 0.16, -d * 0.06));
      for (let i = 0; i < 6; i++) m.color('#b5563a', new THREE.IcosahedronGeometry(0.07, 0).translate(w * 0.34 + (i % 3) * 0.1, 0.11, d * 0.4 + Math.floor(i / 3) * 0.1 - 0.05));
      break;
    }
    case 'shellCutter': {
      workshop(m, w, d, 'reeds');
      // A heap of shells, half-cut rings on a mat, and bangles threaded on a pole.
      for (let i = 0; i < 9; i++) {
        const a = i * 2.4;
        m.color(i % 2 ? '#f4e6d4' : '#e8c9b0', new THREE.ConeGeometry(0.075, 0.2, 7).rotateZ(1.2 + i).rotateY(a).translate(-w * 0.36 + Math.cos(a) * 0.05 * Math.sqrt(i), 0.12 + (i < 4 ? 0.09 : 0), d * 0.32 + Math.sin(a) * 0.05 * Math.sqrt(i)));
      }
      m.mat(w * 0.08, 0.06, d * 0.28, 0.8, 0.42);
      for (let i = 0; i < 6; i++) m.color('#fbf3e4', new THREE.TorusGeometry(0.06, 0.016, 6, 14).rotateX(Math.PI / 2).translate(w * 0.08 - 0.28 + (i % 3) * 0.28, 0.1, d * 0.2 + Math.floor(i / 3) * 0.24));
      for (const s of [-1, 1]) m.post(w * 0.36 + s * 0.24, 0.06, -d * 0.02, 0.5, 0.02);
      m.color('#7b5532', new THREE.CylinderGeometry(0.02, 0.02, 0.52, 6).rotateZ(Math.PI / 2).translate(w * 0.36, 0.5, -d * 0.02));
      for (let i = 0; i < 7; i++) m.color('#fbf3e4', new THREE.TorusGeometry(0.065, 0.014, 6, 14).rotateY(Math.PI / 2).translate(w * 0.36 + (i - 3) * 0.06, 0.46, -d * 0.02));
      break;
    }
    case 'coppersmith': {
      workshop(m, w, d, 'reeds');
      m.soot(-w * 0.34, 0.5, -d * 0.05, 1.1);
      // A glowing hearth with a clay nozzle, an anvil stone, and shining pots.
      m.put('brick', scaleUv(new THREE.CylinderGeometry(0.27, 0.31, 0.26, 16), 3, 0.3).translate(-w * 0.34, 0.19, d * 0.24));
      m.color('#ff7a22', new THREE.CylinderGeometry(0.2, 0.2, 0.03, 16).translate(-w * 0.34, 0.325, d * 0.24));
      m.color('#a8532f', new THREE.ConeGeometry(0.06, 0.34, 8).rotateZ(-1.3).translate(-w * 0.34 + 0.34, 0.33, d * 0.24));
      box('stone', 0.24, 0.24, 0.24, w * 0.04, 0.06, d * 0.3);
      m.color('#d98a4a', new THREE.CylinderGeometry(0.11, 0.06, 0.09, 14).translate(w * 0.04, 0.35, d * 0.3));
      for (let i = 0; i < 6; i++) m.color(i % 2 ? '#d98a4a' : '#c4743a', new THREE.LatheGeometry([[0.001, 0], [0.08, 0.01], [0.12, 0.08], [0.09, 0.15], [0.11, 0.18]].map(([r, h]) => new THREE.Vector2(r, h)), 14).translate(w * 0.24 + (i % 3) * 0.26 - 0.05, 0.06, d * (0.22 + Math.floor(i / 3) * 0.17)));
      box('stone', 0.24, 0.45, 0.24, w * 0.34, 1.14, -d * 0.34);
      break;
    }
    case 'sealCutter': {
      workshop(m, w, d, '#2f7f88');
      // Square seals with a boss on a bench, one large one as the sign of the house.
      box('planks', 0.8, 0.05, 0.28, 0, 0.32, d * 0.28);
      for (const x of [-0.33, 0.33]) box('mudbrick', 0.09, 0.27, 0.24, x, 0.06, d * 0.28);
      for (let i = 0; i < 5; i++) m.colorBox(i % 2 ? '#efe6d2' : '#d9cdb4', 0.1, 0.035, 0.1, (i - 2) * 0.15, 0.37, d * 0.28);
      m.colorBox('#efe6d2', 0.42, 0.42, 0.06, w * 0.2, 0.5, -d * 0.055);
      for (const [x, y, sw, sh] of [[0, 0.17, 0.22, 0.09], [-0.08, 0.07, 0.035, 0.12], [0.08, 0.07, 0.035, 0.12], [0.13, 0.24, 0.07, 0.07], [0.17, 0.31, 0.02, 0.08], [-0.1, 0.33, 0.03, 0.05], [-0.03, 0.33, 0.05, 0.03], [0.05, 0.33, 0.03, 0.05]]) m.colorBox('#8a7350', sw, sh, 0.02, w * 0.2 + x, 0.5 + y, -d * 0.055 + 0.035);
      m.pot(-w * 0.38, d * 0.4, 0.7, 0.06);
      break;
    }
    case 'healer': {
      workshop(m, w, d, 'reeds');
      // Bundles of herbs hang up to dry over a mat for the ill, beside jars and a grinding stone.
      for (let i = 0; i < 7; i++) {
        const x = -w * 0.36 + i * w * 0.12;
        m.color('#8a6540', new THREE.CylinderGeometry(0.006, 0.006, 0.12, 4).translate(x, 0.9, d * 0.33));
        m.color(['#6f8a42', '#8c9a4e', '#a5873f', '#5f7a3c'][i % 4], new THREE.ConeGeometry(0.055, 0.2, 7).translate(x, 0.76, d * 0.33));
        m.color(['#c9a04a', '#b9586a', '#d8cda8'][i % 3], new THREE.SphereGeometry(0.036, 7, 5).translate(x, 0.65, d * 0.33));
      }
      m.mat(-w * 0.24, 0.06, d * 0.2, 0.36, 0.66);
      box('stone', 0.34, 0.09, 0.2, w * 0.2, 0.06, d * 0.3);
      m.color('#8d8478', new THREE.CylinderGeometry(0.035, 0.035, 0.22, 8).rotateZ(Math.PI / 2).translate(w * 0.2, 0.18, d * 0.3));
      for (let i = 0; i < 4; i++) m.pot(w * 0.34 - (i % 2) * 0.2, d * 0.02 + Math.floor(i / 2) * 0.24, 0.55 + (i % 3) * 0.12, 0.06);
      m.plant(-w * 0.44, d * 0.44, 0.8, '#d8cda8', 0.04);
      m.plant(w * 0.02, d * 0.46, 0.65, '#b9586a', 0.04);
      break;
    }
    case 'burialGround': {
      box('soil', b.w - 0.1, 0.8, b.d - 0.1, 0, -0.72, 0);
      // A low wall of mud brick, open at the front.
      for (const s of [-1, 1]) box('mudbrick', 0.14, 1, b.d - 0.1, s * (b.w / 2 - 0.12), -0.7, 0);
      box('mudbrick', b.w - 0.1, 1.04, 0.14, 0, -0.7, -(b.d / 2 - 0.12));
      for (const s of [-1, 1]) box('mudbrick', b.w * 0.36, 0.96, 0.14, s * b.w * 0.3, -0.7, b.d / 2 - 0.12);
      // The dead lie with their heads to the north, their pots beside them.
      const graves = Math.min(MOST_GRAVES, b.graves ?? 6);
      for (let i = 0; i < graves; i++) {
        const x = ((i % 6) - 2.5) * (b.w - 0.7) / 6;
        const z = i < 6 ? -b.d * 0.2 : b.d * 0.2;
        const own = noise(i, 3, 733);
        m.put('soil', new THREE.SphereGeometry(0.5, 12, 7).scale(0.5, 0.3 + own * 0.08, 1.16).translate(x, 0.08, z));
        for (let k = 0; k < 7; k++) {
          const a = (k / 7) * Math.PI * 2 + own;
          m.put('stone', new THREE.IcosahedronGeometry(0.05 + noise(i, k, 734) * 0.03, 0).translate(x + Math.sin(a) * 0.25, 0.05, z + Math.cos(a) * 0.56));
        }
        m.pot(x + 0.1, z - 0.44, 0.5 + own * 0.25, 0.08);
        if (own > 0.4) m.pot(x - 0.1, z - 0.36, 0.42, 0.1);
        if (own < 0.6) m.plant(x + 0.03, z + 0.3, 0.4, own < 0.3 ? '#e9b53c' : '#d8cda8', 0.1);
      }
      m.tub(b.w * 0.42, b.d * 0.36, 1.2);
      m.plant(-b.w * 0.42, b.d * 0.4, 0.9, '#e9b53c');
      break;
    }
    case 'dock': dock(m, w, d); break;
    case 'reservoir': reservoir(m, b.w, b.d); break;
    case 'canal': {
      // Only while it is dug, and for the menu. The ground draws the finished ones.
      box('fertile', 1, 0.3, 0.6, 0, -0.27, 0);
      if (b.progress >= 1) box('water', 1, 0.02, 0.5, 0, 0.03, 0);
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) m.put('soil', new THREE.IcosahedronGeometry(0.2 + noise(i, s, 96) * 0.07, 1).scale(1, 0.62, 0.8).translate(-0.33 + i * 0.33, 0.03, s * 0.36));
      break;
    }
    case 'road':
    case 'drain':
      for (const [name, g] of Object.entries(streetShape(b.kind === 'drain'))) m.put(name as Material, g);
      break;
    case 'cottonField':
      box(b.fertile ? 'tilledRich' : 'tilled', b.w - 0.24, 0.4, b.d - 0.24, 0, -0.33, 0);
      for (const s of [-1, 1]) {
        box('soil', b.w - 0.02, 0.3, 0.13, 0, -0.18, s * (b.d / 2 - 0.08));
        box('soil', 0.13, 0.3, b.d - 0.1, s * (b.w / 2 - 0.08), -0.18, 0);
      }
      break;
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
    case 'granary': {
      // One great round store under a roof like a wheel, on a floor of tiles.
      box('brick', w, 0.5, d, 0, -0.3, 0);
      box('paving', w - 0.3, 0.03, d - 0.3, 0, 0.19, 0);
      const r = d * 0.46;
      m.put('plaster', scaleUv(new THREE.CylinderGeometry(r, r + 0.06, 1.35, 36, 1), 14, 1.35).translate(0, 0.86, 0));
      m.color('#8c3d2c', new THREE.CylinderGeometry(r + 0.045, r + 0.06, 0.16, 36, 1, true).translate(0, 0.36, 0));
      m.put('mudbrick', scaleUv(new THREE.CylinderGeometry(r + 0.1, r + 0.1, 0.2, 36, 1), 14, 0.2).translate(0, 1.6, 0));
      m.put('thatch', scaleUv(new THREE.ConeGeometry(r + 0.02, 0.34, 36, 1), 12, 2).translate(0, 1.86, 0));
      const slope = Math.atan2(0.34, r);
      for (let i = 0; i < 8; i++) m.put('planks', slab(r + 0.08, 0.07, 0.1).rotateZ(-slope).translate(r / 2, 1.9, 0).rotateY((i * Math.PI) / 4));
      m.put('planks', new THREE.CylinderGeometry(0.17, 0.17, 0.12, 14).translate(0, 2.06, 0));
      m.opening('z', 0, 0.22, r + 0.03, 0.62, 0.84, true);
      m.opening('x', -r - 0.04, 0.8, 0, 0.5, 0.32);
      // A ladder up to the hatch, and sacks waiting to go in.
      for (const s of [-1, 1]) m.color('#8a6540', new THREE.CylinderGeometry(0.026, 0.026, 1.85, 6).rotateX(-0.2).translate(r * 0.62 + s * 0.15, 1.05, r * 0.86));
      for (let i = 0; i < 7; i++) m.colorBox('#a57c50', 0.32, 0.035, 0.035, r * 0.62, 0.32 + i * 0.23, r * 0.86 + 0.15 - i * 0.047);
      for (let i = 0; i < 5; i++) m.color(i % 2 ? '#b89c68' : '#a5895a', new THREE.SphereGeometry(0.2, 10, 8).scale(1, 0.85, 0.85).translate(-r * 0.66 + (i % 3) * 0.32, 0.36 + (i > 2 ? 0.26 : 0), d * 0.44));
      for (const s of [-1, 1]) m.tub(s * w * 0.42, d * 0.38, 1.1, 0.2);
      m.pot(w * 0.42, d * 0.12, 1.1, 0.2);
      break;
    }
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
  const crooked = b.kind === 'house' ? [0.034, 0.024, 0.013, 0.008][b.level - 1] : CROOKED[b.kind] ?? 0;
  return m.group(materials, crooked, b.x * 1.3 + b.z * 2.1);
}

/** Four sails of reed matting on crossed poles, around the point they turn on. */
export function sails(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [tint(new THREE.CylinderGeometry(0.09, 0.09, 0.16, 12).rotateX(Math.PI / 2), '#5f4029')];
  for (let i = 0; i < 4; i++) {
    const turn = (g: THREE.BufferGeometry) => g.rotateZ((i * Math.PI) / 2);
    parts.push(tint(turn(new THREE.BoxGeometry(0.05, 1.45, 0.05).translate(0, 0.72, 0)), '#6b4a30'));
    parts.push(tint(turn(new THREE.BoxGeometry(0.34, 1.05, 0.015).rotateY(0.25).translate(0.2, 0.86, 0)), i % 2 ? '#e9dcc0' : '#d8c08c'));
    for (const y of [0.4, 0.75, 1.1, 1.34]) parts.push(tint(turn(new THREE.BoxGeometry(0.36, 0.025, 0.03).rotateY(0.25).translate(0.2, y, 0.012)), '#8a6540'));
  }
  return mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));
}
/** Where the sails sit on a windmill, from the middle of its base. */
export const SAILS_AT = [-0.62, 2.1, 0.62] as const;
