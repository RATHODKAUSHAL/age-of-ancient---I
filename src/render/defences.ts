import * as THREE from 'three';
import { type BuildingKind, isWall } from '../sim/defs';
import { noise } from '../sim/rng';
import type { Builder } from './buildingModels';

/** The four sides of a tile: north, east, south and west. */
const SIDES = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;
type Material = Parameters<Builder['put']>[0];
type P3 = readonly [number, number, number];

/** What stands around a piece of the city wall. */
export interface Joins {
  /** For each side: 0 nothing, 1 more wall, 2 a tower or a gate, which the wall runs into. */
  sides: [number, number, number, number];
  /** The way out of the city. */
  out: [number, number];
  /** Where it stands on the map, so that no two pieces are the same and the brickwork runs on. */
  x: number;
  z: number;
  /** 0 sound, 1 nearly gone. */
  harm: number;
}
/** A piece in a row from west to east, for the pictures in the menu. */
export const ALONE: Joins = { sides: [0, 1, 0, 1], out: [-0.5, 1], x: 3, z: 4, harm: 0 };

const isDefence = (kind: BuildingKind) => isWall(kind) || kind === 'gate' || kind === 'tower' || kind === 'woodTower';
export function joinsOf(b: { x: number; z: number; hp: number }, at: (x: number, z: number) => BuildingKind | undefined, middle: { x: number; z: number }): Joins {
  const sides = SIDES.map(([dx, dz]) => {
    const kind = at(b.x + dx, b.z + dz);
    return kind && isDefence(kind) ? (isWall(kind) ? 1 : 2) : 0;
  }) as Joins['sides'];
  return { sides, out: [b.x + 0.5 - middle.x, b.z + 0.5 - middle.z], x: b.x, z: b.z, harm: b.hp >= 100 ? 0 : Math.ceil((100 - Math.max(0, b.hp)) / 25) / 4 };
}
export const joinsKey = (j: Joins) => `${j.sides.join('')}${j.harm}${Math.sign(Math.round(j.out[0] / 3))}${Math.sign(Math.round(j.out[1] / 3))}`;
/** Whether the wall runs from north to south here. */
const upright = (j: Joins) => Number(!!j.sides[0]) + Number(!!j.sides[2]) > Number(!!j.sides[1]) + Number(!!j.sides[3]);

/** Brickwork that runs on from one piece to the next: the picture is laid over the map, not over each face. */
function lay(g: THREE.BufferGeometry, x: number, z: number): THREE.BufferGeometry {
  const flat = g.index ? g.toNonIndexed() : g;
  const { position, normal, uv } = flat.attributes;
  for (let i = 0; i < position.count; i++) {
    const [px, py, pz] = [position.getX(i) + x, position.getY(i), position.getZ(i) + z];
    const [nx, ny, nz] = [Math.abs(normal.getX(i)), Math.abs(normal.getY(i)), Math.abs(normal.getZ(i))];
    if (ny > 0.8) uv.setXY(i, px, pz);
    else if (nx > nz) uv.setXY(i, -pz * Math.sign(normal.getX(i)), py);
    else uv.setXY(i, px * Math.sign(normal.getZ(i)), py);
  }
  return flat;
}

/** A sheet between four corners, a and b below, c and d above, seen from the side where a is on the left. Its surface is a little uneven. */
function skin([a, b, c, d]: readonly [P3, P3, P3, P3], across: number, up: number, rough: number, x: number, z: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(1, 1, across, up);
  const { position } = g.attributes;
  const n = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).cross(new THREE.Vector3(d[0] - a[0], d[1] - a[1], d[2] - a[2])).normalize();
  for (let i = 0; i < position.count; i++) {
    const s = position.getX(i) + 0.5;
    const t = position.getY(i) + 0.5;
    const p = [0, 1, 2].map((k) => (a[k] * (1 - s) + b[k] * s) * (1 - t) + (d[k] * (1 - s) + c[k] * s) * t);
    const along = p[0] + x + p[2] + z;
    const lump = (noise(along * 3.1 + 200, p[1] * 3.7 + 9, 311) - 0.5) * rough;
    position.setXYZ(i, p[0] + n.x * lump, p[1] + n.y * lump, p[2] + n.z * lump);
  }
  g.computeVertexNormals();
  return g;
}

/** A worn patch of plaster with a ragged edge, lying on a sheet. `s` and `t` say where, from 0 to 1. */
function patch(corners: readonly [P3, P3, P3, P3], s: number, t: number, w: number, h: number, seed: number): THREE.BufferGeometry {
  const [a, b, c, d] = corners;
  const n = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).cross(new THREE.Vector3(d[0] - a[0], d[1] - a[1], d[2] - a[2])).normalize();
  const at = (u: number, v: number) => {
    const [cu, cv] = [Math.min(1, Math.max(0, u)), Math.min(1, Math.max(0, v))];
    return [0, 1, 2].map((k) => (a[k] * (1 - cu) + b[k] * cu) * (1 - cv) + (d[k] * (1 - cu) + c[k] * cu) * cv + n.getComponent(k) * 0.02);
  };
  const points: number[] = [];
  const edge = Array.from({ length: 11 }, (_, i) => {
    const angle = (i / 11) * Math.PI * 2;
    const r = 0.55 + noise(i, seed, 312) * 0.5;
    return at(s + Math.cos(angle) * w * r, t + Math.sin(angle) * h * r);
  });
  edge.forEach((p, i) => points.push(...at(s, t), ...p, ...edge[(i + 1) % edge.length]));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(points.map((_, i) => n.getComponent(i % 3)), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((points.length / 3) * 2), 2));
  return g;
}

const MERLONS = new Map<string, THREE.BufferGeometry>();
/** One tooth of a battlement, with a rounded head. It stands on 0 and faces z. */
function merlon(w: number, h: number, d: number): THREE.BufferGeometry {
  const key = `${w} ${h} ${d}`;
  let g = MERLONS.get(key);
  if (!g) {
    const shape = new THREE.Shape();
    shape.moveTo(-w / 2, 0).lineTo(w / 2, 0).lineTo(w / 2, h * 0.5);
    shape.absellipse(0, h * 0.5, w / 2, h * 0.5, 0, Math.PI, false, 0);
    g = new THREE.ExtrudeGeometry(shape, { depth: d - 0.03, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 1, curveSegments: 4 }).translate(0, 0, -(d - 0.03) / 2);
    MERLONS.set(key, g);
  }
  return g.clone();
}

/** From one end to the other: rope, poles and beams. */
export function rod(a: P3, b: P3, r: number, r2 = r, sides = 6): THREE.BufferGeometry {
  const line = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const long = line.length();
  const g = new THREE.CylinderGeometry(r2, r, long, sides, 1);
  const { uv } = g.attributes;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.max(0.3, r * 5), uv.getY(i) * long);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), line.normalize()));
  return g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
}

/** Half the thickness of the wall: a footing of big stones, then brick that leans inwards. */
const FOOT = 0.4;
const WALK = 1.04;
const TOP_HALF = 0.33;
const footHalf = (y: number) => 0.47 - 0.03 * Math.max(0, y) / FOOT;
const wallHalf = (y: number) => 0.425 - ((0.425 - TOP_HALF) * (y - FOOT)) / (WALK - FOOT);

/** Puts what is made for a wall that faces +z onto the side it belongs to. */
const facing = (g: THREE.BufferGeometry, side: number) => g.rotateY([Math.PI, Math.PI / 2, 0, -Math.PI / 2][side]);

/** A piece of the stone wall: it knows its neighbours, so corners, ends and joins are whole. */
export function stoneWall(b: Builder, j: Joins) {
  const { sides, out, x, z, harm } = j;
  const put = (m: Material, g: THREE.BufferGeometry) => b.put(m, lay(g, x, z));
  const chance = (n: number, salt: number) => noise(x * 3 + n, z * 3, 320 + salt);
  const outward = (side: number) => SIDES[side][0] * out[0] + SIDES[side][1] * out[1] > 0;
  // Each side is made as if it faced +z. There, left is side + 1 and right is side + 3.
  const face = (side: number, from: (y: number) => number, to: (y: number) => number, whole: boolean) => {
    const sheet = (y0: number, y1: number, half: (y: number) => number): [P3, P3, P3, P3] =>
      [[from(y0), y0, half(y0)], [to(y0), y0, half(y0)], [to(y1), y1, half(y1)], [from(y1), y1, half(y1)]];
    const turnTo = (corners: [P3, P3, P3, P3]) => corners.map((p) => {
      const v = new THREE.Vector3(...p).applyAxisAngle(new THREE.Vector3(0, 1, 0), [Math.PI, Math.PI / 2, 0, -Math.PI / 2][side]);
      return [v.x, v.y, v.z] as const;
    }) as unknown as [P3, P3, P3, P3];
    const cells = whole ? 5 : 1;
    put('stone', skin(turnTo(sheet(-0.45, FOOT, footHalf)), cells, 2, 0.05, x, z));
    const ledge: [P3, P3, P3, P3] = [[from(FOOT), FOOT, footHalf(FOOT)], [to(FOOT), FOOT, footHalf(FOOT)], [to(FOOT), FOOT + 0.035, wallHalf(FOOT) - 0.01], [from(FOOT), FOOT + 0.035, wallHalf(FOOT) - 0.01]];
    put('stone', skin(turnTo(ledge), 1, 1, 0, x, z));
    const body = turnTo(sheet(FOOT, WALK, wallHalf));
    put('brick', skin(body, whole && harm ? 9 : cells, harm ? 5 : 3, 0.035, x, z));
    if (whole) for (const n of [0, 1]) {
      // The clay that once covered the bricks, whitewashed here and there.
      if (chance(n + side * 2, 1) > 0.72) continue;
      put(chance(n + side, 13) > 0.72 ? 'plaster' : 'mudbrick', patch(body, 0.2 + n * 0.55 + chance(n, 2) * 0.15, 0.3 + chance(n, 3) * 0.6, 0.22 + chance(n, 4) * 0.3, 0.25 + chance(n, 5) * 0.32, Math.floor(x * 7 + z * 13 + n + side * 31)));
    }
    // The outer edge carries the battlements, the inner one only a kerb.
    const [lo, hi] = [from(WALK), to(WALK)];
    const long = hi - lo;
    const mid = (lo + hi) / 2;
    const block = (m: Material, w: number, h: number, d: number, px: number, py: number, pz: number) => put(m, facing(new THREE.BoxGeometry(w, h, d).translate(px, py + h / 2, pz), side));
    // Where it was hit, nothing is left standing on top.
    const hole = (noise(x * 5, z * 5, 331) - 0.5) * 0.5;
    if (harm && whole) {
      for (const at of outward(side) ? [-0.25, 0.25] : []) if (Math.abs(at - hole) > 0.25 + harm * 0.35) put('mudbrick', facing(merlon(0.3, 0.32, 0.14).translate(at, WALK - 0.02, TOP_HALF - 0.06), side));
      return;
    }
    if (!outward(side)) {
      block('mudbrick', long, 0.07, 0.09, mid, WALK - 0.01, TOP_HALF - 0.045);
      return;
    }
    block('mudbrick', long, 0.15, 0.14, mid, WALK - 0.02, TOP_HALF - 0.06);
    if (!whole) return;
    for (const at of [-0.25, 0.25]) {
      if (chance(at * 4 + side * 5, 6) > 0.93) continue;
      put('mudbrick', facing(merlon(0.3, 0.2 + Math.round(chance(at * 4 + side, 7) * 2) * 0.02, 0.14).translate(at, WALK + 0.125, TOP_HALF - 0.06), side));
    }
    const turn = (((x + z) % 5) + 5) % 5;
    if (turn === 0) {
      // A pier leans against the wall here and there.
      const pier = (y0: number, y1: number, h0: number, h1: number, w: number, m: Material) => {
        const [p, q, inner] = [w / 2, w / 2 - 0.02, 0.3];
        for (const corners of [
          [[-p, y0, h0], [p, y0, h0], [q, y1, h1], [-q, y1, h1]], [[p, y0, h0], [p, y0, inner], [q, y1, inner], [q, y1, h1]], [[-p, y0, inner], [-p, y0, h0], [-q, y1, h1], [-q, y1, inner]],
        ] as [P3, P3, P3, P3][]) put(m, skin(turnTo(corners), 2, 2, 0.02, x, z));
      };
      pier(-0.45, FOOT + 0.05, 0.6, 0.57, 0.42, 'stone');
      pier(FOOT + 0.05, 0.86, 0.54, 0.45, 0.34, 'brick');
      put('mudbrick', skin(turnTo([[-0.15, 0.86, 0.45], [0.15, 0.86, 0.45], [0.15, 0.95, 0.33], [-0.15, 0.95, 0.33]]), 1, 1, 0, x, z));
      put('stone', skin(turnTo([[-0.19, FOOT + 0.05, 0.57], [0.19, FOOT + 0.05, 0.57], [0.17, FOOT + 0.09, 0.5], [-0.17, FOOT + 0.09, 0.5]]), 1, 1, 0, x, z));
    } else if (turn === 2) {
      // A clay spout lets the rain off the walkway.
      const spout = new THREE.CylinderGeometry(0.045, 0.035, 0.2, 7, 1, true, Math.PI / 2, Math.PI).rotateX(Math.PI / 2 + 0.25).translate(0.02, 0.93, 0.42);
      b.color('#a8593a', facing(spout, side));
    }
  };

  for (let side = 0; side < 4; side++) {
    // What stands to the left and right of this side, once it is turned to +z.
    const [dx, dz] = SIDES[side];
    const plus = SIDES.findIndex(([ax, az]) => ax === dz && az === -dx);
    const [atPlus, atMinus] = [sides[plus], sides[(plus + 2) % 4]];
    const reach = (join: number, y: number) => (join ? (join === 2 ? 0.62 : 0.5) : y < FOOT ? footHalf(y) : wallHalf(y));
    if (!sides[side]) face(side, (y) => -reach(atMinus, y), (y) => reach(atPlus, y), true);
    else {
      // The wall goes on this way; only the corners between the arms need closing.
      if (atPlus) face(side, () => TOP_HALF, (y) => reach(atPlus, y), false);
      if (atMinus) face(side, (y) => -reach(atMinus, y), () => -TOP_HALF, false);
    }
    if (sides[side]) {
      const far = sides[side] === 2 ? 0.62 : 0.5;
      put('mud', facing(new THREE.PlaneGeometry(TOP_HALF * 2, far - TOP_HALF, harm ? 4 : 1, harm ? 3 : 1).rotateX(-Math.PI / 2).translate(0, WALK, (far + TOP_HALF) / 2), side));
    }
  }
  put('mud', new THREE.PlaneGeometry(TOP_HALF * 2, TOP_HALF * 2, harm ? 6 : 1, harm ? 6 : 1).rotateX(-Math.PI / 2).translate(0, WALK, 0));
  // Stones and bricks that came loose, and lie at the foot.
  for (let i = 0; i < 2 + harm * 14; i++) {
    const side = Math.floor(chance(i, 8) * 4);
    if (sides[side] || (i < 2 && chance(i, 9) > 0.5)) continue;
    const s = 0.045 + chance(i, 10) * 0.05;
    const g = i % 3 ? new THREE.IcosahedronGeometry(s, 0).scale(1.2, 0.7, 1) : new THREE.BoxGeometry(0.16, 0.07, 0.1).rotateY(i * 2);
    b.color(['#8d7a62', '#a5805a', '#77695a'][i % 3], facing(g.translate((chance(i, 11) - 0.5) * 0.9, 0.03, 0.52 + chance(i, 12) * (0.1 + harm * 0.35)), side));
  }
  if (harm) batter(b, j, WALK + 0.35);
}

/** Presses the top of a wall in where it was hit, and blackens it. */
function batter(b: Builder, j: Joins, top: number) {
  const { x, z, harm } = j;
  const turned = upright(j);
  const middle = (noise(x * 5, z * 5, 331) - 0.5) * 0.5;
  for (const list of b.parts.values()) {
    for (const g of list) {
      const { position } = g.attributes;
      for (let i = 0; i < position.count; i++) {
        const along = turned ? -position.getZ(i) : position.getX(i);
        const hole = Math.max(0, 1 - Math.abs(along - middle) / (0.35 + harm * 0.6));
        const cut = top - harm * top * 0.95 * Math.min(1, hole * 1.7) - noise(along * 9 + 50, x + z, 332) * 0.12 * harm;
        if (position.getY(i) > cut) position.setY(i, cut);
      }
      g.computeVertexNormals();
    }
  }
}

/** Trunks set side by side in the ground, sharpened, and tied to rails. */
export function woodWall(b: Builder, j: Joins) {
  const { sides, out, x, z, harm } = j;
  const spots: [number, number][] = [[0, 0]];
  SIDES.forEach(([dx, dz], i) => {
    if (sides[i]) for (const t of [0.2, 0.4, ...(sides[i] === 2 ? [0.55] : [])]) spots.push([dx * t, dz * t]);
  });
  if (spots.length === 1) spots.push([0.2, 0], [-0.2, 0], [0.4, 0], [-0.4, 0]);
  spots.forEach(([px, pz], i) => {
    const n = (salt: number) => noise(Math.round((x + px) * 10), Math.round((z + pz) * 10), 340 + salt);
    const r = 0.098 + n(0) * 0.03;
    const broken = harm && n(5) < harm * 0.75;
    const h = (1.18 + n(1) * 0.26) * (broken ? 0.25 + n(6) * 0.4 : 1);
    const lean = [(n(2) - 0.5) * (0.06 + harm * 0.3), (n(3) - 0.5) * (0.06 + harm * 0.3)];
    const trunk = new THREE.CylinderGeometry(r * 0.9, r * 1.08, h + 0.35, 8, 3, true);
    const { position, uv } = trunk.attributes;
    for (let k = 0; k < position.count; k++) {
      const bump = 1 + (noise(k * 1.7, i, 346) - 0.5) * 0.16;
      position.setX(k, position.getX(k) * bump);
      position.setZ(k, position.getZ(k) * bump);
      uv.setXY(k, uv.getX(k) * 0.8 + n(4), uv.getY(k) * 1.2 + n(2));
    }
    trunk.computeVertexNormals();
    const stand = (g: THREE.BufferGeometry) => g.rotateX(lean[0]).rotateZ(lean[1]).translate(px, 0, pz);
    b.put('log', stand(trunk.translate(0, (h - 0.35) / 2, 0)));
    // The cut shows pale wood: a point, or splinters where it broke off.
    const tip = new THREE.ConeGeometry(r * 0.93, broken ? 0.1 : 0.17 + n(5) * 0.08, broken ? 5 : 7, 1, true);
    b.put('planks', stand(tip.translate(0, h + (broken ? 0.045 : 0.09), 0)));
  });
  // Rails on the inner side, tied with rope.
  SIDES.forEach(([dx, dz], i) => {
    const flat = spots.length === 5 && !sides.some(Boolean) && dx;
    if (!sides[i] && !flat) return;
    const [nx, nz] = dx ? [0, -Math.sign(out[1]) || -1] : [-Math.sign(out[0]) || 1, 0];
    const end = sides[i] === 2 ? 0.58 : 0.5;
    for (const y of [0.34, 0.86]) {
      if (harm > 0.5 && y > 0.5) continue;
      b.put('log', rod([nx * 0.13 - dx * 0.06, y + 0.01, nz * 0.13 - dz * 0.06], [dx * end + nx * 0.13, y - 0.01, dz * end + nz * 0.13], 0.045));
      for (const t of [0.2, 0.4]) if ((Math.round((x + z) * 2 + t * 5) + (y > 0.5 ? 1 : 0)) % 2 === 0) {
        for (const up of [-0.022, 0.012, 0.046]) b.color(up ? '#b99a63' : '#9d7f4c', new THREE.TorusGeometry(0.135, 0.016, 4, 9).scale(1, 1.15, 1).rotateX(Math.PI / 2).rotateY(1).translate(dx * t + nx * 0.03, y + up, dz * t + nz * 0.03));
      }
    }
  });
  // Every third piece is propped up from behind.
  const straight = (sides[1] && sides[3] && !sides[0] && !sides[2]) || (sides[0] && sides[2] && !sides[1] && !sides[3]);
  if (straight && ((x + z) % 3 + 3) % 3 === 0) {
    const [nx, nz] = sides[1] ? [0, -Math.sign(out[1]) || -1] : [-Math.sign(out[0]) || 1, 0];
    b.put('log', rod([nx * 0.62, -0.1, nz * 0.62], [nx * 0.12, 0.92, nz * 0.12], 0.05, 0.045));
  }
}

/** The bent signs on the board found at the north gate of Dholavira, as strokes in a square. */
const LETTERS: [number, number, number, number][][] = [
  [[-0.5, -0.6, 0, 0.6], [0, 0.6, 0.5, -0.6], [-0.25, 0, 0.25, 0]],
  [[-0.4, 0, 0, 0.6], [0, 0.6, 0.4, 0], [0.4, 0, 0, -0.6], [0, -0.6, -0.4, 0]],
  [[0, -0.6, 0, 0.6], [-0.45, 0.6, 0.45, 0.6], [-0.45, 0.2, 0.45, 0.2]],
  [[-0.35, -0.6, -0.35, 0.6], [0.35, -0.6, 0.35, 0.6], [-0.35, 0, 0.35, 0]],
  [[-0.45, 0.5, 0, -0.6], [0.45, 0.5, 0, -0.6], [0, -0.6, 0, 0.6]],
];

/** How wide the way through a gate is, to each side, and where the doors hang. */
export const DOOR = { half: 0.33, high: 1.3, at: 0.3 } as const;

/** A gatehouse: two brick towers, a way between them, and a guard room above. The doors are apart, because they move. */
export function gate(b: Builder, j: Joins) {
  const { x, z } = j;
  const put = (m: Material, g: THREE.BufferGeometry) => b.put(m, lay(g, x, z));
  const block = (m: Material, w: number, h: number, d: number, px: number, py: number, pz: number) => put(m, new THREE.BoxGeometry(w, h, d).translate(px, py + h / 2, pz));
  for (const s of [-1, 1]) {
    const at = s * 0.56;
    solid(put, 'stone', at, 0, 0.235, 0.62, -0.4, 0.225, 0.6, 0.5, x, z);
    solid(put, 'brick', at, 0, 0.215, 0.57, 0.5, 0.185, 0.51, 1.78, x, z);
    block('plaster', 0.45, 0.07, 1.1, at, 1.74, 0);
    solid(put, 'mudbrick', at, 0, 0.19, 0.52, 1.8, 0.185, 0.51, 1.96, x, z);
    for (const e of [-1, 0, 1]) put('mudbrick', merlon(0.3, 0.2, 0.36).rotateY(Math.PI / 2).translate(at, 1.95, e * 0.36));
    for (const e of [-1, 1]) {
      // A window of the guards, with a frame.
      block('planks', 0.17, 0.3, 0.03, at, 1.27, e * 0.535);
      block('dark', 0.09, 0.22, 0.035, at, 1.31, e * 0.54);
      // Torches in copper rings.
      b.color('#6b4a30', rod([at - s * 0.1, 0.98, e * 0.56], [at - s * 0.1, 1.24, e * 0.68], 0.022, 0.03));
      b.color('#c9803f', new THREE.TorusGeometry(0.03, 0.01, 5, 9).rotateX(1).translate(at - s * 0.1, 1.05, e * 0.595));
      b.color('#2a1a10', new THREE.CylinderGeometry(0.04, 0.03, 0.08, 7).rotateX(e * 0.42).translate(at - s * 0.1, 1.27, e * 0.69));
      put('mudbrick', patch([[at - e * 0.2, 0.52, e * 0.57], [at + e * 0.2, 0.52, e * 0.57], [at + e * 0.18, 1.75, e * 0.51], [at - e * 0.18, 1.75, e * 0.51]], 0.5, 0.3, 0.55, 0.3, Math.floor(x * 3 + z + s * 5 + e * 9)));
    }
    block('stone', 0.07, 1.32, 0.8, s * 0.345, 0, 0);
  }
  // A worn sill, and flat stones on both sides of it.
  block('paving', 0.68, 0.4, 1.02, 0, -0.36, 0);
  for (const e of [-1, 1]) for (const k of [-1, 0, 1]) put('paving', new THREE.BoxGeometry(0.26, 0.3, 0.27).rotateY(k * 0.12 + e * 0.05).translate(k * 0.275 + e * 0.03, -0.13, e * (0.68 + Math.abs(k) * 0.03)));
  // Beams carry the room above.
  for (let i = 0; i < 6; i++) put('planks', rod([-0.42, 1.37 + (i % 2) * 0.012, -0.42 + i * 0.168], [0.42, 1.37, -0.42 + i * 0.168], 0.06, 0.055, 7));
  solid(put, 'mudbrick', 0, 0, 0.4, 0.45, 1.43, 0.4, 0.43, 1.92, x, z);
  block('mud', 0.8, 0.03, 0.86, 0, 1.91, 0);
  for (const e of [-1, 1]) {
    block('mudbrick', 0.74, 0.12, 0.1, 0, 1.92, e * 0.39);
    put('mudbrick', merlon(0.26, 0.17, 0.1).translate(0, 2.03, e * 0.39));
    // The board above the way: white signs on dark wood.
    b.color('#3a2417', new THREE.BoxGeometry(0.72, 0.24, 0.04).translate(0, 1.66, e * 0.465));
    for (const up of [-0.12, 0.12]) b.color('#8a5a34', new THREE.BoxGeometry(0.76, 0.03, 0.055).translate(0, 1.66 + up, e * 0.465));
    LETTERS.forEach((letter, i) => {
      for (const [x0, y0, x1, y1] of letter) {
        const long = Math.hypot(x1 - x0, y1 - y0) * 0.11;
        const g = new THREE.BoxGeometry(long + 0.012, 0.016, 0.012).rotateZ(Math.atan2(y1 - y0, x1 - x0));
        b.color('#efe6d2', g.translate((i - 2) * 0.135 + (x0 + x1) * 0.055, 1.66 + (y0 + y1) * 0.055, 0.49).rotateY(e > 0 ? 0 : Math.PI));
      }
    });
  }
  b.banner(0.56, 2.1, 0, 0.62, '#b8322a');
  if (upright(j)) for (const list of b.parts.values()) for (const g of list) g.rotateY(Math.PI / 2);
}

/** One leaf of the gate: thick boards with copper bands and nails. The hinge is at 0, the leaf lies towards +x. */
export function doorLeaf(b: Builder) {
  const w = DOOR.half - 0.01;
  for (let i = 0; i < 3; i++) b.put('planks', lay(new THREE.BoxGeometry(w / 3 - 0.006, DOOR.high - 0.03 - (i % 2) * 0.012, 0.055).translate((i + 0.5) * (w / 3), DOOR.high / 2 + 0.03, 0), i * 0.37, 0));
  for (const y of [0.22, 0.68, 1.12]) {
    b.color('#b8763c', new THREE.BoxGeometry(w, 0.06, 0.074).translate(w / 2, y, 0));
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) b.color('#e0a35c', new THREE.SphereGeometry(0.014, 5, 3).translate(0.04 + i * 0.08, y, s * 0.04));
  }
  for (const s of [-1, 1]) b.color('#8f5a2c', new THREE.TorusGeometry(0.04, 0.009, 5, 10).translate(w - 0.06, 0.86, s * 0.045));
}
/** The turn of the gatehouse, and of the doors with it. */
export const gateTurn = (j: Joins) => (upright(j) ? Math.PI / 2 : 0);

/** A block whose sides lean inwards. Half widths below, then above. */
function solid(put: (m: Material, g: THREE.BufferGeometry) => void, m: Material, cx: number, cz: number, w0: number, d0: number, y0: number, w1: number, d1: number, y1: number, x: number, z: number) {
  const p = (sx: number, sz: number, high: boolean): P3 => [cx + sx * (high ? w1 : w0), high ? y1 : y0, cz + sz * (high ? d1 : d0)];
  for (const [ax, az, bx, bz] of [[-1, 1, 1, 1], [1, 1, 1, -1], [1, -1, -1, -1], [-1, -1, -1, 1]]) {
    put(m, skin([p(ax, az, false), p(bx, bz, false), p(bx, bz, true), p(ax, az, true)], 3, Math.max(2, Math.round((y1 - y0) * 3)), 0.03, x, z));
  }
  put(m, skin([p(-1, 1, true), p(1, 1, true), p(1, -1, true), p(-1, -1, true)], 1, 1, 0, x, z));
}

/** Where the lookout stands, above the ground. */
export const LOOKOUT = { tower: 2.2, woodTower: 1.98, gate: 1.94 } as const;

export function stoneTower(b: Builder, j: Joins) {
  const { x, z, sides } = j;
  const put = (m: Material, g: THREE.BufferGeometry) => b.put(m, lay(g, x, z));
  const block = (m: Material, w: number, h: number, d: number, px: number, py: number, pz: number) => put(m, new THREE.BoxGeometry(w, h, d).translate(px, py + h / 2, pz));
  solid(put, 'stone', 0, 0, 0.56, 0.56, -0.45, 0.525, 0.525, 0.62, x, z);
  solid(put, 'brick', 0, 0, 0.5, 0.5, 0.62, 0.435, 0.435, 2.1, x, z);
  // Bands of burnt brick bind it together, and big stones the corners.
  for (const [y, half] of [[1.24, 0.482], [1.78, 0.458]]) block('plaster', half * 2, 0.06, half * 2, 0, y, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (let i = 0; i < 4; i++) {
    const y = 0.02 + i * 0.155;
    const long = i % 2;
    put('stone', new THREE.BoxGeometry(long ? 0.2 : 0.13, 0.145, long ? 0.13 : 0.2).translate(sx * (0.485 - (long ? 0.035 : 0)), y + 0.07, sz * (0.485 - (long ? 0 : 0.035))));
  }
  for (let side = 0; side < 4; side++) {
    const turned = (m: Material, g: THREE.BufferGeometry) => put(m, facing(g, side));
    const frame = (w: number, h: number, y: number, at: number) => {
      const half = 0.5 - ((y + h / 2 - 0.62) / 1.48) * 0.065;
      turned('dark', new THREE.BoxGeometry(w, h, 0.02).translate(at, y + h / 2, half - 0.005));
      for (const s of [-1, 1]) turned('stone', new THREE.BoxGeometry(0.045, h + 0.05, 0.07).translate(at + s * (w / 2 + 0.02), y + h / 2, half + 0.005));
      turned('planks', new THREE.BoxGeometry(w + 0.15, 0.05, 0.09).translate(at, y + h + 0.03, half + 0.01));
      turned('stone', new THREE.BoxGeometry(w + 0.13, 0.04, 0.09).translate(at, y - 0.02, half + 0.01));
    };
    frame(0.07, 0.27, 1.4, 0);
    if (!sides[side] && side === 2) {
      // The way in: a low door of boards, with a step.
      turned('planks', new THREE.BoxGeometry(0.34, 0.66, 0.05).translate(0, 0.38, 0.53));
      for (const s of [-1, 1]) turned('stone', new THREE.BoxGeometry(0.09, 0.74, 0.1).translate(s * 0.21, 0.37, 0.535));
      turned('stone', new THREE.BoxGeometry(0.58, 0.11, 0.11).translate(0, 0.78, 0.535));
      turned('stone', new THREE.BoxGeometry(0.5, 0.36, 0.24).translate(0, -0.1, 0.64));
      b.color('#c9803f', facing(new THREE.TorusGeometry(0.03, 0.008, 5, 9).translate(0.1, 0.4, 0.565), side));
    } else if (!sides[side]) frame(0.07, 0.24, 0.86, 0);
    for (let i = 0; i < 5; i++) turned('log', rod([(i - 2) * 0.2, 2.07, 0.3], [(i - 2) * 0.2, 2.07, 0.61], 0.034));
    const body: [P3, P3, P3, P3] = [[-0.5, 0.64, 0.5], [0.5, 0.64, 0.5], [0.44, 2.05, 0.44], [-0.44, 2.05, 0.44]];
    for (const n of [0, 1, 2]) turned(n ? 'mudbrick' : 'plaster', patch(body, 0.2 + n * 0.3, 0.2 + noise(x + side, z + n * 3, 351) * 0.6, 0.24, 0.12 + noise(x, z + side + n, 352) * 0.16, side * 7 + n + x * 3));
  }
  platform(b, put, 0.58, 2.11, false);
  for (let side = 0; side < 4; side++) {
    put('mudbrick', facing(new THREE.BoxGeometry(1.16, 0.2, 0.11).translate(0, 2.26, 0.525), side));
    for (const s of [-1, 0, 1]) put('mudbrick', facing(merlon(0.26, 0.17, 0.11).translate(s * 0.4, 2.35, 0.525), side));
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) put('log', rod([sx * 0.44, 2.15, sz * 0.44], [sx * 0.42, 3.48, sz * 0.42], 0.04, 0.034));
  roof(b, 0.74, 3.44, 0.42, 'roof', x, z);
  b.banner(0, 3.78, 0, 0.62, '#b8322a');
  gear(b, 2.2);
}

/** Boards with small gaps, not all of one length. */
function platform(b: Builder, put: (m: Material, g: THREE.BufferGeometry) => void, half: number, y: number, rough: boolean) {
  const n = 8;
  for (let i = 0; i < n; i++) {
    const w = (half * 2) / n;
    const more = rough ? noise(i, 3, 353) * 0.1 : 0;
    put('planks', new THREE.BoxGeometry(w - 0.014, 0.05, half * 2 + more).translate(-half + (i + 0.5) * w, y + 0.03 + (i % 3) * 0.004, more / 3));
  }
  b.color('#2a1b12', new THREE.BoxGeometry(half * 1.9, 0.01, half * 1.9).translate(0, y, 0));
}

/** Four slopes that sag a little, with poles along the edges. Loose reeds stick out from under a thatched one. */
function roof(b: Builder, half: number, y: number, rise: number, m: Material, x: number, z: number) {
  const thick = m === 'thatch' ? 0.11 : 0.05;
  for (let side = 0; side < 4; side++) {
    const slope: [P3, P3, P3, P3] = [[-half, y, half], [half, y, half], [0.03, y + rise, 0.03], [-0.03, y + rise, 0.03]];
    const g = skin(slope, 5, 3, 0, x, z);
    const { position } = g.attributes;
    for (let i = 0; i < position.count; i++) {
      const t = (position.getY(i) - y) / rise;
      position.setY(i, position.getY(i) - Math.sin(t * Math.PI) * 0.045 - Math.cos((position.getX(i) / half) * 2) * 0.02 * (1 - t) + noise(position.getX(i) * 7 + side * 9, t * 5, 354) * 0.03 * (1 - t));
    }
    g.computeVertexNormals();
    const { uv } = g.attributes;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, position.getX(i), uv.getY(i) * 0.9);
    b.put(m, facing(g, side));
    b.put(m, facing(new THREE.BoxGeometry(half * 2, thick, 0.03).translate(0, y - thick / 2 + 0.005, half - 0.01), side));
    b.color(m === 'thatch' ? '#a98450' : '#5d3d26', facing(rod([half - 0.01, y + 0.01, half - 0.01], [0, y + rise + 0.02, 0], 0.026), side));
    if (m === 'thatch') {
      for (let i = 0; i < 13; i++) {
        const n = noise(i, side, 355);
        const at = (i / 12 - 0.5) * half * 2;
        b.color(['#c9a868', '#b8935a', '#d8bb7c'][i % 3], facing(rod([at, y + 0.04, half - 0.09], [at + (n - 0.5) * 0.1, y - 0.05 - n * 0.06, half + 0.05 + n * 0.09], 0.011, 0.007, 4), side));
      }
    } else for (const t of [0.33, 0.66]) b.color('#6b4a30', facing(rod([-half * (1 - t), y + rise * t - 0.01, half * (1 - t) + 0.02], [half * (1 - t), y + rise * t - 0.01, half * (1 - t) + 0.02], 0.016), side));
  }
  b.color('#8a6540', new THREE.CylinderGeometry(0.05, 0.09, 0.1, 8).translate(0, y + rise + 0.01, 0));
}

/** What a lookout needs: arrows, a drum to wake the city, water, and an iron-less fire basket of clay. */
function gear(b: Builder, y: number) {
  b.color('#8f5a34', new THREE.CylinderGeometry(0.07, 0.055, 0.19, 9).translate(0.36, y + 0.1, -0.33));
  b.color('#e4d3b0', new THREE.CircleGeometry(0.068, 9).rotateX(-Math.PI / 2).translate(0.36, y + 0.197, -0.33));
  b.color('#b8322a', new THREE.TorusGeometry(0.068, 0.009, 4, 10).rotateX(Math.PI / 2).translate(0.36, y + 0.18, -0.33));
  b.color('#6b4128', new THREE.CylinderGeometry(0.05, 0.04, 0.22, 8, 1, true).translate(-0.36, y + 0.11, -0.36));
  for (let i = 0; i < 5; i++) {
    const [px, pz] = [-0.36 + Math.cos(i * 1.3) * 0.025, -0.36 + Math.sin(i * 1.3) * 0.025];
    b.color('#a57c50', rod([px, y + 0.05, pz], [px * 1.04, y + 0.38, pz * 1.04], 0.006, 0.006, 4));
    b.color(i % 2 ? '#e9e2d0' : '#b8432f', new THREE.BoxGeometry(0.026, 0.07, 0.006).rotateY(i).translate(px * 1.04, y + 0.36, pz * 1.04));
  }
  b.pot(-0.38, 0.1, 0.5, y);
}

export function woodTower(b: Builder, j: Joins) {
  const { x, z } = j;
  const put = (m: Material, g: THREE.BufferGeometry) => b.put(m, lay(g, x, z));
  const high = LOOKOUT.woodTower - 0.08;
  const leg = (y: number) => 0.53 - (y / high) * 0.1;
  const tie = (px: number, y: number, pz: number, r = 0.075) => {
    for (const up of [-0.025, 0, 0.025]) b.color(up ? '#b99a63' : '#9d7f4c', new THREE.TorusGeometry(r, 0.013, 4, 8).rotateX(Math.PI / 2 + (up ? 0.25 : -0.25)).translate(px, y + up, pz));
  };
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    // Two lengths of trunk, neither quite straight.
    const bend = noise(sx + x, sz + z, 356) * 0.04 - 0.02;
    const mid: P3 = [sx * leg(1) + bend, 1, sz * leg(1) - bend];
    b.put('log', rod([sx * leg(-0.35), -0.35, sz * leg(-0.35)], mid, 0.075, 0.068, 8));
    b.put('log', rod(mid, [sx * leg(high), high + 0.05, sz * leg(high)], 0.068, 0.06, 8));
    b.put('log', rod([sx * 0.45, high, sz * 0.45], [sx * 0.42, high + 1.3, sz * 0.42], 0.042, 0.036));
    for (const y of [0.36, 1.12, high - 0.06]) tie(sx * leg(y), y, sz * leg(y));
  }
  for (let side = 0; side < 4; side++) {
    const turned = (g: THREE.BufferGeometry, m: Material = 'log') => b.put(m, facing(g, side));
    const over = 0.09;
    for (const y of [0.36, 1.12, high - 0.06]) turned(rod([-leg(y) - over, y + 0.012, leg(y) + 0.06], [leg(y) + over, y - 0.012, leg(y) + 0.06], 0.045, 0.038));
    // Crossed logs, one in front of the other.
    turned(rod([-leg(0.4), 0.4, leg(0.4) + 0.04], [leg(1.08), 1.08, leg(1.08) + 0.04], 0.034, 0.03));
    turned(rod([leg(0.4), 0.4, leg(0.4)], [-leg(1.08), 1.08, leg(1.08)], 0.034, 0.03));
    turned(rod([-leg(1.16), 1.16, leg(1.16)], [leg(1.8), 1.8, leg(1.8)], 0.032, 0.028));
    turned(rod([leg(1.16), 1.16, leg(1.16) + 0.04], [-leg(1.8), 1.8, leg(1.8) + 0.04], 0.032, 0.028));
    const heart = new THREE.Vector3(0, 0.74, leg(0.74) + 0.03).applyAxisAngle(new THREE.Vector3(0, 1, 0), [Math.PI, Math.PI / 2, 0, -Math.PI / 2][side]);
    tie(heart.x, heart.y, heart.z, 0.055);
    // The breastwork: split logs, upright, not all of one height.
    if (side !== 2) for (let i = 0; i < 9; i++) turned(new THREE.BoxGeometry(0.115, 0.36 + noise(i, side + x, 357) * 0.09, 0.035).translate((i - 4) * 0.123, high + 0.2, 0.535), 'planks');
    else for (const i of [0, 1, 7, 8]) turned(new THREE.BoxGeometry(0.115, 0.36 + noise(i, side + x, 357) * 0.09, 0.035).translate((i - 4) * 0.123, high + 0.2, 0.535), 'planks');
    turned(rod([-0.56, high + 0.32, 0.57], [0.56, high + 0.33, 0.57], 0.028));
  }
  platform(b, put, 0.56, high + 0.01, true);
  // The ladder ends in a gap in the breastwork.
  for (const s of [-1, 1]) b.put('log', rod([s * 0.16, -0.05, 1.02], [s * 0.14, high + 0.42, 0.56], 0.032, 0.026));
  for (let i = 1; i < 11; i++) {
    const t = i / 11.8;
    const [y, pz] = [-0.05 + (high + 0.47) * t, 1.02 - 0.46 * t];
    b.color('#a57c50', rod([-0.2, y + (i % 2) * 0.01, pz], [0.2, y, pz], 0.019, 0.019, 5));
  }
  roof(b, 0.72, high + 1.24, 0.55, 'thatch', x, z);
  b.banner(0, high + 1.7, 0, 0.6, '#e0a02e');
  gear(b, high + 0.07);
}

